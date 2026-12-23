
-- =========================================================
-- FRPD CMS - Initial Database Schema
-- Database: frpd_cms
-- Character set: utf8mb4 (Arabic, Chinese and other languages)
-- =========================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------
-- 1. Languages
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS cms_languages (
    code VARCHAR(5) PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    is_rtl TINYINT(1) NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO cms_languages (code, name, is_rtl) VALUES
('en', 'English', 0),
('ar', 'Arabic', 1),
('fr', 'French', 0),
('de', 'German', 0),
('zh', 'Chinese', 0);

-- ---------------------------------------------------------
-- 2. Staff roles and permissions
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS cms_roles (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    description VARCHAR(255) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_permissions (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    permission_key VARCHAR(100) NOT NULL UNIQUE,
    description VARCHAR(255) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_role_permissions (
    role_id INT UNSIGNED NOT NULL,
    permission_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (role_id, permission_id),
    FOREIGN KEY (role_id) REFERENCES cms_roles(id) ON DELETE CASCADE,
    FOREIGN KEY (permission_id) REFERENCES cms_permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    role_id INT UNSIGNED NOT NULL,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(190) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (role_id) REFERENCES cms_roles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO cms_roles (name, description) VALUES
('Super Administrator', 'Complete system access and control'),
('Administrator', 'Full CMS administration access'),
('Editor', 'Manage and publish website content'),
('Author', 'Create and manage own content'),
('Contributor', 'Create and edit assigned content');

-- ---------------------------------------------------------
-- 3. Media library
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS cms_media (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    original_name VARCHAR(255) NOT NULL,
    stored_name VARCHAR(255) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    file_size BIGINT UNSIGNED NOT NULL,
    uploaded_by INT UNSIGNED NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (uploaded_by) REFERENCES cms_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------
-- 4. Publications - one centralized table, six categories
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS cms_publication_categories (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    category_key VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO cms_publication_categories (category_key, name) VALUES
('blog', 'Blogs'),
('report', 'Reports'),
('article', 'Articles'),
('policy_brief', 'Policy Briefs'),
('magazine', 'Magazines'),
('book', 'Books');

CREATE TABLE IF NOT EXISTS cms_publications (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    category_id INT UNSIGNED NOT NULL,
    slug VARCHAR(190) NOT NULL UNIQUE,
    author VARCHAR(190) NULL,
    publication_date DATE NULL,
    doi VARCHAR(190) NULL,
    isbn VARCHAR(50) NULL,
    cover_media_id BIGINT UNSIGNED NULL,
    document_media_id BIGINT UNSIGNED NULL,
    status ENUM('draft', 'published', 'archived') NOT NULL DEFAULT 'draft',
    created_by INT UNSIGNED NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES cms_publication_categories(id),
    FOREIGN KEY (cover_media_id) REFERENCES cms_media(id) ON DELETE SET NULL,
    FOREIGN KEY (document_media_id) REFERENCES cms_media(id) ON DELETE SET NULL,
    FOREIGN KEY (created_by) REFERENCES cms_users(id) ON DELETE SET NULL,
    INDEX idx_publication_status (status),
    INDEX idx_publication_date (publication_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_publication_translations (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    publication_id BIGINT UNSIGNED NOT NULL,
    language_code VARCHAR(5) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NULL,
    content LONGTEXT NULL,
    seo_title VARCHAR(255) NULL,
    seo_description TEXT NULL,
    UNIQUE KEY unique_publication_language (publication_id, language_code),
    FOREIGN KEY (publication_id) REFERENCES cms_publications(id) ON DELETE CASCADE,
    FOREIGN KEY (language_code) REFERENCES cms_languages(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------
-- 5. News and Media Centre
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS cms_news (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    category ENUM(
        'announcement',
        'research_update',
        'press_release',
        'media_coverage',
        'achievement'
    ) NOT NULL,
    slug VARCHAR(190) NOT NULL UNIQUE,
    featured_media_id BIGINT UNSIGNED NULL,
    published_at DATETIME NULL,
    status ENUM('draft', 'published', 'archived') NOT NULL DEFAULT 'draft',
    created_by INT UNSIGNED NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (featured_media_id) REFERENCES cms_media(id) ON DELETE SET NULL,
    FOREIGN KEY (created_by) REFERENCES cms_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_news_translations (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    news_id BIGINT UNSIGNED NOT NULL,
    language_code VARCHAR(5) NOT NULL,
    title VARCHAR(255) NOT NULL,
    summary TEXT NULL,
    content LONGTEXT NULL,
    seo_title VARCHAR(255) NULL,
    seo_description TEXT NULL,
    UNIQUE KEY unique_news_language (news_id, language_code),
    FOREIGN KEY (news_id) REFERENCES cms_news(id) ON DELETE CASCADE,
    FOREIGN KEY (language_code) REFERENCES cms_languages(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------
-- 6. Events
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS cms_events (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(190) NOT NULL UNIQUE,
    event_type VARCHAR(100) NULL,
    start_date DATETIME NULL,
    end_date DATETIME NULL,
    location VARCHAR(255) NULL,
    registration_url VARCHAR(500) NULL,
    featured_media_id BIGINT UNSIGNED NULL,
    status ENUM('draft', 'published', 'archived') NOT NULL DEFAULT 'draft',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (featured_media_id) REFERENCES cms_media(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_event_translations (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    event_id BIGINT UNSIGNED NOT NULL,
    language_code VARCHAR(5) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description LONGTEXT NULL,
    UNIQUE KEY unique_event_language (event_id, language_code),
    FOREIGN KEY (event_id) REFERENCES cms_events(id) ON DELETE CASCADE,
    FOREIGN KEY (language_code) REFERENCES cms_languages(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------
-- 7. Careers
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS cms_careers (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(190) NOT NULL UNIQUE,
    employment_type VARCHAR(100) NULL,
    location VARCHAR(190) NULL,
    application_url VARCHAR(500) NULL,
    deadline DATE NULL,
    status ENUM('draft', 'published', 'closed', 'archived') NOT NULL DEFAULT 'draft',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_career_translations (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    career_id BIGINT UNSIGNED NOT NULL,
    language_code VARCHAR(5) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description LONGTEXT NULL,
    UNIQUE KEY unique_career_language (career_id, language_code),
    FOREIGN KEY (career_id) REFERENCES cms_careers(id) ON DELETE CASCADE,
    FOREIGN KEY (language_code) REFERENCES cms_languages(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------
-- 8. Certificate verification
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS cms_certificates (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    certificate_number VARCHAR(100) NOT NULL UNIQUE,
    verification_token CHAR(64) NOT NULL UNIQUE,
    holder_name VARCHAR(190) NOT NULL,
    programme_name VARCHAR(255) NOT NULL,
    issue_date DATE NOT NULL,
    expiry_date DATE NULL,
    certificate_media_id BIGINT UNSIGNED NOT NULL,
    status ENUM('valid', 'revoked', 'expired') NOT NULL DEFAULT 'valid',
    created_by INT UNSIGNED NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (certificate_media_id) REFERENCES cms_media(id),
    FOREIGN KEY (created_by) REFERENCES cms_users(id) ON DELETE SET NULL,
    INDEX idx_certificate_holder (holder_name),
    INDEX idx_certificate_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
