<?php
/**
 * FRPD CMS - News and Media Centre API
 *
 * GET    /api/news/          List news (optional: id, q, status, category, page, per_page)
 * POST   /api/news/          Create a news item
 * PUT    /api/news/          Update a news item (JSON body must include id)
 * DELETE /api/news/?id=123   Delete a news item
 *
 * This API reuses the existing CMS authentication, permission, language,
 * news and news-translation tables. It does not require a schema change.
 */

require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';

$auth = initializeAuth();
$user = requireAuthenticatedUser($auth);
$database = new Database();
$db = $database->connect();

/* Supported languages and categories match the existing database schema. */
const NEWS_LANGUAGES = ['en', 'ar', 'fr', 'de', 'zh'];
const NEWS_CATEGORIES = [
    'announcement',
    'research_update',
    'press_release',
    'media_coverage',
    'achievement',
];

/**
 * Check whether the current user's role has a specific News permission.
 */
function newsHasPermission(PDO $db, int $roleId, string $permission): bool
{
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
 * Stop the request if the user does not have the required permission.
 */
function requireNewsPermission(PDO $db, array $user, string $permission): void
{
    if (!newsHasPermission($db, (int) $user['role_id'], $permission)) {
        jsonResponse([
            'success' => false,
            'message' => 'You do not have permission to perform this action.',
        ], 403);
    }
}

/**
 * Validate and normalize the submitted translations.
 * At least one supported language must contain a non-empty title.
 */
function newsInputTranslations(array $input): array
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
        if (!in_array($language, NEWS_LANGUAGES, true) || !is_array($translation)) {
            continue;
        }

        $title = trim((string) ($translation['title'] ?? ''));

        // A translation without a title is ignored rather than saved incomplete.
        if ($title === '') {
            continue;
        }

        $clean[$language] = [
            'title' => mb_substr($title, 0, 255),
            'summary' => trim((string) ($translation['summary'] ?? '')),
            'content' => (string) ($translation['content'] ?? ''),
            'seo_title' => mb_substr(trim((string) ($translation['seo_title'] ?? '')), 0, 255),
            'seo_description' => trim((string) ($translation['seo_description'] ?? '')),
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
 * Create a URL-friendly slug, preserving Unicode letters and numbers.
 */
function newsSlug(string $slug, string $title): string
{
    $source = trim($slug) !== '' ? $slug : $title;
    $source = mb_strtolower(trim($source), 'UTF-8');
    $source = preg_replace('/[^\p{L}\p{N}]+/u', '-', $source);
    $source = trim((string) $source, '-');

    if ($source === '') {
        jsonResponse([
            'success' => false,
            'message' => 'Please provide a valid news slug.',
        ], 422);
    }

    return mb_substr($source, 0, 190);
}

/**
 * Validate an optional publication date/time.
 * The database column is DATETIME, so accept a standard SQL datetime value.
 */
function newsPublishedAt($value): ?string
{
    if ($value === null || trim((string) $value) === '') {
        return null;
    }

    $date = trim((string) $value);
    $parsed = DateTime::createFromFormat('Y-m-d H:i:s', $date);

    if (!$parsed || $parsed->format('Y-m-d H:i:s') !== $date) {
        jsonResponse([
            'success' => false,
            'message' => 'Publication date must use YYYY-MM-DD HH:MM:SS format.',
        ], 422);
    }

    return $date;
}


/**
 * Validate a News featured image against the media library.
 * Only existing JPEG, PNG, and WebP image records are accepted.
 */
function newsValidateFeaturedMedia(PDO $db, $mediaId): ?int
{
    // An explicitly empty image selection means no featured image.
    if ($mediaId === null || $mediaId === '') {
        return null;
    }

    // Reject invalid or non-positive media IDs.
    $validatedId = filter_var($mediaId, FILTER_VALIDATE_INT);

    if ($validatedId === false || $validatedId < 1) {
        jsonResponse([
            'success' => false,
            'message' => 'Invalid featured image ID.',
        ], 422);
    }

    // Confirm that the selected media record exists and is an image.
    $stmt = $db->prepare("
        SELECT id, mime_type
        FROM cms_media
        WHERE id = :id
        LIMIT 1
    ");
    $stmt->execute(['id' => $validatedId]);
    $media = $stmt->fetch();

    $allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];

    if (!$media || !in_array($media['mime_type'], $allowedTypes, true)) {
        jsonResponse([
            'success' => false,
            'message' => 'The selected featured image is invalid or unsupported.',
        ], 422);
    }

    return (int) $media['id'];
}


/**
 * Load one news record and all of its language translations.
 */
function newsFind(PDO $db, int $id): ?array
{
    $stmt = $db->prepare("
        SELECT id, category, slug, featured_media_id, published_at, status,
               created_by, created_at, updated_at
        FROM cms_news
        WHERE id = :id
        LIMIT 1
    ");
    $stmt->execute(['id' => $id]);
    $news = $stmt->fetch();

    if (!$news) {
        return null;
    }

    $translationStmt = $db->prepare("
        SELECT language_code, title, summary, content, seo_title, seo_description
        FROM cms_news_translations
        WHERE news_id = :id
        ORDER BY language_code
    ");
    $translationStmt->execute(['id' => $id]);

    $news['translations'] = [];

    foreach ($translationStmt->fetchAll() as $translation) {
        $news['translations'][$translation['language_code']] = [
            'title' => $translation['title'],
            'summary' => $translation['summary'],
            'content' => $translation['content'],
            'seo_title' => $translation['seo_title'],
            'seo_description' => $translation['seo_description'],
        ];
    }

    return $news;
}

/**
 * Authors can access only news records they created.
 * Other roles are governed by their assigned permission keys.
 */
function requireNewsOwnership(array $user, array $news): void
{
    if (
        ($user['role'] ?? '') === 'Author'
        && (int) ($news['created_by'] ?? 0) !== (int) $user['id']
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'Authors can access only their own news records.',
        ], 403);
    }
}

$method = $_SERVER['REQUEST_METHOD'];

try {
    if ($method === 'GET') {
        requireNewsPermission($db, $user, 'news.view');

        $id = isset($_GET['id']) ? (int) $_GET['id'] : 0;

        // A positive ID requests one news item with all its translations.
        if ($id > 0) {
            $news = newsFind($db, $id);

            if (!$news) {
                jsonResponse([
                    'success' => false,
                    'message' => 'News item not found.',
                ], 404);
            }

            requireNewsOwnership($user, $news);

            jsonResponse([
                'success' => true,
                'news' => $news,
            ]);
        }

        // Pagination is bounded to prevent excessively large database queries.
        $page = max(1, (int) ($_GET['page'] ?? 1));
        $perPage = min(50, max(1, (int) ($_GET['per_page'] ?? 10)));
        $offset = ($page - 1) * $perPage;

        $where = [];
        $params = [];

        if (($user['role'] ?? '') === 'Author') {
            $where[] = 'n.created_by = :created_by';
            $params['created_by'] = (int) $user['id'];
        }

        if (!empty($_GET['status'])) {
            $status = (string) $_GET['status'];

            if (!in_array($status, ['draft', 'published', 'archived'], true)) {
                jsonResponse([
                    'success' => false,
                    'message' => 'Invalid news status filter.',
                ], 422);
            }

            $where[] = 'n.status = :status';
            $params['status'] = $status;
        }

        if (!empty($_GET['category'])) {
            $category = (string) $_GET['category'];

            if (!in_array($category, NEWS_CATEGORIES, true)) {
                jsonResponse([
                    'success' => false,
                    'message' => 'Invalid news category filter.',
                ], 422);
            }

            $where[] = 'n.category = :category';
            $params['category'] = $category;
        }

        if (!empty($_GET['q'])) {
            // Use separate parameter names for compatibility with native PDO prepares.
            $where[] = '(n.slug LIKE :search_slug OR t.title LIKE :search_title OR t.summary LIKE :search_summary)';
            $searchTerm = '%' . trim((string) $_GET['q']) . '%';
            $params['search_slug'] = $searchTerm;
            $params['search_title'] = $searchTerm;
            $params['search_summary'] = $searchTerm;
        }

        $whereSql = $where ? 'WHERE ' . implode(' AND ', $where) : '';

        $countSql = "
            SELECT COUNT(DISTINCT n.id)
            FROM cms_news n
            LEFT JOIN cms_news_translations t ON t.news_id = n.id
            $whereSql
        ";

        $countStmt = $db->prepare($countSql);
        $countStmt->execute($params);
        $total = (int) $countStmt->fetchColumn();

        $listSql = "
            SELECT n.id, n.category, n.slug, n.featured_media_id,
                   n.published_at, n.status, n.created_by,
                   n.created_at, n.updated_at,
                   COALESCE(
                       (SELECT t2.title
                        FROM cms_news_translations t2
                        WHERE t2.news_id = n.id AND t2.language_code = 'en'
                        LIMIT 1),
                       (SELECT t3.title
                        FROM cms_news_translations t3
                        WHERE t3.news_id = n.id
                        ORDER BY t3.language_code
                        LIMIT 1)
                   ) AS title
            FROM cms_news n
            LEFT JOIN cms_news_translations t ON t.news_id = n.id
            $whereSql
            GROUP BY n.id
            ORDER BY COALESCE(n.published_at, n.created_at) DESC, n.id DESC
            LIMIT :limit OFFSET :offset
        ";

        $listStmt = $db->prepare($listSql);

        foreach ($params as $key => $value) {
            $listStmt->bindValue(':' . $key, $value);
        }

        $listStmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $listStmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $listStmt->execute();

        jsonResponse([
            'success' => true,
            'news' => $listStmt->fetchAll(),
            'categories' => NEWS_CATEGORIES,
            'languages' => $db->query("
                SELECT code, name, is_rtl
                FROM cms_languages
                WHERE is_active = 1
                ORDER BY code
            ")->fetchAll(),
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => (int) ceil($total / $perPage),
            ],
        ]);
    }

    if (!in_array($method, ['POST', 'PUT', 'DELETE'], true)) {
        header('Allow: GET, POST, PUT, DELETE');
        jsonResponse([
            'success' => false,
            'message' => 'Method not allowed.',
        ], 405);
    }

    // All state-changing requests require a valid session CSRF token.
    requireCsrfProtection();

    if ($method === 'POST') {
        requireNewsPermission($db, $user, 'news.create');

        $input = getJsonInput();
        $translations = newsInputTranslations($input);
        $firstTitle = reset($translations)['title'];

        $category = (string) ($input['category'] ?? '');

        if (!in_array($category, NEWS_CATEGORIES, true)) {
            jsonResponse([
                'success' => false,
                'message' => 'Select a valid News and Media Centre category.',
            ], 422);
        }

        $status = (string) ($input['status'] ?? 'draft');

        if (!in_array($status, ['draft', 'published', 'archived'], true)) {
            jsonResponse([
                'success' => false,
                'message' => 'Invalid news status.',
            ], 422);
        }

        if ($status === 'published') {
            requireNewsPermission($db, $user, 'news.publish');
        }

        $slug = newsSlug((string) ($input['slug'] ?? ''), $firstTitle);
        $publishedAt = newsPublishedAt($input['published_at'] ?? null);
        // Validate the optional featured image before creating the news record.
$featuredMediaId = newsValidateFeaturedMedia(
    $db,
    $input['featured_media_id'] ?? null
);

        // Save the main record and its translations together.
        $db->beginTransaction();

        $insert = $db->prepare("
           INSERT INTO cms_news
    (category, slug, featured_media_id, published_at, status, created_by)
VALUES
    (:category, :slug, :featured_media_id, :published_at, :status, :created_by)
        ");
        $insert->execute([
            'category' => $category,
            'slug' => $slug,
            'featured_media_id' => $featuredMediaId,
            'published_at' => $publishedAt,
            'status' => $status,
            'created_by' => (int) $user['id'],
        ]);

        $newId = (int) $db->lastInsertId();

        $translationInsert = $db->prepare("
            INSERT INTO cms_news_translations
                (news_id, language_code, title, summary, content, seo_title, seo_description)
            VALUES
                (:news_id, :language_code, :title, :summary, :content, :seo_title, :seo_description)
        ");

        foreach ($translations as $language => $translation) {
            $translationInsert->execute([
                'news_id' => $newId,
                'language_code' => $language,
                'title' => $translation['title'],
                'summary' => $translation['summary'] ?: null,
                'content' => $translation['content'] ?: null,
                'seo_title' => $translation['seo_title'] ?: null,
                'seo_description' => $translation['seo_description'] ?: null,
            ]);
        }

        $db->commit();

        jsonResponse([
            'success' => true,
            'message' => 'News item created successfully.',
            'news' => newsFind($db, $newId),
        ], 201);
    }

    if ($method === 'PUT') {
        $input = getJsonInput();
        $id = (int) ($input['id'] ?? 0);

        if ($id < 1) {
            jsonResponse([
                'success' => false,
                'message' => 'A valid news ID is required.',
            ], 422);
        }

        $existing = newsFind($db, $id);

        if (!$existing) {
            jsonResponse([
                'success' => false,
                'message' => 'News item not found.',
            ], 404);
        }

        requireNewsPermission($db, $user, 'news.edit');
        requireNewsOwnership($user, $existing);

        $translations = newsInputTranslations($input);
        $firstTitle = reset($translations)['title'];

        $category = (string) ($input['category'] ?? $existing['category']);

        if (!in_array($category, NEWS_CATEGORIES, true)) {
            jsonResponse([
                'success' => false,
                'message' => 'Select a valid News and Media Centre category.',
            ], 422);
        }

        $status = (string) ($input['status'] ?? $existing['status']);

        if (!in_array($status, ['draft', 'published', 'archived'], true)) {
            jsonResponse([
                'success' => false,
                'message' => 'Invalid news status.',
            ], 422);
        }

        if ($status === 'published' && $existing['status'] !== 'published') {
            requireNewsPermission($db, $user, 'news.publish');
        }

        $slug = newsSlug((string) ($input['slug'] ?? $existing['slug']), $firstTitle);

        // Omitted publication dates retain the existing value; an empty value clears it.
        $publishedAt = array_key_exists('published_at', $input)
            ? newsPublishedAt($input['published_at'])
            : $existing['published_at'];

            // Preserve the existing image unless a new image ID or null is explicitly supplied.
$featuredMediaId = array_key_exists('featured_media_id', $input)
    ? newsValidateFeaturedMedia($db, $input['featured_media_id'])
    : ($existing['featured_media_id'] !== null
        ? (int) $existing['featured_media_id']
        : null);

        $db->beginTransaction();

        $update = $db->prepare("
           UPDATE cms_news
SET category = :category,
    slug = :slug,
    featured_media_id = :featured_media_id,
    published_at = :published_at,
    status = :status
WHERE id = :id
        ");
        $update->execute([
            'category' => $category,
            'slug' => $slug,
            'featured_media_id' => $featuredMediaId,
            'published_at' => $publishedAt,
            'status' => $status,
            'id' => $id,
        ]);

        // Replace translations atomically so a failed update cannot leave partial language data.
        $deleteTranslations = $db->prepare(
            'DELETE FROM cms_news_translations WHERE news_id = :id'
        );
        $deleteTranslations->execute(['id' => $id]);

        $translationInsert = $db->prepare("
            INSERT INTO cms_news_translations
                (news_id, language_code, title, summary, content, seo_title, seo_description)
            VALUES
                (:news_id, :language_code, :title, :summary, :content, :seo_title, :seo_description)
        ");

        foreach ($translations as $language => $translation) {
            $translationInsert->execute([
                'news_id' => $id,
                'language_code' => $language,
                'title' => $translation['title'],
                'summary' => $translation['summary'] ?: null,
                'content' => $translation['content'] ?: null,
                'seo_title' => $translation['seo_title'] ?: null,
                'seo_description' => $translation['seo_description'] ?: null,
            ]);
        }

        $db->commit();

        jsonResponse([
            'success' => true,
            'message' => 'News item updated successfully.',
            'news' => newsFind($db, $id),
        ]);
    }

    if ($method === 'DELETE') {
        requireNewsPermission($db, $user, 'news.delete');

        $id = (int) ($_GET['id'] ?? 0);

        if ($id < 1) {
            jsonResponse([
                'success' => false,
                'message' => 'A valid news ID is required.',
            ], 422);
        }

        $existing = newsFind($db, $id);

        if (!$existing) {
            jsonResponse([
                'success' => false,
                'message' => 'News item not found.',
            ], 404);
        }

        requireNewsOwnership($user, $existing);

        // The translation rows are removed automatically by the foreign-key cascade.
        $delete = $db->prepare('DELETE FROM cms_news WHERE id = :id');
        $delete->execute(['id' => $id]);

        jsonResponse([
            'success' => true,
            'message' => 'News item deleted successfully.',
        ]);
    }
} catch (PDOException $error) {
    if ($db->inTransaction()) {
        $db->rollBack();
    }

    // Duplicate slugs are expected user-correctable conflicts.
    if ($error->getCode() === '23000') {
        jsonResponse([
            'success' => false,
            'message' => 'This news slug is already in use. Please choose another slug.',
        ], 409);
    }

    error_log('FRPD News API database error: ' . $error->getMessage());

    jsonResponse([
        'success' => false,
        'message' => 'A database error occurred while processing the news item.',
    ], 500);
} catch (Throwable $error) {
    if ($db->inTransaction()) {
        $db->rollBack();
    }

    error_log('FRPD News API error: ' . $error->getMessage());

    jsonResponse([
        'success' => false,
        'message' => 'An unexpected error occurred.',
    ], 500);
}
