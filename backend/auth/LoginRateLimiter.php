
<?php
/**
 * FRPD CMS - Database-backed Login Rate Limiter
 *
 * Tracks failed login attempts without relying on PHP sessions.
 * Stores hashed identifiers rather than raw email addresses or IPs.
 */

require_once __DIR__ . '/../app/config/database.php';

class LoginRateLimiter
{
    private PDO $db;

    private const MAX_ATTEMPTS = 5;
    private const WINDOW_SECONDS = 900; // 15 minutes.
    private const LOCK_SECONDS = 900;   // 15 minutes.

    public function __construct()
    {
        $database = new Database();
        $this->db = $database->connect();
    }

    /**
     * Generate a privacy-conscious identifier for an email/IP pair.
     */
    private function getBucketKey(string $email, string $ip): string
    {
        $identifier = strtolower(trim($email)) . '|' . $ip;

        return hash('sha256', $identifier);
    }

    /**
     * Check whether this email/IP combination is temporarily blocked.
     */
    public function isBlocked(string $email, string $ip): bool
    {
        $key = $this->getBucketKey($email, $ip);

        $statement = $this->db->prepare("
            SELECT locked_until
            FROM cms_login_rate_limits
            WHERE bucket_key = :bucket_key
            LIMIT 1
        ");

        $statement->execute(['bucket_key' => $key]);

        $lockedUntil = $statement->fetchColumn();

        if (!$lockedUntil) {
            return false;
        }

        $lockTime = strtotime($lockedUntil . ' UTC');

        return $lockTime !== false && $lockTime > time();
    }

    /**
     * Record a failed login attempt and apply the temporary lock.
     */
    public function recordFailure(string $email, string $ip): void
    {
        $key = $this->getBucketKey($email, $ip);

        $now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $nowString = $now->format('Y-m-d H:i:s');

        $this->db->beginTransaction();

        try {
            // Create the tracking row if this is a new identifier.
            $insert = $this->db->prepare("
                INSERT IGNORE INTO cms_login_rate_limits
                    (bucket_key, attempt_count, window_started_at)
                VALUES
                    (:bucket_key, 0, :window_started_at)
            ");

            $insert->execute([
                'bucket_key' => $key,
                'window_started_at' => $nowString,
            ]);

            // Lock the row to prevent concurrent requests bypassing the limit.
            $select = $this->db->prepare("
                SELECT attempt_count, window_started_at
                FROM cms_login_rate_limits
                WHERE bucket_key = :bucket_key
                FOR UPDATE
            ");

            $select->execute(['bucket_key' => $key]);
            $record = $select->fetch();

            $windowStarted = new DateTimeImmutable(
                $record['window_started_at'],
                new DateTimeZone('UTC')
            );

            // Start a fresh window if the previous 15-minute window expired.
            if (($now->getTimestamp() - $windowStarted->getTimestamp())
                >= self::WINDOW_SECONDS) {
                $attemptCount = 1;
                $windowStartedAt = $nowString;
            } else {
                $attemptCount = (int) $record['attempt_count'] + 1;
                $windowStartedAt = $record['window_started_at'];
            }

            // Lock the identifier after five failed attempts.
            $lockedUntil = $attemptCount >= self::MAX_ATTEMPTS
                ? $now->modify('+' . self::LOCK_SECONDS . ' seconds')
                    ->format('Y-m-d H:i:s')
                : null;

            $update = $this->db->prepare("
                UPDATE cms_login_rate_limits
                SET
                    attempt_count = :attempt_count,
                    window_started_at = :window_started_at,
                    locked_until = :locked_until
                WHERE bucket_key = :bucket_key
            ");

            $update->execute([
                'attempt_count' => $attemptCount,
                'window_started_at' => $windowStartedAt,
                'locked_until' => $lockedUntil,
                'bucket_key' => $key,
            ]);

            $this->db->commit();

        } catch (Throwable $error) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw $error;
        }
    }

    /**
     * Clear the failed-attempt record after successful authentication.
     */
    public function clear(string $email, string $ip): void
    {
        $key = $this->getBucketKey($email, $ip);

        $statement = $this->db->prepare("
            DELETE FROM cms_login_rate_limits
            WHERE bucket_key = :bucket_key
        ");

        $statement->execute(['bucket_key' => $key]);
    }
}
