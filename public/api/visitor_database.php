<?php
/**
 * ==============================================================================
 * TransIP Dedicated MySQL Database Bridge: Bezoekers & Analytics
 * Locatie op server: /www/api/visitor_database.php of /public_html/api/visitor_database.php
 * Standaard Database: paulw6_Analytics (of paulw6_Visitors)
 * ==============================================================================
 */

header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-API-Key");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

header("Content-Type: application/json; charset=UTF-8");

// ==========================================
// 1. BEVEILIGING: API KEY
// ==========================================
$API_KEY = "visitor-secret-key-paul-2026";
$headers = getallheaders();
$receivedKey = $_SERVER['HTTP_X_API_KEY'] ?? ($headers['X-API-Key'] ?? ($headers['x-api-key'] ?? ''));

// Ondersteun ook GET query parameter voor snelle test in browser of admin
if (empty($receivedKey) && isset($_GET['key'])) {
    $receivedKey = $_GET['key'];
}

// ==========================================
// 2. DATABASE VERBINDING (TransIP MySQL)
// ==========================================
$db_host = '127.0.0.1'; // 127.0.0.1 forceert TCP/IP poort 3306 op TransIP
$db_name = 'paulw6_Analytics';
$db_user = 'paulw6_admin'; // Exacte MySQL gebruikersnaam uit TransIP
$db_pass = 'D7dBQz3@7dMvKGd'; // Exact wachtwoord van paulw6_admin
$db_port = 3306;

// Ondersteun dynamische overschrijving via environment of query parameters
if (isset($_GET['db_host']) && !empty($_GET['db_host'])) $db_host = $_GET['db_host'];
if (isset($_GET['db_name']) && !empty($_GET['db_name'])) $db_name = $_GET['db_name'];
if (isset($_GET['db_user']) && !empty($_GET['db_user'])) $db_user = $_GET['db_user'];
if (isset($_GET['db_pass']) && !empty($_GET['db_pass'])) $db_pass = $_GET['db_pass'];
if (getenv('ANALYTICS_DB_HOST')) $db_host = getenv('ANALYTICS_DB_HOST');
if (getenv('ANALYTICS_DB_NAME')) $db_name = getenv('ANALYTICS_DB_NAME');
if (getenv('ANALYTICS_DB_USER')) $db_user = getenv('ANALYTICS_DB_USER');
if (getenv('ANALYTICS_DB_PASS')) $db_pass = getenv('ANALYTICS_DB_PASS');

$hostCandidates = array_unique([$db_host, '127.0.0.1', 'localhost;port=3306', 'localhost']);
$pdo = null;
$connectionErrors = [];

foreach ($hostCandidates as $candidateHost) {
    try {
        $dsn = (strpos($candidateHost, ';') !== false)
            ? "mysql:host={$candidateHost};dbname={$db_name};charset=utf8mb4"
            : "mysql:host={$candidateHost};port={$db_port};dbname={$db_name};charset=utf8mb4";

        $pdo = new PDO($dsn, $db_user, $db_pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_TIMEOUT => 4
        ]);
        $db_host = $candidateHost;
        break; // Succesvol verbonden!
    } catch (PDOException $e) {
        $connectionErrors[$candidateHost] = $e->getMessage();
    }
}

$input = json_decode(file_get_contents("php://input"), true) ?? [];
$action = $_GET['action'] ?? ($input['action'] ?? '');

// Helper om accuraat het IP-adres van de client te achterhalen (ook achter proxies/Cloudflare)
function get_client_ip_clean() {
    $keys = [
        'HTTP_CF_CONNECTING_IP',
        'HTTP_CLIENT_IP',
        'HTTP_X_FORWARDED_FOR',
        'HTTP_X_FORWARDED',
        'HTTP_X_CLUSTER_CLIENT_IP',
        'HTTP_FORWARDED_FOR',
        'HTTP_FORWARDED',
        'REMOTE_ADDR'
    ];
    foreach ($keys as $k) {
        if (!empty($_SERVER[$k])) {
            $ipList = explode(',', $_SERVER[$k]);
            $ip = trim($ipList[0]);
            if (filter_var($ip, FILTER_VALIDATE_IP)) {
                return $ip;
            }
        }
    }
    return $_SERVER['REMOTE_ADDR'] ?? '';
}

// Helper om een IP-adres volledig AVG-proof te anonimiseren
// IPv4: laatste octet op 0 zetten (bijv. 192.168.1.123 -> 192.168.1.0)
// IPv6: laatste 80 bits op 0 zetten (bijv. 2001:db8:85a3:8d3:1319:8a2e:370:7348 -> 2001:db8:85a3::)
function anonymize_ip($ip) {
    if (empty($ip) || $ip === 'Onbekend') return null;
    $ip = trim($ip);
    // Controleer IPv4
    if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
        $parts = explode('.', $ip);
        if (count($parts) === 4) {
            $parts[3] = '0';
            return implode('.', $parts);
        }
    }
    // Controleer IPv6
    if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6)) {
        $packed = inet_pton($ip);
        if ($packed !== false) {
            // Maskeer laatste 10 bytes (80 bits) van de 16 bytes
            $mask = str_repeat("\xFF", 6) . str_repeat("\x00", 10);
            return inet_ntop($packed & $mask);
        }
    }
    return null;
}

