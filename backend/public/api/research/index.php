
<?php
require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';

$auth = initializeAuth();
$user = requireAuthenticatedUser($auth);
$db = (new Database())->connect();

const RESEARCH_LANGS = ['en', 'ar', 'fr', 'de', 'zh'];

function researchPerm(PDO $db, array $user, string $key): void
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

function researchTranslations($value): array
{
    if (!is_array($value)) {
        jsonResponse([
            'success' => false,
            'message' => 'Project translations are required.'
        ], 422);
    }

    $out = [];

    foreach ($value as $lang => $row) {
        if (
            !in_array($lang, RESEARCH_LANGS, true) ||
            !is_array($row)
        ) {
            continue;
        }

        $title = trim((string) ($row['title'] ?? ''));

        if ($title !== '') {
            $out[$lang] = [
                'title' => mb_substr($title, 0, 255),
                'summary' => (string) ($row['summary'] ?? ''),
                'objectives' => (string) ($row['objectives'] ?? ''),
                'outcomes' => (string) ($row['outcomes'] ?? '')
            ];
        }
    }

    if (!$out) {
        jsonResponse([
            'success' => false,
            'message' => 'At least one project title is required.'
        ], 422);
    }

    return $out;
}

function researchSlug(string $value, string $title): string
{
    $s = mb_strtolower(
        trim($value !== '' ? $value : $title),
        'UTF-8'
    );

    $s = trim(
        (string) preg_replace('/[^\p{L}\p{N}]+/u', '-', $s),
        '-'
    );

    if ($s === '') {
        jsonResponse([
            'success' => false,
            'message' => 'A valid project slug is required.'
        ], 422);
    }

    return mb_substr($s, 0, 190);
}

function researchDate($v, string $field): ?string
{
    if ($v === null || trim((string) $v) === '') {
        return null;
    }

    $v = trim((string) $v);
    $d = DateTime::createFromFormat('Y-m-d', $v);

    if (!$d || $d->format('Y-m-d') !== $v) {
        jsonResponse([
            'success' => false,
            'message' => "Invalid {$field}. Use YYYY-MM-DD."
        ], 422);
    }

    return $v;
}

