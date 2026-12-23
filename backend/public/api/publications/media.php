<?php
/**
 * FRPD CMS - Publication Media Upload API
 *
 * POST /api/publications/media.php
 * multipart fields:
 *   publication_id: saved publication ID
 *   media_type: cover | document
 *   file: uploaded file
 *
 * Files are stored outside backend/public in backend/uploads/publications.
 */

require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';

const PUBLICATION_MEDIA_ALLOWED_ORIGINS = ['http://localhost:5173'];
const PUBLICATION_COVER_MAX_BYTES = 5 * 1024 * 1024;
const PUBLICATION_PDF_MAX_BYTES = 20 * 1024 * 1024;

function mediaJsonError(string $message, int $status): void
{
    jsonResponse(['success' => false, 'message' => $message], $status);
}

function mediaHasPermission(PDO $db, int $roleId, string $permission): bool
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

function mediaRequirePermission(PDO $db, array $user, string $permission): void
{
    if (!mediaHasPermission($db, (int) $user['role_id'], $permission)) {
        mediaJsonError('You do not have permission to upload publication media.', 403);
    }
}

function mediaSafeOriginalName(string $name): string
{
    $name = str_replace(["\0", "\r", "\n"], '', basename($name));
    $name = trim($name);

    if ($name === '') {
        return 'uploaded-file';
    }

    return mb_substr($name, 0, 255, 'UTF-8');
}

/**
 * Validate upload metadata, size, MIME/content, and return a safe storage type.
 * This is the central file-validation boundary for both cover images and PDFs.
 */
function mediaValidateUpload(array $file, string $mediaType): array
{
    if (!isset($file['error'], $file['tmp_name'], $file['size'], $file['name'])) {
        mediaJsonError('The uploaded file is incomplete.', 400);
    }

    if ((int) $file['error'] !== UPLOAD_ERR_OK) {
        $messages = [
            UPLOAD_ERR_INI_SIZE => 'The file exceeds the server upload limit.',
            UPLOAD_ERR_FORM_SIZE => 'The file exceeds the permitted upload size.',
            UPLOAD_ERR_PARTIAL => 'The file was only partially uploaded. Please try again.',
            UPLOAD_ERR_NO_FILE => 'Please choose a file to upload.',
            UPLOAD_ERR_NO_TMP_DIR => 'The server temporary upload folder is unavailable.',
            UPLOAD_ERR_CANT_WRITE => 'The server could not save the uploaded file.',
            UPLOAD_ERR_EXTENSION => 'A server extension stopped the upload.',
        ];
        mediaJsonError($messages[(int) $file['error']] ?? 'The upload failed.', 422);
    }

    if (!is_uploaded_file($file['tmp_name'])) {
        mediaJsonError('The uploaded file could not be verified.', 400);
    }

    $size = (int) $file['size'];
    $maxBytes = $mediaType === 'cover'
        ? PUBLICATION_COVER_MAX_BYTES
        : PUBLICATION_PDF_MAX_BYTES;

    if ($size < 1 || $size > $maxBytes) {
        $limit = $mediaType === 'cover' ? '5 MB' : '20 MB';
        mediaJsonError("The file must be larger than 0 bytes and no larger than {$limit}.", 422);
    }

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($file['tmp_name']);

    if ($mediaType === 'cover') {
        $allowed = [
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
        ];

        if (!isset($allowed[$mime])) {
            mediaJsonError('Cover images must be JPG, PNG, or WebP files. SVG and other formats are not accepted.', 422);
        }

        $imageInfo = @getimagesize($file['tmp_name']);
        if ($imageInfo === false || !isset($imageInfo['mime']) || $imageInfo['mime'] !== $mime) {
            mediaJsonError('The uploaded cover image is not a valid image.', 422);
        }

        return [
            'mime_type' => $mime,
            'extension' => $allowed[$mime],
            'size' => $size,
        ];
    }

    // PDF validation: do not reject on MIME type before checking the file signature.
    // Some Windows/PHP upload environments report valid PDFs as application/octet-stream.
    $extension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));

    if ($extension !== 'pdf') {
        mediaJsonError('Publication documents must have a .pdf extension.', 422);
    }

    // Verify the actual uploaded bytes. The %PDF- signature is the key content check.
    $handle = fopen($file['tmp_name'], 'rb');
    $signature = $handle ? fread($handle, 5) : false;

    if ($handle) {
        fclose($handle);
    }

    if ($signature !== '%PDF-') {
        mediaJsonError('The uploaded document does not have a valid PDF signature.', 422);
    }

    // Accept the standard PDF MIME type and the generic binary MIME type.
    // The filename extension alone is not trusted; the signature above is also required.
    if (!in_array($mime, ['application/pdf', 'application/octet-stream'], true)) {
        mediaJsonError('The uploaded file type is not accepted as a PDF.', 422);
    }

    return [
        'mime_type' => 'application/pdf',
        'extension' => 'pdf',
        'size' => $size,
    ];
}

