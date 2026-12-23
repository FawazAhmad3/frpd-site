<?php
/**
 * FRPD Public News API
 *
 * Public read-only endpoint. It returns published news only and exposes
 * only the requested language translation (with safe language fallbacks).
 *
 * GET /api/news/public.php
 * Optional query parameters: slug, category, q, language, page, per_page
 */

require_once __DIR__ . '/../../../app/config/database.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: public, max-age=60');

function publicNewsResponse(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
        header('Allow: GET');
        publicNewsResponse(['success' => false, 'message' => 'Method not allowed.'], 405);
    }

    $database = new Database();
    $db = $database->connect();

    $language = (string) ($_GET['language'] ?? 'en');
    $supportedLanguages = ['en', 'ar', 'fr', 'de', 'zh'];
    if (!in_array($language, $supportedLanguages, true)) {
        $language = 'en';
    }

    $slug = trim((string) ($_GET['slug'] ?? ''));
    $category = trim((string) ($_GET['category'] ?? ''));
    $search = trim((string) ($_GET['q'] ?? ''));

    $validCategories = [
        'announcement',
        'research_update',
        'press_release',
        'media_coverage',
        'achievement',
    ];

    if ($category !== '' && !in_array($category, $validCategories, true)) {
        publicNewsResponse(['success' => false, 'message' => 'Invalid category.'], 422);
    }

    // Detail request: only published news and its language fallback are returned.
    if ($slug !== '') {
        $stmt = $db->prepare("
            SELECT n.id, n.category, n.slug, n.featured_media_id, n.published_at,
                   t.language_code, t.title, t.summary, t.content,
                   t.seo_title, t.seo_description
            FROM cms_news n
            INNER JOIN cms_news_translations t ON t.news_id = n.id
            WHERE n.slug = :slug
              AND n.status = 'published'
              AND (n.published_at IS NULL OR n.published_at <= NOW())
              AND t.language_code IN (:language, 'en')
            ORDER BY CASE WHEN t.language_code = :preferred_language THEN 0
                          WHEN t.language_code = 'en' THEN 1 ELSE 2 END
            LIMIT 1
        ");
        $stmt->execute([
            'slug' => $slug,
            'language' => $language,
            'preferred_language' => $language,
        ]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$row) {
            publicNewsResponse(['success' => false, 'message' => 'News article not found.'], 404);
        }

        $translation = [
            'title' => $row['title'],
            'summary' => $row['summary'],
            'content' => $row['content'],
            'seo_title' => $row['seo_title'],
            'seo_description' => $row['seo_description'],
            'language_code' => $row['language_code'],
        ];
        unset($row['language_code'], $row['title'], $row['summary'], $row['content'], $row['seo_title'], $row['seo_description']);

        publicNewsResponse([
            'success' => true,
            'news' => $row + ['translation' => $translation],
        ]);
    }

    // List request: pagination is bounded; drafts and archived items are never exposed.
    $page = max(1, (int) ($_GET['page'] ?? 1));
    $perPage = min(24, max(1, (int) ($_GET['per_page'] ?? 9)));
    $offset = ($page - 1) * $perPage;

    $where = [
        "n.status = 'published'",
        '(n.published_at IS NULL OR n.published_at <= NOW())',
    ];
    $params = [
        'language' => $language,
        'preferred_language' => $language,
    ];

    if ($category !== '') {
        $where[] = 'n.category = :category';
        $params['category'] = $category;
    }

    if ($search !== '') {
        $where[] = '(t.title LIKE :search_title OR t.summary LIKE :search_summary)';
        $term = '%' . $search . '%';
        $params['search_title'] = $term;
        $params['search_summary'] = $term;
    }

    $whereSql = implode(' AND ', $where);

    $countSql = "
        SELECT COUNT(DISTINCT n.id)
        FROM cms_news n
        LEFT JOIN cms_news_translations t
          ON t.news_id = n.id
         AND t.language_code IN (:count_language, 'en')
        WHERE " . str_replace(
            ['t.title LIKE :search_title', 't.summary LIKE :search_summary'],
            ['COALESCE(t.title, \'\') LIKE :search_title', 'COALESCE(t.summary, \'\') LIKE :search_summary'],
            $whereSql
        );

    // Count-query parameters are kept separate from list-query parameters.
    $countParams = [];
    $countParams['count_language'] = $language;
    if ($category !== '') {
        $countParams['category'] = $category;
    }
    if ($search !== '') {
        $countParams['search_title'] = $term;
        $countParams['search_summary'] = $term;
    }
    $countStmt = $db->prepare($countSql);
    $countStmt->execute($countParams);
    $total = (int) $countStmt->fetchColumn();

    $listSql = "
        SELECT n.id, n.category, n.slug, n.featured_media_id, n.published_at, n.created_at,
               COALESCE(
                   MAX(CASE WHEN t.language_code = :preferred_title_language THEN t.title END),
                   MAX(CASE WHEN t.language_code = 'en' THEN t.title END),
                   MAX(t.title)
               ) AS title,
               COALESCE(
                   MAX(CASE WHEN t.language_code = :preferred_summary_language THEN t.summary END),
                   MAX(CASE WHEN t.language_code = 'en' THEN t.summary END),
                   MAX(t.summary)
               ) AS summary
        FROM cms_news n
        LEFT JOIN cms_news_translations t
          ON t.news_id = n.id
         AND t.language_code IN (:language, 'en')
        WHERE " . $whereSql . "
        GROUP BY n.id
        ORDER BY COALESCE(n.published_at, n.created_at) DESC, n.id DESC
        LIMIT :limit OFFSET :offset
    ";

    $listParams = $params;
    unset($listParams['preferred_language']);
    $listParams['preferred_title_language'] = $language;
    $listParams['preferred_summary_language'] = $language;
    $listStmt = $db->prepare($listSql);
    foreach ($listParams as $key => $value) {
        $listStmt->bindValue(':' . $key, $value);
    }
    $listStmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
    $listStmt->bindValue(':offset', $offset, PDO::PARAM_INT);
    $listStmt->execute();

    publicNewsResponse([
        'success' => true,
        'news' => $listStmt->fetchAll(PDO::FETCH_ASSOC),
        'pagination' => [
            'page' => $page,
            'per_page' => $perPage,
            'total' => $total,
            'total_pages' => max(1, (int) ceil($total / $perPage)),
        ],
    ]);
} catch (Throwable $error) {
    error_log('FRPD Public News API error: ' . $error->getMessage());
    publicNewsResponse(['success' => false, 'message' => 'Unable to load news at this time.'], 500);
}
