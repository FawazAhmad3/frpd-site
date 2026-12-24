<?php
/**
 * FRPD CMS - Application Configuration
 *
 * Central configuration for:
 * - Application environment
 * - Private production configuration
 * - Public application URL
 * - Allowed frontend origins
 * - JSON responses
 * - HTTP methods
 * - CSRF protection
 * - Secure session management
 */

// --------------------------------------------------
// 1. Session timeout settings
// --------------------------------------------------

define('APP_SESSION_NAME', 'FRPD_CMS_SESSION');
define('SESSION_IDLE_TIMEOUT', 1800);      // 30 minutes.
define('SESSION_ABSOLUTE_TIMEOUT', 28800); // 8 hours.


// --------------------------------------------------
// 2. Load private production configuration
// --------------------------------------------------

$privateConfigPath = '/home/frpdpk13/frpd-private/config.php';

$privateConfig = [];

if (is_file($privateConfigPath)) {
    $loadedConfig = require $privateConfigPath;

    if (!is_array($loadedConfig)) {
        throw new RuntimeException(
            'Invalid private application configuration.'
        );
    }

    $privateConfig = $loadedConfig;
}


// --------------------------------------------------
// 3. Validate application environment
// --------------------------------------------------

$appEnvironment = $privateConfig['app_env']
    ?? getenv('FRPD_APP_ENV')
    ?: 'development';

$appEnvironment = strtolower(trim((string) $appEnvironment));

if (!in_array($appEnvironment, ['development', 'production'], true)) {
    throw new RuntimeException(
        'Invalid application environment configuration.'
    );
}

define('FRPD_APP_ENV', $appEnvironment);


// --------------------------------------------------
// 3A. Public application URL
// --------------------------------------------------

$publicAppUrl = $privateConfig['app_url']
    ?? getenv('FRPD_APP_URL')
    ?: (
        FRPD_APP_ENV === 'production'
            ? 'https://frpd.pk'
            : 'http://localhost:5173'
    );

$publicAppUrl = rtrim(trim((string) $publicAppUrl), '/');

if (
    !filter_var($publicAppUrl, FILTER_VALIDATE_URL) ||
    !in_array(
        strtolower((string) parse_url($publicAppUrl, PHP_URL_SCHEME)),
        ['http', 'https'],
        true
    )
) {
    throw new RuntimeException(
        'Invalid public application URL configuration.'
    );
}

define('FRPD_PUBLIC_APP_URL', $publicAppUrl);


// --------------------------------------------------
// 4. Central allowed-origin configuration
// --------------------------------------------------

function getAllowedOrigins(): array
{
    if (FRPD_APP_ENV === 'production') {
        return [
            'https://frpd.pk',
            'https://www.frpd.pk',
        ];
    }

    return [
        'http://localhost:5173',
        'http://localhost:5174',
        'http://192.168.1.2:5173',
    ];
}


// --------------------------------------------------
// 5. Get private database configuration
// --------------------------------------------------

function getPrivateDatabaseConfig(): array
{
    global $privateConfig;

    return $privateConfig['database'] ?? [];
}


// --------------------------------------------------
// 6. Start and validate application session
// --------------------------------------------------

function startAppSession(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.use_trans_sid', '0');

    // Detect HTTPS for secure cookie configuration.
    $isHttps = (
        FRPD_APP_ENV === 'production' ||
        (
             isset($_SERVER['HTTPS']) &&
             $_SERVER['HTTPS'] !== '' &&
             strtolower((string) $_SERVER['HTTPS']) !== 'off'
        )
    );

    session_name(APP_SESSION_NAME);

    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);

    session_start();

    $now = time();

    // Record when the session was first created.
    if (!isset($_SESSION['created_at'])) {
        $_SESSION['created_at'] = $now;
        $_SESSION['last_activity'] = $now;
        return;
    }

    $createdAt = (int) $_SESSION['created_at'];
    $lastActivity = (int) ($_SESSION['last_activity'] ?? 0);

    // Reject sessions exceeding either timeout.
    $idleExpired = ($now - $lastActivity) > SESSION_IDLE_TIMEOUT;
    $absoluteExpired = ($now - $createdAt) > SESSION_ABSOLUTE_TIMEOUT;

    if ($idleExpired || $absoluteExpired) {
        // Clear expired session data.
        $_SESSION = [];

        // Expire the existing session cookie.
        if (ini_get('session.use_cookies')) {
            $cookie = session_get_cookie_params();

            setcookie(session_name(), '', [
                'expires' => $now - 42000,
                'path' => $cookie['path'],
                'domain' => $cookie['domain'],
                'secure' => $cookie['secure'],
                'httponly' => $cookie['httponly'],
                'samesite' => $cookie['samesite'] ?? 'Lax',
            ]);
        }

        // Destroy the old session and create a new session ID.
        session_destroy();
        session_id('');
        session_start();

        $_SESSION['created_at'] = $now;
        $_SESSION['last_activity'] = $now;

        return;
    }

    // Update activity while the session remains valid.
    $_SESSION['last_activity'] = $now;
}


// --------------------------------------------------
// 7. Return a consistent JSON response
// --------------------------------------------------

function jsonResponse(array $data, int $statusCode = 200): void
{
    http_response_code($statusCode);

    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');

    echo json_encode(
        $data,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );

    exit;
}


// --------------------------------------------------
// 8. Ensure the expected HTTP method
// --------------------------------------------------

function requireMethod(string $method): void
{
    if ($_SERVER['REQUEST_METHOD'] !== $method) {
        header('Allow: ' . $method);

        jsonResponse([
            'success' => false,
            'message' => 'Method not allowed.'
        ], 405);
    }
}


// --------------------------------------------------
// 9. Read and decode JSON request body
// --------------------------------------------------

function getJsonInput(): array
{
    $rawInput = file_get_contents('php://input');

    if ($rawInput === false || $rawInput === '') {
        return [];
    }

    $data = json_decode($rawInput, true);

    if (!is_array($data)) {
        jsonResponse([
            'success' => false,
            'message' => 'Invalid JSON request.'
        ], 400);
    }

    return $data;
}


// --------------------------------------------------
// 10. Generate or retrieve CSRF token
// --------------------------------------------------

function getCsrfToken(): string
{
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }

    return $_SESSION['csrf_token'];
}


// --------------------------------------------------
// 11. Verify CSRF token
// --------------------------------------------------

function verifyCsrfToken(): void
{
    $submittedToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    $sessionToken = $_SESSION['csrf_token'] ?? '';

    if (
        !is_string($submittedToken) ||
        $sessionToken === '' ||
        !hash_equals($sessionToken, $submittedToken)
    ) {
        jsonResponse([
            'success' => false,
            'message' => 'Invalid security token. Refresh and try again.'
        ], 403);
    }
}
