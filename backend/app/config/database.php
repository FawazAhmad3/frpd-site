<?php
/**
 * FRPD CMS - Database Connection
 *
 * Supports local development and secure production
 * credentials loaded from the private configuration.
 */

// Load central application configuration first.
// This defines FRPD_APP_ENV and loads private configuration.
require_once __DIR__ . '/app.php';

class Database
{
    private string $charset = 'utf8mb4';

    public function connect(): PDO
    {
        $environment = FRPD_APP_ENV;

        if (!in_array($environment, ['development', 'production'], true)) {
            throw new RuntimeException(
                'Invalid application environment configuration.'
            );
        }

        if ($environment === 'production') {
            if (!function_exists('getPrivateDatabaseConfig')) {
                throw new RuntimeException(
                    'Production database configuration loader is unavailable.'
                );
            }

            $config = getPrivateDatabaseConfig();

            $host = $config['host'] ?? '';
            $database = $config['name'] ?? '';
            $username = $config['user'] ?? '';
            $password = $config['password'] ?? '';

            if (
                !is_string($host) || trim($host) === '' ||
                !is_string($database) || trim($database) === '' ||
                !is_string($username) || trim($username) === '' ||
                !is_string($password) || $password === ''
            ) {
                throw new RuntimeException(
                    'Production database configuration is incomplete.'
                );
            }
        } else {
            // Local development defaults only.
            $host = getenv('FRPD_DB_HOST') ?: '127.0.0.1';
            $port = getenv('FRPD_DB_PORT') ?: '3307';
            $database = getenv('FRPD_DB_NAME') ?: 'frpd_cms';
            $username = getenv('FRPD_DB_USER') ?: 'root';

            $password = getenv('FRPD_DB_PASSWORD');

            if ($password === false) {
                $password = '';
            }
        }

        $dsn = "mysql:host={$host};port=" . ($environment === 'production' ? 3306 : $port) . ";dbname={$database};charset={$this->charset}";

        $options = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ];

        return new PDO($dsn, $username, $password, $options);
    }
}