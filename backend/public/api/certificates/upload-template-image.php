<?php
/**
 * FRPD Certificate Template Artwork Upload
 *
 * Super Administrator-only image upload.
 * Accepts JPEG, PNG and WEBP images.
 * Validates and re-encodes images using GD before storage.
 */

require_once __DIR__ . '/../../../auth/api-helper.php';

$auth = initializeAuth();
$user = requireAuthenticatedUser($auth);

if (($user['role'] ?? '') !== 'Super Administrator') {
    jsonResponse([
        'success' => false,
        'message' => 'Super Administrator access is required.'
    ], 403);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    jsonResponse([
        'success' => false,
        'message' => 'Method not allowed.'
    ], 405);
}

requireCsrfProtection();

try {
    // ---------------------------------------------
    // Validate uploaded file
    // ---------------------------------------------
    if (
        !isset($_FILES['image']) ||
        !is_array($_FILES['image']) ||
        !isset($_FILES['image']['tmp_name']) ||
        !is_uploaded_file($_FILES['image']['tmp_name'])
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'Choose an image to upload.'
        ], 422);
    }

    $file = $_FILES['image'];

    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        jsonResponse([
            'success' => false,
            'message' => 'Image upload failed.'
        ], 400);
    }

    if (
        !isset($file['size']) ||
        (int)$file['size'] < 1 ||
        (int)$file['size'] > 5 * 1024 * 1024
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'Image must be greater than 0 bytes and 5 MB or smaller.'
        ], 413);
    }

    // ---------------------------------------------
    // Validate image MIME type
    // ---------------------------------------------
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($file['tmp_name']);

    $extensions = [
        'image/jpeg' => 'jpg',
        'image/png'  => 'png',
        'image/webp' => 'webp'
    ];

    if (!isset($extensions[$mime])) {
        jsonResponse([
            'success' => false,
            'message' => 'Only JPG, PNG and WEBP images are allowed.'
        ], 415);
    }

    // ---------------------------------------------
    // Validate image dimensions and actual format
    // ---------------------------------------------
    $imageInfo = @getimagesize($file['tmp_name']);

    if (
        $imageInfo === false ||
        !isset($imageInfo[0], $imageInfo[1], $imageInfo[2]) ||
        $imageInfo[0] < 1 ||
        $imageInfo[1] < 1 ||
        $imageInfo[0] > 6000 ||
        $imageInfo[1] > 6000
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'Image dimensions are invalid or exceed 6000 x 6000 pixels.'
        ], 422);
    }

    $expectedTypes = [
        'image/jpeg' => IMAGETYPE_JPEG,
        'image/png'  => IMAGETYPE_PNG,
        'image/webp' => IMAGETYPE_WEBP
    ];

    if ($imageInfo[2] !== $expectedTypes[$mime]) {
        jsonResponse([
            'success' => false,
            'message' => 'Image content does not match its detected file type.'
        ], 415);
    }

    // ---------------------------------------------
    // Confirm GD support for the selected format
    // ---------------------------------------------
    if (!extension_loaded('gd')) {
        throw new RuntimeException('GD image processing extension is unavailable.');
    }

    $kind = (($_POST['kind'] ?? '') === 'background')
        ? 'background'
        : 'logo';

    // ---------------------------------------------
    // Decode uploaded image
    // ---------------------------------------------
    $image = false;

    switch ($mime) {
        case 'image/jpeg':
            if (!function_exists('imagecreatefromjpeg')) {
                throw new RuntimeException('JPEG processing is unavailable.');
            }
            $image = @imagecreatefromjpeg($file['tmp_name']);
            break;

        case 'image/png':
            if (!function_exists('imagecreatefrompng')) {
                throw new RuntimeException('PNG processing is unavailable.');
            }
            $image = @imagecreatefrompng($file['tmp_name']);
            break;

        case 'image/webp':
            if (!function_exists('imagecreatefromwebp')) {
                throw new RuntimeException('WEBP processing is unavailable.');
            }
            $image = @imagecreatefromwebp($file['tmp_name']);
            break;
    }

    if ($image === false) {
        jsonResponse([
            'success' => false,
            'message' => 'The uploaded image could not be decoded.'
        ], 422);
    }

    // ---------------------------------------------
    // Prepare protected upload directory
    // ---------------------------------------------
    if (FRPD_APP_ENV === 'production') {
        $directory = '/home/frpdpk13/public_html/uploads/certificates/templates';
    } else {
        $directory = dirname(__DIR__, 2) . '/uploads/certificates/templates';
    }

    if (
        !is_dir($directory) &&
        !mkdir($directory, 0755, true) &&
        !is_dir($directory)
    ) {
        imagedestroy($image);
        throw new RuntimeException('Unable to create certificate upload directory.');
    }

    if (!is_writable($directory)) {
        imagedestroy($image);
        throw new RuntimeException('Certificate upload directory is not writable.');
    }

    // ---------------------------------------------
    // Generate safe random filename
    // ---------------------------------------------
    $filename = $kind . '-' . bin2hex(random_bytes(16)) .
        '.' . $extensions[$mime];

    $destination = $directory . '/' . $filename;

    // ---------------------------------------------
    // Re-encode image before saving
    // ---------------------------------------------
    $saved = false;

    switch ($mime) {
        case 'image/jpeg':
            $saved = imagejpeg($image, $destination, 90);
            break;

        case 'image/png':
            imagealphablending($image, false);
            imagesavealpha($image, true);
            $saved = imagepng($image, $destination, 6);
            break;

        case 'image/webp':
            $saved = imagewebp($image, $destination, 90);
            break;
    }

    imagedestroy($image);

    if (!$saved || !is_file($destination)) {
        if (is_file($destination)) {
            @unlink($destination);
        }

        throw new RuntimeException('Unable to save the processed certificate image.');
    }

    // ---------------------------------------------
    // Return relative public path
    // ---------------------------------------------
    jsonResponse([
        'success' => true,
        'message' => 'Certificate artwork uploaded and processed successfully.',
        'path' => '/uploads/certificates/templates/' . $filename
    ]);

} catch (Throwable $error) {
    error_log('FRPD certificate artwork upload: ' . $error->getMessage());

    jsonResponse([
        'success' => false,
        'message' => 'Unable to upload certificate artwork. Check the PHP error log.'
    ], 500);
}