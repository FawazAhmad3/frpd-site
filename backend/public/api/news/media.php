<?php
/**
 * FRPD CMS - News Featured Image Upload API
 *
 * POST /api/news/media.php
 * Required multipart fields:
 *   news_id: Existing news record ID
 *   file: JPEG, PNG, or WebP image
 *
 * Images are stored outside the publicly accessible PHP directory.
 */

require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';

const NEWS_MEDIA_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Return a consistent JSON error response.
 */
function newsMediaError(string $message, int $status): void
{
    jsonResponse([
        'success' => false,
        'message' => $message,
    ], $status);
}

/**
 * Validate the uploaded image using its actual MIME type and image data.
 */
function newsMediaValidateUpload(array $file): array
{
    if (!isset($file['error'], $file['tmp_name'], $file['size'], $file['name'])) {
        newsMediaError('The uploaded file is incomplete.', 400);
    }

    if ((int) $file['error'] !== UPLOAD_ERR_OK) {
        $messages = [
            UPLOAD_ERR_INI_SIZE => 'The image exceeds the server upload limit.',
            UPLOAD_ERR_FORM_SIZE => 'The image exceeds the permitted upload limit.',
            UPLOAD_ERR_PARTIAL => 'The image was only partially uploaded.',
            UPLOAD_ERR_NO_FILE => 'Please choose an image to upload.',
            UPLOAD_ERR_NO_TMP_DIR => 'The server temporary upload folder is unavailable.',
            UPLOAD_ERR_CANT_WRITE => 'The server could not write the uploaded image.',
            UPLOAD_ERR_EXTENSION => 'A server extension stopped the upload.',
        ];

        newsMediaError(
            $messages[(int) $file['error']] ?? 'The image upload failed.',
            422
        );
    }

    if (!is_uploaded_file($file['tmp_name'])) {
        newsMediaError('The uploaded image could not be verified.', 400);
    }

    $size = (int) $file['size'];

    if ($size < 1 || $size > NEWS_MEDIA_MAX_BYTES) {
        newsMediaError('The image must be larger than 0 bytes and no larger than 5 MB.', 422);
    }

    // Detect the actual file type instead of trusting the filename extension.
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($file['tmp_name']);

    $allowed = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
    ];

    if (!isset($allowed[$mime])) {
        newsMediaError('Only JPG, PNG, and WebP images are accepted.', 422);
    }

    // Verify that the uploaded content is a genuine image.
    $imageInfo = @getimagesize($file['tmp_name']);

    if (
        $imageInfo === false ||
        !isset($imageInfo['mime']) ||
        $imageInfo['mime'] !== $mime
    ) {
        newsMediaError('The uploaded file is not a valid image.', 422);
    }

    return [
        'mime_type' => $mime,
        'extension' => $allowed[$mime],
        'size' => $size,
    ];
}

/**
 * Accept uploads only through POST requests.
 */
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    newsMediaError('Method not allowed.', 405);
}

