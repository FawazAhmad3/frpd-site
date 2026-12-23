<?php
/**
 * FRPD CMS - Read-only Media Library API
 *
 * GET /api/media-library/index.php
 * Optional query parameters:
 *   search: filename or MIME text
 *   type: all | image | pdf
 *   page: positive page number
 *   per_page: 1-100 (default 24)
 *
 * This endpoint only reads media and publication records. It never changes
 * files, media metadata, publication links, or database permissions.
 */

require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';

/**
 * Check a role's permission using the CMS role-permission tables.
 */
function mediaLibraryHasPermission(PDO $db, int $roleId, string $permission): bool
{
    $stmt = $db->prepare("
        SELECT 1
        FROM cms_role_permissions rp
        INNER JOIN cms_permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = :role_id
          AND p.permission_key = :permission
        LIMIT 1
    ");

    $stmt->execute([
        'role_id' => $roleId,
        'permission' => $permission,
    ]);

    return (bool) $stmt->fetchColumn();
}

/**
 * Send a consistent JSON error response and stop processing.
 */
function mediaLibraryError(string $message, int $status): void
{
    jsonResponse([
        'success' => false,
        'message' => $message,
    ], $status);
}

// This endpoint is read-only and intentionally accepts GET requests only.
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    mediaLibraryError('Method not allowed.', 405);
}

