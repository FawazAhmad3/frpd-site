<?php

require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';

$auth = initializeAuth();
$user = requireAuthenticatedUser($auth);
$db = (new Database())->connect();

$q = $db->prepare("
    SELECT 1
    FROM cms_role_permissions rp
    JOIN cms_permissions p ON p.id = rp.permission_id
    WHERE rp.role_id = :rid
      AND p.permission_key = 'careers.applications'
    LIMIT 1
");

$q->execute(['rid' => (int) $user['role_id']]);

if (!$q->fetchColumn()) {
    jsonResponse([
        'success' => false,
        'message' => 'You do not have permission.'
    ], 403);
}

$id = (int) ($_GET['id'] ?? 0);

$s = $db->prepare("
    SELECT cv_stored_name, cv_original_name, cv_mime_type
    FROM cms_career_applications
    WHERE id = :id
");

$s->execute(['id' => $id]);
$r = $s->fetch();

if (!$r) {
    jsonResponse([
        'success' => false,
        'message' => 'Document not found.'
    ], 404);
}

$path = dirname(__DIR__, 3) . '/storage/career-applications/' . $r['cv_stored_name'];

if (!is_file($path)) {
    jsonResponse([
        'success' => false,
        'message' => 'Stored document is unavailable.'
    ], 404);
}

header('Content-Type: ' . $r['cv_mime_type']);
header('Content-Length: ' . filesize($path));
header('Content-Disposition: attachment; filename="' . rawurlencode($r['cv_original_name']) . '"');
header('Cache-Control: private, no-store, no-cache, must-revalidate');
header('X-Content-Type-Options: nosniff');

readfile($path);
exit;