function researchGet(PDO $db, int $id): ?array
{
    $s = $db->prepare("
        SELECT *
        FROM cms_research_projects
        WHERE id = :id
    ");

    $s->execute(['id' => $id]);
    $r = $s->fetch(PDO::FETCH_ASSOC);

    if (!$r) {
        return null;
    }

    $t = $db->prepare("
        SELECT
            language_code,
            title,
            summary,
            objectives,
            outcomes
        FROM cms_research_project_translations
        WHERE project_id = :id
    ");

    $t->execute(['id' => $id]);
    $r['translations'] = [];

    foreach ($t->fetchAll(PDO::FETCH_ASSOC) as $x) {
        $lang = $x['language_code'];
        unset($x['language_code']);
        $r['translations'][$lang] = $x;
    }

    return $r;
}

$method = $_SERVER['REQUEST_METHOD'];

try {
    if ($method === 'GET') {
        researchPerm($db, $user, 'research.view');

        if (isset($_GET['id'])) {
            $item = researchGet($db, (int) $_GET['id']);

            if (!$item) {
                jsonResponse([
                    'success' => false,
                    'message' => 'Research project not found.'
                ], 404);
            }

            jsonResponse([
                'success' => true,
                'project' => $item
            ]);
        }

        $where = [];
        $params = [];

        if (!empty($_GET['status'])) {
            $where[] = 'p.status = :status';
            $params['status'] = $_GET['status'];
        }

        $sql = "
            SELECT
                p.id,
                p.slug,
                p.category,
                p.project_status,
                p.funding_agency,
                p.grant_amount,
                p.currency,
                p.principal_investigator,
                p.start_date,
                p.end_date,
                p.status,
                p.display_order,
                p.created_at,
                p.updated_at,
                COALESCE(
                    t.title,
                    (
                        SELECT x.title
                        FROM cms_research_project_translations x
                        WHERE x.project_id = p.id
                        ORDER BY x.language_code
                        LIMIT 1
                    )
                ) AS title
            FROM cms_research_projects p
            LEFT JOIN cms_research_project_translations t
                ON t.project_id = p.id
               AND t.language_code = 'en'
            " . ($where ? 'WHERE ' . implode(' AND ', $where) : '') . "
            ORDER BY p.display_order ASC, p.updated_at DESC
        ";

        $s = $db->prepare($sql);
        $s->execute($params);

        jsonResponse([
            'success' => true,
            'projects' => $s->fetchAll(PDO::FETCH_ASSOC)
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
        researchPerm($db, $user, 'research.delete');

        $id = (int) ($_GET['id'] ?? 0);

        if ($id < 1) {
            jsonResponse([
                'success' => false,
                'message' => 'Invalid project ID.'
            ], 422);
        }

        $s = $db->prepare("
            DELETE FROM cms_research_projects
            WHERE id = :id
        ");

        $s->execute(['id' => $id]);

        if (!$s->rowCount()) {
            jsonResponse([
                'success' => false,
                'message' => 'Project not found.'
            ], 404);
        }

        jsonResponse([
            'success' => true,
            'message' => 'Research project deleted.'
        ]);
    }

    $in = json_decode(file_get_contents('php://input'), true) ?? [];

    $tr = researchTranslations($in['translations'] ?? []);

    $title = $tr['en']['title'] ?? reset($tr)['title'];

    $slug = researchSlug(
        (string) ($in['slug'] ?? ''),
        $title
    );

    $status = (string) ($in['status'] ?? 'draft');

    if (!in_array($status, ['draft', 'published', 'archived'], true)) {
        jsonResponse([
            'success' => false,
            'message' => 'Invalid publication status.'
        ], 422);
    }

    // Publishing requires a separate permission.
    if ($status === 'published') {
        researchPerm($db, $user, 'research.publish');
    }

    $projectStatus = (string) ($in['project_status'] ?? 'ongoing');

    if (!in_array(
        $projectStatus,
        ['ongoing', 'completed', 'suspended', 'planned'],
        true
    )) {
        jsonResponse([
            'success' => false,
            'message' => 'Invalid project status.'
        ], 422);
    }

    $amount = trim((string) ($in['grant_amount'] ?? ''));

    if ($amount !== '' && !is_numeric($amount)) {
        jsonResponse([
            'success' => false,
            'message' => 'Grant amount must be numeric.'
        ], 422);
    }

    $data = [
        'slug' => $slug,
        'category' => mb_substr(
            trim((string) ($in['category'] ?? '')),
            0,
            150
        ),
        'project_status' => $projectStatus,
        'funding_agency' => mb_substr(
            trim((string) ($in['funding_agency'] ?? '')),
            0,
            190
        ),
        'grant_amount' => $amount === '' ? null : $amount,
        'currency' => mb_substr(
            strtoupper(trim((string) ($in['currency'] ?? 'PKR'))),
            0,
            10
        ),
        'principal_investigator' => mb_substr(
            trim((string) ($in['principal_investigator'] ?? '')),
            0,
            190
        ),
        'research_team' => mb_substr(
            trim((string) ($in['research_team'] ?? '')),
            0,
            10000
        ),
        'start_date' => researchDate(
            $in['start_date'] ?? null,
            'start date'
        ),
        'end_date' => researchDate(
            $in['end_date'] ?? null,
            'end date'
        ),
        'featured_image_url' => mb_substr(
            trim((string) ($in['featured_image_url'] ?? '')),
            0,
            500
        ),
        'report_url' => mb_substr(
            trim((string) ($in['report_url'] ?? '')),
            0,
            500
        ),
        'status' => $status,
        'display_order' => (int) ($in['display_order'] ?? 0)
    ];

    if (
        $data['start_date'] &&
        $data['end_date'] &&
        $data['end_date'] < $data['start_date']
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'End date cannot be earlier than start date.'
        ], 422);
    }

    $db->beginTransaction();

    if ($method === 'POST') {
        researchPerm($db, $user, 'research.create');

        $s = $db->prepare("
            INSERT INTO cms_research_projects (
                slug,
                category,
                project_status,
                funding_agency,
                grant_amount,
                currency,
                principal_investigator,
                research_team,
                start_date,
                end_date,
                featured_image_url,
                report_url,
                status,
                display_order,
                created_by
            ) VALUES (
                :slug,
                :category,
                :project_status,
                :funding_agency,
                :grant_amount,
                :currency,
                :principal_investigator,
                :research_team,
                :start_date,
                :end_date,
                :featured_image_url,
                :report_url,
                :status,
                :display_order,
                :created_by
            )
        ");

        $s->execute($data + [
            'created_by' => (int) $user['id']
        ]);

        $id = (int) $db->lastInsertId();

    } else {
        researchPerm($db, $user, 'research.edit');

        $id = (int) ($in['id'] ?? 0);

        if ($id < 1 || !researchGet($db, $id)) {
            $db->rollBack();

            jsonResponse([
                'success' => false,
                'message' => 'Project not found.'
            ], 404);
        }

        $s = $db->prepare("
            UPDATE cms_research_projects
            SET
                slug = :slug,
                category = :category,
                project_status = :project_status,
                funding_agency = :funding_agency,
                grant_amount = :grant_amount,
                currency = :currency,
                principal_investigator = :principal_investigator,
                research_team = :research_team,
                start_date = :start_date,
                end_date = :end_date,
                featured_image_url = :featured_image_url,
                report_url = :report_url,
                status = :status,
                display_order = :display_order
            WHERE id = :id
        ");

        $s->execute($data + ['id' => $id]);
    }

    // Preserve existing translations and update only submitted languages.
    $ins = $db->prepare("
        INSERT INTO cms_research_project_translations (
            project_id,
            language_code,
            title,
            summary,
            objectives,
            outcomes
        ) VALUES (
            :id,
            :lang,
            :title,
            :summary,
            :objectives,
            :outcomes
        )
        ON DUPLICATE KEY UPDATE
            title = VALUES(title),
            summary = VALUES(summary),
            objectives = VALUES(objectives),
            outcomes = VALUES(outcomes)
    ");

    foreach ($tr as $lang => $row) {
        $ins->execute([
            'id' => $id,
            'lang' => $lang
        ] + $row);
    }

    $db->commit();

    jsonResponse([
        'success' => true,
        'message' => $method === 'POST'
            ? 'Research project created.'
            : 'Research project updated.',
        'id' => $id
    ]);

} catch (Throwable $e) {
    if (isset($db) && $db instanceof PDO && $db->inTransaction()) {
        $db->rollBack();
    }

    error_log('FRPD research API: ' . $e->getMessage());

    jsonResponse([
        'success' => false,
        'message' => 'Research project operation failed. Please check the server log.'
    ], 500);
}