try {
    // Verify the current active CMS account before returning library records.
    $auth = initializeAuth();
    $user = requireAuthenticatedUser($auth);

    $database = new Database();
    $db = $database->connect();

    // Viewing the library requires its dedicated permission.
    if (!mediaLibraryHasPermission($db, (int) $user['role_id'], 'media.view')) {
        mediaLibraryError('You do not have permission to view the media library.', 403);
    }

    // Private media is only included for users with the separate private-media permission.
    $canViewPrivate = mediaLibraryHasPermission(
        $db,
        (int) $user['role_id'],
        'media.manage_private'
    );

    $search = trim((string) ($_GET['search'] ?? ''));
    if (mb_strlen($search, 'UTF-8') > 100) {
        mediaLibraryError('Search text must be 100 characters or fewer.', 422);
    }

    $type = (string) ($_GET['type'] ?? 'all');
    if (!in_array($type, ['all', 'image', 'pdf'], true)) {
        mediaLibraryError('The media type filter is invalid.', 422);
    }

    // Bound pagination values to keep requests predictable and lightweight.
    $page = filter_var(
        $_GET['page'] ?? 1,
        FILTER_VALIDATE_INT,
        ['options' => ['min_range' => 1, 'max_range' => 1000000]]
    );
    $perPage = filter_var(
        $_GET['per_page'] ?? 24,
        FILTER_VALIDATE_INT,
        ['options' => ['min_range' => 1, 'max_range' => 100]]
    );

    if (!$page || !$perPage) {
        mediaLibraryError('Pagination values are invalid.', 422);
    }

    $offset = ($page - 1) * $perPage;

    // Build filters with unique named placeholders for PDO compatibility.
    $where = [];
    $params = [];

    if (!$canViewPrivate) {
        $where[] = "m.visibility = 'public'";
    }

    if ($type === 'image') {
        $where[] = "m.mime_type IN ('image/jpeg', 'image/png', 'image/webp')";
    } elseif ($type === 'pdf') {
        $where[] = "m.mime_type = 'application/pdf'";
    }

    if ($search !== '') {
        $where[] = "(m.original_name LIKE :search_name OR m.mime_type LIKE :search_mime)";
        $searchTerm = '%' . $search . '%';
        $params['search_name'] = $searchTerm;
        $params['search_mime'] = $searchTerm;
    }

    $whereSql = $where ? 'WHERE ' . implode(' AND ', $where) : '';

    // Count records separately so the frontend can show pagination accurately.
    $countStmt = $db->prepare("
        SELECT COUNT(*)
        FROM cms_media m
        {$whereSql}
    ");
    $countStmt->execute($params);
    $total = (int) $countStmt->fetchColumn();

    // Return only safe metadata. Physical storage paths and stored filenames
    // are deliberately excluded from the API response.
    $listStmt = $db->prepare("
        SELECT
            m.id,
            m.original_name,
            m.mime_type,
            m.file_size,
            m.uploaded_by,
            m.created_at,
            m.visibility,
            m.width,
            m.height,
            m.alt_text,
            u.name AS uploader_name
        FROM cms_media m
        LEFT JOIN cms_users u ON u.id = m.uploaded_by
        {$whereSql}
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT :limit_rows OFFSET :offset_rows
    ");

    foreach ($params as $key => $value) {
        $listStmt->bindValue(':' . $key, $value, PDO::PARAM_STR);
    }
    $listStmt->bindValue(':limit_rows', (int) $perPage, PDO::PARAM_INT);
    $listStmt->bindValue(':offset_rows', (int) $offset, PDO::PARAM_INT);
    $listStmt->execute();

    $items = $listStmt->fetchAll(PDO::FETCH_ASSOC);

    // Fetch publication associations in one query, avoiding duplicate media
    // rows when a file is referenced by more than one publication.
    $mediaIds = array_map(static fn(array $item): int => (int) $item['id'], $items);
    $publicationMap = [];

    if ($mediaIds) {
        // Use separate named placeholders for each IN clause because PDO may
        // not allow the same named parameter to be reused in a native query.
        $allAssociationPlaceholders = [];
        $allAssociationParams = [];
        foreach ($mediaIds as $index => $mediaId) {
            $coverPlaceholder = ':cover_media_' . $index;
            $documentPlaceholder = ':document_media_' . $index;
            $allAssociationPlaceholders['cover'][] = $coverPlaceholder;
            $allAssociationPlaceholders['document'][] = $documentPlaceholder;
            $allAssociationParams[$coverPlaceholder] = $mediaId;
            $allAssociationParams[$documentPlaceholder] = $mediaId;
        }

        $associationSql = "
            SELECT p.id, p.slug, p.status, p.cover_media_id, p.document_media_id
            FROM cms_publications p
            WHERE p.cover_media_id IN (" . implode(',', $allAssociationPlaceholders['cover']) . ")
               OR p.document_media_id IN (" . implode(',', $allAssociationPlaceholders['document']) . ")
            ORDER BY p.id DESC
        ";
        $associationStmt = $db->prepare($associationSql);

        foreach ($allAssociationParams as $placeholder => $mediaId) {
            $associationStmt->bindValue($placeholder, $mediaId, PDO::PARAM_INT);
        }
        $associationStmt->execute();

        foreach ($associationStmt->fetchAll(PDO::FETCH_ASSOC) as $publication) {
            $coverId = $publication['cover_media_id'] !== null
                ? (int) $publication['cover_media_id']
                : null;
            $documentId = $publication['document_media_id'] !== null
                ? (int) $publication['document_media_id']
                : null;

            foreach (array_unique(array_filter([$coverId, $documentId])) as $mediaId) {
                $publicationMap[$mediaId][] = [
                    'id' => (int) $publication['id'],
                    'slug' => $publication['slug'],
                    'status' => $publication['status'],
                    'media_role' => $coverId === $mediaId ? 'cover' : 'document',
                ];
            }
        }
    }

    foreach ($items as &$item) {
        $mediaId = (int) $item['id'];
        $mime = (string) $item['mime_type'];

        $item['id'] = $mediaId;
        $item['file_size'] = (int) $item['file_size'];
        $item['width'] = $item['width'] !== null ? (int) $item['width'] : null;
        $item['height'] = $item['height'] !== null ? (int) $item['height'] : null;
        $item['type'] = str_starts_with($mime, 'image/') ? 'image' : 'pdf';
        $item['url'] = '/api/publications/media-file.php?id=' . $mediaId;
        $item['publications'] = $publicationMap[$mediaId] ?? [];
    }
    unset($item);

    jsonResponse([
        'success' => true,
        'items' => $items,
        'pagination' => [
            'page' => (int) $page,
            'per_page' => (int) $perPage,
            'total' => $total,
            'total_pages' => (int) ceil($total / $perPage),
        ],
        'permissions' => [
            'can_view_private' => $canViewPrivate,
        ],
    ]);

} catch (PDOException $error) {
    error_log('FRPD media library database error: ' . $error->getMessage());
    mediaLibraryError('A database error occurred while loading the media library.', 500);
} catch (Throwable $error) {
    error_log('FRPD media library error: ' . $error->getMessage());
    mediaLibraryError('An unexpected error occurred while loading the media library.', 500);
}
