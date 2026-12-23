<?php
/**
 * FRPD CMS - Public Publications API
 *
 * GET /api/publications/public.php?language=en
 *
 * Public read-only endpoint.
 * Only published publications with a matching translation are returned.
 * Media URLs are exposed only for valid, linked cover images and PDFs.
 */

require_once __DIR__ . '/../../../app/config/app.php';
require_once __DIR__ . '/../../../app/config/database.php';

// This endpoint is intentionally public and read-only.
// Do not add CMS authentication requirements here.

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    jsonResponse([
        'success' => false,
        'message' => 'Method not allowed.'
    ], 405);
}

try {
    $allowedLanguages = ['en', 'ar', 'fr', 'de', 'zh'];

    $language = strtolower(trim((string) ($_GET['language'] ?? 'en')));

    if (!in_array($language, $allowedLanguages, true)) {
        $language = 'en';
    }

    $database = new Database();
    $db = $database->connect();

    $sql = "
        SELECT
            p.id,
            p.slug,
            p.author,
            p.publication_date,
            p.doi,
            p.isbn,
            c.category_key,
            c.name AS category_name,
            t.language_code,
            t.title,
            t.description,
            t.content,
            t.seo_title,
            t.seo_description,
            CASE
                WHEN cover_media.id IS NOT NULL
                 AND cover_media.mime_type IN ('image/jpeg', 'image/png', 'image/webp')
                THEN CONCAT('/api/publications/media-file.php?id=', cover_media.id)
                ELSE NULL
            END AS cover_url,
            CASE
                WHEN document_media.id IS NOT NULL
                 AND document_media.mime_type = 'application/pdf'
                THEN CONCAT('/api/publications/media-file.php?id=', document_media.id)
                ELSE NULL
            END AS document_url
        FROM cms_publications p
        INNER JOIN cms_publication_categories c
            ON c.id = p.category_id
        INNER JOIN cms_publication_translations t
            ON t.publication_id = p.id
        LEFT JOIN cms_media cover_media
            ON cover_media.id = p.cover_media_id
        LEFT JOIN cms_media document_media
            ON document_media.id = p.document_media_id
        WHERE p.status = 'published'
          AND t.language_code = :language
        ORDER BY
            p.publication_date DESC,
            p.id DESC
    ";

    $stmt = $db->prepare($sql);
    $stmt->execute(['language' => $language]);

    $publications = $stmt->fetchAll(PDO::FETCH_ASSOC);

    jsonResponse([
        'success' => true,
        'language' => $language,
        'total' => count($publications),
        'publications' => $publications
    ]);

} catch (Throwable $error) {

    error_log(
        'FRPD Public Publications API error: ' .
        $error->getMessage()
    );

    jsonResponse([
        'success' => false,
        'message' => 'Unable to load publications at this time.'
    ], 500);
}
