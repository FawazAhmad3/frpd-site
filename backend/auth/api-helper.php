
<?php
/**
 * FRPD CMS - API Authentication Helper
 *
 * Shared functions for authentication, authorization,
 * and protection of state-changing API requests.
 */

require_once __DIR__ . '/Auth.php';

/**
 * Start the application session and create an Auth instance.
 */
function initializeAuth(): Auth
{
    startAppSession();

    return new Auth();
}

/**
 * Require an authenticated and active staff account.
 */
function requireAuthenticatedUser(Auth $auth): array
{
    $user = $auth->currentUser();

    if (!$user) {
        jsonResponse([
            'success' => false,
            'message' => 'Authentication required.'
        ], 401);
    }

    return $user;
}

/**
 * Require a specific staff role.
 */
function requireRole(array $user, array $allowedRoles): void
{
    if (
        !isset($user['role']) ||
        !in_array($user['role'], $allowedRoles, true)
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'You do not have permission to perform this action.'
        ], 403);
    }
}


/**
 * Validate the request Origin against the centrally configured origins.
 */
function requireAllowedOrigin(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';

    $allowedOrigins = getAllowedOrigins();

    if (
        $origin === '' ||
        !in_array($origin, $allowedOrigins, true)
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'Request origin not allowed.'
        ], 403);
    }
}



/**
 * Protect state-changing API requests.
 *
 * Use this for POST, PUT, PATCH, and DELETE endpoints.
 */
function requireCsrfProtection(): void
{
    requireAllowedOrigin();
    verifyCsrfToken();
}