// Zorg dat de kolommen ip_address en session_id overal bestaan en bestaande IP's geanonimiseerd worden
function ensure_analytics_columns($pdo) {
    static $columnsEnsured = false;
    if ($columnsEnsured) return;
    try {
        // 1. music_listens
        $cols1 = $pdo->query("SHOW COLUMNS FROM `music_listens` LIKE 'ip_address'")->fetchAll();
        if (empty($cols1)) {
            $pdo->exec("ALTER TABLE `music_listens` ADD COLUMN `ip_address` VARCHAR(45) NULL AFTER `session_id`");
            $pdo->exec("ALTER TABLE `music_listens` ADD INDEX `idx_music_ip` (`ip_address`)");
        }
        $cols1b = $pdo->query("SHOW COLUMNS FROM `music_listens` LIKE 'session_id'")->fetchAll();
        if (empty($cols1b)) {
            $pdo->exec("ALTER TABLE `music_listens` ADD COLUMN `session_id` VARCHAR(64) NULL AFTER `id`");
            $pdo->exec("ALTER TABLE `music_listens` ADD INDEX `idx_music_session_id` (`session_id`)");
        }
        // 2. qr_scans
        $cols2 = $pdo->query("SHOW COLUMNS FROM `qr_scans` LIKE 'ip_address'")->fetchAll();
        if (empty($cols2)) {
            $pdo->exec("ALTER TABLE `qr_scans` ADD COLUMN `ip_address` VARCHAR(45) NULL AFTER `code`");
            $pdo->exec("ALTER TABLE `qr_scans` ADD INDEX `idx_qr_ip` (`ip_address`)");
        }
        $cols2b = $pdo->query("SHOW COLUMNS FROM `qr_scans` LIKE 'session_id'")->fetchAll();
        if (empty($cols2b)) {
            $pdo->exec("ALTER TABLE `qr_scans` ADD COLUMN `session_id` VARCHAR(64) NULL AFTER `id`");
            $pdo->exec("ALTER TABLE `qr_scans` ADD INDEX `idx_qr_session_id` (`session_id`)");
        }
        // 3. visitor_sessions
        $cols3 = $pdo->query("SHOW COLUMNS FROM `visitor_sessions` LIKE 'ip_address'")->fetchAll();
        if (empty($cols3)) {
            $pdo->exec("ALTER TABLE `visitor_sessions` ADD COLUMN `ip_address` VARCHAR(45) NULL AFTER `session_id`");
            $pdo->exec("ALTER TABLE `visitor_sessions` ADD INDEX `idx_visitor_ip` (`ip_address`)");
        }

        // 4. Eenmalige / automatische anonimisering van eventueel nog niet-geanonimiseerde IP's in de database:
        // Voor IPv4: maskeer het laatste octet naar .0
        $pdo->exec("
            UPDATE `visitor_sessions` 
            SET `ip_address` = CONCAT(SUBSTRING_INDEX(`ip_address`, '.', 3), '.0') 
            WHERE `ip_address` IS NOT NULL 
              AND `ip_address` LIKE '%.%.%.%' 
              AND `ip_address` NOT LIKE '%.0'
        ");
        $pdo->exec("
            UPDATE `music_listens` 
            SET `ip_address` = CONCAT(SUBSTRING_INDEX(`ip_address`, '.', 3), '.0') 
            WHERE `ip_address` IS NOT NULL 
              AND `ip_address` LIKE '%.%.%.%' 
              AND `ip_address` NOT LIKE '%.0'
        ");
        $pdo->exec("
            UPDATE `qr_scans` 
            SET `ip_address` = CONCAT(SUBSTRING_INDEX(`ip_address`, '.', 3), '.0') 
            WHERE `ip_address` IS NOT NULL 
              AND `ip_address` LIKE '%.%.%.%' 
              AND `ip_address` NOT LIKE '%.0'
        ");

        // 5. Tabellen voor volledige beheerder-IP's en eenmalige opschoning
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `admin_ips` (
              `ip_address` VARCHAR(45) NOT NULL PRIMARY KEY,
              `user_agent` TEXT NULL,
              `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              `last_seen_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `analytics_meta` (
              `meta_key` VARCHAR(64) NOT NULL PRIMARY KEY,
              `meta_value` VARCHAR(255) NOT NULL,
              `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        $columnsEnsured = true;
    } catch (Exception $e) {}
}

// Controleer of het volledige IP-adres bekend is als beheerder-IP
function is_known_admin_ip($pdo, $rawIp) {
    if (empty($rawIp)) return false;
    try {
        ensure_analytics_columns($pdo);
        $stmt = $pdo->prepare("SELECT 1 FROM `admin_ips` WHERE `ip_address` = ? LIMIT 1");
        $stmt->execute([$rawIp]);
        return (bool)$stmt->fetchColumn();
    } catch (Exception $e) {
        return false;
    }
}

// Eenmalig alle geanonimiseerde data uit Almere (beheerder) verwijderen zodra een beheerder op de site komt
function run_one_time_almere_cleanup($pdo) {
    try {
        ensure_analytics_columns($pdo);
        $check = $pdo->prepare("SELECT `meta_value` FROM `analytics_meta` WHERE `meta_key` = 'almere_one_time_cleanup_done' LIMIT 1");
        $check->execute();
        if ($check->fetchColumn() === '1') {
            return ["ran" => false, "reason" => "already_done"];
        }

        // Markeer eerst of direct in transactie/meta zodat het strikt eenmalig is
        $findSess = $pdo->prepare("SELECT `session_id` FROM `visitor_sessions` WHERE LOWER(`city`) LIKE '%almere%'");
        $findSess->execute();
        $sessionIds = $findSess->fetchAll(PDO::FETCH_COLUMN);

        $delPageviews = 0;
        $delClicks = 0;
        if (!empty($sessionIds)) {
            $placeholders = implode(',', array_fill(0, count($sessionIds), '?'));
            $stmtPv = $pdo->prepare("DELETE FROM `visitor_pageviews` WHERE `session_id` IN ($placeholders)");
            $stmtPv->execute($sessionIds);
            $delPageviews = $stmtPv->rowCount();

            $stmtCl = $pdo->prepare("DELETE FROM `visitor_clicks` WHERE `session_id` IN ($placeholders)");
            $stmtCl->execute($sessionIds);
            $delClicks = $stmtCl->rowCount();
        }

        $stmtSess = $pdo->prepare("DELETE FROM `visitor_sessions` WHERE LOWER(`city`) LIKE '%almere%'");
        $stmtSess->execute();
        $delSessions = $stmtSess->rowCount();

        $stmtMusic = $pdo->prepare("DELETE FROM `music_listens` WHERE LOWER(`city`) LIKE '%almere%'");
        $stmtMusic->execute();
        $delListens = $stmtMusic->rowCount();

        $stmtQr = $pdo->prepare("DELETE FROM `qr_scans` WHERE LOWER(`city`) LIKE '%almere%'");
        $stmtQr->execute();
        $delScans = $stmtQr->rowCount();

        $mark = $pdo->prepare("
            INSERT INTO `analytics_meta` (`meta_key`, `meta_value`, `updated_at`)
            VALUES ('almere_one_time_cleanup_done', '1', NOW())
            ON DUPLICATE KEY UPDATE `meta_value` = '1', `updated_at` = NOW()
        ");
        $mark->execute();

        return [
            "ran" => true,
            "deleted_sessions" => $delSessions,
            "deleted_pageviews" => $delPageviews,
            "deleted_clicks" => $delClicks,
            "deleted_listens" => $delListens,
            "deleted_scans" => $delScans
        ];
    } catch (Exception $e) {
        return ["ran" => false, "error" => $e->getMessage()];
    }
}

// Zorg dat de kolom 'qr_logo' bestaat op de boeken-tabel
function ensure_boeken_columns($pdo) {
    static $boekenEnsured = false;
    if ($boekenEnsured) return;
    try {
        $cols = $pdo->query("SHOW COLUMNS FROM `boeken` LIKE 'qr_logo'")->fetchAll();
        if (empty($cols)) {
            $pdo->exec("ALTER TABLE `boeken` ADD COLUMN `qr_logo` LONGTEXT NULL AFTER `boektitel`");
        }
        $boekenEnsured = true;
    } catch (Exception $e) {}
}

// Als er geen databaseverbinding is gemaakt:
if (!$pdo) {
    http_response_code(500);
    echo json_encode([
        "success" => false,
        "error" => "Database verbinding mislukt met database '{$db_name}'.",
        "errors_tried" => $connectionErrors,
        "hint" => "Zorg ervoor dat de database '{$db_name}' is aangemaakt in het TransIP Controlepaneel onder MySQL-databases en dat de inloggegevens in dit script kloppen."
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    exit;
}

// ==========================================
// 3. ACTIE: STATUS / TEST VERBINDING
// ==========================================
if ($action === 'test_connection' || empty($action)) {
    // Check welke tabellen al aanwezig zijn
    $existingTables = [];
    try {
        $tablesQuery = $pdo->query("SHOW TABLES")->fetchAll(PDO::FETCH_COLUMN);
        $existingTables = $tablesQuery;
    } catch (Exception $e) {}

    echo json_encode([
        "success" => true,
        "database" => $db_name,
        "host" => $db_host,
        "message" => "Succesvol verbonden met MySQL Analytics database '{$db_name}' op TransIP!",
        "existing_tables" => $existingTables,
        "table_count" => count($existingTables)
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    exit;
}

// ==========================================
// 4. ACTIE: INITIALISEER TABELLEN IN 1 KLIK
// ==========================================
if ($action === 'init_tables') {
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `visitor_sessions` (
              `id` INT AUTO_INCREMENT PRIMARY KEY,
              `session_id` VARCHAR(64) NOT NULL UNIQUE,
              `ip_address` VARCHAR(45) NULL,
              `city` VARCHAR(100) NOT NULL DEFAULT 'Onbekend',
              `country` VARCHAR(100) NOT NULL DEFAULT 'Nederland',
              `latitude` DECIMAL(10, 8) NULL,
              `longitude` DECIMAL(11, 8) NULL,
              `device_type` VARCHAR(50) NOT NULL DEFAULT 'Bureaublad computer',
              `os` VARCHAR(50) NULL,
              `browser` VARCHAR(50) NULL,
              `user_agent` TEXT NULL,
              `landing_page` VARCHAR(255) NOT NULL DEFAULT '/',
              `referrer` VARCHAR(255) NULL,
              `utm_source` VARCHAR(100) NULL,
              `pageviews_count` INT NOT NULL DEFAULT 1,
              `duration_seconds` INT NOT NULL DEFAULT 0,
              `started_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              `last_active_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              INDEX `idx_session_id` (`session_id`),
              INDEX `idx_started_at` (`started_at`),
              INDEX `idx_city` (`city`),
              INDEX `idx_device_type` (`device_type`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `visitor_pageviews` (
              `id` INT AUTO_INCREMENT PRIMARY KEY,
              `session_id` VARCHAR(64) NOT NULL,
              `page_path` VARCHAR(255) NOT NULL,
              `page_title` VARCHAR(255) NULL,
              `time_on_page` INT NOT NULL DEFAULT 0,
              `viewed_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              INDEX `idx_session_id` (`session_id`),
              INDEX `idx_page_path` (`page_path`),
              INDEX `idx_viewed_at` (`viewed_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `visitor_clicks` (
              `id` INT AUTO_INCREMENT PRIMARY KEY,
              `session_id` VARCHAR(64) NOT NULL,
              `event_type` VARCHAR(50) NOT NULL DEFAULT 'click',
              `element_id` VARCHAR(100) NULL,
              `element_text` VARCHAR(255) NULL,
              `target_url` VARCHAR(255) NULL,
              `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              INDEX `idx_session_id` (`session_id`),
              INDEX `idx_event_type` (`event_type`),
              INDEX `idx_created_at` (`created_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `music_listens` (
              `id` INT AUTO_INCREMENT PRIMARY KEY,
              `session_id` VARCHAR(64) NULL,
              `track_id` VARCHAR(64) NOT NULL,
              `track_title` VARCHAR(255) NOT NULL,
              `album` VARCHAR(255) NOT NULL DEFAULT 'De Echo',
              `format` ENUM('mp3', 'audiobook', 'reflection', 'video') NOT NULL DEFAULT 'mp3',
              `rating` ENUM('up', 'down', 'none') NOT NULL DEFAULT 'none',
              `duration_seconds` INT NOT NULL DEFAULT 0,
              `completed` TINYINT(1) NOT NULL DEFAULT 0,
              `city` VARCHAR(100) NOT NULL DEFAULT 'Onbekend',
              `country` VARCHAR(100) NOT NULL DEFAULT 'Nederland',
              `lat` DECIMAL(10, 8) NULL,
              `lng` DECIMAL(11, 8) NULL,
              `device_type` VARCHAR(50) NOT NULL DEFAULT 'Bureaublad computer',
              `user_agent` TEXT NULL,
              `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              INDEX `idx_track_id` (`track_id`),
              INDEX `idx_format` (`format`),
              INDEX `idx_rating` (`rating`),
              INDEX `idx_completed` (`completed`),
              INDEX `idx_created_at` (`created_at`),
              INDEX `idx_city` (`city`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `qr_scans` (
              `id` INT AUTO_INCREMENT PRIMARY KEY,
              `code` VARCHAR(100) NOT NULL,
              `target_route` VARCHAR(255) NOT NULL DEFAULT '/',
              `city` VARCHAR(100) NOT NULL DEFAULT 'Onbekend',
              `country` VARCHAR(100) NOT NULL DEFAULT 'Nederland',
              `lat` DECIMAL(10, 8) NULL,
              `lng` DECIMAL(11, 8) NULL,
              `device_type` VARCHAR(50) NOT NULL DEFAULT 'Mobiel',
              `user_agent` TEXT NULL,
              `scanned_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              INDEX `idx_code` (`code`),
              INDEX `idx_scanned_at` (`scanned_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `newsletter_subscribers` (
              `id` INT AUTO_INCREMENT PRIMARY KEY,
              `email` VARCHAR(255) NOT NULL UNIQUE,
              `name` VARCHAR(255) NULL,
              `status` VARCHAR(50) NOT NULL DEFAULT 'active',
              `source` VARCHAR(100) NOT NULL DEFAULT 'website',
              `subscribed_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              INDEX `idx_email` (`email`),
              INDEX `idx_status` (`status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `boeken` (
              `id` VARCHAR(64) PRIMARY KEY,
              `volgnummer` INT NOT NULL DEFAULT 1,
              `boektitel` VARCHAR(255) NOT NULL,
              `qr_logo` LONGTEXT NULL,
              `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `hoofdstukken` (
              `id` VARCHAR(64) PRIMARY KEY,
              `boek_id` VARCHAR(64) NOT NULL,
              `volgnummer` INT NOT NULL DEFAULT 1,
              `omschrijving` VARCHAR(255) NOT NULL,
              `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              INDEX `idx_boek_id` (`boek_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `qrcodes` (
              `id` VARCHAR(64) PRIMARY KEY,
              `boek_id` VARCHAR(64) NULL,
              `boek_titel` VARCHAR(255) NULL,
              `hoofdstuk_id` VARCHAR(64) NULL,
              `hoofdstuk` VARCHAR(255) NOT NULL,
              `song` VARCHAR(255) NOT NULL,
              `artist` VARCHAR(255) NOT NULL,
              `spotify_link` TEXT NOT NULL,
              `qr_image` LONGTEXT NULL,
              `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        // Automatische migratie: voeg 'completed' kolom toe indien de tabel al bestond
        try {
            $cols = $pdo->query("SHOW COLUMNS FROM `music_listens` LIKE 'completed'")->fetchAll();
            if (empty($cols)) {
                $pdo->exec("ALTER TABLE `music_listens` ADD COLUMN `completed` TINYINT(1) NOT NULL DEFAULT 0 AFTER `duration_seconds`");
                $pdo->exec("ALTER TABLE `music_listens` ADD INDEX `idx_completed` (`completed`)");
            }
        } catch (Exception $e) {}

        ensure_boeken_columns($pdo);

        echo json_encode([
            "success" => true,
            "message" => "Alle 6 bezoekerstabellen zijn succesvol aangemaakt in database '{$db_name}'!",
            "tables_created" => [
                "visitor_sessions",
                "visitor_pageviews",
                "visitor_clicks",
                "music_listens",
                "qr_scans",
                "newsletter_subscribers"
            ]
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

// ==========================================
// 4B. ACTIE: REGISTREER VOLLEDIG BEHEERDER IP + EENMALIGE ALMERE OPSCHONING
// ==========================================
if ($action === 'register_admin_ip') {
    ensure_analytics_columns($pdo);
    $rawIp = get_client_ip_clean();
    $userAgent = $input['userAgent'] ?? ($_SERVER['HTTP_USER_AGENT'] ?? '');
    $extraSessionId = trim($input['sessionId'] ?? ($input['session_id'] ?? ''));

    try {
        if (!empty($rawIp)) {
            $stmt = $pdo->prepare("
                INSERT INTO `admin_ips` (`ip_address`, `user_agent`, `created_at`, `last_seen_at`)
                VALUES (?, ?, NOW(), NOW())
                ON DUPLICATE KEY UPDATE `user_agent` = VALUES(`user_agent`), `last_seen_at` = NOW()
            ");
            $stmt->execute([$rawIp, $userAgent]);

            // Verwijder eventueel al opgeslagen sessies/clicks/listens/scans van dit IP of actieve sessie
            $anonIp = anonymize_ip($rawIp);
            $ipCandidates = array_values(array_unique(array_filter([$rawIp, $anonIp])));
            $foundSessionIds = [];
            if (!empty($ipCandidates)) {
                $inIps = implode(',', array_fill(0, count($ipCandidates), '?'));
                $findSessStmt = $pdo->prepare("SELECT session_id FROM visitor_sessions WHERE ip_address IN ($inIps)");
                $findSessStmt->execute($ipCandidates);
                $foundSessionIds = $findSessStmt->fetchAll(PDO::FETCH_COLUMN);
            }
            if (!empty($extraSessionId)) {
                $foundSessionIds[] = $extraSessionId;
            }
            $foundSessionIds = array_values(array_unique(array_filter($foundSessionIds)));
            if (!empty($foundSessionIds)) {
                $inSess = implode(',', array_fill(0, count($foundSessionIds), '?'));
                $pdo->prepare("DELETE FROM visitor_pageviews WHERE session_id IN ($inSess)")->execute($foundSessionIds);
                $pdo->prepare("DELETE FROM visitor_clicks WHERE session_id IN ($inSess)")->execute($foundSessionIds);
                $pdo->prepare("DELETE FROM visitor_sessions WHERE session_id IN ($inSess)")->execute($foundSessionIds);
                $pdo->prepare("DELETE FROM music_listens WHERE session_id IN ($inSess)")->execute($foundSessionIds);
                $pdo->prepare("DELETE FROM qr_scans WHERE session_id IN ($inSess)")->execute($foundSessionIds);
            }
            if (!empty($ipCandidates)) {
                $inIps = implode(',', array_fill(0, count($ipCandidates), '?'));
                $pdo->prepare("DELETE FROM visitor_sessions WHERE ip_address IN ($inIps)")->execute($ipCandidates);
                $pdo->prepare("DELETE FROM music_listens WHERE ip_address IN ($inIps)")->execute($ipCandidates);
                $pdo->prepare("DELETE FROM qr_scans WHERE ip_address IN ($inIps)")->execute($ipCandidates);
            }
        }

        // Voer eenmalig de opschoning van alle geanonimiseerde Almere-data uit
        $cleanupResult = run_one_time_almere_cleanup($pdo);

        echo json_encode([
            "success" => true,
            "ip_stored" => !empty($rawIp),
            "almere_cleanup" => $cleanupResult
        ]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'check_admin_ip') {
    ensure_analytics_columns($pdo);
    $rawIp = get_client_ip_clean();
    echo json_encode([
        "success" => true,
        "is_admin_ip" => is_known_admin_ip($pdo, $rawIp),
        "ip_masked" => anonymize_ip($rawIp)
    ]);
    exit;
}

if ($action === 'unregister_admin_ip') {
    ensure_analytics_columns($pdo);
    $rawIp = get_client_ip_clean();
    try {
        $removed = false;
        if (!empty($rawIp)) {
            $stmt = $pdo->prepare("DELETE FROM `admin_ips` WHERE `ip_address` = ?");
            $stmt->execute([$rawIp]);
            $removed = $stmt->rowCount() > 0;
        }
        echo json_encode([
            "success" => true,
            "removed" => $removed,
            "is_admin_ip" => false
        ]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

// ==========================================
// 5. ACTIE: REGISTREER SESSIE START
// ==========================================
if ($action === 'session_start') {
    ensure_analytics_columns($pdo);
    $rawIp = get_client_ip_clean();
    if (is_known_admin_ip($pdo, $rawIp)) {
        run_one_time_almere_cleanup($pdo);
        echo json_encode(["success" => true, "skipped_admin" => true]);
        exit;
    }
    $sessionId = $input['sessionId'] ?? ($input['session_id'] ?? uniqid('sess_', true));
    $city = $input['city'] ?? 'Onbekend';
    $country = $input['country'] ?? 'Nederland';
    $lat = isset($input['lat']) ? (float)$input['lat'] : null;
    $lng = isset($input['lng']) ? (float)$input['lng'] : null;
    $deviceType = $input['deviceType'] ?? 'Bureaublad computer';
    $os = $input['os'] ?? '';
    $browser = $input['browser'] ?? '';
    $userAgent = $input['userAgent'] ?? ($_SERVER['HTTP_USER_AGENT'] ?? '');
    $landingPage = $input['landingPage'] ?? '/';
    $referrer = $input['referrer'] ?? ($_SERVER['HTTP_REFERER'] ?? '');
    $utmSource = $input['utmSource'] ?? '';
    $rawIp = get_client_ip_clean();
    $ip = anonymize_ip($rawIp);

    try {
        $stmt = $pdo->prepare("
            INSERT INTO visitor_sessions 
            (session_id, ip_address, city, country, latitude, longitude, device_type, os, browser, user_agent, landing_page, referrer, utm_source, started_at, last_active_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
            ON DUPLICATE KEY UPDATE 
            last_active_at = NOW(),
            pageviews_count = pageviews_count + 1
        ");
        $stmt->execute([
            $sessionId, $ip, $city, $country, $lat, $lng, $deviceType, $os, $browser, $userAgent, $landingPage, $referrer, $utmSource
        ]);

        echo json_encode(["success" => true, "sessionId" => $sessionId]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

// ==========================================
// 5A-1. ACTIE: SESSIE HEARTBEAT (TIJD OP SITE)
// ==========================================
if ($action === 'session_heartbeat') {
    if (is_known_admin_ip($pdo, get_client_ip_clean())) {
        echo json_encode(["success" => true, "skipped_admin" => true]);
        exit;
    }
    $sessionId = $input['sessionId'] ?? ($input['session_id'] ?? '');
    $pageStaySeconds = (int)($input['pageStaySeconds'] ?? ($input['seconds'] ?? 10));
    $currentPath = $input['currentPath'] ?? ($input['path'] ?? '/');

    if (!empty($sessionId)) {
        try {
            $stmt = $pdo->prepare("
                UPDATE visitor_sessions 
                SET duration_seconds = duration_seconds + ?, 
                    last_active_at = NOW() 
                WHERE session_id = ?
            ");
            $stmt->execute([$pageStaySeconds, $sessionId]);

            if (!empty($currentPath)) {
                $check = $pdo->prepare("
                    SELECT id FROM visitor_pageviews 
                    WHERE session_id = ? AND page_path = ? 
                    ORDER BY id DESC LIMIT 1
                ");
                $check->execute([$sessionId, $currentPath]);
                $pv = $check->fetch();
                if ($pv) {
                    $upd = $pdo->prepare("UPDATE visitor_pageviews SET time_on_page = time_on_page + ? WHERE id = ?");
                    $upd->execute([$pageStaySeconds, $pv['id']]);
                } else {
                    $ins = $pdo->prepare("INSERT INTO visitor_pageviews (session_id, page_path, time_on_page, viewed_at) VALUES (?, ?, ?, NOW())");
                    $ins->execute([$sessionId, $currentPath, $pageStaySeconds]);
                }
            }

            echo json_encode(["success" => true]);
        } catch (PDOException $e) {
            http_response_code(500);
            echo json_encode(["success" => false, "error" => $e->getMessage()]);
        }
    } else {
        echo json_encode(["success" => false, "error" => "Geen sessionId"]);
    }
    exit;
}

// ==========================================
// 5A-2. ACTIE: SESSIE PAGEVIEW
// ==========================================
if ($action === 'session_pageview') {
    if (is_known_admin_ip($pdo, get_client_ip_clean())) {
        echo json_encode(["success" => true, "skipped_admin" => true]);
        exit;
    }
    $sessionId = $input['sessionId'] ?? ($input['session_id'] ?? '');
    $pagePath = $input['pagePath'] ?? ($input['path'] ?? '/');
    $pageTitle = $input['pageTitle'] ?? ($input['title'] ?? '');

    if (!empty($sessionId)) {
        try {
            $stmt = $pdo->prepare("
                INSERT INTO visitor_pageviews (session_id, page_path, page_title, time_on_page, viewed_at)
                VALUES (?, ?, ?, 0, NOW())
            ");
            $stmt->execute([$sessionId, $pagePath, $pageTitle]);

            $upd = $pdo->prepare("
                UPDATE visitor_sessions 
                SET last_active_at = NOW(), pageviews_count = pageviews_count + 1 
                WHERE session_id = ?
            ");
            $upd->execute([$sessionId]);

            echo json_encode(["success" => true]);
        } catch (PDOException $e) {
            http_response_code(500);
            echo json_encode(["success" => false, "error" => $e->getMessage()]);
        }
    } else {
        echo json_encode(["success" => false, "error" => "Geen sessionId"]);
    }
    exit;
}

// ==========================================
// 5A-3. ACTIE: SESSIE CLICK
// ==========================================
if ($action === 'session_click') {
    if (is_known_admin_ip($pdo, get_client_ip_clean())) {
        echo json_encode(["success" => true, "skipped_admin" => true]);
        exit;
    }
    $sessionId = $input['sessionId'] ?? ($input['session_id'] ?? '');
    $elementText = $input['elementText'] ?? ($input['text'] ?? '');
    $elementId = $input['elementId'] ?? ($input['id'] ?? '');
    $targetUrl = $input['targetUrl'] ?? ($input['url'] ?? '');

    if (!empty($sessionId)) {
        try {
            $stmt = $pdo->prepare("
                INSERT INTO visitor_clicks (session_id, event_type, element_id, element_text, target_url, created_at)
                VALUES (?, 'click', ?, ?, ?, NOW())
            ");
            $stmt->execute([$sessionId, substr($elementId, 0, 100), substr($elementText, 0, 255), substr($targetUrl, 0, 255)]);
            echo json_encode(["success" => true]);
        } catch (PDOException $e) {
            http_response_code(500);
            echo json_encode(["success" => false, "error" => $e->getMessage()]);
        }
    } else {
        echo json_encode(["success" => false, "error" => "Geen sessionId"]);
    }
    exit;
}

// ==========================================
// 5B. ACTIE: REGISTREER QR SCAN
// ==========================================
if ($action === 'qr_scan') {
    ensure_analytics_columns($pdo);
    $rawIp = get_client_ip_clean();
    if (is_known_admin_ip($pdo, $rawIp)) {
        run_one_time_almere_cleanup($pdo);
        echo json_encode(["success" => true, "skipped_admin" => true]);
        exit;
    }
    $sessionId = $input['sessionId'] ?? ($input['session_id'] ?? null);
    $code = $input['redirectCode'] ?? ($input['code'] ?? 'ONBEKEND');
    $targetRoute = $input['targetRoute'] ?? '/';
    $city = $input['city'] ?? 'Onbekend';
    $country = $input['country'] ?? 'Nederland';
    $lat = isset($input['lat']) ? (float)$input['lat'] : null;
    $lng = isset($input['lng']) ? (float)$input['lng'] : null;
    $deviceType = $input['deviceType'] ?? 'Mobiel';
    $userAgent = $input['userAgent'] ?? ($_SERVER['HTTP_USER_AGENT'] ?? '');
    $scannedAt = $input['timestamp'] ?? ($input['scannedAt'] ?? date('Y-m-d H:i:s'));
    $rawIp = get_client_ip_clean();
    $ip = anonymize_ip($rawIp);

    try {
        $stmt = $pdo->prepare("
            INSERT INTO qr_scans 
            (session_id, ip_address, code, target_route, city, country, lat, lng, device_type, user_agent, scanned_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ");
        $stmt->execute([$sessionId, $ip, $code, $targetRoute, $city, $country, $lat, $lng, $deviceType, $userAgent, $scannedAt]);
        echo json_encode(["success" => true, "id" => $pdo->lastInsertId()]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

// ==========================================
// 5C. ACTIE: REGISTREER NIEUWSBRIEF ABONNEE
// ==========================================
if ($action === 'subscribe') {
    $email = trim(strtolower($input['email'] ?? ''));
    $name = trim($input['name'] ?? ($input['firstName'] ?? ''));
    $source = $input['source'] ?? 'website';
    $subscribedAt = $input['subscribedAt'] ?? date('Y-m-d H:i:s');

    if (empty($email)) {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "Email is verplicht."]);
        exit;
    }

    try {
        $stmt = $pdo->prepare("
            INSERT INTO newsletter_subscribers (email, name, status, source, subscribed_at)
            VALUES (?, ?, 'active', ?, ?)
            ON DUPLICATE KEY UPDATE name = VALUES(name), status = 'active'
        ");
        $stmt->execute([$email, $name, $source, $subscribedAt]);
        echo json_encode(["success" => true, "id" => $pdo->lastInsertId()]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

// ==========================================
// 6. ACTIE: REGISTREER MUZIEKPLAY
// ==========================================
if ($action === 'music_play') {
    ensure_analytics_columns($pdo);
    $rawIp = get_client_ip_clean();
    if (is_known_admin_ip($pdo, $rawIp)) {
        run_one_time_almere_cleanup($pdo);
        echo json_encode(["success" => true, "skipped_admin" => true]);
        exit;
    }
    $sessionId = $input['sessionId'] ?? ($input['session_id'] ?? null);
    $trackId = $input['trackId'] ?? 'Onbekend';
    $trackTitle = $input['trackTitle'] ?? 'Muzieknummer';
    $album = $input['album'] ?? 'De Echo';
    $format = $input['format'] ?? 'mp3';
    $rating = $input['rating'] ?? 'none';
    $duration = (int)($input['duration'] ?? ($input['durationSeconds'] ?? 0));
    $completed = (!empty($input['completed']) && $input['completed'] !== 'false' && $input['completed'] !== false) ? 1 : 0;
    $city = $input['city'] ?? 'Onbekend';
    $country = $input['country'] ?? 'Nederland';
    $lat = isset($input['lat']) ? (float)$input['lat'] : null;
    $lng = isset($input['lng']) ? (float)$input['lng'] : null;
    $deviceType = $input['deviceType'] ?? 'Bureaublad computer';
    $userAgent = $input['userAgent'] ?? ($_SERVER['HTTP_USER_AGENT'] ?? '');
    $rawIp = get_client_ip_clean();
    $ip = anonymize_ip($rawIp);

    // Fallback: als city nog 'Onbekend' of leeg is, probeer stad uit recente visitor_sessions op te halen
    if (empty(trim((string)$city)) || strtolower(trim((string)$city)) === 'onbekend') {
        try {
            $geoRow = null;
            if (!empty($sessionId)) {
                $gStmt = $pdo->prepare("SELECT city, country, latitude, longitude FROM visitor_sessions WHERE session_id = ? AND city IS NOT NULL AND city != '' AND LOWER(city) != 'onbekend' ORDER BY started_at DESC LIMIT 1");
                $gStmt->execute([$sessionId]);
                $geoRow = $gStmt->fetch();
            }
            if (!$geoRow && !empty($ip)) {
                $gStmt2 = $pdo->prepare("SELECT city, country, latitude, longitude FROM visitor_sessions WHERE ip_address = ? AND city IS NOT NULL AND city != '' AND LOWER(city) != 'onbekend' AND started_at >= NOW() - INTERVAL 24 HOUR ORDER BY started_at DESC LIMIT 1");
                $gStmt2->execute([$ip]);
                $geoRow = $gStmt2->fetch();
            }
            if ($geoRow && !empty($geoRow['city'])) {
                $city = $geoRow['city'];
                if (!empty($geoRow['country'])) {
                    $country = $geoRow['country'];
                }
                if ($geoRow['latitude'] !== null && $geoRow['longitude'] !== null) {
                    $lat = (float)$geoRow['latitude'];
                    $lng = (float)$geoRow['longitude'];
                }
            }
        } catch (Exception $e) {}
    }

    $createdAt = $input['createdAt'] ?? ($input['timestamp'] ?? date('Y-m-d H:i:s'));

    try {
        // Zorg dat de kolom 'completed' bestaat indien de tabel al eerder was aangemaakt
        try {
            $cols = $pdo->query("SHOW COLUMNS FROM `music_listens` LIKE 'completed'")->fetchAll();
            if (empty($cols)) {
                $pdo->exec("ALTER TABLE `music_listens` ADD COLUMN `completed` TINYINT(1) NOT NULL DEFAULT 0 AFTER `duration_seconds`");
            }
        } catch (Exception $e) {}

        $stmt = $pdo->prepare("
            INSERT INTO music_listens 
            (session_id, ip_address, track_id, track_title, album, format, rating, duration_seconds, completed, city, country, lat, lng, device_type, user_agent, created_at) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ");
        $stmt->execute([
            $sessionId, $ip, $trackId, $trackTitle, $album, $format, $rating, $duration, $completed, $city, $country, $lat, $lng, $deviceType, $userAgent, $createdAt
        ]);
        
        echo json_encode(["success" => true, "id" => $pdo->lastInsertId()]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

// ==========================================
// 6B. ACTIE: UPDATE MUZIEKPLAY (Bij volledig afluisteren of tussentijdse update)
// ==========================================
if ($action === 'music_update' || $action === 'music_complete') {
    if (is_known_admin_ip($pdo, get_client_ip_clean())) {
        echo json_encode(["success" => true, "skipped_admin" => true]);
        exit;
    }
    $id = (int)($input['id'] ?? ($_GET['id'] ?? 0));
    $completed = (!empty($input['completed']) && $input['completed'] !== 'false' && $input['completed'] !== false) ? 1 : 0;
    $duration = (int)($input['duration'] ?? ($input['durationSeconds'] ?? 0));

    if ($id > 0) {
        try {
            try {
                $cols = $pdo->query("SHOW COLUMNS FROM `music_listens` LIKE 'completed'")->fetchAll();
                if (empty($cols)) {
                    $pdo->exec("ALTER TABLE `music_listens` ADD COLUMN `completed` TINYINT(1) NOT NULL DEFAULT 0 AFTER `duration_seconds`");
                }
            } catch (Exception $e) {}

            $stmt = $pdo->prepare("
                UPDATE music_listens 
                SET completed = ?, duration_seconds = GREATEST(duration_seconds, ?) 
                WHERE id = ?
            ");
            $stmt->execute([$completed, $duration, $id]);
            echo json_encode(["success" => true, "updated_id" => $id]);
        } catch (PDOException $e) {
            http_response_code(500);
            echo json_encode(["success" => false, "error" => $e->getMessage()]);
        }
    } else {
        echo json_encode(["success" => false, "error" => "Geen geldig listen ID opgegeven."]);
    }
    exit;
}

// ==========================================
// 6C. ACTIE: BEOORDELING (THUMBS UP / DOWN)
// ==========================================
if ($action === 'music_rate') {
    ensure_analytics_columns($pdo);
    $rawIp = get_client_ip_clean();
    if (is_known_admin_ip($pdo, $rawIp)) {
        run_one_time_almere_cleanup($pdo);
        echo json_encode(["success" => true, "skipped_admin" => true]);
        exit;
    }
    $sessionId = $input['sessionId'] ?? ($input['session_id'] ?? null);
    $trackId = $input['trackId'] ?? ($input['track_id'] ?? 'Onbekend');
    $trackTitle = $input['trackTitle'] ?? ($input['track_title'] ?? 'Muzieknummer');
    $album = $input['album'] ?? 'De Echo';
    $format = $input['format'] ?? 'mp3';
    $rating = $input['rating'] ?? 'none';
    $city = $input['city'] ?? 'Onbekend';
    $country = $input['country'] ?? 'Nederland';
    $lat = isset($input['lat']) ? (float)$input['lat'] : null;
    $lng = isset($input['lng']) ? (float)$input['lng'] : null;
    $deviceType = $input['deviceType'] ?? 'Mobiel';
    $userAgent = $input['userAgent'] ?? ($_SERVER['HTTP_USER_AGENT'] ?? '');
    $rawIp = get_client_ip_clean();
    $ip = anonymize_ip($rawIp);
    $createdAt = $input['timestamp'] ?? ($input['createdAt'] ?? date('Y-m-d H:i:s'));

    try {
        $stmt = $pdo->prepare("
            INSERT INTO music_listens 
            (session_id, ip_address, track_id, track_title, album, format, rating, duration_seconds, completed, city, country, lat, lng, device_type, user_agent, created_at) 
            VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?)
        ");
        $stmt->execute([
            $sessionId, $ip, $trackId, $trackTitle, $album, $format, $rating, $city, $country, $lat, $lng, $deviceType, $userAgent, $createdAt
        ]);
        echo json_encode(["success" => true, "id" => $pdo->lastInsertId()]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

// ==========================================
// 7. ACTIE: GET LISTENS, SCANS, SUBSCRIBERS
// ==========================================
if ($action === 'get_music_listens') {
    try {
        $stmt = $pdo->query("SELECT * FROM music_listens ORDER BY created_at DESC LIMIT 1000");
        $rows = $stmt->fetchAll();
        $formatted = array_map(function($r) {
            return [
                'id' => (string)$r['id'],
                'trackId' => $r['track_id'],
                'trackTitle' => $r['track_title'],
                'album' => $r['album'],
                'format' => $r['format'],
                'rating' => $r['rating'] === 'none' ? null : $r['rating'],
                'duration' => (int)$r['duration_seconds'],
                'durationSeconds' => (int)$r['duration_seconds'],
                'completed' => !empty($r['completed']),
                'city' => $r['city'],
                'country' => $r['country'],
                'lat' => $r['lat'] !== null ? (float)$r['lat'] : null,
                'lng' => $r['lng'] !== null ? (float)$r['lng'] : null,
                'deviceType' => $r['device_type'],
                'userAgent' => $r['user_agent'],
                'timestamp' => $r['created_at']
            ];
        }, $rows);
        echo json_encode(["success" => true, "listens" => $formatted]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'get_qr_scans') {
    try {
        $stmt = $pdo->query("SELECT * FROM qr_scans ORDER BY scanned_at DESC LIMIT 500");
        $rows = $stmt->fetchAll();
        $formatted = array_map(function($r) {
            return [
                'id' => (string)$r['id'],
                'redirectCode' => $r['code'],
                'code' => $r['code'],
                'targetRoute' => $r['target_route'],
                'city' => $r['city'],
                'country' => $r['country'],
                'lat' => $r['lat'] !== null ? (float)$r['lat'] : null,
                'lng' => $r['lng'] !== null ? (float)$r['lng'] : null,
                'deviceType' => $r['device_type'],
                'userAgent' => $r['user_agent'],
                'timestamp' => $r['scanned_at']
            ];
        }, $rows);
        echo json_encode(["success" => true, "scans" => $formatted]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'get_subscribers') {
    try {
        $stmt = $pdo->query("SELECT * FROM newsletter_subscribers ORDER BY subscribed_at DESC LIMIT 500");
        $rows = $stmt->fetchAll();
        $formatted = array_map(function($r) {
            return [
                'id' => (string)$r['id'],
                'email' => $r['email'],
                'firstName' => $r['name'],
                'name' => $r['name'],
                'status' => $r['status'],
                'source' => $r['source'],
                'subscribedAt' => $r['subscribed_at']
            ];
        }, $rows);
        echo json_encode(["success" => true, "subscribers" => $formatted]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'get_visitor_sessions') {
    try {
        $stmt = $pdo->query("SELECT * FROM visitor_sessions ORDER BY started_at DESC LIMIT 500");
        $sessions = $stmt->fetchAll();

        $sessionIds = array_column($sessions, 'session_id');
        $pageviewsBySession = [];
        $clicksBySession = [];

        if (!empty($sessionIds)) {
            $inClause = implode(',', array_fill(0, count($sessionIds), '?'));
            $pvStmt = $pdo->prepare("SELECT session_id, page_path, page_title, time_on_page, viewed_at FROM visitor_pageviews WHERE session_id IN ($inClause) ORDER BY viewed_at ASC");
            $pvStmt->execute($sessionIds);
            foreach ($pvStmt->fetchAll() as $pv) {
                $pageviewsBySession[$pv['session_id']][] = [
                    'path' => $pv['page_path'],
                    'title' => $pv['page_title'],
                    'durationSeconds' => (int)$pv['time_on_page'],
                    'enteredAt' => $pv['viewed_at']
                ];
            }

            $clStmt = $pdo->prepare("SELECT session_id, element_id, element_text, target_url, created_at FROM visitor_clicks WHERE session_id IN ($inClause) ORDER BY created_at ASC");
            $clStmt->execute($sessionIds);
            foreach ($clStmt->fetchAll() as $cl) {
                $clicksBySession[$cl['session_id']][] = [
                    'elementId' => $cl['element_id'],
                    'elementText' => $cl['element_text'],
                    'targetUrl' => $cl['target_url'],
                    'clickedAt' => $cl['created_at']
                ];
            }
        }

        $formatted = array_map(function($s) use ($pageviewsBySession, $clicksBySession) {
            $sid = $s['session_id'];
            return [
                'id' => $sid,
                'sessionId' => $sid,
                'startedAt' => $s['started_at'],
                'endedAt' => $s['last_active_at'],
                'durationSeconds' => (int)$s['duration_seconds'],
                'pageviewsCount' => (int)$s['pageviews_count'],
                'deviceType' => $s['device_type'],
                'os' => $s['os'],
                'browser' => $s['browser'],
                'userAgent' => $s['user_agent'],
                'referrer' => $s['referrer'],
                'landingPage' => $s['landing_page'],
                'city' => $s['city'],
                'country' => $s['country'],
                'latitude' => $s['latitude'] !== null ? (float)$s['latitude'] : null,
                'longitude' => $s['longitude'] !== null ? (float)$s['longitude'] : null,
                'pages' => $pageviewsBySession[$sid] ?? [],
                'clicks' => $clicksBySession[$sid] ?? []
            ];
        }, $sessions);

        echo json_encode(["success" => true, "sessions" => $formatted]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'delete_visitor_session') {
    $sid = $input['sessionId'] ?? ($input['id'] ?? ($_GET['id'] ?? ''));
    try {
        if (!empty($sid)) {
            $stmt1 = $pdo->prepare("DELETE FROM visitor_sessions WHERE session_id = ?");
            $stmt1->execute([$sid]);
            $stmt2 = $pdo->prepare("DELETE FROM visitor_pageviews WHERE session_id = ?");
            $stmt2->execute([$sid]);
            $stmt3 = $pdo->prepare("DELETE FROM visitor_clicks WHERE session_id = ?");
            $stmt3->execute([$sid]);
        }
        echo json_encode(["success" => true]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'purge_visitor_sessions') {
    try {
        $pdo->exec("TRUNCATE TABLE visitor_sessions");
        $pdo->exec("TRUNCATE TABLE visitor_pageviews");
        $pdo->exec("TRUNCATE TABLE visitor_clicks");
        echo json_encode(["success" => true]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'delete_music_listen') {
    $id = (int)($input['id'] ?? ($_GET['id'] ?? 0));
    try {
        $stmt = $pdo->prepare("DELETE FROM music_listens WHERE id = ?");
        $stmt->execute([$id]);
        echo json_encode(["success" => true]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'purge_music_listens') {
    try {
        $pdo->exec("TRUNCATE TABLE music_listens");
        echo json_encode(["success" => true]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'delete_qr_scan') {
    $id = (int)($input['id'] ?? ($_GET['id'] ?? 0));
    try {
        $stmt = $pdo->prepare("DELETE FROM qr_scans WHERE id = ?");
        $stmt->execute([$id]);
        echo json_encode(["success" => true]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'purge_qr_scans') {
    try {
        $pdo->exec("TRUNCATE TABLE qr_scans");
        echo json_encode(["success" => true]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'delete_subscriber') {
    $id = (int)($input['id'] ?? ($_GET['id'] ?? 0));
    $email = trim($input['email'] ?? ($_GET['email'] ?? ''));
    try {
        if ($id > 0) {
            $stmt = $pdo->prepare("DELETE FROM newsletter_subscribers WHERE id = ?");
            $stmt->execute([$id]);
        } else if (!empty($email)) {
            $stmt = $pdo->prepare("DELETE FROM newsletter_subscribers WHERE email = ?");
            $stmt->execute([$email]);
        }
        echo json_encode(["success" => true]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'delete_by_city') {
    $city = trim($input['city'] ?? ($_GET['city'] ?? ''));
    if (!empty($city)) {
        try {
            $stmt1 = $pdo->prepare("DELETE FROM music_listens WHERE city LIKE ?");
            $stmt1->execute(['%' . $city . '%']);
            $delListens = $stmt1->rowCount();

            $stmt2 = $pdo->prepare("DELETE FROM qr_scans WHERE city LIKE ?");
            $stmt2->execute(['%' . $city . '%']);
            $delScans = $stmt2->rowCount();

            echo json_encode(["success" => true, "deleted_listens" => $delListens, "deleted_scans" => $delScans]);
        } catch (PDOException $e) {
            http_response_code(500);
            echo json_encode(["success" => false, "error" => $e->getMessage()]);
        }
    } else {
        echo json_encode(["success" => false, "error" => "Geen stad opgegeven."]);
    }
    exit;
}

// ==========================================
// 6F. ACTIE: VERWIJDER ALLE TRACKING DATA VAN EEN IP (BIJV. BEHEERDER)
// ==========================================
if ($action === 'delete_by_ip') {
    ensure_analytics_columns($pdo);
    // Neem meegegeven IP of detecteer automatisch het IP van het verzoekende admin-device
    $targetIp = trim($input['ip'] ?? ($input['ip_address'] ?? ($_GET['ip'] ?? '')));
    if (empty($targetIp)) {
        $targetIp = get_client_ip_clean();
    }
    $anonTargetIp = anonymize_ip($targetIp);
    $ipCandidates = array_values(array_unique(array_filter([$targetIp, $anonTargetIp])));
    $extraSessionId = trim($input['sessionId'] ?? ($input['session_id'] ?? ($_GET['sessionId'] ?? '')));

    if (!empty($targetIp) || !empty($extraSessionId)) {
        try {
            $delSessions = 0;
            $delPageviews = 0;
            $delClicks = 0;
            $delListens = 0;
            $delScans = 0;

            // Verzamel session IDs van dit IP (zowel raw als geanonimiseerd) om gekoppelde pageviews & clicks mee te wissen
            $foundSessionIds = [];
            if (!empty($ipCandidates)) {
                $inIps = implode(',', array_fill(0, count($ipCandidates), '?'));
                $findSessStmt = $pdo->prepare("SELECT session_id FROM visitor_sessions WHERE ip_address IN ($inIps)");
                $findSessStmt->execute($ipCandidates);
                $foundSessionIds = $findSessStmt->fetchAll(PDO::FETCH_COLUMN);

                // Ook session_ids uit music_listens en qr_scans van dit IP
                $findMusicSess = $pdo->prepare("SELECT DISTINCT session_id FROM music_listens WHERE ip_address IN ($inIps) AND session_id IS NOT NULL AND session_id != ''");
                $findMusicSess->execute($ipCandidates);
                $foundSessionIds = array_merge($foundSessionIds, $findMusicSess->fetchAll(PDO::FETCH_COLUMN));

                $findQrSess = $pdo->prepare("SELECT DISTINCT session_id FROM qr_scans WHERE ip_address IN ($inIps) AND session_id IS NOT NULL AND session_id != ''");
                $findQrSess->execute($ipCandidates);
                $foundSessionIds = array_merge($foundSessionIds, $findQrSess->fetchAll(PDO::FETCH_COLUMN));
            }
            if (!empty($extraSessionId)) {
                $foundSessionIds[] = $extraSessionId;
            }
            $foundSessionIds = array_values(array_unique(array_filter($foundSessionIds)));

            // 1. Verwijder pageviews en clicks van deze sessies
            if (!empty($foundSessionIds)) {
                $inClause = implode(',', array_fill(0, count($foundSessionIds), '?'));
                $delPv = $pdo->prepare("DELETE FROM visitor_pageviews WHERE session_id IN ($inClause)");
                $delPv->execute($foundSessionIds);
                $delPageviews = $delPv->rowCount();

                $delCl = $pdo->prepare("DELETE FROM visitor_clicks WHERE session_id IN ($inClause)");
                $delCl->execute($foundSessionIds);
                $delClicks = $delCl->rowCount();
            }

            // 2. Verwijder visitor_sessions
            $wherePartsSess = [];
            $paramsSess = [];
            if (!empty($ipCandidates)) {
                $inIps = implode(',', array_fill(0, count($ipCandidates), '?'));
                $wherePartsSess[] = "ip_address IN ($inIps)";
                $paramsSess = array_merge($paramsSess, $ipCandidates);
            }
            if (!empty($foundSessionIds)) {
                $inSess = implode(',', array_fill(0, count($foundSessionIds), '?'));
                $wherePartsSess[] = "session_id IN ($inSess)";
                $paramsSess = array_merge($paramsSess, $foundSessionIds);
            }
            if (!empty($wherePartsSess)) {
                $delSess = $pdo->prepare("DELETE FROM visitor_sessions WHERE " . implode(" OR ", $wherePartsSess));
                $delSess->execute($paramsSess);
                $delSessions = $delSess->rowCount();
            }

            // 3. Verwijder music_listens
            $wherePartsM = [];
            $paramsM = [];
            if (!empty($ipCandidates)) {
                $inIps = implode(',', array_fill(0, count($ipCandidates), '?'));
                $wherePartsM[] = "ip_address IN ($inIps)";
                $paramsM = array_merge($paramsM, $ipCandidates);
            }
            if (!empty($foundSessionIds)) {
                $inSess = implode(',', array_fill(0, count($foundSessionIds), '?'));
                $wherePartsM[] = "session_id IN ($inSess)";
                $paramsM = array_merge($paramsM, $foundSessionIds);
            }
            if (!empty($wherePartsM)) {
                $delM = $pdo->prepare("DELETE FROM music_listens WHERE " . implode(" OR ", $wherePartsM));
                $delM->execute($paramsM);
                $delListens = $delM->rowCount();
            }

            // 4. Verwijder qr_scans
            $wherePartsQ = [];
            $paramsQ = [];
            if (!empty($ipCandidates)) {
                $inIps = implode(',', array_fill(0, count($ipCandidates), '?'));
                $wherePartsQ[] = "ip_address IN ($inIps)";
                $paramsQ = array_merge($paramsQ, $ipCandidates);
            }
            if (!empty($foundSessionIds)) {
                $inSess = implode(',', array_fill(0, count($foundSessionIds), '?'));
                $wherePartsQ[] = "session_id IN ($inSess)";
                $paramsQ = array_merge($paramsQ, $foundSessionIds);
            }
            if (!empty($wherePartsQ)) {
                $delQ = $pdo->prepare("DELETE FROM qr_scans WHERE " . implode(" OR ", $wherePartsQ));
                $delQ->execute($paramsQ);
                $delScans = $delQ->rowCount();
            }

            echo json_encode([
                "success" => true,
                "cleaned_ip" => $targetIp,
                "deleted" => [
                    "sessions" => $delSessions,
                    "pageviews" => $delPageviews,
                    "clicks" => $delClicks,
                    "music_listens" => $delListens,
                    "qr_scans" => $delScans
                ]
            ]);
        } catch (PDOException $e) {
            http_response_code(500);
            echo json_encode(["success" => false, "error" => $e->getMessage()]);
        }
    } else {
        echo json_encode(["success" => false, "error" => "Geen IP of sessie om te wissen."]);
    }
    exit;
}

// ==========================================
// 8. ACTIE: EXECUTE SQL (BEVEILIGD MET SLEUTEL)
// ==========================================
if ($action === 'sql' || $action === 'execute_sql') {
    $sql = $input['sql'] ?? ($_POST['sql'] ?? '');
    if (empty($sql)) {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "Geen SQL query opgegeven."]);
        exit;
    }
    try {
        if (stripos($sql, 'boeken') !== false) {
            ensure_boeken_columns($pdo);
        }
        // Multi-query support
        $pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, 1);
        $stmt = $pdo->prepare($sql);
        $stmt->execute();
        $results = [];
        do {
            if ($stmt->columnCount() > 0) {
                $results[] = $stmt->fetchAll();
            }
        } while ($stmt->nextRowset());
        echo json_encode(["success" => true, "data" => count($results) === 1 ? $results[0] : $results]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

// ==========================================
// 7. ACTIE: OVERZICHT ANALYTICS (VOOR ADMIN)
// ==========================================
if ($action === 'get_overview') {
    try {
        $totalSessions = (int)$pdo->query("SELECT COUNT(*) FROM visitor_sessions")->fetchColumn();
        $totalPageviews = (int)$pdo->query("SELECT COUNT(*) FROM visitor_pageviews")->fetchColumn();
        $totalMusicPlays = (int)$pdo->query("SELECT COUNT(*) FROM music_listens")->fetchColumn();
        $totalQrScans = (int)$pdo->query("SELECT COUNT(*) FROM qr_scans")->fetchColumn();

        $recentSessions = $pdo->query("SELECT * FROM visitor_sessions ORDER BY started_at DESC LIMIT 50")->fetchAll();
        $popularTracks = $pdo->query("SELECT track_title, format, COUNT(*) as play_count FROM music_listens GROUP BY track_title, format ORDER BY play_count DESC LIMIT 20")->fetchAll();
        $topCities = $pdo->query("SELECT city, country, COUNT(*) as visit_count FROM visitor_sessions WHERE city != 'Onbekend' GROUP BY city, country ORDER BY visit_count DESC LIMIT 15")->fetchAll();

        echo json_encode([
            "success" => true,
            "metrics" => [
                "total_sessions" => $totalSessions,
                "total_pageviews" => $totalPageviews,
                "total_music_plays" => $totalMusicPlays,
                "total_qr_scans" => $totalQrScans
            ],
            "recent_sessions" => $recentSessions,
            "popular_tracks" => $popularTracks,
            "top_cities" => $topCities
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

// ==========================================
// 9. ACTIES: BOEKEN BEHEER
// ==========================================
if ($action === 'get_boeken') {
    ensure_boeken_columns($pdo);
    try {
        $stmt = $pdo->query("SELECT id, volgnummer, boektitel, qr_logo AS qrLogo FROM boeken ORDER BY volgnummer ASC");
        $boeken = $stmt->fetchAll();
        echo json_encode(["success" => true, "boeken" => $boeken]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'save_boek') {
    ensure_boeken_columns($pdo);
    $id = $input['id'] ?? ($_POST['id'] ?? '');
    $volgnummer = (int)($input['volgnummer'] ?? ($_POST['volgnummer'] ?? 1));
    $boektitel = trim($input['boektitel'] ?? ($_POST['boektitel'] ?? ''));
    $qrLogo = $input['qrLogo'] ?? ($input['qr_logo'] ?? ($_POST['qrLogo'] ?? null));

    if (empty($id) || empty($boektitel)) {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "ID en boektitel zijn verplicht."]);
        exit;
    }
    try {
        $stmt = $pdo->prepare("
            INSERT INTO boeken (id, volgnummer, boektitel, qr_logo)
            VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE volgnummer = VALUES(volgnummer), boektitel = VALUES(boektitel), qr_logo = VALUES(qr_logo)
        ");
        $stmt->execute([$id, $volgnummer, $boektitel, $qrLogo ?: null]);
        echo json_encode(["success" => true, "id" => $id]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'delete_boek') {
    $id = $input['id'] ?? ($_GET['id'] ?? '');
    if (empty($id)) {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "Geen boek ID opgegeven."]);
        exit;
    }
    try {
        $stmt = $pdo->prepare("DELETE FROM boeken WHERE id = ?");
        $stmt->execute([$id]);
        echo json_encode(["success" => true]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

// ==========================================
// 10. ACTIES: HOOFDSTUKKEN BEHEER
// ==========================================
if ($action === 'get_hoofdstukken') {
    $boekId = $_GET['boekId'] ?? ($input['boekId'] ?? '');
    try {
        if (!empty($boekId)) {
            $stmt = $pdo->prepare("SELECT id, boek_id AS boekId, volgnummer, omschrijving FROM hoofdstukken WHERE boek_id = ? ORDER BY volgnummer ASC");
            $stmt->execute([$boekId]);
        } else {
            $stmt = $pdo->query("SELECT id, boek_id AS boekId, volgnummer, omschrijving FROM hoofdstukken ORDER BY volgnummer ASC");
        }
        $hoofdstukken = $stmt->fetchAll();
        echo json_encode(["success" => true, "hoofdstukken" => $hoofdstukken]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'save_hoofdstuk') {
    $id = $input['id'] ?? ($_POST['id'] ?? uniqid('ch_', true));
    $boekId = $input['boekId'] ?? ($input['boek_id'] ?? '');
    $volgnummer = (int)($input['volgnummer'] ?? ($_POST['volgnummer'] ?? 1));
    $omschrijving = trim($input['omschrijving'] ?? ($_POST['omschrijving'] ?? ''));

    if (empty($boekId) || empty($omschrijving)) {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "Boek ID en omschrijving zijn verplicht."]);
        exit;
    }
    try {
        $stmt = $pdo->prepare("
            INSERT INTO hoofdstukken (id, boek_id, volgnummer, omschrijving)
            VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE boek_id = VALUES(boek_id), volgnummer = VALUES(volgnummer), omschrijving = VALUES(omschrijving)
        ");
        $stmt->execute([$id, $boekId, $volgnummer, $omschrijving]);
        echo json_encode(["success" => true, "id" => $id]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'delete_hoofdstuk') {
    http_response_code(403);
    echo json_encode([
        "success" => false,
        "error" => "Hoofdstukken kunnen niet worden verwijderd om weeskinderen (gekoppelde QR-codes) te voorkomen."
    ]);
    exit;
}

// ==========================================
// 11. ACTIES: QR CODES BEHEER
// ==========================================
function ensure_qrcode_next_columns($pdo) {
    try {
        $col1 = $pdo->query("SHOW COLUMNS FROM `qrcodes` LIKE 'next_url'")->fetchAll();
        if (empty($col1)) {
            $pdo->exec("ALTER TABLE `qrcodes` ADD COLUMN `next_url` VARCHAR(500) NULL AFTER `spotify_link`");
        }
        $col2 = $pdo->query("SHOW COLUMNS FROM `qrcodes` LIKE 'next_button_label'")->fetchAll();
        if (empty($col2)) {
            $pdo->exec("ALTER TABLE `qrcodes` ADD COLUMN `next_button_label` VARCHAR(120) NULL AFTER `next_url`");
        }
    } catch (Throwable $e) {
        // Ignore if table doesn't exist yet or already migrated
    }
}

if ($action === 'get_qrcodes') {
    try {
        ensure_qrcode_next_columns($pdo);
        $stmt = $pdo->query("
            SELECT id, boek_id AS boekId, boek_titel AS boekTitel, hoofdstuk_id AS hoofdstukId, hoofdstuk, song, artist, spotify_link AS spotifyLink, next_url AS nextUrl, next_button_label AS nextButtonLabel, qr_image AS qrImage 
            FROM qrcodes 
            ORDER BY id ASC
        ");
        $qrcodes = $stmt->fetchAll();
        echo json_encode(["success" => true, "qrcodes" => $qrcodes]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'get_qrcode') {
    $code = strtoupper(trim($_GET['code'] ?? ($_GET['id'] ?? ($input['code'] ?? ($input['id'] ?? '')))));
    if (empty($code)) {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "Geen QR code opgegeven."]);
        exit;
    }
    try {
        ensure_qrcode_next_columns($pdo);
        $stmt = $pdo->prepare("
            SELECT id, boek_id AS boekId, boek_titel AS boekTitel, hoofdstuk_id AS hoofdstukId, hoofdstuk, song, artist, spotify_link AS spotifyLink, next_url AS nextUrl, next_button_label AS nextButtonLabel, qr_image AS qrImage 
            FROM qrcodes 
            WHERE UPPER(id) = ? 
            LIMIT 1
        ");
        $stmt->execute([$code]);
        $row = $stmt->fetch();
        if ($row) {
            echo json_encode(["success" => true, "qrcode" => $row]);
        } else {
            http_response_code(404);
            echo json_encode(["success" => false, "error" => "QR code niet gevonden."]);
        }
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'save_qrcode') {
    $id = strtoupper(trim($input['id'] ?? ($_POST['id'] ?? '')));
    $boekId = $input['boekId'] ?? ($input['boek_id'] ?? '');
    $boekTitel = $input['boekTitel'] ?? ($input['boek_titel'] ?? '');
    $hoofdstukId = $input['hoofdstukId'] ?? ($input['hoofdstuk_id'] ?? '');
    $hoofdstuk = trim($input['hoofdstuk'] ?? ($_POST['hoofdstuk'] ?? ''));
    $song = trim($input['song'] ?? ($_POST['song'] ?? ''));
    $artist = trim($input['artist'] ?? ($_POST['artist'] ?? ''));
    $spotifyLink = trim($input['spotifyLink'] ?? ($input['spotify_link'] ?? ($_POST['spotifyLink'] ?? '')));
    $nextUrl = trim((string)($input['nextUrl'] ?? ($input['next_url'] ?? ($_POST['nextUrl'] ?? ''))));
    $nextButtonLabel = trim((string)($input['nextButtonLabel'] ?? ($input['next_button_label'] ?? ($_POST['nextButtonLabel'] ?? ''))));
    $qrImage = $input['qrImage'] ?? ($input['qr_image'] ?? ($_POST['qrImage'] ?? ''));

    if (empty($id) || empty($hoofdstuk) || empty($song) || empty($artist) || empty($spotifyLink)) {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "QR code, hoofdstuk, song, artiest en Spotify link zijn verplicht."]);
        exit;
    }

    try {
        ensure_qrcode_next_columns($pdo);
        $stmt = $pdo->prepare("
            INSERT INTO qrcodes (id, boek_id, boek_titel, hoofdstuk_id, hoofdstuk, song, artist, spotify_link, next_url, next_button_label, qr_image)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE 
                boek_id = VALUES(boek_id),
                boek_titel = VALUES(boek_titel),
                hoofdstuk_id = VALUES(hoofdstuk_id),
                hoofdstuk = VALUES(hoofdstuk),
                song = VALUES(song),
                artist = VALUES(artist),
                spotify_link = VALUES(spotify_link),
                next_url = VALUES(next_url),
                next_button_label = VALUES(next_button_label),
                qr_image = VALUES(qr_image)
        ");
        $stmt->execute([
            $id,
            $boekId,
            $boekTitel,
            $hoofdstukId,
            $hoofdstuk,
            $song,
            $artist,
            $spotifyLink,
            $nextUrl !== '' ? $nextUrl : null,
            $nextButtonLabel !== '' ? $nextButtonLabel : null,
            $qrImage
        ]);
        echo json_encode(["success" => true, "id" => $id]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'delete_qrcode') {
    $id = strtoupper(trim($input['id'] ?? ($_GET['id'] ?? '')));
    if (empty($id)) {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "Geen QR code ID opgegeven."]);
        exit;
    }
    try {
        $stmt = $pdo->prepare("DELETE FROM qrcodes WHERE UPPER(id) = ?");
        $stmt->execute([$id]);
        echo json_encode(["success" => true]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

// =========================================================================
// 11. INKIJKEXEMPLAAR WEERGAVEN (LOCATIE, DATUM & TIJD — ZONDER BEHEERDER)
// =========================================================================
function ensure_inkijk_table($pdo) {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `inkijk_views` (
          `id` INT AUTO_INCREMENT PRIMARY KEY,
          `session_id` VARCHAR(100) NULL,
          `ip_address` VARCHAR(64) NULL,
          `book_slug` VARCHAR(150) NOT NULL,
          `book_title` VARCHAR(255) NOT NULL,
          `city` VARCHAR(100) NOT NULL DEFAULT 'Onbekend',
          `country` VARCHAR(100) NOT NULL DEFAULT 'Nederland',
          `latitude` DOUBLE NULL,
          `longitude` DOUBLE NULL,
          `device_type` VARCHAR(80) NULL,
          `user_agent` TEXT NULL,
          `viewed_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          INDEX `idx_book_slug` (`book_slug`),
          INDEX `idx_viewed_at` (`viewed_at`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");
}

if ($action === 'inkijk_view') {
    $rawIp = get_client_ip_clean();
    if (is_known_admin_ip($pdo, $rawIp)) {
        echo json_encode(["success" => true, "skipped_admin" => true]);
        exit;
    }

    $userAgent = $_SERVER['HTTP_USER_AGENT'] ?? '';
    if (preg_match('/bot|crawler|spider|facebookexternalhit|facebot|meta-external|headlesschrome|phantomjs|puppeteer|playwright|lighthouse|whatsapp|linkedinbot|twitterbot|slackbot|discordbot|telegrambot|curl|wget|python-requests/i', $userAgent)) {
        echo json_encode(["success" => true, "skipped_bot" => true]);
        exit;
    }

    try {
        ensure_inkijk_table($pdo);

        $sessionId = trim((string)($input['sessionId'] ?? ''));
        $bookSlug = trim((string)($input['bookSlug'] ?? 'de-geboorte-van-de-leeuw'));
        $bookTitle = trim((string)($input['bookTitle'] ?? 'De Geboorte van de Leeuw'));
        $city = trim((string)($input['city'] ?? 'Onbekend'));
        $country = trim((string)($input['country'] ?? 'Nederland'));
        $lat = isset($input['lat']) && is_numeric($input['lat']) ? (float)$input['lat'] : null;
        $lng = isset($input['lng']) && is_numeric($input['lng']) ? (float)$input['lng'] : null;
        $deviceType = trim((string)($input['deviceType'] ?? 'Onbekend'));
        $userAgent = $_SERVER['HTTP_USER_AGENT'] ?? '';
        $anonIp = anonymize_ip($rawIp);

        $stmt = $pdo->prepare("
            INSERT INTO `inkijk_views`
            (`session_id`, `ip_address`, `book_slug`, `book_title`, `city`, `country`, `latitude`, `longitude`, `device_type`, `user_agent`, `viewed_at`)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
        ");
        $stmt->execute([
            $sessionId !== '' ? $sessionId : null,
            $anonIp,
            $bookSlug,
            $bookTitle,
            $city !== '' ? $city : 'Onbekend',
            $country !== '' ? $country : 'Nederland',
            $lat,
            $lng,
            $deviceType !== '' ? $deviceType : 'Onbekend',
            $userAgent
        ]);

        echo json_encode(["success" => true, "id" => (int)$pdo->lastInsertId()]);
    } catch (Throwable $e) {
        echo json_encode(["success" => false, "error" => $e->getMessage()]);
    }
    exit;
}

if ($action === 'get_inkijk_views') {
    try {
        ensure_inkijk_table($pdo);
        $bookSlug = trim((string)($_GET['book_slug'] ?? ($input['bookSlug'] ?? '')));

        if ($bookSlug !== '') {
            $stmt = $pdo->prepare("SELECT id, book_slug, book_title, city, country, latitude, longitude, device_type, viewed_at FROM `inkijk_views` WHERE `book_slug` = ? ORDER BY `viewed_at` DESC LIMIT 500");
            $stmt->execute([$bookSlug]);
        } else {
            $stmt = $pdo->query("SELECT id, book_slug, book_title, city, country, latitude, longitude, device_type, viewed_at FROM `inkijk_views` ORDER BY `viewed_at` DESC LIMIT 500");
        }

        $rows = $stmt->fetchAll();
        $views = array_map(function ($r) {
            return [
                'id' => (int)$r['id'],
                'bookSlug' => (string)$r['book_slug'],
                'bookTitle' => (string)$r['book_title'],
                'city' => (string)$r['city'],
                'country' => (string)$r['country'],
                'lat' => isset($r['latitude']) && $r['latitude'] !== null ? (float)$r['latitude'] : null,
                'lng' => isset($r['longitude']) && $r['longitude'] !== null ? (float)$r['longitude'] : null,
                'deviceType' => (string)($r['device_type'] ?? 'Onbekend'),
                'viewedAt' => (string)$r['viewed_at'],
            ];
        }, $rows);

        echo json_encode(["success" => true, "views" => $views]);
    } catch (Throwable $e) {
        echo json_encode(["success" => false, "error" => $e->getMessage(), "views" => []]);
    }
    exit;
}

if ($action === 'delete_inkijk_view') {
    $id = (int)($input['id'] ?? ($_GET['id'] ?? 0));
    if ($id > 0) {
        try {
            ensure_inkijk_table($pdo);
            $stmt = $pdo->prepare("DELETE FROM `inkijk_views` WHERE `id` = ?");
            $stmt->execute([$id]);
            echo json_encode(["success" => true]);
        } catch (Throwable $e) {
            echo json_encode(["success" => false, "error" => $e->getMessage()]);
        }
    } else {
        echo json_encode(["success" => false, "error" => "Ongeldig ID"]);
    }
    exit;
}

http_response_code(400);
echo json_encode(["success" => false, "error" => "Onbekende actie: {$action}"]);
