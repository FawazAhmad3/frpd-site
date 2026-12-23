<?php
/**
 * FRPD CMS - Staff Login API
 *
 * Security features:
 * - POST-only requests
 * - Strict Origin validation
 * - Session-bound CSRF protection
 * - Database-backed login rate limiting
 * - Password validation
 * - Secure session regeneration through Auth::login()
 */

require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../auth/LoginRateLimiter.php';

// Only accept POST requests.
requireMethod('POST');

// Start the application session.
startAppSession();

try {

    // 1. Validate the request Origin using central configuration.
    requireAllowedOrigin();

    // --------------------------------------------------
    // 2. Verify the session-bound CSRF token.
    // --------------------------------------------------

    verifyCsrfToken();

    // --------------------------------------------------
    // 3. Initialize authentication and rate limiting.
    // --------------------------------------------------

    $auth = new Auth();
    $rateLimiter = new LoginRateLimiter();

    // Read JSON credentials.
    $input = getJsonInput();

    $email = trim($input['email'] ?? '');
    $password = $input['password'] ?? '';

    // Validate submitted credentials.
    if (
        !is_string($email) ||
        !filter_var($email, FILTER_VALIDATE_EMAIL) ||
        !is_string($password) ||
        $password === '' ||
        strlen($password) > 4096
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'Please enter a valid email and password.'
        ], 422);
    }

    // Obtain the connecting IP address.
    // Do not trust forwarded IP headers without a trusted proxy.
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';

    // --------------------------------------------------
    // 4. Check the database-backed rate limit.
    // --------------------------------------------------

    if ($rateLimiter->isBlocked($email, $ip)) {
        header('Retry-After: 900');

        jsonResponse([
            'success' => false,
            'message' => 'Too many attempts. Please try again in 15 minutes.'
        ], 429);
    }

    // --------------------------------------------------
    // 5. Authenticate the staff member.
    // --------------------------------------------------

    if (!$auth->login($email, $password)) {
        $rateLimiter->recordFailure($email, $ip);

        jsonResponse([
            'success' => false,
            'message' => 'Invalid email or password.'
        ], 401);
    }

    // Clear failed attempts after successful authentication.
    $rateLimiter->clear($email, $ip);

    // --------------------------------------------------
    // 6. Return the authenticated user and new CSRF token.
    // --------------------------------------------------

    jsonResponse([
        'success' => true,
        'message' => 'Login successful.',
        'user' => $auth->currentUser(),
        'csrf_token' => getCsrfToken()
    ]);

} catch (Throwable $error) {
    // Log technical details privately.
    error_log('FRPD login error: ' . $error->getMessage());

    jsonResponse([
        'success' => false,
        'message' => 'A server error occurred during login.'
    ], 500);
}
