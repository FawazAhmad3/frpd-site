<?php
/**
 * FRPD CMS - CSRF Token Endpoint
 *
 * Provides a session-bound CSRF token before login.
 * Validates supplied origins and rejects cross-site browser requests.
 */

require_once __DIR__ . '/../../../app/config/app.php';
require_once __DIR__ . '/../../../auth/api-helper.php';

// Only allow GET requests.
requireMethod('GET');

// Read browser request metadata.
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$fetchSite = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? '';

// Validate an explicitly supplied Origin.
if ($origin !== '') {
    requireAllowedOrigin();
}

// Reject requests explicitly identified as cross-site.
if ($fetchSite === 'cross-site') {
    jsonResponse([
        'success' => false,
        'message' => 'Cross-site requests are not allowed.'
    ], 403);
}

// Start or resume the application session.
startAppSession();

// Generate or retrieve the session-bound CSRF token.
$csrfToken = getCsrfToken();

// Return the token without allowing browser caching.
jsonResponse([
    'success' => true,
    'csrf_token' => $csrfToken
]);
