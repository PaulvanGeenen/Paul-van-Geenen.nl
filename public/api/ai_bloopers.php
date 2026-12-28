<?php
/**
 * ==============================================================================
 * Paul van Geenen.nl - AI Gruwelgalerij / Bloopers API
 * ==============================================================================
 * - Slaat geüploade afbeeldingen op in /images/ai-bloopers/
 * - Slaat metadata op in MySQL tabel `ai_bloopers`
 * - Ondersteunt bulk-upload (multipart of base64), lijst ophalen en verwijderen
 */

header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-API-Key");
header("Cache-Control: no-store, no-cache, must-revalidate, max-age=0");
header("Pragma: no-cache");
header("Content-Type: application/json; charset=UTF-8");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$db_host = getenv('ANALYTICS_DB_HOST') ?: '127.0.0.1';
$db_name = getenv('ANALYTICS_DB_NAME') ?: 'paulw6_Analytics';
$db_user = getenv('ANALYTICS_DB_USER') ?: 'paulw6_admin';
$db_pass = getenv('ANALYTICS_DB_PASS') ?: 'D7dBQz3@7dMvKGd';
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
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        break;
    } catch (PDOException $e) {
        $connectionErrors[] = $e->getMessage();
    }
}

if (!$pdo) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Databaseverbinding mislukt.', 'details' => $connectionErrors]);
    exit;
}