try {
    // Authenticate the user and enforce CSRF protection.
    $auth = initializeAuth();
    $user = requireAuthenticatedUser($auth);
    requireCsrfProtection();

    $database = new Database();
    $db = $database->connect();

    // Uploading a featured image requires permission to edit News records.
    $permissionStmt = $db->prepare("
        SELECT 1
        FROM cms_role_permissions rp
        INNER JOIN cms_permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = :role_id
          AND p.permission_key = 'news.edit'
        LIMIT 1
    ");
    $permissionStmt->execute([
        'role_id' => (int) $user['role_id'],
    ]);

    if (!$permissionStmt->fetchColumn()) {
        newsMediaError('You do not have permission to upload News images.', 403);
    }

    // Validate the target news record.
    $newsId = filter_var(
        $_POST['news_id'] ?? null,
        FILTER_VALIDATE_INT,
        ['options' => ['min_range' => 1]]
    );

    if (!$newsId) {
        newsMediaError('A valid news ID is required. Save the news item first.', 422);
    }

    $newsStmt = $db->prepare("
        SELECT id, created_by, featured_media_id
        FROM cms_news
        WHERE id = :id
        LIMIT 1
    ");
    $newsStmt->execute(['id' => $newsId]);
    $news = $newsStmt->fetch();

    if (!$news) {
        newsMediaError('News item not found.', 404);
    }

    // Authors may upload images only to their own news records.
    if (
        ($user['role'] ?? '') === 'Author' &&
        (int) $news['created_by'] !== (int) $user['id']
    ) {
        newsMediaError('Authors can upload images only to their own news items.', 403);
    }

    if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
        newsMediaError('Please choose an image to upload.', 422);
    }

    $validated = newsMediaValidateUpload($_FILES['file']);

    // Store the image outside the publicly accessible PHP directory.
    $uploadRoot = dirname(__DIR__, 3) . DIRECTORY_SEPARATOR . 'uploads';
    $targetDirectory = $uploadRoot . DIRECTORY_SEPARATOR . 'news';

    if (
        !is_dir($targetDirectory) &&
        !mkdir($targetDirectory, 0750, true) &&
        !is_dir($targetDirectory)
    ) {
        newsMediaError('The News upload folder could not be created.', 500);
    }

    // Use a random server-generated filename to prevent filename collisions.
    $storedName = bin2hex(random_bytes(24)) . '.' . $validated['extension'];
    $absolutePath = $targetDirectory . DIRECTORY_SEPARATOR . $storedName;
    $relativePath = 'news/' . $storedName;

    if (!move_uploaded_file($_FILES['file']['tmp_name'], $absolutePath)) {
        newsMediaError('The server could not store the uploaded image.', 500);
    }

    $mediaId = null;
    $originalName = str_replace(
        ["\0", "\r", "\n"],
        '',
        basename((string) $_FILES['file']['name'])
    );
    $originalName = mb_substr(trim($originalName) ?: 'news-image', 0, 255, 'UTF-8');

    try {
        // Save the media record and attach it to News in one transaction.
        $db->beginTransaction();

        $insert = $db->prepare("
            INSERT INTO cms_media
                (original_name, stored_name, file_path, mime_type, file_size, uploaded_by)
            VALUES
                (:original_name, :stored_name, :file_path, :mime_type, :file_size, :uploaded_by)
        ");

        $insert->execute([
            'original_name' => $originalName,
            'stored_name' => $storedName,
            'file_path' => $relativePath,
            'mime_type' => $validated['mime_type'],
            'file_size' => $validated['size'],
            'uploaded_by' => (int) $user['id'],
        ]);

        $mediaId = (int) $db->lastInsertId();

        $update = $db->prepare("
            UPDATE cms_news
            SET featured_media_id = :media_id
            WHERE id = :news_id
        ");
        $update->execute([
            'media_id' => $mediaId,
            'news_id' => $newsId,
        ]);

        $db->commit();

    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }

        // Remove the new physical file if its database transaction fails.
        if (is_file($absolutePath)) {
            @unlink($absolutePath);
        }

        throw $error;
    }

    jsonResponse([
        'success' => true,
        'message' => 'News featured image uploaded successfully.',
        'media' => [
            'id' => $mediaId,
            'original_name' => $originalName,
            'mime_type' => $validated['mime_type'],
            'file_size' => $validated['size'],
            'url' => '/api/news/media-file.php?id=' . $mediaId,
        ],
        'previous_media_id' => $news['featured_media_id']
            ? (int) $news['featured_media_id']
            : null,
    ], 201);

} catch (PDOException $error) {
    error_log('FRPD News media database error: ' . $error->getMessage());
    newsMediaError('A database error occurred while uploading the News image.', 500);

} catch (Throwable $error) {
    error_log('FRPD News media upload error: ' . $error->getMessage());
    newsMediaError('An unexpected error occurred while uploading the News image.', 500);
}
