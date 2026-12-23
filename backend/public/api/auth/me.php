<?php
/**
 * FRPD CMS - Current User API
 *
 * Checks the current staff session.
 */

require_once __DIR__ . '/../../../auth/api-helper.php';

requireMethod('GET');

try {
    $auth = initializeAuth();

    $user = requireAuthenticatedUser($auth);

    jsonResponse([
        'success' => true,
        'user' => $user,
        'csrf_token' => getCsrfToken()
    ]);

} catch (Throwable $error) {
    error_log('FRPD current-user error: ' . $error->getMessage());

    jsonResponse([
        'success' => false,
        'message' => 'Unable to verify the current session.'
    ], 500);
}
