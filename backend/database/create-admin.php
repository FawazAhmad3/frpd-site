<?php
/**
 * FRPD CMS - First Super Administrator Setup
 *
 * This script must run from the command line only.
 * It creates the first Super Administrator account securely.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("Access denied. Run this script from the command line.\n");
}

require_once __DIR__ . '/../app/config/database.php';

// Read administrator details from temporary environment variables.
$name = trim(getenv('FRPD_ADMIN_NAME') ?: '');
$email = trim(getenv('FRPD_ADMIN_EMAIL') ?: '');
$password = getenv('FRPD_ADMIN_PASSWORD') ?: '';

// Validate administrator information.
if ($name === '' || strlen($name) > 150) {
    exit("Invalid administrator name.\n");
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    exit("Invalid email address.\n");
}

if (strlen($password) < 12 || strlen($password) > 4096) {
    exit("Password must contain at least 12 characters.\n");
}

try {
    $database = new Database();
    $db = $database->connect();

    // Find the Super Administrator role already inserted by schema.sql.
    $roleStatement = $db->prepare(
        "SELECT id FROM cms_roles WHERE name = :role LIMIT 1"
    );

    $roleStatement->execute(['role' => 'Super Administrator']);
    $role = $roleStatement->fetch();

    if (!$role) {
        exit("Super Administrator role not found. Check your database schema.\n");
    }

    // Prevent creating multiple Super Administrator accounts.
    $adminCountStatement = $db->query("
        SELECT COUNT(*)
        FROM cms_users u
        INNER JOIN cms_roles r ON r.id = u.role_id
        WHERE r.name = 'Super Administrator'
    ");

    if ((int) $adminCountStatement->fetchColumn() > 0) {
        exit("A Super Administrator account already exists.\n");
    }

    // Prevent duplicate email addresses.
    $existingStatement = $db->prepare(
        "SELECT id FROM cms_users WHERE email = :email LIMIT 1"
    );

    $existingStatement->execute(['email' => $email]);

    if ($existingStatement->fetch()) {
        exit("An account with this email already exists.\n");
    }

    // Hash the password before storing it.
    $passwordHash = password_hash($password, PASSWORD_DEFAULT);

    if ($passwordHash === false) {
        exit("Password hashing failed.\n");
    }

    // Insert the new Super Administrator account.
    $insertStatement = $db->prepare("
        INSERT INTO cms_users (
            role_id,
            name,
            email,
            password_hash,
            is_active
        ) VALUES (
            :role_id,
            :name,
            :email,
            :password_hash,
            1
        )
    ");

    $insertStatement->execute([
        'role_id' => $role['id'],
        'name' => $name,
        'email' => $email,
        'password_hash' => $passwordHash
    ]);

    echo "Super Administrator account created successfully.\n";
    echo "Name: {$name}\n";
    echo "Email: {$email}\n";
    echo "Role: Super Administrator\n";
    echo "Password: Stored securely as a hash.\n";

} catch (PDOException $error) {
    error_log('FRPD administrator setup error: ' . $error->getMessage());
    exit("Database error. Check the PHP error log.\n");
}
