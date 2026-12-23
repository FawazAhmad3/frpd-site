<?php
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

function certSettings(PDO $db): array
{
    $row = $db->query(
        "SELECT signatory_name, signatory_designation
         FROM cms_certificate_settings WHERE id=1"
    )->fetch(PDO::FETCH_ASSOC);

    return $row ?: [
        'signatory_name' => '',
        'signatory_designation' => ''
    ];
}

function certPublicUrl(string $token): string
{
    return FRPD_PUBLIC_APP_URL
        . '/verify-certificate/'
        . rawurlencode($token);
}

try {
    $db = (new Database())->connect();
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    // -------------------------------------------------
    // GET: Retrieve certificate details or certificate list
    // -------------------------------------------------

    if ($method === 'GET') {
        $id = (int)($_GET['id'] ?? 0);

        if ($id > 0) {
            $stmt = $db->prepare(
                "SELECT id, certificate_no, verification_token,
                    recipient_name, recipient_email, certificate_type,
                    programme_title, description, start_date,
                    completion_date, issue_date, signatory_name,
                    signatory_designation, template_id,
                    template_snapshot, status
                 FROM cms_certificates
                 WHERE id = ? LIMIT 1"
            );

            $stmt->execute([$id]);
            $certificate = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$certificate) {
                jsonResponse([
                    'success' => false,
                    'message' => 'Certificate not found.'
                ], 404);
            }

            $certificate['verification_url'] =
                certPublicUrl($certificate['verification_token']);

            jsonResponse([
                'success' => true,
                'certificate' => $certificate,
                'settings' => certSettings($db)
            ]);
        }

        $search = trim((string)($_GET['q'] ?? ''));

        $sql = "SELECT id, certificate_no, recipient_name,
                    certificate_type, programme_title,
                    issue_date, status, created_at
                FROM cms_certificates";

        $params = [];

        if ($search !== '') {
            $sql .= " WHERE certificate_no LIKE ?
                      OR recipient_name LIKE ?
                      OR programme_title LIKE ?";

            $like = '%' . $search . '%';
            $params = [$like, $like, $like];
        }

        $sql .= " ORDER BY id DESC LIMIT 250";

        $stmt = $db->prepare($sql);
        $stmt->execute($params);

        jsonResponse([
            'success' => true,
            'certificates' => $stmt->fetchAll(PDO::FETCH_ASSOC),
            'settings' => certSettings($db)
        ]);
    }

    // -------------------------------------------------
    // Allow only supported HTTP methods
    // -------------------------------------------------

    if (!in_array($method, ['POST', 'PUT', 'PATCH'], true)) {
        jsonResponse([
            'success' => false,
            'message' => 'Method not allowed.'
        ], 405);
    }

    requireCsrfProtection();
    $input = getJsonInput();

    // -------------------------------------------------
    // PUT: Update authorized signatory settings
    // -------------------------------------------------

    if ($method === 'PUT') {
        $name = trim((string)($input['signatory_name'] ?? ''));
        $designation = trim((string)($input['signatory_designation'] ?? ''));

        $stmt = $db->prepare(
            "INSERT INTO cms_certificate_settings
                (id, signatory_name, signatory_designation)
             VALUES (1, ?, ?)
             ON DUPLICATE KEY UPDATE
                signatory_name = VALUES(signatory_name),
                signatory_designation = VALUES(signatory_designation)"
        );

        $stmt->execute([
            $name !== '' ? $name : null,
            $designation !== '' ? $designation : null
        ]);

        jsonResponse([
            'success' => true,
            'message' => 'Authorized signatory settings saved.'
        ]);
    }

    // -------------------------------------------------
    // PATCH: Revoke or restore a certificate
    // -------------------------------------------------

    if ($method === 'PATCH') {
        $id = (int)($input['id'] ?? 0);
        $status = $input['status'] ?? '';

        if ($id < 1) {
            jsonResponse([
                'success' => false,
                'message' => 'A valid certificate ID is required.'
            ], 422);
        }

        if (!in_array($status, ['valid', 'revoked'], true)) {
            jsonResponse([
                'success' => false,
                'message' => 'Invalid certificate status. Allowed values are valid and revoked.'
            ], 422);
        }

        $stmt = $db->prepare(
            "UPDATE cms_certificates SET status = ? WHERE id = ?"
        );

        $stmt->execute([$status, $id]);

        if ($stmt->rowCount() === 0) {
            $check = $db->prepare(
                "SELECT id FROM cms_certificates WHERE id = ?"
            );

            $check->execute([$id]);

            if (!$check->fetchColumn()) {
                jsonResponse([
                    'success' => false,
                    'message' => 'Certificate not found.'
                ], 404);
            }
        }

        jsonResponse([
            'success' => true,
            'message' => $status === 'revoked'
                ? 'Certificate revoked.'
                : 'Certificate restored as valid.'
        ]);
    }

    // -------------------------------------------------
    // POST: Issue a new certificate
    // -------------------------------------------------

    $recipient = trim((string)($input['recipient_name'] ?? ''));
    $title = trim((string)($input['programme_title'] ?? ''));
    $type = trim((string)($input['certificate_type'] ?? ''));

    if ($recipient === '' || $title === '' || $type === '') {
        jsonResponse([
            'success' => false,
            'message' => 'Recipient name, certificate type and programme title are required.'
        ], 422);
    }

    if (
        mb_strlen($recipient) > 190 ||
        mb_strlen($title) > 255 ||
        mb_strlen($type) > 80
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'One or more fields exceed the allowed length.'
        ], 422);
    }

    // -------------------------------------------------
    // Validate dates, including actual calendar dates
    // -------------------------------------------------

    $dates = [];

    foreach (['start_date', 'completion_date', 'issue_date'] as $key) {
        $value = trim((string)($input[$key] ?? ''));

        if ($key === 'issue_date' && $value === '') {
            $value = date('Y-m-d');
        }

        if ($value !== '') {
            if (
                !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $matches) ||
                !checkdate(
                    (int)$matches[2],
                    (int)$matches[3],
                    (int)$matches[1]
                )
            ) {
                jsonResponse([
                    'success' => false,
                    'message' => "Invalid {$key}; provide a valid calendar date in YYYY-MM-DD format."
                ], 422);
            }
        }

        $dates[$key] = $value !== '' ? $value : null;
    }

    // -------------------------------------------------
    // Capture signatory and active template settings
    // -------------------------------------------------

    $settings = certSettings($db);

    $activeTemplate = $db->query(
        "SELECT id, template_name, certificate_title, subtitle,
            introduction, body_text, primary_color, accent_color,
            border_style, logo_path, background_path
         FROM cms_certificate_templates
         WHERE is_active = 1
           AND COALESCE(is_archived, 0) = 0
         ORDER BY id DESC LIMIT 1"
    )->fetch(PDO::FETCH_ASSOC);

    $templateId = $activeTemplate
        ? (int)$activeTemplate['id']
        : null;

    $templateSnapshot = $activeTemplate
        ? json_encode(
            $activeTemplate,
            JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE
        )
        : null;

    // -------------------------------------------------
    // Generate certificate number and verification token
    // -------------------------------------------------

    $token = bin2hex(random_bytes(24));

    $number = 'FRPD-CERT-' . date('Y') . '-' .
        strtoupper(bin2hex(random_bytes(4)));

    $email = trim((string)($input['recipient_email'] ?? ''));
    $description = trim((string)($input['description'] ?? ''));

    $createdBy = (int)($user['id'] ?? 0);

    // -------------------------------------------------
    // Insert certificate
    // -------------------------------------------------

    $stmt = $db->prepare(
        "INSERT INTO cms_certificates
            (certificate_number, certificate_no, verification_token,
             holder_name, recipient_name, recipient_email,
             programme_name, programme_title, certificate_type,
             description, issue_date, start_date, completion_date,
             expiry_date, certificate_media_id, signatory_name,
             signatory_designation, template_id, template_snapshot,
             status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, 'valid', ?)"
    );

    $stmt->execute([
        $number,
        $number,
        $token,
        $recipient,
        $recipient,
        $email !== '' ? $email : null,
        $title,
        $title,
        $type,
        $description !== '' ? $description : null,
        $dates['issue_date'],
        $dates['start_date'],
        $dates['completion_date'],
        $settings['signatory_name'] ?: null,
        $settings['signatory_designation'] ?: null,
        $templateId,
        $templateSnapshot,
        $createdBy
    ]);

    jsonResponse([
        'success' => true,
        'message' => 'Certificate issued successfully.',
        'id' => (int)$db->lastInsertId(),
        'certificate_no' => $number,
        'verification_url' => certPublicUrl($token)
    ], 201);

} catch (Throwable $error) {
    error_log('FRPD certificates API: ' . $error->getMessage());

    jsonResponse([
        'success' => false,
        'message' => 'Certificate operation failed. Check the PHP error log for details.'
    ], 500);
}
