<?php
/**
 * FRPD Certificate Template API
 *
 * Super Administrator-only management of reusable certificate designs.
 * Issued certificates retain their own JSON design snapshots.
 * Template duplication and archiving never modify issued certificate records.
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

try {
    $db = (new Database())->connect();
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    // -------------------------------------------------
    // GET: Retrieve all templates
    // -------------------------------------------------
    if ($method === 'GET') {
        // Archived templates remain available for restoration.
        $rows = $db->query(
            "SELECT *
             FROM cms_certificate_templates
             ORDER BY is_archived ASC, is_active DESC, id DESC"
        )->fetchAll(PDO::FETCH_ASSOC);

        jsonResponse([
            'success' => true,
            'templates' => $rows
        ]);
    }

    // -------------------------------------------------
    // Validate HTTP method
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
    // PATCH: Template actions
    // -------------------------------------------------
    if ($method === 'PATCH') {
        $id = (int)($input['id'] ?? 0);
        $action = trim((string)($input['action'] ?? ''));

        if ($id < 1) {
            jsonResponse([
                'success' => false,
                'message' => 'A valid template ID is required.'
            ], 422);
        }

        $check = $db->prepare(
            "SELECT *
             FROM cms_certificate_templates
             WHERE id = ?
             LIMIT 1"
        );

        $check->execute([$id]);
        $source = $check->fetch(PDO::FETCH_ASSOC);

        if (!$source) {
            jsonResponse([
                'success' => false,
                'message' => 'Template not found.'
            ], 404);
        }

        // ---------------------------------------------
        // ACTIVATE TEMPLATE
        // ---------------------------------------------
        if ($action === 'activate') {
            if ((int)($source['is_archived'] ?? 0) === 1) {
                jsonResponse([
                    'success' => false,
                    'message' => 'Restore this template before activating it.'
                ], 422);
            }

            try {
                $db->beginTransaction();

                // Deactivate all existing templates.
                $db->exec(
                    "UPDATE cms_certificate_templates
                     SET is_active = 0"
                );

                // Activate only the selected non-archived template.
                $stmt = $db->prepare(
                    "UPDATE cms_certificate_templates
                     SET is_active = 1
                     WHERE id = ?
                       AND COALESCE(is_archived, 0) = 0"
                );

                $stmt->execute([$id]);

                if ($stmt->rowCount() !== 1) {
                    throw new RuntimeException(
                        'Unable to activate the selected certificate template.'
                    );
                }

                $db->commit();

                jsonResponse([
                    'success' => true,
                    'message' => 'Template activated. New certificates will use this design.'
                ]);

            } catch (Throwable $error) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }

                throw $error;
            }
        }

        // ---------------------------------------------
        // DUPLICATE TEMPLATE
        // ---------------------------------------------
        if ($action === 'duplicate') {
            if ((int)($source['is_archived'] ?? 0) === 1) {
                jsonResponse([
                    'success' => false,
                    'message' => 'Restore the archived template before duplicating it.'
                ], 422);
            }

            $newName = trim((string)($input['template_name'] ?? ''));

            if ($newName === '' || mb_strlen($newName) > 120) {
                jsonResponse([
                    'success' => false,
                    'message' => 'Enter a template name of up to 120 characters.'
                ], 422);
            }

            $stmt = $db->prepare(
                "INSERT INTO cms_certificate_templates
                    (template_name, certificate_title, subtitle,
                     introduction, body_text, primary_color,
                     accent_color, border_style, logo_path,
                     background_path, is_active, is_archived)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)"
            );

            $stmt->execute([
                $newName,
                $source['certificate_title'],
                $source['subtitle'],
                $source['introduction'],
                $source['body_text'],
                $source['primary_color'],
                $source['accent_color'],
                $source['border_style'],
                $source['logo_path'],
                $source['background_path'] ?? ''
            ]);

            jsonResponse([
                'success' => true,
                'message' => 'Template duplicated as a new inactive design.',
                'id' => (int)$db->lastInsertId()
            ], 201);
        }

        // ---------------------------------------------
        // ARCHIVE TEMPLATE
        // ---------------------------------------------
        if ($action === 'archive') {
            if ((int)($source['is_active'] ?? 0) === 1) {
                jsonResponse([
                    'success' => false,
                    'message' => 'The active template cannot be archived. Activate another template first.'
                ], 422);
            }

            $stmt = $db->prepare(
                "UPDATE cms_certificate_templates
                 SET is_archived = 1
                 WHERE id = ?
                   AND COALESCE(is_active, 0) = 0"
            );

            $stmt->execute([$id]);

            jsonResponse([
                'success' => true,
                'message' => 'Template archived. It has not been deleted and can be restored.'
            ]);
        }

        // ---------------------------------------------
        // RESTORE TEMPLATE
        // ---------------------------------------------
        if ($action === 'restore') {
            $stmt = $db->prepare(
                "UPDATE cms_certificate_templates
                 SET is_archived = 0
                 WHERE id = ?"
            );

            $stmt->execute([$id]);

            jsonResponse([
                'success' => true,
                'message' => 'Template restored. It is inactive until activated.'
            ]);
        }

        jsonResponse([
            'success' => false,
            'message' => 'Unsupported template action.'
        ], 422);
    }

    // -------------------------------------------------
    // POST / PUT: Create or update template
    // -------------------------------------------------
    $id = (int)($input['id'] ?? 0);

    $name = trim((string)($input['template_name'] ?? ''));
    $title = trim((string)($input['certificate_title'] ?? 'CERTIFICATE'));
    $subtitle = trim((string)($input['subtitle'] ?? 'CERTIFICATE OF COMPLETION'));
    $intro = trim((string)($input['introduction'] ?? 'This is proudly presented to'));
    $body = trim((string)($input['body_text'] ?? 'For successfully completing / participating in'));

    $primary = (string)($input['primary_color'] ?? '#1e3a8a');
    $accent = (string)($input['accent_color'] ?? '#bfdbfe');
    $border = (string)($input['border_style'] ?? 'double');

    $logo = trim((string)($input['logo_path'] ?? '/assets/icons/logo.png'));
    $background = trim((string)($input['background_path'] ?? ''));

    // ---------------------------------------------
    // Validate template fields
    // ---------------------------------------------
    if (
        $name === '' ||
        mb_strlen($name) > 120 ||
        !preg_match('/^#[0-9a-fA-F]{6}$/', $primary) ||
        !preg_match('/^#[0-9a-fA-F]{6}$/', $accent) ||
        !in_array($border, ['double', 'solid'], true)
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'Enter a template name, valid hex colours, and a supported border style.'
        ], 422);
    }

    if (
        mb_strlen($name) > 120 ||
        mb_strlen($title) > 120 ||
        mb_strlen($subtitle) > 180 ||
        mb_strlen($intro) > 255 ||
        mb_strlen($body) > 500 ||
        mb_strlen($logo) > 500 ||
        mb_strlen($background) > 500
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'One or more template fields exceed the allowed length.'
        ], 422);
    }

    // ---------------------------------------------
    // CREATE NEW TEMPLATE
    // ---------------------------------------------
    if ($method === 'POST') {
        $stmt = $db->prepare(
            "INSERT INTO cms_certificate_templates
                (template_name, certificate_title, subtitle,
                 introduction, body_text, primary_color,
                 accent_color, border_style, logo_path,
                 background_path, is_active, is_archived)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)"
        );

        $stmt->execute([
            $name,
            $title,
            $subtitle,
            $intro,
            $body,
            $primary,
            $accent,
            $border,
            $logo,
            $background
        ]);

        jsonResponse([
            'success' => true,
            'message' => 'New certificate template created.',
            'id' => (int)$db->lastInsertId()
        ], 201);
    }

    // ---------------------------------------------
    // UPDATE EXISTING TEMPLATE
    // ---------------------------------------------
    if ($method === 'PUT') {
        if ($id < 1) {
            jsonResponse([
                'success' => false,
                'message' => 'A valid template ID is required.'
            ], 422);
        }

        $check = $db->prepare(
            "SELECT id, is_archived
             FROM cms_certificate_templates
             WHERE id = ?
             LIMIT 1"
        );

        $check->execute([$id]);
        $existing = $check->fetch(PDO::FETCH_ASSOC);

        if (!$existing) {
            jsonResponse([
                'success' => false,
                'message' => 'Template not found.'
            ], 404);
        }

        if ((int)($existing['is_archived'] ?? 0) === 1) {
            jsonResponse([
                'success' => false,
                'message' => 'Restore the archived template before editing it.'
            ], 422);
        }

        $stmt = $db->prepare(
            "UPDATE cms_certificate_templates
             SET template_name = ?,
                 certificate_title = ?,
                 subtitle = ?,
                 introduction = ?,
                 body_text = ?,
                 primary_color = ?,
                 accent_color = ?,
                 border_style = ?,
                 logo_path = ?,
                 background_path = ?
             WHERE id = ?
               AND COALESCE(is_archived, 0) = 0"
        );

        $stmt->execute([
            $name,
            $title,
            $subtitle,
            $intro,
            $body,
            $primary,
            $accent,
            $border,
            $logo,
            $background,
            $id
        ]);

        jsonResponse([
            'success' => true,
            'message' => 'Certificate template updated.',
            'id' => $id
        ]);
    }

} catch (Throwable $error) {
    if (isset($db) && $db->inTransaction()) {
        $db->rollBack();
    }

    error_log('FRPD certificate templates API: ' . $error->getMessage());

    jsonResponse([
        'success' => false,
        'message' => 'Unable to process certificate template operation. Check the PHP error log.'
    ], 500);
}