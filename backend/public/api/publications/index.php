<?php
/**
 * FRPD CMS - Publications API
 *
 * GET    /api/publications/          List publications
 * POST   /api/publications/          Create a publication
 * PUT    /api/publications/          Update a publication
 * DELETE /api/publications/?id=123   Delete a publication
 *
 * Uses the existing CMS tables and permission keys.
 * No schema changes are required.
 */

require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';

$auth = initializeAuth();
$user = requireAuthenticatedUser($auth);

$database = new Database();
$db = $database->connect();

const PUBLICATION_LANGUAGES = ['en', 'ar', 'fr', 'de', 'zh'];


/**
 * Check whether a role has a specific publication permission.
 */
function publicationHasPermission(
    PDO $db,
    int $roleId,
    string $permission
): bool {
    $sql = "
        SELECT 1
        FROM cms_role_permissions rp
        INNER JOIN cms_permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = :role_id
          AND p.permission_key = :permission
        LIMIT 1
    ";

    $stmt = $db->prepare($sql);

    $stmt->execute([
        'role_id' => $roleId,
        'permission' => $permission,
    ]);

    return (bool) $stmt->fetchColumn();
}


/**
 * Require a specific publication permission.
 */
function requirePublicationPermission(
    PDO $db,
    array $user,
    string $permission
): void {
    if (!publicationHasPermission(
        $db,
        (int) $user['role_id'],
        $permission
    )) {
        jsonResponse([
            'success' => false,
            'message' => 'You do not have permission to perform this action.',
        ], 403);
    }
}


/**
 * Validate and normalize publication translations.
 */
function publicationInputTranslations(array $input): array
{
    $translations = $input['translations'] ?? null;

    if (!is_array($translations) || count($translations) === 0) {
        jsonResponse([
            'success' => false,
            'message' => 'Add at least one language translation.',
        ], 422);
    }

    $clean = [];

    foreach ($translations as $language => $translation) {
        if (
            !in_array($language, PUBLICATION_LANGUAGES, true) ||
            !is_array($translation)
        ) {
            continue;
        }

        $title = trim((string) ($translation['title'] ?? ''));

        if ($title === '') {
            continue;
        }

        $clean[$language] = [
            'title' => mb_substr($title, 0, 255),
            'description' => trim(
                (string) ($translation['description'] ?? '')
            ),
            'content' => (string) ($translation['content'] ?? ''),
            'seo_title' => mb_substr(
                trim((string) ($translation['seo_title'] ?? '')),
                0,
                255
            ),
            'seo_description' => trim(
                (string) ($translation['seo_description'] ?? '')
            ),
        ];
    }

    if (!$clean) {
        jsonResponse([
            'success' => false,
            'message' => 'At least one translation must have a title.',
        ], 422);
    }

    return $clean;
}


/**
 * Generate a URL-friendly publication slug.
 */
function publicationSlug(string $slug, string $title): string
{
    $source = trim($slug) !== '' ? $slug : $title;

    $source = mb_strtolower(trim($source), 'UTF-8');
    $source = preg_replace('/[^\p{L}\p{N}]+/u', '-', $source);
    $source = trim((string) $source, '-');

    if ($source === '') {
        jsonResponse([
            'success' => false,
            'message' => 'Please provide a valid publication slug.',
        ], 422);
    }

    return mb_substr($source, 0, 190);
}


/**
 * Load one publication and all its translations.
 */
