<?php
/**
 * ==============================================================================
 * Spaanse Chat-Tolk MySQL Database Bridge
 * Locatie op server: /www/api/tolk_database.php
 * Database: paulw6_Music
 * Tabel: tolk_state (id, dossier, insta_messages, spar_messages, updated_at)
 * ==============================================================================
 */

header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-API-Key");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

header("Content-Type: application/json; charset=UTF-8");

$API_KEY = "music-secret-key-paul-2026";
$action = $_GET['action'] ?? 'get_state';

$headers = function_exists('getallheaders') ? getallheaders() : [];
$receivedKey = $_SERVER['HTTP_X_API_KEY'] ?? ($headers['X-API-Key'] ?? ($headers['x-api-key'] ?? ($_GET['key'] ?? '')));

// Alle acties zijn strikt privé (beheerder-only)
if ($receivedKey !== $API_KEY) {
    http_response_code(401);
    echo json_encode(["success" => false, "error" => "Unauthorized: Ongeldige API Key."]);
    exit;
}

$db_host = getenv('DB_HOST') ?: '127.0.0.1';
$db_name = getenv('DB_NAME') ?: 'paulw6_Music';
$db_user = getenv('DB_USER') ?: 'paulw6_Music';
$db_pass = getenv('DB_PASS') ?: 'MusicWasMyFirstLove1965!';
$db_port = 3306;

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
        ]);
        break;
    } catch (PDOException $e) {
        $connectionErrors[] = $e->getMessage();
    }
}

if (!$pdo) {
    http_response_code(500);
    echo json_encode([
        "success" => false,
        "error" => "Database connectie mislukt: " . implode(" | ", $connectionErrors),
    ]);
    exit;
}

$pdo->exec("
    CREATE TABLE IF NOT EXISTS tolk_state (
        id INT NOT NULL PRIMARY KEY,
        dossier LONGTEXT NOT NULL,
        insta_messages LONGTEXT NOT NULL,
        spar_messages LONGTEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
");

$stmtCheck = $pdo->query("SELECT id FROM tolk_state WHERE id = 1 LIMIT 1");
if (!$stmtCheck->fetch()) {
    $initStmt = $pdo->prepare("INSERT INTO tolk_state (id, dossier, insta_messages, spar_messages) VALUES (1, '', '[]', '[]')");
    $initStmt->execute();
}

if ($action === 'get_state') {
    $row = $pdo->query("SELECT dossier, insta_messages, spar_messages, updated_at FROM tolk_state WHERE id = 1 LIMIT 1")->fetch();
    $insta = json_decode($row['insta_messages'] ?? '[]', true);
    $spar = json_decode($row['spar_messages'] ?? '[]', true);
    echo json_encode([
        "success" => true,
        "dossier" => (string)($row['dossier'] ?? ''),
        "instaMessages" => is_array($insta) ? $insta : [],
        "sparMessages" => is_array($spar) ? $spar : [],
        "updatedAt" => $row['updated_at'] ?? null,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'save_state') {
    $raw = file_get_contents('php://input');
    $input = json_decode($raw, true);
    if (!is_array($input)) {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "Ongeldige JSON payload."]);
        exit;
    }

    $current = $pdo->query("SELECT dossier, insta_messages, spar_messages FROM tolk_state WHERE id = 1 LIMIT 1")->fetch();
    $dossier = array_key_exists('dossier', $input) ? (string)$input['dossier'] : (string)$current['dossier'];
    $instaJson = array_key_exists('instaMessages', $input)
        ? json_encode($input['instaMessages'], JSON_UNESCAPED_UNICODE)
        : (string)$current['insta_messages'];
    $sparJson = array_key_exists('sparMessages', $input)
        ? json_encode($input['sparMessages'], JSON_UNESCAPED_UNICODE)
        : (string)$current['spar_messages'];

    $upd = $pdo->prepare("UPDATE tolk_state SET dossier = ?, insta_messages = ?, spar_messages = ? WHERE id = 1");
    $upd->execute([$dossier, $instaJson, $sparJson]);

    echo json_encode([
        "success" => true,
        "updatedAt" => gmdate('c'),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

http_response_code(400);
echo json_encode(["success" => false, "error" => "Onbekende actie."]);