// This endpoint accepts uploads only; reject all other HTTP methods.
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    mediaJsonError('Method not allowed.', 405);
}

// Authenticate the user, verify CSRF protection, and enforce the media-edit permission.
try {
    $auth = initializeAuth();
    $user = requireAuthenticatedUser($auth);
    requireCsrfProtection();

    $database = new Database();
    $db = $database->connect();

    mediaRequirePermission($db, $user, 'publications.edit');

    $publicationId = filter_var(
        $_POST['publication_id'] ?? null,
        FILTER_VALIDATE_INT,
        ['options' => ['min_range' => 1]]
    );

    if (!$publicationId) {
        mediaJsonError('Save the publication first, then upload its media.', 422);
    }

    $mediaType = (string) ($_POST['media_type'] ?? '');
    if (!in_array($mediaType, ['cover', 'document'], true)) {
        mediaJsonError('Select either a cover image or a PDF document.', 422);
    }

    if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
        mediaJsonError('Please choose a file to upload.', 422);
    }

    $publicationStmt = $db->prepare("
        SELECT id, created_by, cover_media_id, document_media_id
        FROM cms_publications
        WHERE id = :id
        LIMIT 1
    ");
    $publicationStmt->execute(['id' => $publicationId]);
    $publication = $publicationStmt->fetch();

    if (!$publication) {
        mediaJsonError('Publication not found. Save the publication before uploading media.', 404);
    }

    if (
        ($user['role'] ?? '') === 'Author' &&
        (int) $publication['created_by'] !== (int) $user['id']
    ) {
        mediaJsonError('Authors can upload media only to their own publications.', 403);
    }

    $validated = mediaValidateUpload($_FILES['file'], $mediaType);

    // Store uploaded files outside the public web directory using a random server-side name.
    $uploadRoot = dirname(__DIR__, 3) . DIRECTORY_SEPARATOR . 'uploads';
    $targetDirectory = $uploadRoot . DIRECTORY_SEPARATOR . 'publications';

    if (!is_dir($targetDirectory) && !mkdir($targetDirectory, 0750, true) && !is_dir($targetDirectory)) {
        mediaJsonError('The publication upload folder could not be created. Check server folder permissions.', 500);
    }

    $storedName = bin2hex(random_bytes(24)) . '.' . $validated['extension'];
    $absolutePath = $targetDirectory . DIRECTORY_SEPARATOR . $storedName;
    $relativePath = 'publications/' . $storedName;

    if (!move_uploaded_file($_FILES['file']['tmp_name'], $absolutePath)) {
        mediaJsonError('The server could not store the uploaded file.', 500);
    }

    $oldMediaId = $mediaType === 'cover'
        ? ($publication['cover_media_id'] ? (int) $publication['cover_media_id'] : null)
        : ($publication['document_media_id'] ? (int) $publication['document_media_id'] : null);

    // Save the media record and attach it to the publication atomically.
    // If the database operation fails, roll back and remove the newly stored file.
    try {
        $db->beginTransaction();

        $insert = $db->prepare("
            INSERT INTO cms_media
                (original_name, stored_name, file_path, mime_type, file_size, uploaded_by)
            VALUES
                (:original_name, :stored_name, :file_path, :mime_type, :file_size, :uploaded_by)
        ");
        $insert->execute([
            'original_name' => mediaSafeOriginalName((string) $_FILES['file']['name']),
            'stored_name' => $storedName,
            'file_path' => $relativePath,
            'mime_type' => $validated['mime_type'],
            'file_size' => $validated['size'],
            'uploaded_by' => (int) $user['id'],
        ]);

        $mediaId = (int) $db->lastInsertId();
        $column = $mediaType === 'cover' ? 'cover_media_id' : 'document_media_id';

        $update = $db->prepare("
            UPDATE cms_publications
            SET {$column} = :media_id
            WHERE id = :publication_id
        ");
        $update->execute([
            'media_id' => $mediaId,
            'publication_id' => $publicationId,
        ]);

        $db->commit();
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        if (is_file($absolutePath)) {
            @unlink($absolutePath);
        }
        throw $error;
    }

    jsonResponse([
        'success' => true,
        'message' => $mediaType === 'cover'
            ? 'Cover image uploaded successfully.'
            : 'PDF document uploaded successfully.',
        'media' => [
            'id' => $mediaId,
            'type' => $mediaType,
            'original_name' => mediaSafeOriginalName((string) $_FILES['file']['name']),
            'mime_type' => $validated['mime_type'],
            'file_size' => $validated['size'],
            'url' => '/api/publications/media-file.php?id=' . $mediaId,
        ],
        'previous_media_id' => $oldMediaId,
    ], 201);

} catch (PDOException $error) {
    error_log('FRPD publication media database error: ' . $error->getMessage());
    mediaJsonError('A database error occurred while saving the uploaded file.', 500);
} catch (Throwable $error) {
    error_log('FRPD publication media upload error: ' . $error->getMessage());
    mediaJsonError('An unexpected error occurred while uploading the file.', 500);
}