function publicationFind(PDO $db, int $id): ?array
{
    $stmt = $db->prepare("
        SELECT
            id,
            category_id,
            slug,
            author,
            publication_date,
            doi,
            isbn,
            cover_media_id,
            document_media_id,
            status,
            created_by,
            created_at,
            updated_at
        FROM cms_publications
        WHERE id = :id
        LIMIT 1
    ");

    $stmt->execute(['id' => $id]);

    $publication = $stmt->fetch();

    if (!$publication) {
        return null;
    }

    $translationStmt = $db->prepare("
        SELECT
            language_code,
            title,
            description,
            content,
            seo_title,
            seo_description
        FROM cms_publication_translations
        WHERE publication_id = :id
        ORDER BY language_code
    ");

    $translationStmt->execute(['id' => $id]);

    $publication['translations'] = [];

    foreach ($translationStmt->fetchAll() as $translation) {
        $publication['translations'][$translation['language_code']] = [
            'title' => $translation['title'],
            'description' => $translation['description'],
            'content' => $translation['content'],
            'seo_title' => $translation['seo_title'],
            'seo_description' => $translation['seo_description'],
        ];
    }

    return $publication;
}


$method = $_SERVER['REQUEST_METHOD'];

try {

    // --------------------------------------------------
    // GET: List or retrieve publications
    // --------------------------------------------------

    if ($method === 'GET') {

        requirePublicationPermission(
            $db,
            $user,
            'publications.view'
        );

        $id = isset($_GET['id']) ? (int) $_GET['id'] : 0;

        if ($id > 0) {

            $publication = publicationFind($db, $id);

            if (!$publication) {
                jsonResponse([
                    'success' => false,
                    'message' => 'Publication not found.'
                ], 404);
            }

            // Authors may view only their own publications.
            if (
                $user['role'] === 'Author' &&
                (int) $publication['created_by'] !== (int) $user['id']
            ) {
                jsonResponse([
                    'success' => false,
                    'message' => 'You cannot view this publication.'
                ], 403);
            }

            jsonResponse([
                'success' => true,
                'publication' => $publication
            ]);
        }

        $page = max(1, (int) ($_GET['page'] ?? 1));
        $perPage = min(50, max(1, (int) ($_GET['per_page'] ?? 10)));
        $offset = ($page - 1) * $perPage;

        $where = [];
        $params = [];

        // Restrict Authors to their own publications.
        if ($user['role'] === 'Author') {
            $where[] = 'p.created_by = :created_by';
            $params['created_by'] = (int) $user['id'];
        }

        if (
            !empty($_GET['status']) &&
            in_array(
                $_GET['status'],
                ['draft', 'published', 'archived'],
                true
            )
        ) {
            $where[] = 'p.status = :status';
            $params['status'] = $_GET['status'];
        }

        if (!empty($_GET['category'])) {
            $where[] = 'c.category_key = :category';
            $params['category'] = (string) $_GET['category'];
        }

        if (!empty($_GET['q'])) {
            $where[] = '(
                p.slug LIKE :search_slug
                OR t.title LIKE :search_title
                OR p.author LIKE :search_author
            )';

            $searchTerm = '%' . trim((string) $_GET['q']) . '%';

            $params['search_slug'] = $searchTerm;
            $params['search_title'] = $searchTerm;
            $params['search_author'] = $searchTerm;
        }

        $whereSql = $where
            ? 'WHERE ' . implode(' AND ', $where)
            : '';

        $countSql = "
            SELECT COUNT(DISTINCT p.id)
            FROM cms_publications p
            INNER JOIN cms_publication_categories c
                ON c.id = p.category_id
            LEFT JOIN cms_publication_translations t
                ON t.publication_id = p.id
            $whereSql
        ";

        $countStmt = $db->prepare($countSql);
        $countStmt->execute($params);

        $total = (int) $countStmt->fetchColumn();

        $listSql = "
            SELECT
                p.id,
                p.slug,
                p.author,
                p.publication_date,
                p.status,
                p.created_by,
                p.created_at,
                p.updated_at,
                c.category_key,
                c.name AS category_name,
                COALESCE(
                    (
                        SELECT t2.title
                        FROM cms_publication_translations t2
                        WHERE t2.publication_id = p.id
                          AND t2.language_code = 'en'
                        LIMIT 1
                    ),
                    (
                        SELECT t3.title
                        FROM cms_publication_translations t3
                        WHERE t3.publication_id = p.id
                        ORDER BY t3.language_code
                        LIMIT 1
                    )
                ) AS title
            FROM cms_publications p
            INNER JOIN cms_publication_categories c
                ON c.id = p.category_id
            LEFT JOIN cms_publication_translations t
                ON t.publication_id = p.id
            $whereSql
            GROUP BY p.id
            ORDER BY p.updated_at DESC, p.id DESC
            LIMIT :limit OFFSET :offset
        ";

        $listStmt = $db->prepare($listSql);

        foreach ($params as $key => $value) {
            $listStmt->bindValue(':' . $key, $value);
        }

        $listStmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $listStmt->bindValue(':offset', $offset, PDO::PARAM_INT);

        $listStmt->execute();

        $categories = $db->query("
            SELECT id, category_key, name
            FROM cms_publication_categories
            ORDER BY name
        ")->fetchAll();

        $languages = $db->query("
            SELECT code, name, is_rtl
            FROM cms_languages
            WHERE is_active = 1
            ORDER BY code
        ")->fetchAll();

        jsonResponse([
            'success' => true,
            'publications' => $listStmt->fetchAll(),
            'categories' => $categories,
            'languages' => $languages,
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => (int) ceil($total / $perPage),
            ],
        ]);
    }


    // --------------------------------------------------
    // Validate supported HTTP methods
    // --------------------------------------------------

    if (!in_array($method, ['POST', 'PUT', 'DELETE'], true)) {
        header('Allow: GET, POST, PUT, DELETE');

        jsonResponse([
            'success' => false,
            'message' => 'Method not allowed.'
        ], 405);
    }

    // Protect all state-changing requests.
    requireCsrfProtection();


    // --------------------------------------------------
    // POST: Create publication
    // --------------------------------------------------

    if ($method === 'POST') {

        requirePublicationPermission(
            $db,
            $user,
            'publications.create'
        );

        $input = getJsonInput();

        $translations = publicationInputTranslations($input);
        $firstTitle = reset($translations)['title'];

        $categoryId = (int) ($input['category_id'] ?? 0);

        $categoryStmt = $db->prepare(
            'SELECT id FROM cms_publication_categories WHERE id = :id'
        );

        $categoryStmt->execute(['id' => $categoryId]);

        if (!$categoryStmt->fetchColumn()) {
            jsonResponse([
                'success' => false,
                'message' => 'Select a valid publication category.'
            ], 422);
        }

        $status = (string) ($input['status'] ?? 'draft');

        if (!in_array($status, ['draft', 'published', 'archived'], true)) {
            jsonResponse([
                'success' => false,
                'message' => 'Invalid publication status.'
            ], 422);
        }

        if ($status === 'published') {
            requirePublicationPermission(
                $db,
                $user,
                'publications.publish'
            );
        }

        $slug = publicationSlug(
            (string) ($input['slug'] ?? ''),
            $firstTitle
        );

        $db->beginTransaction();

        $insert = $db->prepare("
            INSERT INTO cms_publications
                (
                    category_id,
                    slug,
                    author,
                    publication_date,
                    doi,
                    isbn,
                    status,
                    created_by
                )
            VALUES
                (
                    :category_id,
                    :slug,
                    :author,
                    :publication_date,
                    :doi,
                    :isbn,
                    :status,
                    :created_by
                )
        ");

        $insert->execute([
            'category_id' => $categoryId,
            'slug' => $slug,
            'author' => trim((string) ($input['author'] ?? '')) ?: null,
            'publication_date' => !empty($input['publication_date'])
                ? $input['publication_date']
                : null,
            'doi' => trim((string) ($input['doi'] ?? '')) ?: null,
            'isbn' => trim((string) ($input['isbn'] ?? '')) ?: null,
            'status' => $status,
            'created_by' => (int) $user['id'],
        ]);

        $newId = (int) $db->lastInsertId();

        $translationInsert = $db->prepare("
            INSERT INTO cms_publication_translations
                (
                    publication_id,
                    language_code,
                    title,
                    description,
                    content,
                    seo_title,
                    seo_description
                )
            VALUES
                (
                    :publication_id,
                    :language_code,
                    :title,
                    :description,
                    :content,
                    :seo_title,
                    :seo_description
                )
        ");

        foreach ($translations as $language => $translation) {
            $translationInsert->execute([
                'publication_id' => $newId,
                'language_code' => $language,
                'title' => $translation['title'],
                'description' => $translation['description'] ?: null,
                'content' => $translation['content'] ?: null,
                'seo_title' => $translation['seo_title'] ?: null,
                'seo_description' => $translation['seo_description'] ?: null,
            ]);
        }

        $db->commit();

        jsonResponse([
            'success' => true,
            'message' => 'Publication created successfully.',
            'publication' => publicationFind($db, $newId),
        ], 201);
    }


    // --------------------------------------------------
    // PUT: Update publication
    // --------------------------------------------------

    if ($method === 'PUT') {

        $input = getJsonInput();
        $id = (int) ($input['id'] ?? 0);

        if ($id < 1) {
            jsonResponse([
                'success' => false,
                'message' => 'A valid publication ID is required.'
            ], 422);
        }

        $existing = publicationFind($db, $id);

        if (!$existing) {
            jsonResponse([
                'success' => false,
                'message' => 'Publication not found.'
            ], 404);
        }

        requirePublicationPermission(
            $db,
            $user,
            'publications.edit'
        );

        // Authors may edit only their own publications.
        if (
            $user['role'] === 'Author' &&
            (int) $existing['created_by'] !== (int) $user['id']
        ) {
            jsonResponse([
                'success' => false,
                'message' => 'Authors can edit only their own publications.'
            ], 403);
        }

        $translations = publicationInputTranslations($input);
        $firstTitle = reset($translations)['title'];

        $categoryId = (int) (
            $input['category_id'] ?? $existing['category_id']
        );

        $categoryStmt = $db->prepare(
            'SELECT id FROM cms_publication_categories WHERE id = :id'
        );

        $categoryStmt->execute(['id' => $categoryId]);

        if (!$categoryStmt->fetchColumn()) {
            jsonResponse([
                'success' => false,
                'message' => 'Select a valid publication category.'
            ], 422);
        }

        $status = (string) ($input['status'] ?? $existing['status']);

        if (!in_array($status, ['draft', 'published', 'archived'], true)) {
            jsonResponse([
                'success' => false,
                'message' => 'Invalid publication status.'
            ], 422);
        }

        if (
            $status === 'published' &&
            $existing['status'] !== 'published'
        ) {
            requirePublicationPermission(
                $db,
                $user,
                'publications.publish'
            );
        }

        $slug = publicationSlug(
            (string) ($input['slug'] ?? $existing['slug']),
            $firstTitle
        );

        $db->beginTransaction();

        $update = $db->prepare("
            UPDATE cms_publications
            SET
                category_id = :category_id,
                slug = :slug,
                author = :author,
                publication_date = :publication_date,
                doi = :doi,
                isbn = :isbn,
                status = :status
            WHERE id = :id
        ");

        $update->execute([
            'category_id' => $categoryId,
            'slug' => $slug,
            'author' => trim(
                (string) ($input['author'] ?? $existing['author'])
            ) ?: null,
            'publication_date' => !empty($input['publication_date'])
                ? $input['publication_date']
                : null,
            'doi' => trim(
                (string) ($input['doi'] ?? $existing['doi'])
            ) ?: null,
            'isbn' => trim(
                (string) ($input['isbn'] ?? $existing['isbn'])
            ) ?: null,
            'status' => $status,
            'id' => $id,
        ]);

        $deleteTranslations = $db->prepare(
            'DELETE FROM cms_publication_translations WHERE publication_id = :id'
        );

        $deleteTranslations->execute(['id' => $id]);

        $translationInsert = $db->prepare("
            INSERT INTO cms_publication_translations
                (
                    publication_id,
                    language_code,
                    title,
                    description,
                    content,
                    seo_title,
                    seo_description
                )
            VALUES
                (
                    :publication_id,
                    :language_code,
                    :title,
                    :description,
                    :content,
                    :seo_title,
                    :seo_description
                )
        ");

        foreach ($translations as $language => $translation) {
            $translationInsert->execute([
                'publication_id' => $id,
                'language_code' => $language,
                'title' => $translation['title'],
                'description' => $translation['description'] ?: null,
                'content' => $translation['content'] ?: null,
                'seo_title' => $translation['seo_title'] ?: null,
                'seo_description' => $translation['seo_description'] ?: null,
            ]);
        }

        $db->commit();

        jsonResponse([
            'success' => true,
            'message' => 'Publication updated successfully.',
            'publication' => publicationFind($db, $id),
        ]);
    }


    // --------------------------------------------------
    // DELETE: Delete publication
    // --------------------------------------------------

    if ($method === 'DELETE') {

        requirePublicationPermission(
            $db,
            $user,
            'publications.delete'
        );

        $id = (int) ($_GET['id'] ?? 0);

        if ($id < 1) {
            jsonResponse([
                'success' => false,
                'message' => 'A valid publication ID is required.'
            ], 422);
        }

        $existing = publicationFind($db, $id);

        if (!$existing) {
            jsonResponse([
                'success' => false,
                'message' => 'Publication not found.'
            ], 404);
        }

        // Authors may delete only their own publication records.
        if (
            ($user['role'] ?? '') === 'Author' &&
            (int) $existing['created_by'] !== (int) $user['id']
        ) {
            jsonResponse([
                'success' => false,
                'message' => 'Authors can delete only their own publications.'
            ], 403);
        }

        $delete = $db->prepare(
            'DELETE FROM cms_publications WHERE id = :id'
        );

        $delete->execute(['id' => $id]);

        jsonResponse([
            'success' => true,
            'message' => 'Publication deleted successfully.'
        ]);
    }

} catch (PDOException $error) {

    if ($db->inTransaction()) {
        $db->rollBack();
    }

    // A duplicate slug is a user-correctable conflict.
    if ($error->getCode() === '23000') {
        jsonResponse([
            'success' => false,
            'message' => 'This publication slug is already in use. Please choose another slug.',
        ], 409);
    }

    error_log(
        'FRPD Publications API database error: ' . $error->getMessage()
    );

    jsonResponse([
        'success' => false,
        'message' => 'A database error occurred while processing the publication.',
    ], 500);

} catch (Throwable $error) {

    if ($db->inTransaction()) {
        $db->rollBack();
    }

    error_log(
        'FRPD Publications API error: ' . $error->getMessage()
    );

    jsonResponse([
        'success' => false,
        'message' => 'An unexpected error occurred.',
    ], 500);
}