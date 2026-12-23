<?php
/**
 * FRPD CMS - Staff Logout API
 *
 * Ends the authenticated staff session securely.
 */

require_once __DIR__ . '/../../../auth/api-helper.php';

// Only accept POST requests.
requireMethod('POST');

try {
    // Initialize authentication.
    $auth = initializeAuth();

    // Require an authenticated staff account.
    requireAuthenticatedUser($auth);

    // Validate Origin and session-bound CSRF token.
    requireCsrfProtection();

    // Destroy the authenticated session.
    $auth->logout();

    jsonResponse([
        'success' => true,
        'message' => 'Logout successful.'
    ]);

} catch (Throwable $error) {
    // Log technical details privately.
    error_log('FRPD logout error: ' . $error->getMessage());

    jsonResponse([
        'success' => false,
        'message' => 'Unable to complete logout.'
    ], 500);
}
