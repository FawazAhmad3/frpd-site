<?php
require_once __DIR__ . '/../../../app/config/app.php';
require_once __DIR__ . '/../../../app/config/database.php';

try {
    $db = (new Database())->connect();

    // QR-code verification continues to use the existing unguessable token.
    $token = trim((string)($_GET['token'] ?? ''));
    if ($token !== '') {
        if (!preg_match('/^[a-f0-9]{48}(?:[a-f0-9]{16})?$/', $token)) {
            jsonResponse(['success' => false, 'message' => 'Invalid verification code.'], 400);
        }

        $stmt = $db->prepare("SELECT certificate_no, recipient_name, certificate_type, programme_title,
            issue_date, start_date, completion_date, signatory_name, signatory_designation, status
            FROM cms_certificates WHERE verification_token = ? LIMIT 1");
        $stmt->execute([$token]);
        $certificate = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$certificate) {
            jsonResponse(['success' => true, 'found' => false, 'message' => 'No certificate record was found for this verification code.']);
        }

        jsonResponse(['success' => true, 'found' => true, 'certificate' => $certificate]);
    }

    // Public certificate-number lookup uses exact matching only; no listing or search endpoint.
    $certificateNo = trim((string)($_GET['certificate_no'] ?? ''));
    if ($certificateNo === '' || strlen($certificateNo) > 80 ||
        !preg_match('/^[A-Za-z0-9][A-Za-z0-9._\/-]{3,79}$/', $certificateNo)) {
        jsonResponse(['success' => false, 'message' => 'Please provide a valid certificate number.'], 400);
    }

    $stmt = $db->prepare("SELECT certificate_no, recipient_name, certificate_type, programme_title,
        issue_date, status
        FROM cms_certificates WHERE certificate_no = ? LIMIT 1");
    $stmt->execute([$certificateNo]);
    $certificate = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$certificate) {
        jsonResponse(['success' => true, 'found' => false, 'certificate' => null]);
    }

    jsonResponse(['success' => true, 'found' => true, 'certificate' => $certificate]);
} catch (Throwable $error) {
    error_log('FRPD certificate verification: ' . $error->getMessage());
    jsonResponse(['success' => false, 'message' => 'Verification service is temporarily unavailable.'], 500);
}
