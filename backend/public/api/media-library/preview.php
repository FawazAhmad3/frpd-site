<?php
// Buffer incidental output from included files so image/PDF bytes remain intact.
ob_start();

/**
 * FRPD CMS - Secure Media Library Preview
 *
 * GET /api/media-library/preview.php?id=MEDIA_ID
 *
 * This endpoint reads directly from cms_media, so unattached files can also
 * be previewed. Every preview requires an authenticated CMS user with
 * media.view permission. Private files additionally require media.manage_private.
 */

require_once __DIR__ . '/../../../app/config/app.php';
require_once __DIR__ . '/../../../app/config/database.php';
require_once __DIR__ . '/../../../auth/api-helper.php';

/** Check a role permission without exposing storage details to the client. */
function mediaPreviewHasPermission(PDO $db, int $roleId, string $permission): bool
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

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    jsonResponse(['success' => false, 'message' => 'Method not allowed.'], 405);
}

try {
    // Require a valid media ID before querying the database.
    $mediaId = filter_var(
        $_GET['id'] ?? null,
        FILTER_VALIDATE_INT,
        ['options' => ['min_range' => 1]]
    );

    if (!$mediaId) {
        http_response_code(400);
        exit;
    }

    // Preview access is restricted to authenticated users with media.view.
    $auth = initializeAuth();
    $user = requireAuthenticatedUser($auth);

    $database = new Database();
    $db = $database->connect();

    if (!mediaPreviewHasPermission($db, (int) $user['role_id'], 'media.view')) {
        http_response_code(403);
        exit;
    }

    // Fetch only the selected media record; do not return its storage path to the browser.
    $stmt = $db->prepare("
        SELECT
            id,
            original_name,
            file_path,
            mime_type,
            visibility
        FROM cms_media
        WHERE id = :id
        LIMIT 1
    ");
    $stmt->execute(['id' => $mediaId]);
    $media = $stmt->fetch();

    if (!$media) {
        http_response_code(404);
        exit;
    }

    // Private files require the separate permission used by the Media Library listing.
    if (
        $media['visibility'] === 'private' &&
        !mediaPreviewHasPermission($db, (int) $user['role_id'], 'media.manage_private')
    ) {
        http_response_code(403);
        exit;
    }

    $allowedMimeTypes = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf',
    ];

    if (!in_array($media['mime_type'], $allowedMimeTypes, true)) {
        http_response_code(415);
        exit;
    }

    // Resolve the upload directory and reject paths that escape it.
    $uploadRoot = realpath(dirname(__DIR__, 3) . DIRECTORY_SEPARATOR . 'uploads');
    if ($uploadRoot === false) {
        http_response_code(404);
        exit;
    }

    $relativePath = (string) $media['file_path'];
    if (
        $relativePath === '' ||
        str_contains($relativePath, "\0") ||
        str_contains($relativePath, '..') ||
        str_starts_with($relativePath, '/') ||
        str_starts_with($relativePath, '\\')
    ) {
        http_response_code(404);
        exit;
    }

    $absolutePath = realpath($uploadRoot . DIRECTORY_SEPARATOR . $relativePath);
    $rootPrefix = rtrim($uploadRoot, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;

    if (
        $absolutePath === false ||
        !str_starts_with($absolutePath, $rootPrefix) ||
        !is_file($absolutePath) ||
        !is_readable($absolutePath)
    ) {
        http_response_code(404);
        exit;
    }

    // Remove buffered output before sending the binary file.
    while (ob_get_level() > 0) {
        ob_end_clean();
    }

    // Prevent MIME sniffing and caching of authenticated media previews.
    header('Content-Type: ' . $media['mime_type']);
    header('Content-Length: ' . (string) filesize($absolutePath));
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, no-store, max-age=0');
    header('Content-Disposition: inline');

    readfile($absolutePath);
    exit;

} catch (Throwable $error) {
    error_log('FRPD media preview error: ' . $error->getMessage());
    http_response_code(500);
    exit;
}
