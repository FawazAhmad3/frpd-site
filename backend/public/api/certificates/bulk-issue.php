<?php
/**
 * FRPD Certificate Management - transactional bulk issuance.
 * Every recipient is issued against the same active template snapshot.
 * The transaction ensures that a failed batch does not leave partial records.
 */

require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';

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


// --------------------------------------------------
// Generate public certificate verification URL
// --------------------------------------------------

function bulkCertificatePublicUrl(string $token): string
{
    return FRPD_PUBLIC_APP_URL
        . '/verify-certificate/'
        . rawurlencode($token);
}


// --------------------------------------------------
// Validate calendar dates
// --------------------------------------------------

function bulkValidDate(?string $value, bool $required = false): ?string
{
    $value = trim((string)$value);

    if ($value === '') {
        if ($required) {
            throw new InvalidArgumentException(
                'Issue date is required.'
            );
        }

        return null;
    }

    if (
        !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $m) ||
        !checkdate((int)$m[2], (int)$m[3], (int)$m[1])
    ) {
        throw new InvalidArgumentException(
            'Dates must be valid calendar dates in YYYY-MM-DD format.'
        );
    }

    return $value;
}


$db = null;

try {
    $db = (new Database())->connect();
    $input = getJsonInput();

    // --------------------------------------------------
    // Validate programme and certificate information
    // --------------------------------------------------

    $title = trim((string)($input['programme_title'] ?? ''));
    $type = trim((string)($input['certificate_type'] ?? ''));
    $description = trim((string)($input['description'] ?? ''));

    if ($title === '' || $type === '') {
        jsonResponse([
            'success' => false,
            'message' => 'Certificate type and programme title are required.'
        ], 422);
    }

    if (
        mb_strlen($title) > 255 ||
        mb_strlen($type) > 80 ||
        mb_strlen($description) > 2000
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'Programme title, certificate type or description exceeds the allowed length.'
        ], 422);
    }

    // --------------------------------------------------
    // Validate dates
    // --------------------------------------------------

    $startDate = bulkValidDate(
        $input['start_date'] ?? null
    );

    $completionDate = bulkValidDate(
        $input['completion_date'] ?? null
    );

    $issueDate = bulkValidDate(
        $input['issue_date'] ?? date('Y-m-d'),
        true
    );

    // --------------------------------------------------
    // Validate recipient list
    // --------------------------------------------------

    $recipients = $input['recipients'] ?? null;

    if (
        !is_array($recipients) ||
        count($recipients) < 1 ||
        count($recipients) > 500
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'Provide between 1 and 500 valid recipients.'
        ], 422);
    }

    // Revalidate recipient rows on the server;
    // browser-side CSV checks are not trusted.

    $cleanRecipients = [];
    $seenNames = [];
    $seenEmails = [];

    foreach ($recipients as $index => $recipient) {
        if (!is_array($recipient)) {
            throw new InvalidArgumentException(
                'Invalid recipient row in the batch.'
            );
        }

        $name = trim((string)($recipient['recipient_name'] ?? ''));
        $email = trim((string)($recipient['recipient_email'] ?? ''));

        if ($name === '' || mb_strlen($name) > 190) {
            throw new InvalidArgumentException(
                'Recipient row ' . ($index + 1) .
                ' has a missing or overlong name.'
            );
        }

        if (
            $email !== '' &&
            (
                mb_strlen($email) > 190 ||
                !filter_var($email, FILTER_VALIDATE_EMAIL)
            )
        ) {
            throw new InvalidArgumentException(
                'Recipient row ' . ($index + 1) .
                ' has an invalid email address.'
            );
        }

        $nameKey = mb_strtolower(
            preg_replace('/\s+/', ' ', $name)
        );

        $emailKey = mb_strtolower($email);

        if (
            isset($seenNames[$nameKey]) ||
            ($emailKey !== '' && isset($seenEmails[$emailKey]))
        ) {
            throw new InvalidArgumentException(
                'Duplicate recipient detected at row ' .
                ($index + 1) .
                '. Please correct the CSV and import it again.'
            );
        }

        $seenNames[$nameKey] = true;

        if ($emailKey !== '') {
            $seenEmails[$emailKey] = true;
        }

        $cleanRecipients[] = [
            'name' => $name,
            'email' => $email !== '' ? $email : null
        ];
    }


    // --------------------------------------------------
    // Start database transaction
    // --------------------------------------------------

    $db->beginTransaction();


    // --------------------------------------------------
    // Retrieve authorized signatory settings
    // --------------------------------------------------

    $settingsStmt = $db->query(
        "SELECT signatory_name, signatory_designation
         FROM cms_certificate_settings
         WHERE id=1"
    );

    $settings = $settingsStmt->fetch(PDO::FETCH_ASSOC) ?: [
        'signatory_name' => '',
        'signatory_designation' => ''
    ];


    // --------------------------------------------------
    // Lock active template and capture snapshot
    // --------------------------------------------------

    $templateStmt = $db->query(
        "SELECT id, template_name, certificate_title, subtitle,
            introduction, body_text, primary_color, accent_color,
            border_style, logo_path, background_path
         FROM cms_certificate_templates
         WHERE is_active=1
           AND COALESCE(is_archived,0)=0
         ORDER BY id DESC
         LIMIT 1
         FOR UPDATE"
    );

    $activeTemplate = $templateStmt->fetch(PDO::FETCH_ASSOC);

    $templateId = $activeTemplate
        ? (int)$activeTemplate['id']
        : null;

    $templateSnapshot = $activeTemplate
        ? json_encode(
            $activeTemplate,
            JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE
        )
        : null;


    // --------------------------------------------------
    // Prepare certificate insertion
    // --------------------------------------------------

    $insert = $db->prepare(
        "INSERT INTO cms_certificates
            (
                certificate_number,
                certificate_no,
                verification_token,
                holder_name,
                recipient_name,
                recipient_email,
                programme_name,
                programme_title,
                certificate_type,
                description,
                issue_date,
                start_date,
                completion_date,
                expiry_date,
                certificate_media_id,
                signatory_name,
                signatory_designation,
                template_id,
                template_snapshot,
                status,
                created_by
            )
         VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
            NULL, NULL, ?, ?, ?, ?, 'valid', ?
         )"
    );


    // --------------------------------------------------
    // Issue certificates for all validated recipients
    // --------------------------------------------------

    $createdBy = (int)($user['id'] ?? 0);

    $issued = [];

    foreach ($cleanRecipients as $recipient) {

        $number = 'FRPD-CERT-' . date('Y') . '-' .
            strtoupper(bin2hex(random_bytes(6)));

        // Bulk issuance uses 64-character verification tokens.
        $token = bin2hex(random_bytes(32));

        $insert->execute([
            $number,
            $number,
            $token,
            $recipient['name'],
            $recipient['name'],
            $recipient['email'],
            $title,
            $title,
            $type,
            $description !== '' ? $description : null,
            $issueDate,
            $startDate,
            $completionDate,
            $settings['signatory_name'] ?: null,
            $settings['signatory_designation'] ?: null,
            $templateId,
            $templateSnapshot,
            $createdBy
        ]);

        $issued[] = [
            'id' => (int)$db->lastInsertId(),
            'certificate_no' => $number,
            'recipient_name' => $recipient['name'],
            'verification_url' => bulkCertificatePublicUrl($token)
        ];
    }


    // --------------------------------------------------
    // Commit complete batch
    // --------------------------------------------------

    $db->commit();

    jsonResponse([
        'success' => true,
        'message' => count($issued) .
            ' certificates issued successfully.',
        'issued_count' => count($issued),
        'certificates' => $issued
    ], 201);

} catch (InvalidArgumentException $error) {

    if ($db instanceof PDO && $db->inTransaction()) {
        $db->rollBack();
    }

    jsonResponse([
        'success' => false,
        'message' => $error->getMessage()
    ], 422);

} catch (Throwable $error) {

    if ($db instanceof PDO && $db->inTransaction()) {
        $db->rollBack();
    }

    error_log(
        'FRPD bulk certificate issuance: ' . $error->getMessage()
    );

    jsonResponse([
        'success' => false,
        'message' => 'Bulk issuance failed. No certificates from this batch were committed. Check the PHP error log for details.'
    ], 500);
}