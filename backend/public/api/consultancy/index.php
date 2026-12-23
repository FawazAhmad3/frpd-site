<?php
require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';

$auth = initializeAuth();
$user = requireAuthenticatedUser($auth);
$db = (new Database())->connect();

const CONSULTANCY_LANGS = ['en', 'ar', 'fr', 'de', 'zh'];

function consultancyPerm(PDO $db, array $user, string $key): void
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
        'rid' => (int) $user['role_id'],
        'key' => $key
    ]);

    if (!$q->fetchColumn()) {
        jsonResponse([
            'success' => false,
            'message' => 'You do not have permission for this action.'
        ], 403);
    }
}

function consultancyGet(PDO $db, int $id): ?array
{
    $s = $db->prepare("
        SELECT *
        FROM cms_consultancy_projects
        WHERE id = :id
    ");

    $s->execute(['id' => $id]);
    $r = $s->fetch();

    if (!$r) {
        return null;
    }

    $t = $db->prepare("
        SELECT language_code, title, summary, services, outcomes
        FROM cms_consultancy_translations
        WHERE project_id = :id
    ");

    $t->execute(['id' => $id]);
    $r['translations'] = [];

    foreach ($t->fetchAll() as $x) {
        $lang = $x['language_code'];
        unset($x['language_code']);
        $r['translations'][$lang] = $x;
    }

    return $r;
}

function consultancySlug(string $v, string $title): string
{
    $s = mb_strtolower(trim($v ?: $title), 'UTF-8');

    $s = trim(
        (string) preg_replace('/[^\p{L}\p{N}]+/u', '-', $s),
        '-'
    );

    if (!$s) {
        jsonResponse([
            'success' => false,
            'message' => 'A valid URL slug is required.'
        ], 422);
    }

    return mb_substr($s, 0, 190);
}

$method = $_SERVER['REQUEST_METHOD'];

try {
    if ($method === 'GET') {
        consultancyPerm($db, $user, 'consultancy.view');

        if (isset($_GET['id'])) {
            $r = consultancyGet($db, (int) $_GET['id']);

            if (!$r) {
                jsonResponse([
                    'success' => false,
                    'message' => 'Record not found.'
                ], 404);
            }

            jsonResponse([
                'success' => true,
                'project' => $r
            ]);
        }

        $s = $db->query("
            SELECT
                p.id,
                p.slug,
                p.category,
                p.client_name,
                p.contract_value,
                p.currency,
                p.start_date,
                p.end_date,
                p.status,
                p.featured_image,
                p.public_report,
                p.display_order,
                COALESCE(
                    t.title,
                    (
                        SELECT x.title
                        FROM cms_consultancy_translations x
                        WHERE x.project_id = p.id
                        ORDER BY x.language_code
                        LIMIT 1
                    )
                ) AS title
            FROM cms_consultancy_projects p
            LEFT JOIN cms_consultancy_translations t
                ON t.project_id = p.id
               AND t.language_code = 'en'
            ORDER BY p.display_order, p.updated_at DESC
        ");

        jsonResponse([
            'success' => true,
            'projects' => $s->fetchAll()
        ]);
    }

    if (!in_array($method, ['POST', 'PUT', 'DELETE'], true)) {
        jsonResponse([
            'success' => false,
            'message' => 'Method not allowed.'
        ], 405);
    }

    requireCsrfProtection();

    if ($method === 'DELETE') {
        consultancyPerm($db, $user, 'consultancy.delete');

        $id = (int) ($_GET['id'] ?? 0);

        $s = $db->prepare("
            DELETE FROM cms_consultancy_projects
            WHERE id = :id
        ");

        $s->execute(['id' => $id]);

        if (!$s->rowCount()) {
            jsonResponse([
                'success' => false,
                'message' => 'Record not found.'
            ], 404);
        }

        jsonResponse([
            'success' => true,
            'message' => 'Consultancy record deleted.'
        ]);
    }

    $in = json_decode(file_get_contents('php://input'), true) ?? [];
    $tr = [];

    foreach (($in['translations'] ?? []) as $lang => $row) {
        if (
            !in_array($lang, CONSULTANCY_LANGS, true) ||
            !is_array($row)
        ) {
            continue;
        }

        $title = trim((string) ($row['title'] ?? ''));

        if ($title !== '') {
            $tr[$lang] = [
                'title' => mb_substr($title, 0, 255),
                'summary' => (string) ($row['summary'] ?? ''),
                'services' => (string) ($row['services'] ?? ''),
                'outcomes' => (string) ($row['outcomes'] ?? '')
            ];
        }
    }

    if (!$tr) {
        jsonResponse([
            'success' => false,
            'message' => 'At least one language title is required.'
        ], 422);
    }

    $title = $tr['en']['title'] ?? reset($tr)['title'];
    $slug = consultancySlug((string) ($in['slug'] ?? ''), $title);

    $status = (string) ($in['status'] ?? 'draft');

    if (!in_array(
        $status,
        ['draft', 'published', 'active', 'completed', 'archived'],
        true
    )) {
        jsonResponse([
            'success' => false,
            'message' => 'Invalid status.'
        ], 422);
    }

    if (in_array($status, ['published', 'active', 'completed'], true)) {
        consultancyPerm($db, $user, 'consultancy.publish');
    }

    $amount = trim((string) ($in['contract_value'] ?? ''));

    if ($amount !== '' && !is_numeric($amount)) {
        jsonResponse([
            'success' => false,
            'message' => 'Contract value must be numeric.'
        ], 422);
    }

    $start = trim((string) ($in['start_date'] ?? '')) ?: null;
    $end = trim((string) ($in['end_date'] ?? '')) ?: null;

    if ($start && $end && $end < $start) {
        jsonResponse([
            'success' => false,
            'message' => 'End date cannot be earlier than start date.'
        ], 422);
    }

    $data = [
        'slug' => $slug,
        'category' => trim((string) ($in['category'] ?? '')) ?: null,
        'client_name' => trim((string) ($in['client_name'] ?? '')) ?: null,
        'contract_value' => $amount === '' ? null : $amount,
        'currency' => mb_substr(
            strtoupper(trim((string) ($in['currency'] ?? 'PKR'))),
            0,
            10
        ),
        'start_date' => $start,
        'end_date' => $end,
        'status' => $status,
        'featured_image' => trim((string) ($in['featured_image'] ?? '')) ?: null,
        'public_report' => trim((string) ($in['public_report'] ?? '')) ?: null,
        'display_order' => (int) ($in['display_order'] ?? 0)
    ];

    $db->beginTransaction();

    if ($method === 'POST') {
        consultancyPerm($db, $user, 'consultancy.create');

        $s = $db->prepare("
            INSERT INTO cms_consultancy_projects (
                slug,
                category,
                client_name,
                contract_value,
                currency,
                start_date,
                end_date,
                status,
                featured_image,
                public_report,
                display_order,
                created_by
            ) VALUES (
                :slug,
                :category,
                :client_name,
                :contract_value,
                :currency,
                :start_date,
                :end_date,
                :status,
                :featured_image,
                :public_report,
                :display_order,
                :created_by
            )
        ");

        $s->execute($data + [
            'created_by' => (int) $user['id']
        ]);

        $id = (int) $db->lastInsertId();

    } else {
        consultancyPerm($db, $user, 'consultancy.edit');

        $id = (int) ($in['id'] ?? 0);

        if (!$id || !consultancyGet($db, $id)) {
            $db->rollBack();

            jsonResponse([
                'success' => false,
                'message' => 'Record not found.'
            ], 404);
        }

        $s = $db->prepare("
            UPDATE cms_consultancy_projects
            SET
                slug = :slug,
                category = :category,
                client_name = :client_name,
                contract_value = :contract_value,
                currency = :currency,
                start_date = :start_date,
                end_date = :end_date,
                status = :status,
                featured_image = :featured_image,
                public_report = :public_report,
                display_order = :display_order
            WHERE id = :id
        ");

        $s->execute($data + ['id' => $id]);
    }

    // Preserve existing translations and update only submitted languages.
    $i = $db->prepare("
        INSERT INTO cms_consultancy_translations (
            project_id,
            language_code,
            title,
            summary,
            services,
            outcomes
        ) VALUES (
            :id,
            :lang,
            :title,
            :summary,
            :services,
            :outcomes
        )
        ON DUPLICATE KEY UPDATE
            title = VALUES(title),
            summary = VALUES(summary),
            services = VALUES(services),
            outcomes = VALUES(outcomes)
    ");

    foreach ($tr as $lang => $row) {
        $i->execute([
            'id' => $id,
            'lang' => $lang
        ] + $row);
    }

    $db->commit();

    jsonResponse([
        'success' => true,
        'message' => $method === 'POST'
            ? 'Consultancy record created.'
            : 'Consultancy record updated.',
        'id' => $id
    ]);

} catch (Throwable $e) {
    if ($db->inTransaction()) {
        $db->rollBack();
    }

    error_log('FRPD consultancy API: ' . $e->getMessage());

    jsonResponse([
        'success' => false,
        'message' => 'Consultancy operation failed. Check the server log.'
    ], 500);
}