$pdo->exec("
    CREATE TABLE IF NOT EXISTS ai_bloopers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        filename VARCHAR(255) NOT NULL UNIQUE,
        url VARCHAR(500) NOT NULL,
        likes INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
");

try {
    $pdo->exec("ALTER TABLE ai_bloopers ADD COLUMN likes INT NOT NULL DEFAULT 0");
} catch (PDOException $e) {}

$pdo->exec("
    CREATE TABLE IF NOT EXISTS ai_bloopers_audio (
        id INT AUTO_INCREMENT PRIMARY KEY,
        filename VARCHAR(255) NOT NULL UNIQUE,
        title VARCHAR(255) NOT NULL,
        url VARCHAR(500) NOT NULL,
        sort_order INT NOT NULL DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
");

$uploadDir = __DIR__ . '/../images/ai-bloopers';
if (!is_dir($uploadDir)) {
    @mkdir($uploadDir, 0755, true);
}
$uploadDir = realpath($uploadDir) ?: $uploadDir;

$audioUploadDir = __DIR__ . '/../audio/ai-bloopers';
if (!is_dir($audioUploadDir)) {
    @mkdir($audioUploadDir, 0755, true);
}
$audioUploadDir = realpath($audioUploadDir) ?: $audioUploadDir;

$action = $_GET['action'] ?? $_POST['action'] ?? '';
$rawInput = file_get_contents('php://input');
$jsonBody = $rawInput ? json_decode($rawInput, true) : null;
if (!$action && is_array($jsonBody) && !empty($jsonBody['action'])) {
    $action = (string)$jsonBody['action'];
}

function sanitizeImageFilename(string $raw): string {
    $base = basename(str_replace(['\\', "\0"], ['/', ''], $raw));
    $base = preg_replace('/[^a-zA-Z0-9._\-\s]/', '_', $base);
    $base = trim($base, '. ');
    return $base ?: ('image_' . uniqid() . '.jpg');
}

function isAllowedImageExt(string $filename): bool {
    $ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
    return in_array($ext, ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'], true);
}

function isAllowedAudioExt(string $filename): bool {
    $ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
    return in_array($ext, ['mp3', 'm4a', 'ogg', 'wav'], true);
}

if ($action === 'list' || ($action === '' && $_SERVER['REQUEST_METHOD'] === 'GET')) {
    // Synchroniseer eventuele losse bestanden in de map met de tabel
    if (is_dir($uploadDir)) {
        $files = @scandir($uploadDir) ?: [];
        foreach ($files as $f) {
            if ($f === '.' || $f === '..') continue;
            if (!isAllowedImageExt($f)) continue;
            $full = $uploadDir . '/' . $f;
            if (!is_file($full)) continue;
            $url = '/images/ai-bloopers/' . rawurlencode($f);
            $stmt = $pdo->prepare("INSERT IGNORE INTO ai_bloopers (filename, url) VALUES (?, ?)");
            $stmt->execute([$f, $url]);
        }
    }

    $rows = $pdo->query("SELECT id, filename, url, likes, created_at FROM ai_bloopers ORDER BY id DESC")->fetchAll();
    // Filter records waarvan het bestand niet meer bestaat
    $valid = [];
    foreach ($rows as $row) {
        $path = $uploadDir . '/' . $row['filename'];
        if (is_file($path)) {
            $row['id'] = (int)$row['id'];
            $row['likes'] = (int)($row['likes'] ?? 0);
            $valid[] = $row;
        } else {
            $del = $pdo->prepare("DELETE FROM ai_bloopers WHERE id = ?");
            $del->execute([$row['id']]);
        }
    }

    echo json_encode(['success' => true, 'items' => $valid]);
    exit;
}

if ($action === 'upload') {
    $saved = [];
    $errors = [];

    // 1. Multipart upload (images[] of image)
    if (!empty($_FILES)) {
        $fileGroups = [];
        if (isset($_FILES['images'])) {
            $f = $_FILES['images'];
            if (is_array($f['name'])) {
                for ($i = 0; $i < count($f['name']); $i++) {
                    $fileGroups[] = [
                        'name' => $f['name'][$i],
                        'tmp_name' => $f['tmp_name'][$i],
                        'error' => $f['error'][$i],
                    ];
                }
            } else {
                $fileGroups[] = $f;
            }
        } elseif (isset($_FILES['image'])) {
            $fileGroups[] = $_FILES['image'];
        }

        foreach ($fileGroups as $fg) {
            if (($fg['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
                $errors[] = ($fg['name'] ?? 'bestand') . ': uploadfout (' . ($fg['error'] ?? -1) . ')';
                continue;
            }
            $origName = sanitizeImageFilename((string)$fg['name']);
            if (!isAllowedImageExt($origName)) {
                $errors[] = $origName . ': ongeldig afbeeldingstype';
                continue;
            }
            $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
            $stem = pathinfo($origName, PATHINFO_FILENAME);
            $uniqueName = date('Ymd_His') . '_' . substr(bin2hex(random_bytes(4)), 0, 8) . '_' . substr($stem, 0, 40) . '.' . $ext;
            $dest = $uploadDir . '/' . $uniqueName;

            if (!move_uploaded_file($fg['tmp_name'], $dest)) {
                $errors[] = $origName . ': opslaan op server mislukt';
                continue;
            }

            $url = '/images/ai-bloopers/' . rawurlencode($uniqueName);
            $stmt = $pdo->prepare("INSERT INTO ai_bloopers (filename, url) VALUES (?, ?)");
            $stmt->execute([$uniqueName, $url]);
            $saved[] = [
                'id' => (int)$pdo->lastInsertId(),
                'filename' => $uniqueName,
                'url' => $url,
                'likes' => 0,
                'created_at' => date('Y-m-d H:i:s'),
            ];
        }
    }
    // 2. JSON base64 upload fallback
    elseif (is_array($jsonBody) && !empty($jsonBody['dataUrl'])) {
        $dataUrl = (string)$jsonBody['dataUrl'];
        if (preg_match('/^data:image\/(png|jpe?g|webp|gif|avif);base64,(.+)$/i', $dataUrl, $m)) {
            $ext = strtolower($m[1]) === 'jpeg' ? 'jpg' : strtolower($m[1]);
            $bin = base64_decode($m[2]);
            if ($bin !== false) {
                $uniqueName = date('Ymd_His') . '_' . substr(bin2hex(random_bytes(4)), 0, 8) . '.' . $ext;
                $dest = $uploadDir . '/' . $uniqueName;
                if (file_put_contents($dest, $bin) !== false) {
                    $url = '/images/ai-bloopers/' . rawurlencode($uniqueName);
                    $stmt = $pdo->prepare("INSERT INTO ai_bloopers (filename, url) VALUES (?, ?)");
                    $stmt->execute([$uniqueName, $url]);
                    $saved[] = [
                        'id' => (int)$pdo->lastInsertId(),
                        'filename' => $uniqueName,
                        'url' => $url,
                        'likes' => 0,
                        'created_at' => date('Y-m-d H:i:s'),
                    ];
                }
            }
        }
    }

    echo json_encode([
        'success' => count($saved) > 0,
        'items' => $saved,
        'errors' => $errors,
    ]);
    exit;
}

if ($action === 'like') {
    $id = is_array($jsonBody) ? (int)($jsonBody['id'] ?? 0) : 0;
    $delta = is_array($jsonBody) ? (int)($jsonBody['delta'] ?? 1) : 1;
    $delta = $delta >= 0 ? 1 : -1;

    if ($id <= 0) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Geen geldig id opgegeven']);
        exit;
    }

    $stmt = $pdo->prepare("UPDATE ai_bloopers SET likes = GREATEST(0, likes + ?) WHERE id = ?");
    $stmt->execute([$delta, $id]);

    $sel = $pdo->prepare("SELECT likes FROM ai_bloopers WHERE id = ?");
    $sel->execute([$id]);
    $row = $sel->fetch();

    echo json_encode([
        'success' => (bool)$row,
        'id' => $id,
        'likes' => $row ? (int)$row['likes'] : 0,
    ]);
    exit;
}

if ($action === 'delete') {
    $ids = [];
    if (is_array($jsonBody)) {
        if (!empty($jsonBody['ids']) && is_array($jsonBody['ids'])) {
            $ids = array_map('intval', $jsonBody['ids']);
        } elseif (!empty($jsonBody['id'])) {
            $ids = [(int)$jsonBody['id']];
        }
    }

    if (empty($ids)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Geen id opgegeven']);
        exit;
    }

    $deleted = 0;
    foreach ($ids as $id) {
        $stmt = $pdo->prepare("SELECT filename FROM ai_bloopers WHERE id = ?");
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if ($row) {
            $path = $uploadDir . '/' . $row['filename'];
            if (is_file($path)) {
                @unlink($path);
            }
            $del = $pdo->prepare("DELETE FROM ai_bloopers WHERE id = ?");
            $del->execute([$id]);
            $deleted++;
        }
    }

    echo json_encode(['success' => true, 'deleted' => $deleted]);
    exit;
}

if ($action === 'audio_list') {
    if (is_dir($audioUploadDir)) {
        $files = @scandir($audioUploadDir) ?: [];
        $maxOrder = (int)$pdo->query("SELECT COALESCE(MAX(sort_order), 0) FROM ai_bloopers_audio")->fetchColumn();
        foreach ($files as $f) {
            if ($f === '.' || $f === '..' || !isAllowedAudioExt($f)) continue;
            $full = $audioUploadDir . '/' . $f;
            if (!is_file($full)) continue;
            $chk = $pdo->prepare("SELECT id FROM ai_bloopers_audio WHERE filename = ?");
            $chk->execute([$f]);
            if (!$chk->fetch()) {
                $maxOrder++;
                $title = pathinfo($f, PATHINFO_FILENAME);
                $url = '/audio/ai-bloopers/' . rawurlencode($f);
                $ins = $pdo->prepare("INSERT IGNORE INTO ai_bloopers_audio (filename, title, url, sort_order) VALUES (?, ?, ?, ?)");
                $ins->execute([$f, $title, $url, $maxOrder]);
            }
        }
    }

    $rows = $pdo->query("SELECT id, filename, title, url, sort_order, created_at FROM ai_bloopers_audio ORDER BY sort_order ASC, id ASC")->fetchAll();
    $valid = [];
    foreach ($rows as $row) {
        if (is_file($audioUploadDir . '/' . $row['filename'])) {
            $row['id'] = (int)$row['id'];
            $row['sort_order'] = (int)$row['sort_order'];
            $valid[] = $row;
        } else {
            $del = $pdo->prepare("DELETE FROM ai_bloopers_audio WHERE id = ?");
            $del->execute([$row['id']]);
        }
    }
    echo json_encode(['success' => true, 'tracks' => $valid]);
    exit;
}

if ($action === 'audio_upload') {
    $saved = [];
    $errors = [];
    $maxOrder = (int)$pdo->query("SELECT COALESCE(MAX(sort_order), 0) FROM ai_bloopers_audio")->fetchColumn();

    $fileGroups = [];
    if (isset($_FILES['audios'])) {
        $f = $_FILES['audios'];
        if (is_array($f['name'])) {
            for ($i = 0; $i < count($f['name']); $i++) {
                $fileGroups[] = [
                    'name' => $f['name'][$i],
                    'tmp_name' => $f['tmp_name'][$i],
                    'error' => $f['error'][$i],
                ];
            }
        } else {
            $fileGroups[] = $f;
        }
    } elseif (isset($_FILES['audio'])) {
        $fileGroups[] = $_FILES['audio'];
    }

    foreach ($fileGroups as $fg) {
        if (($fg['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            $errors[] = ($fg['name'] ?? 'bestand') . ': uploadfout';
            continue;
        }
        $rawName = (string)$fg['name'];
        $displayTitle = trim(pathinfo($rawName, PATHINFO_FILENAME)) ?: 'Track';
        $origName = sanitizeImageFilename($rawName);
        if (!isAllowedAudioExt($origName)) {
            $errors[] = $origName . ': alleen MP3/M4A/OGG/WAV toegestaan';
            continue;
        }
        $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
        $stem = pathinfo($origName, PATHINFO_FILENAME);
        $uniqueName = date('Ymd_His') . '_' . substr(bin2hex(random_bytes(4)), 0, 8) . '_' . substr($stem, 0, 50) . '.' . $ext;
        $dest = $audioUploadDir . '/' . $uniqueName;

        if (!move_uploaded_file($fg['tmp_name'], $dest)) {
            $errors[] = $origName . ': opslaan mislukt';
            continue;
        }

        $maxOrder++;
        $url = '/audio/ai-bloopers/' . rawurlencode($uniqueName);
        $stmt = $pdo->prepare("INSERT INTO ai_bloopers_audio (filename, title, url, sort_order) VALUES (?, ?, ?, ?)");
        $stmt->execute([$uniqueName, $displayTitle, $url, $maxOrder]);
        $saved[] = [
            'id' => (int)$pdo->lastInsertId(),
            'filename' => $uniqueName,
            'title' => $displayTitle,
            'url' => $url,
            'sort_order' => $maxOrder,
            'created_at' => date('Y-m-d H:i:s'),
        ];
    }

    echo json_encode([
        'success' => count($saved) > 0,
        'tracks' => $saved,
        'errors' => $errors,
    ]);
    exit;
}

if ($action === 'audio_reorder') {
    $ids = is_array($jsonBody) && !empty($jsonBody['ids']) && is_array($jsonBody['ids'])
        ? array_map('intval', $jsonBody['ids'])
        : [];
    if (empty($ids)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Geen volgorde opgegeven']);
        exit;
    }
    $stmt = $pdo->prepare("UPDATE ai_bloopers_audio SET sort_order = ? WHERE id = ?");
    foreach ($ids as $idx => $id) {
        $stmt->execute([$idx + 1, $id]);
    }
    echo json_encode(['success' => true]);
    exit;
}

if ($action === 'audio_delete') {
    $id = is_array($jsonBody) ? (int)($jsonBody['id'] ?? 0) : 0;
    if ($id <= 0) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Geen id opgegeven']);
        exit;
    }
    $stmt = $pdo->prepare("SELECT filename FROM ai_bloopers_audio WHERE id = ?");
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if ($row) {
        $path = $audioUploadDir . '/' . $row['filename'];
        if (is_file($path)) {
            @unlink($path);
        }
        $del = $pdo->prepare("DELETE FROM ai_bloopers_audio WHERE id = ?");
        $del->execute([$id]);
    }
    echo json_encode(['success' => true]);
    exit;
}

http_response_code(400);
echo json_encode(['success' => false, 'error' => 'Onbekende actie']);
