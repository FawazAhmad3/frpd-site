
<?php
/**
 * FRPD CMS - Authentication Manager
 *
 * Handles staff login, current-user lookup, and logout.
 * Uses the existing cms_users and cms_roles tables.
 */

require_once __DIR__ . '/../app/config/app.php';
require_once __DIR__ . '/../app/config/database.php';

class Auth
{
    private PDO $db;

    public function __construct()
    {
        $database = new Database();
        $this->db = $database->connect();
    }

    /**
     * Authenticate a staff member using email and password.
     */
    public function login(string $email, string $password): bool
    {
        $sql = "
            SELECT
                u.id,
                u.name,
                u.email,
                u.password_hash,
                u.is_active,
                u.role_id,
                r.name AS role_name
            FROM cms_users u
            INNER JOIN cms_roles r ON r.id = u.role_id
            WHERE u.email = :email
            LIMIT 1
        ";

        $statement = $this->db->prepare($sql);
        $statement->execute(['email' => $email]);

        $user = $statement->fetch();

        // Reject invalid, inactive, or incorrect accounts.
        if (
            !$user ||
            (int) $user['is_active'] !== 1 ||
            !password_verify($password, $user['password_hash'])
        ) {
            return false;
        }

        // Prevent session fixation after successful login.
        session_regenerate_id(true);

        // Store only necessary user information in the session.
        $_SESSION['user'] = [
            'id' => (int) $user['id'],
            'name' => $user['name'],
            'email' => $user['email'],
            'role_id' => (int) $user['role_id'],
            'role' => $user['role_name'],
        ];

        // Create a fresh CSRF token for the authenticated session.
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));

        return true;
    }

    /**
     * Return the currently authenticated staff member.
     */
    public function currentUser(): ?array
    {
        if (empty($_SESSION['user']['id'])) {
            return null;
        }

        // Recheck account status and role against the database.
        $sql = "
            SELECT
                u.id,
                u.name,
                u.email,
                u.role_id,
                r.name AS role_name
            FROM cms_users u
            INNER JOIN cms_roles r ON r.id = u.role_id
            WHERE u.id = :id
              AND u.is_active = 1
            LIMIT 1
        ";

        $statement = $this->db->prepare($sql);
        $statement->execute([
            'id' => (int) $_SESSION['user']['id']
        ]);

        $user = $statement->fetch();

        if (!$user) {
            $this->logout();
            return null;
        }

        return [
            'id' => (int) $user['id'],
            'name' => $user['name'],
            'email' => $user['email'],
            'role_id' => (int) $user['role_id'],
            'role' => $user['role_name'],
        ];
    }

    /**
     * Destroy the current authenticated session.
     */
    public function logout(): void
    {
        $_SESSION = [];

        if (ini_get('session.use_cookies')) {
            $cookie = session_get_cookie_params();

            setcookie(
                session_name(),
                '',
                [
                    'expires' => time() - 42000,
                    'path' => $cookie['path'],
                    'domain' => $cookie['domain'],
                    'secure' => $cookie['secure'],
                    'httponly' => $cookie['httponly'],
                    'samesite' => $cookie['samesite'] ?? 'Lax',
                ]
            );
        }

        session_destroy();
    }
}
