<?php
// Capture accidental output so it cannot corrupt binary responses.
ob_start();

/**
 * FRPD CMS - Publication Media Delivery
 *
 * GET /api/publications/media-file.php?id=MEDIA_ID
 *
 * Access rules:
 * - Public media associated only with published publications is public.
 * - Private media requires authentication and media.manage_private.
 * - Draft/archived publication associations require authentication
 *   and publications.view.
 * - Authors may access restricted publication associations only when
 *   they own every such publication.
 * - All publication associations are checked before delivery.
 */

require_once __DIR__ . '/../../../app/config/app.php';
require_once __DIR__ . '/../../../app/config/database.php';
require_once __DIR__ . '/../../../auth/api-helper.php';

/**
 * Check whether a role has a specific permission.
 */
function mediaFileHasPermission(
    PDO $db,
    int $roleId,
    string $permission
): bool {
    $stmt = $db->prepare("
        SELECT 1
        FROM cms_role_permissions rp
        INNER JOIN cms_permissions p
            ON p.id = rp.permission_id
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
 * Return a consistent access-denied response.
 */
function mediaFileDeny(int $status): void
{
    http_response_code($status);
    exit;
}

// This endpoint only delivers GET requests.
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');

    jsonResponse([
        'success' => false,
        'message' => 'Method not allowed.',
    ], 405);
}

try {
    // Validate the requested media ID.
    $mediaId = filter_var(
        $_GET['id'] ?? null,
        FILTER_VALIDATE_INT,
        ['options' => ['min_range' => 1]]
    );

    if (!$mediaId) {
        jsonResponse([
            'success' => false,
            'message' => 'A valid media ID is required.',
        ], 400);
    }

    $database = new Database();
    $db = $database->connect();

    // Retrieve the media record and its visibility.
    $mediaStmt = $db->prepare("
        SELECT
            m.id,
            m.original_name,
            m.file_path,
            m.mime_type,
            m.file_size,
            m.visibility
        FROM cms_media m
        WHERE m.id = :id
        LIMIT 1
    ");

    $mediaStmt->execute(['id' => $mediaId]);
    $media = $mediaStmt->fetch(PDO::FETCH_ASSOC);

    if (!$media) {
        mediaFileDeny(404);
    }

    // Fail closed if the visibility value is not recognized.
    if (!in_array($media['visibility'], ['public', 'private'], true)) {
        mediaFileDeny(404);
    }

    // Retrieve every publication associated with this media file.
    $associationStmt = $db->prepare("
        SELECT
            p.id AS publication_id,
            p.created_by,
            p.status,
            CASE
                WHEN p.cover_media_id = :cover_id THEN 'cover'
                WHEN p.document_media_id = :document_id THEN 'document'
                ELSE NULL
            END AS media_type
        FROM cms_publications p
        WHERE p.cover_media_id = :cover_filter
           OR p.document_media_id = :document_filter
        ORDER BY p.id ASC
    ");

    $associationStmt->execute([
        'cover_id' => $mediaId,
        'document_id' => $mediaId,
        'cover_filter' => $mediaId,
        'document_filter' => $mediaId,
    ]);

    $publications = $associationStmt->fetchAll(PDO::FETCH_ASSOC);

    // Media not associated with a publication is not delivered here.
    if (!$publications) {
        mediaFileDeny(404);
    }

    // Determine whether authentication is required.
    $requiresPrivatePermission = $media['visibility'] === 'private';
    $requiresPublicationPermission = false;

    foreach ($publications as $publication) {
        if ($publication['status'] !== 'published') {
            $requiresPublicationPermission = true;
            break;
        }
    }

    $user = null;

    // Authenticate whenever the media is private or any associated
    // publication is not published.
    if ($requiresPrivatePermission || $requiresPublicationPermission) {
        $auth = initializeAuth();
        $user = requireAuthenticatedUser($auth);
    }

    // Private media requires its dedicated permission.
    if ($requiresPrivatePermission) {
        if (!mediaFileHasPermission(
            $db,
            (int) $user['role_id'],
            'media.manage_private'
        )) {
            mediaFileDeny(403);
        }
    }

    // Every unpublished or archived publication association must
    // independently pass its authorization checks.
    if ($requiresPublicationPermission) {
        if (!mediaFileHasPermission(
            $db,
            (int) $user['role_id'],
            'publications.view'
        )) {
            mediaFileDeny(403);
        }

        foreach ($publications as $publication) {
            if ($publication['status'] === 'published') {
                continue;
            }

            // Authors can access restricted publication media
            // only when they own the associated publication.
            if (
                ($user['role'] ?? '') === 'Author' &&
                (int) $publication['created_by'] !== (int) $user['id']
            ) {
                mediaFileDeny(403);
            }
        }
    }

    // Resolve the protected uploads directory.
    $uploadRoot = realpath(
        dirname(__DIR__, 3) . DIRECTORY_SEPARATOR . 'uploads'
    );

    if ($uploadRoot === false) {
        mediaFileDeny(404);
    }

    // Reject unsafe relative paths.
    $relativePath = (string) $media['file_path'];

    if (
        $relativePath === '' ||
        str_contains($relativePath, "\0") ||
        str_contains($relativePath, '..') ||
        str_starts_with($relativePath, '/') ||
        str_starts_with($relativePath, '\\')
    ) {
        mediaFileDeny(404);
    }

    // Resolve the physical file and ensure it remains inside uploads.
    $absolutePath = realpath(
        $uploadRoot . DIRECTORY_SEPARATOR . $relativePath
    );

    $rootPrefix = rtrim($uploadRoot, DIRECTORY_SEPARATOR)
        . DIRECTORY_SEPARATOR;

    if (
        $absolutePath === false ||
        !str_starts_with($absolutePath, $rootPrefix) ||
        !is_file($absolutePath) ||
        !is_readable($absolutePath)
    ) {
        mediaFileDeny(404);
    }

    // Only approved media formats may be delivered.
    $allowedMimeTypes = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf',
    ];

    if (!in_array($media['mime_type'], $allowedMimeTypes, true)) {
        mediaFileDeny(415);
    }

    // Determine whether the media can be publicly cached.
    $isPubliclyAccessible =
        $media['visibility'] === 'public' &&
        !$requiresPublicationPermission;

    // Discard all buffered output before sending binary data.
    while (ob_get_level() > 0) {
        ob_end_clean();
    }

    header('Content-Type: ' . $media['mime_type']);
    header('Content-Length: ' . (string) filesize($absolutePath));
    header('X-Content-Type-Options: nosniff');

    if ($isPubliclyAccessible) {
        header('Cache-Control: public, max-age=3600');
    } else {
        header('Cache-Control: private, no-store, no-cache, must-revalidate');
    }

    // PDFs are downloaded; images are displayed inline.
    if ($media['mime_type'] === 'application/pdf') {
        $downloadName = str_replace(
            ["\r", "\n", '"'],
            '',
            (string) $media['original_name']
        );

        header(
            'Content-Disposition: attachment; filename="'
            . addslashes($downloadName)
            . '"'
        );
    } else {
        header('Content-Disposition: inline');
    }

    readfile($absolutePath);
    exit;

} catch (Throwable $error) {
    error_log(
        'FRPD publication media delivery error: '
        . $error->getMessage()
    );

    // Clear buffered output before returning an error.
    while (ob_get_level() > 0) {
        ob_end_clean();
    }

    http_response_code(500);
    exit;
}