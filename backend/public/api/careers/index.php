<?php

require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';

$auth = initializeAuth();
$user = requireAuthenticatedUser($auth);
$db = (new Database())->connect();

const CAREER_LANGS = ['en', 'ar', 'fr', 'de', 'zh'];

/**
 * Check whether the authenticated user has a specific permission.
 */
function careerPerm(PDO $db, array $user, string $key): void
{
    $q = $db->prepare("
        SELECT 1
        FROM cms_role_permissions rp
        JOIN cms_permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = :rid
          AND p.permission_key = :key
        LIMIT 1
    ");

    $q->execute([
        'rid' => (int)$user['role_id'],
        'key' => $key
    ]);

    if (!$q->fetchColumn()) {
        jsonResponse([
            'success' => false,
            'message' => 'You do not have permission for this action.'
        ], 403);
    }
}

/**
 * Check whether a user can manage a specific career opportunity.
 *
 * Super Administrator, Administrator and Editor can manage
 * opportunities, provided they also have the required permission.
 *
 * Other roles can manage only opportunities they created.
 */
function careerCanManage(PDO $db, array $user, int $careerId): bool
{
    $roleId = (int)($user['role_id'] ?? 0);

    $q = $db->prepare("
        SELECT name
        FROM cms_roles
        WHERE id = :role_id
        LIMIT 1
    ");

    $q->execute([
        'role_id' => $roleId
    ]);

    $roleName = (string)$q->fetchColumn();

    if (in_array($roleName, [
        'Super Administrator',
        'Administrator',
        'Editor'
    ], true)) {
        return true;
    }

    $q = $db->prepare("
        SELECT 1
        FROM cms_careers
        WHERE id = :career_id
          AND created_by = :user_id
        LIMIT 1
    ");

    $q->execute([
        'career_id' => $careerId,
        'user_id' => (int)$user['id']
    ]);

    return (bool)$q->fetchColumn();
}

/**
 * Generate a URL-friendly career slug.
 */
function careerSlug(string $v, string $title): string
{
    $v = mb_strtolower(trim($v !== '' ? $v : $title), 'UTF-8');

    $v = trim(
        (string)preg_replace('/[^\p{L}\p{N}]+/u', '-', $v),
        '-'
    );

    if ($v === '') {
        jsonResponse([
            'success' => false,
            'message' => 'A valid slug is required.'
        ], 422);
    }

    return mb_substr($v, 0, 190);
}

/**
 * Validate and prepare multilingual career translations.
 */
function careerTranslations($v): array
{
    if (!is_array($v)) {
        jsonResponse([
            'success' => false,
            'message' => 'Translations are required.'
        ], 422);
    }

    $out = [];

    foreach ($v as $lang => $r) {
        if (!in_array($lang, CAREER_LANGS, true) || !is_array($r)) {
            continue;
        }

        $title = trim((string)($r['title'] ?? ''));

        if ($title !== '') {
            $out[$lang] = [
                'title' => mb_substr($title, 0, 255),
                'description' => (string)($r['description'] ?? '')
            ];
        }
    }

    if (!$out) {
        jsonResponse([
            'success' => false,
            'message' => 'Enter at least an English title.'
        ], 422);
    }

    return $out;
}

/**
 * Retrieve a career opportunity and its translations.
 */
function careerGet(PDO $db, int $id): ?array
{
    $q = $db->prepare("
        SELECT *
        FROM cms_careers
        WHERE id = :id
    ");

    $q->execute(['id' => $id]);

    $r = $q->fetch();

    if (!$r) {
        return null;
    }

    $t = $db->prepare("
        SELECT language_code, title, description
        FROM cms_career_translations
        WHERE career_id = :id
    ");

    $t->execute(['id' => $id]);

    $r['translations'] = [];

    foreach ($t->fetchAll() as $x) {
        $r['translations'][$x['language_code']] = [
            'title' => $x['title'],
            'description' => $x['description']
        ];
    }

    return $r;
}

$method = $_SERVER['REQUEST_METHOD'];

try {

    /*
     * GET: Retrieve opportunities or applications.
     */
    if ($method === 'GET') {

        $action = (string)($_GET['action'] ?? 'opportunities');

        /*
         * Retrieve career applications.
         */
        if ($action === 'applications') {

            careerPerm($db, $user, 'careers.applications');

            $where = [];
            $p = [];

            if (!empty($_GET['status'])) {
                $where[] = 'a.status = :status';
                $p['status'] = $_GET['status'];
            }

            if (!empty($_GET['q'])) {
                $where[] = '(
                    a.applicant_name LIKE :q1
                    OR a.email LIKE :q2
                    OR a.reference_number LIKE :q3
                )';

                $v = '%' . trim((string)$_GET['q']) . '%';

                $p += [
                    'q1' => $v,
                    'q2' => $v,
                    'q3' => $v
                ];
            }

            $sql = "
                SELECT
                    a.id,
                    a.career_id,
                    a.reference_number,
                    a.applicant_name,
                    a.email,
                    a.phone,
                    a.education,
                    a.experience,
                    a.status,
                    a.admin_notes,
                    a.cv_original_name,
                    a.created_at,
                    t.title AS opportunity_title
                FROM cms_career_applications a
                LEFT JOIN cms_careers c ON c.id = a.career_id
                LEFT JOIN cms_career_translations t
                    ON t.career_id = c.id
                    AND t.language_code = 'en'
                " . ($where ? 'WHERE ' . implode(' AND ', $where) : '') . "
                ORDER BY a.created_at DESC
                LIMIT 300
            ";

            $s = $db->prepare($sql);
            $s->execute($p);

            jsonResponse([
                'success' => true,
                'applications' => $s->fetchAll()
            ]);
        }

        /*
         * Retrieve career opportunities.
         */
        careerPerm($db, $user, 'careers.view');

        if (isset($_GET['id'])) {

            $r = careerGet($db, (int)$_GET['id']);

            if (!$r) {
                jsonResponse([
                    'success' => false,
                    'message' => 'Opportunity not found.'
                ], 404);
            }

            jsonResponse([
                'success' => true,
                'opportunity' => $r
            ]);
        }

        $s = $db->query("
            SELECT
                c.id,
                c.slug,
                c.opportunity_type,
                c.employment_type,
                c.department,
                c.location,
                c.deadline,
                c.positions,
                c.status,
                c.created_at,
                c.updated_at,
                COALESCE(
                    t.title,
                    (
                        SELECT x.title
                        FROM cms_career_translations x
                        WHERE x.career_id = c.id
                        ORDER BY x.language_code
                        LIMIT 1
                    )
                ) AS title
            FROM cms_careers c
            LEFT JOIN cms_career_translations t
                ON t.career_id = c.id
                AND t.language_code = 'en'
            ORDER BY c.updated_at DESC, c.id DESC
        ");

        jsonResponse([
            'success' => true,
            'opportunities' => $s->fetchAll()
        ]);
    }

    /*
     * Only POST, PUT and DELETE are supported for write operations.
     */
    if (!in_array($method, ['POST', 'PUT', 'DELETE'], true)) {
        jsonResponse([
            'success' => false,
            'message' => 'Method not allowed.'
        ], 405);
    }

    requireCsrfProtection();

    $in = json_decode(file_get_contents('php://input'), true) ?? [];

    $action = (string)($in['action'] ?? $_GET['action'] ?? '');

    /*
     * POST: Update an application.
     */
    if ($action === 'application-update' && $method === 'POST') {

        careerPerm($db, $user, 'careers.applications');

        $id = (int)($in['id'] ?? 0);

        $allowed = [
            'received',
            'under_review',
            'shortlisted',
            'interview',
            'selected',
            'rejected'
        ];

        $status = (string)($in['status'] ?? '');

        if ($id < 1 || !in_array($status, $allowed, true)) {
            jsonResponse([
                'success' => false,
                'message' => 'Invalid application update.'
            ], 422);
        }

        $s = $db->prepare("
            UPDATE cms_career_applications
            SET status = :status,
                admin_notes = :notes
            WHERE id = :id
        ");

        $s->execute([
            'status' => $status,
            'notes' => mb_substr(
                (string)($in['admin_notes'] ?? ''),
                0,
                10000
            ),
            'id' => $id
        ]);

        jsonResponse([
            'success' => true,
            'message' => 'Application updated.'
        ]);
    }

    /*
     * POST: Create a career opportunity.
     */
    if ($method === 'POST') {

        careerPerm($db, $user, 'careers.create');

        $tr = careerTranslations($in['translations'] ?? []);

        $title = $tr['en']['title'] ?? reset($tr)['title'];

        $slug = careerSlug(
            (string)($in['slug'] ?? ''),
            $title
        );

        $status = (string)($in['status'] ?? 'draft');

        if (!in_array($status, [
            'draft',
            'published',
            'closed',
            'archived'
        ], true)) {
            jsonResponse([
                'success' => false,
                'message' => 'Invalid status.'
            ], 422);
        }

        if ($status === 'published') {
            careerPerm($db, $user, 'careers.publish');
        }

        $type = (string)($in['opportunity_type'] ?? 'job');

        if (!in_array($type, [
            'job',
            'internship',
            'fellowship',
            'volunteer'
        ], true)) {
            jsonResponse([
                'success' => false,
                'message' => 'Invalid opportunity type.'
            ], 422);
        }

        $deadline = trim((string)($in['deadline'] ?? ''));

        if (
            $deadline !== ''
            && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $deadline)
        ) {
            jsonResponse([
                'success' => false,
                'message' => 'Deadline must use YYYY-MM-DD.'
            ], 422);
        }

        $db->beginTransaction();

        try {

            $s = $db->prepare("
                INSERT INTO cms_careers (
                    slug,
                    opportunity_type,
                    employment_type,
                    department,
                    location,
                    deadline,
                    positions,
                    status,
                    created_by
                ) VALUES (
                    :slug,
                    :type,
                    :employment,
                    :department,
                    :location,
                    :deadline,
                    :positions,
                    :status,
                    :owner
                )
            ");

            $s->execute([
                'slug' => $slug,
                'type' => $type,
                'employment' => trim(
                    (string)($in['employment_type'] ?? '')
                ) ?: null,
                'department' => trim(
                    (string)($in['department'] ?? '')
                ) ?: null,
                'location' => trim(
                    (string)($in['location'] ?? '')
                ) ?: null,
                'deadline' => $deadline ?: null,
                'positions' => !empty($in['positions'])
                    ? max(1, (int)$in['positions'])
                    : null,
                'status' => $status,
                'owner' => (int)$user['id']
            ]);

            $id = (int)$db->lastInsertId();

            $q = $db->prepare("
                INSERT INTO cms_career_translations (
                    career_id,
                    language_code,
                    title,
                    description
                ) VALUES (
                    :id,
                    :lang,
                    :title,
                    :description
                )
            ");

            foreach ($tr as $lang => $r) {
                $q->execute([
                    'id' => $id,
                    'lang' => $lang,
                    'title' => $r['title'],
                    'description' => $r['description']
                ]);
            }

            $db->commit();

        } catch (Throwable $e) {
            $db->rollBack();
            throw $e;
        }

        jsonResponse([
            'success' => true,
            'message' => 'Opportunity created.',
            'opportunity' => careerGet($db, $id)
        ], 201);
    }

    /*
     * PUT: Update an existing career opportunity.
     */
    if ($method === 'PUT') {

        careerPerm($db, $user, 'careers.edit');

        $id = (int)($in['id'] ?? 0);

        $old = careerGet($db, $id);

        if (!$old) {
            jsonResponse([
                'success' => false,
                'message' => 'Opportunity not found.'
            ], 404);
        }

        /*
         * Ownership / management authorization.
         */
        if (!careerCanManage($db, $user, $id)) {
            jsonResponse([
                'success' => false,
                'message' => 'You cannot edit this opportunity.'
            ], 403);
        }

        $tr = careerTranslations($in['translations'] ?? []);

        $title = $tr['en']['title'] ?? reset($tr)['title'];

        $slug = careerSlug(
            (string)($in['slug'] ?? $old['slug']),
            $title
        );

        $status = (string)($in['status'] ?? $old['status']);

        if (!in_array($status, [
            'draft',
            'published',
            'closed',
            'archived'
        ], true)) {
            jsonResponse([
                'success' => false,
                'message' => 'Invalid status.'
            ], 422);
        }

        if (
            $status === 'published'
            && $old['status'] !== 'published'
        ) {
            careerPerm($db, $user, 'careers.publish');
        }

        $type = (string)($in['opportunity_type'] ?? 'job');

        if (!in_array($type, [
            'job',
            'internship',
            'fellowship',
            'volunteer'
        ], true)) {
            jsonResponse([
                'success' => false,
                'message' => 'Invalid opportunity type.'
            ], 422);
        }

        $deadline = trim((string)($in['deadline'] ?? ''));

        if (
            $deadline !== ''
            && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $deadline)
        ) {
            jsonResponse([
                'success' => false,
                'message' => 'Invalid deadline.'
            ], 422);
        }

        $db->beginTransaction();

        try {

            $s = $db->prepare("
                UPDATE cms_careers
                SET
                    slug = :slug,
                    opportunity_type = :type,
                    employment_type = :employment,
                    department = :department,
                    location = :location,
                    deadline = :deadline,
                    positions = :positions,
                    status = :status
                WHERE id = :id
            ");

            $s->execute([
                'slug' => $slug,
                'type' => $type,
                'employment' => trim(
                    (string)($in['employment_type'] ?? '')
                ) ?: null,
                'department' => trim(
                    (string)($in['department'] ?? '')
                ) ?: null,
                'location' => trim(
                    (string)($in['location'] ?? '')
                ) ?: null,
                'deadline' => $deadline ?: null,
                'positions' => !empty($in['positions'])
                    ? max(1, (int)$in['positions'])
                    : null,
                'status' => $status,
                'id' => $id
            ]);

            $db->prepare("
                DELETE FROM cms_career_translations
                WHERE career_id = :id
            ")->execute([
                'id' => $id
            ]);

            $q = $db->prepare("
                INSERT INTO cms_career_translations (
                    career_id,
                    language_code,
                    title,
                    description
                ) VALUES (
                    :id,
                    :lang,
                    :title,
                    :description
                )
            ");

            foreach ($tr as $lang => $r) {
                $q->execute([
                    'id' => $id,
                    'lang' => $lang,
                    'title' => $r['title'],
                    'description' => $r['description']
                ]);
            }

            $db->commit();

        } catch (Throwable $e) {
            $db->rollBack();
            throw $e;
        }

        jsonResponse([
            'success' => true,
            'message' => 'Opportunity updated.',
            'opportunity' => careerGet($db, $id)
        ]);
    }

    /*
     * DELETE: Delete an existing career opportunity.
     */
    if ($method === 'DELETE') {

        careerPerm($db, $user, 'careers.delete');

        $id = (int)($_GET['id'] ?? $in['id'] ?? 0);

        if ($id < 1) {
            jsonResponse([
                'success' => false,
                'message' => 'Opportunity ID required.'
            ], 422);
        }

        $old = careerGet($db, $id);

        if (!$old) {
            jsonResponse([
                'success' => false,
                'message' => 'Opportunity not found.'
            ], 404);
        }

        /*
         * Ownership / management authorization.
         */
        if (!careerCanManage($db, $user, $id)) {
            jsonResponse([
                'success' => false,
                'message' => 'You cannot delete this opportunity.'
            ], 403);
        }

        $s = $db->prepare("
            DELETE FROM cms_careers
            WHERE id = :id
        ");

        $s->execute([
            'id' => $id
        ]);

        jsonResponse([
            'success' => true,
            'message' => 'Opportunity deleted. Applications remain in the system without an opportunity link.'
        ]);
    }

} catch (PDOException $e) {

    error_log('FRPD careers DB: ' . $e->getMessage());

    $msg = $e->getCode() === '23000'
        ? 'That opportunity slug is already in use.'
        : 'A database error occurred.';

    jsonResponse([
        'success' => false,
        'message' => $msg
    ], $e->getCode() === '23000' ? 409 : 500);

} catch (Throwable $e) {

    error_log('FRPD careers API: ' . $e->getMessage());

    jsonResponse([
        'success' => false,
        'message' => 'An unexpected server error occurred.'
    ], 500);
}