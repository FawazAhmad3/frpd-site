<?php
/**
 * FRPD CMS - News Featured Image Delivery API
 *
 * GET /api/news/media-file.php?id=MEDIA_ID
 *
 * Published News images are publicly accessible.
 * Draft and archived News images require an authenticated user with
 * news.view permission. Authors may view unpublished images only for
 * their own News records.
 *
 * Physical storage paths are never returned to the browser.
 */

require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';

/**
 * Return a consistent JSON error response.
 */
function newsMediaFileError(string $message, int $status): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode([
        'success' => false,
        'message' => $message,
    ]);
    exit;
}

/**
 * Check whether the current user's role has a specific News permission.
 */
function newsMediaFileHasPermission(PDO $db, int $roleId, string $permission): bool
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
 * This endpoint only delivers files through GET requests.
 */
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    newsMediaFileError('Method not allowed.', 405);
}

try {
    // Validate the requested media record ID.
    $mediaId = filter_var(
        $_GET['id'] ?? null,
        FILTER_VALIDATE_INT,
        ['options' => ['min_range' => 1]]
    );

    if (!$mediaId) {
        newsMediaFileError('A valid image ID is required.', 400);
    }

    $database = new Database();
    $db = $database->connect();

    // Only deliver media that is currently attached as a News featured image.
    $stmt = $db->prepare("
        SELECT
            m.id,
            m.file_path,
            m.mime_type,
            m.original_name,
            n.id AS news_id,
            n.status AS news_status,
            n.created_by
        FROM cms_media m
        INNER JOIN cms_news n
            ON n.featured_media_id = m.id
        WHERE m.id = :media_id
        LIMIT 1
    ");
    $stmt->execute(['media_id' => $mediaId]);
    $media = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$media) {
        newsMediaFileError('News image not found.', 404);
    }

    // Published images are public; unpublished images require CMS authorization.
    if ($media['news_status'] !== 'published') {
        $auth = initializeAuth();
        $user = requireAuthenticatedUser($auth);

        if (!newsMediaFileHasPermission($db, (int) $user['role_id'], 'news.view')) {
            newsMediaFileError('You do not have permission to view this News image.', 403);
        }

        // Authors may access unpublished News images only for their own records.
        if (
            ($user['role'] ?? '') === 'Author' &&
            (int) $media['created_by'] !== (int) $user['id']
        ) {
            newsMediaFileError('You can only view images belonging to your own News items.', 403);
        }
    }

    // Allow only raster image types supported by the News upload endpoint.
    $allowedMimeTypes = [
        'image/jpeg',
        'image/png',
        'image/webp',
    ];

    if (!in_array($media['mime_type'], $allowedMimeTypes, true)) {
        newsMediaFileError('The requested file is not an accepted image type.', 415);
    }

    // Resolve the upload root and requested path to prevent path traversal.
    $uploadRoot = realpath(dirname(__DIR__, 3) . DIRECTORY_SEPARATOR . 'uploads');

    if ($uploadRoot === false) {
        newsMediaFileError('The image storage directory is unavailable.', 404);
    }

    $relativePath = (string) $media['file_path'];

    // News uploads must be stored under the dedicated news subdirectory.
    if (
        $relativePath === '' ||
        str_contains($relativePath, "\0") ||
        str_contains($relativePath, '..') ||
        !str_starts_with(str_replace('\\', '/', $relativePath), 'news/')
    ) {
        newsMediaFileError('The stored image path is invalid.', 404);
    }

    $absolutePath = realpath(
        $uploadRoot . DIRECTORY_SEPARATOR .
        str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $relativePath)
    );

    $expectedNewsDirectory = realpath(
        $uploadRoot . DIRECTORY_SEPARATOR . 'news'
    );

    if (
        $absolutePath === false ||
        $expectedNewsDirectory === false ||
        !is_file($absolutePath) ||
        !str_starts_with(
            $absolutePath,
            $expectedNewsDirectory . DIRECTORY_SEPARATOR
        )
    ) {
        newsMediaFileError('The requested image file is unavailable.', 404);
    }

    // Confirm that the stored file still matches its recorded MIME type.
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $actualMime = $finfo->file($absolutePath);

    if ($actualMime !== $media['mime_type']) {
        newsMediaFileError('The stored image failed file-type verification.', 415);
    }

    // Use a sanitized filename only for the inline response header.
    $filename = basename((string) $media['original_name']);
    $filename = preg_replace('/[^A-Za-z0-9._-]/', '_', $filename) ?: 'news-image';

    // Prevent intermediaries from caching unpublished content.
    if ($media['news_status'] === 'published') {
        header('Cache-Control: public, max-age=3600');
    } else {
        header('Cache-Control: private, no-store');
        header('Pragma: no-cache');
    }

    header('Content-Type: ' . $media['mime_type']);
    header('Content-Length: ' . (string) filesize($absolutePath));
    header('Content-Disposition: inline; filename="' . $filename . '"');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');

    // Clear any accidental output before streaming the image bytes.
    while (ob_get_level() > 0) {
        ob_end_clean();
    }

    readfile($absolutePath);
    exit;

} catch (PDOException $error) {
    error_log('FRPD News media delivery database error: ' . $error->getMessage());
    newsMediaFileError('A database error occurred while retrieving the News image.', 500);

} catch (Throwable $error) {
    error_log('FRPD News media delivery error: ' . $error->getMessage());
    newsMediaFileError('An unexpected error occurred while retrieving the News image.', 500);
}
