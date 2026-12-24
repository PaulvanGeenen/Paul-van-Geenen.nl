<?php
/**
 * ==============================================================================
 * Fragmenten & Verhalen Database Gateway (TransIP MySQL: paulw6_Music)
 * ==============================================================================
 * Slaat losse teksten / verhalen / boekfragmenten op die in de eBook-reader
 * (/fragment/<slug>) gelezen kunnen worden met voorblad, titelpagina,
 * copyrightpagina, optionele eind-illustratie en optionele achtergrondmuziek.
 */

header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-API-Key");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

header("Content-Type: application/json; charset=UTF-8");

$API_KEY = "music-secret-key-paul-2026";
$headers = function_exists('getallheaders') ? getallheaders() : [];
$receivedKey = $_SERVER['HTTP_X_API_KEY'] ?? ($headers['X-API-Key'] ?? ($headers['x-api-key'] ?? ($_GET['key'] ?? '')));

$db_host = getenv('DB_HOST') ?: '127.0.0.1';
$db_name = getenv('DB_NAME') ?: 'paulw6_Music';
$db_user = getenv('DB_USER') ?: 'paulw6_Music';
$db_pass = getenv('DB_PASS') ?: 'MusicWasMyFirstLove1965!';
$db_port = 3306;

$pdo = null;
$connectionErrors = [];
foreach (array_unique([$db_host, '127.0.0.1', 'localhost;port=3306', 'localhost']) as $candidateHost) {
    try {
        $dsn = (strpos($candidateHost, ';') !== false)
            ? "mysql:host={$candidateHost};dbname={$db_name};charset=utf8mb4"
            : "mysql:host={$candidateHost};port={$db_port};dbname={$db_name};charset=utf8mb4";
        $pdo = new PDO($dsn, $db_user, $db_pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_TIMEOUT => 3
        ]);
        break;
    } catch (PDOException $e) {
        $connectionErrors[$candidateHost] = $e->getMessage();
    }
}

if (!$pdo) {
    http_response_code(500);
    echo json_encode(["success" => false, "error" => "Database verbinding mislukt.", "details" => $connectionErrors]);
    exit;
}

// Zorg dat de tabel bestaat
try {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS fragments (
            id INT AUTO_INCREMENT PRIMARY KEY,
            slug VARCHAR(191) NOT NULL UNIQUE,
            title VARCHAR(255) NOT NULL,
            subtitle VARCHAR(255) DEFAULT '',
            chapter_title VARCHAR(255) DEFAULT '',
            author VARCHAR(255) DEFAULT 'Paul van Geenen',
            publisher VARCHAR(255) DEFAULT 'Lion Books',
            teaser TEXT,
            cover_image VARCHAR(500) DEFAULT '',
            end_image VARCHAR(500) DEFAULT '',
            body_text LONGTEXT NOT NULL,
            music_track_id VARCHAR(100) DEFAULT NULL,
            music_track_title VARCHAR(255) DEFAULT NULL,
            music_track_url VARCHAR(500) DEFAULT NULL,
            music_album_id VARCHAR(100) DEFAULT NULL,
            music_album_title VARCHAR(255) DEFAULT NULL,
            item_type VARCHAR(32) NOT NULL DEFAULT 'ebook',
            is_public TINYINT(1) NOT NULL DEFAULT 0,
            read_count INT NOT NULL DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    ");
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(["success" => false, "error" => "Tabel aanmaken mislukt: " . $e->getMessage()]);
    exit;
}

// Voeg album- en type-kolommen toe aan bestaande fragments-tabel indien nodig
foreach ([
    'music_album_id' => "ALTER TABLE fragments ADD COLUMN music_album_id VARCHAR(100) DEFAULT NULL AFTER music_track_url",
    'music_album_title' => "ALTER TABLE fragments ADD COLUMN music_album_title VARCHAR(255) DEFAULT NULL AFTER music_album_id",
    'item_type' => "ALTER TABLE fragments ADD COLUMN item_type VARCHAR(32) NOT NULL DEFAULT 'ebook' AFTER music_album_title",
] as $colName => $alterSql) {
    try {
        $colChk = $pdo->query("SHOW COLUMNS FROM fragments LIKE '{$colName}'")->fetch();
        if (!$colChk) {
            $pdo->exec($alterSql);
        }
    } catch (Throwable $e) {}
}

$input = json_decode(file_get_contents("php://input"), true) ?? [];
$action = $_GET['action'] ?? ($input['action'] ?? 'list_public');

function slugify(string $text): string {
    $text = mb_strtolower(trim($text), 'UTF-8');
    $trans = [
        'á'=>'a','à'=>'a','ä'=>'a','â'=>'a','é'=>'e','è'=>'e','ë'=>'e','ê'=>'e',
        'í'=>'i','ì'=>'i','ï'=>'i','î'=>'i','ó'=>'o','ò'=>'o','ö'=>'o','ô'=>'o',
        'ú'=>'u','ù'=>'u','ü'=>'u','û'=>'u','ñ'=>'n','ç'=>'c','ß'=>'ss'
    ];
    $text = strtr($text, $trans);
    $text = preg_replace('/[^a-z0-9]+/', '-', $text);
    $text = trim($text, '-');
    return $text !== '' ? $text : ('fragment-' . time());
}

function resolveMusicUrlForTrack(PDO $pdo, ?string $trackId, ?string $fallbackUrl): ?string {
    if ($fallbackUrl && trim($fallbackUrl) !== '') {
        return trim($fallbackUrl);
    }
    if (!$trackId || trim($trackId) === '') {
        return null;
    }
    try {
        $stmt = $pdo->prepare("SELECT title, foldername FROM tracks WHERE CAST(id AS CHAR) = ? LIMIT 1");
        $stmt->execute([trim($trackId)]);
        $trk = $stmt->fetch();
        if ($trk) {
            $baseDir = dirname(__DIR__) . '/@music';
            $dirPath = $baseDir . '/' . $trk['foldername'];
            if (is_dir($dirPath)) {
                foreach ((@scandir($dirPath) ?: []) as $f) {
                    if ($f === '.' || $f === '..') continue;
                    $fl = strtolower($f);
                    if (
                        preg_match('/\.mp3$/i', $f) &&
                        strpos($fl, 'audiobook') === false &&
                        strpos($fl, 'audioboek') === false &&
                        strpos($fl, 'reflectie') === false &&
                        strpos($fl, 'reflection') === false
                    ) {
                        return '/@music/' . rawurlencode($trk['foldername']) . '/' . rawurlencode($f);
                    }
                }
            }
            return '/@music/' . rawurlencode($trk['foldername']) . '/' . rawurlencode($trk['title']) . '.mp3';
        }
    } catch (Throwable $e) {}
    return null;
}

function resolveReflectionUrlForTrack(PDO $pdo, ?string $trackId, ?string $musicUrl): ?string {
    $candidates = [];
    if ($musicUrl && preg_match('#/@music/([^/]+)/#i', $musicUrl, $m)) {
        $candidates[] = rawurldecode($m[1]);
    }
    if ($trackId && trim($trackId) !== '') {
        try {
            $stmt = $pdo->prepare("SELECT foldername FROM tracks WHERE CAST(id AS CHAR) = ? LIMIT 1");
            $stmt->execute([trim($trackId)]);
            $trk = $stmt->fetch();
            if ($trk && !empty($trk['foldername'])) {
                $fn = preg_replace('#^/?@music/#i', '', trim($trk['foldername']));
                $fn = trim($fn, '/');
                if ($fn !== '' && !in_array($fn, $candidates, true)) {
                    $candidates[] = $fn;
                }
            }
        } catch (Throwable $e) {}
    }

    foreach ($candidates as $foldername) {
        $dirPath = dirname(__DIR__) . '/@music/' . $foldername;
        if (!is_dir($dirPath)) {
            continue;
        }
        foreach ((@scandir($dirPath) ?: []) as $f) {
            if ($f === '.' || $f === '..') continue;
            $fl = strtolower($f);
            if (
                preg_match('/\.(mp3|m4a|wav|ogg|aac)$/i', $f) &&
                (strpos($fl, 'reflectie') !== false ||
                 strpos($fl, 'reflection') !== false ||
                 strpos($fl, 'reglectie') !== false)
            ) {
                return '/@music/' . rawurlencode($foldername) . '/' . rawurlencode($f);
            }
        }
    }
    return null;
}

function resolveAlbumTracks(PDO $pdo, ?string $albumId, ?string $albumTitle): array {
    $tracksOut = [];
    $albumCoverUrl = null;
    $idTrim = trim((string)$albumId);
    $titleTrim = trim((string)$albumTitle);
    if ($idTrim === '' && $titleTrim === '') {
        return ['album_cover_url' => null, 'album_tracks' => []];
    }

    try {
        $alb = null;
        if ($idTrim !== '') {
            $stmtA = $pdo->prepare("SELECT id, title, cover FROM albums WHERE CAST(id AS CHAR) = ? LIMIT 1");
            $stmtA->execute([$idTrim]);
            $alb = $stmtA->fetch();
        }
        if (!$alb && $titleTrim !== '') {
            $stmtA = $pdo->prepare("SELECT id, title, cover FROM albums WHERE LOWER(title) = LOWER(?) LIMIT 1");
            $stmtA->execute([$titleTrim]);
            $alb = $stmtA->fetch();
        }
        if (!$alb) {
            return ['album_cover_url' => null, 'album_tracks' => []];
        }

        $albId = $alb['id'];
        $albTitle = (string)($alb['title'] ?? $titleTrim);
        $rawAlbCover = trim((string)($alb['cover'] ?? ''));
        if ($rawAlbCover !== '') {
            $albumCoverUrl = $rawAlbCover;
        }

        $stmtT = $pdo->prepare("SELECT id, title, foldername FROM tracks WHERE album_id = ? ORDER BY track_order ASC, id ASC");
        $stmtT->execute([$albId]);
        $rows = $stmtT->fetchAll();

        $baseDir = dirname(__DIR__) . '/@music';
        foreach ($rows as $trk) {
            $folder = trim((string)($trk['foldername'] ?? ''));
            if ($folder === '') continue;
            $dirPath = $baseDir . '/' . $folder;
            $mp3Url = null;
            $landscapeImg = null;
            $defaultImg = null;

            if (is_dir($dirPath)) {
                foreach ((@scandir($dirPath) ?: []) as $f) {
                    if ($f === '.' || $f === '..') continue;
                    $fl = strtolower($f);
                    $encoded = '/@music/' . rawurlencode($folder) . '/' . rawurlencode($f);
                    if (
                        !$mp3Url &&
                        preg_match('/\.mp3$/i', $f) &&
                        strpos($fl, 'audiobook') === false &&
                        strpos($fl, 'audioboek') === false &&
                        strpos($fl, 'reflectie') === false &&
                        strpos($fl, 'reflection') === false &&
                        strpos($fl, 'reglectie') === false
                    ) {
                        $mp3Url = $encoded;
                    } elseif (preg_match('/\.(jpg|jpeg|png|webp)$/i', $f)) {
                        if (strpos($fl, 'landscape') !== false) {
                            $landscapeImg = $encoded;
                        } elseif (strpos($fl, 'portrait') === false && !$defaultImg) {
                            $defaultImg = $encoded;
                        }
                    }
                }
            }

            if (!$mp3Url) {
                $mp3Url = '/@music/' . rawurlencode($folder) . '/' . rawurlencode((string)$trk['title']) . '.mp3';
            }
            $coverUrl = $landscapeImg ?: ($defaultImg ?: $albumCoverUrl);
            if (!$albumCoverUrl && $coverUrl) {
                $albumCoverUrl = $coverUrl;
            }

            $tracksOut[] = [
                'id' => (string)$trk['id'],
                'title' => (string)$trk['title'],
                'album' => $albTitle,
                'foldername' => $folder,
                'mp3_url' => $mp3Url,
                'cover_url' => $coverUrl,
            ];
        }
    } catch (Throwable $e) {}

    return ['album_cover_url' => $albumCoverUrl, 'album_tracks' => $tracksOut];
}

// ==============================================================================
// 1. OPENBARE LIJST (is_public = 1)
// ==============================================================================
if ($action === 'list_public') {
    $stmt = $pdo->query("
        SELECT id, slug, title, subtitle, chapter_title, author, publisher, teaser, cover_image, end_image, music_track_id, music_track_title, music_album_id, music_album_title, item_type, is_public, read_count, created_at, updated_at
        FROM fragments
        WHERE is_public = 1
        ORDER BY created_at DESC, id DESC
    ");
    echo json_encode(["success" => true, "fragments" => $stmt->fetchAll()], JSON_UNESCAPED_SLASHES);
    exit;
}

// ==============================================================================
// 2. ÉÉN FRAGMENT OPHALEN (via slug of id — werkt voor openbaar én deellink-only)
// ==============================================================================
if ($action === 'get_fragment') {
    $slug = trim((string)($_GET['slug'] ?? ''));
    $id = isset($_GET['id']) ? (int)$_GET['id'] : 0;

    if ($slug === '' && !$id) {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "Geen slug of id opgegeven."]);
        exit;
    }

    if ($slug !== '') {
        $stmt = $pdo->prepare("SELECT * FROM fragments WHERE LOWER(slug) = LOWER(?) LIMIT 1");
        $stmt->execute([$slug]);
    } else {
        $stmt = $pdo->prepare("SELECT * FROM fragments WHERE id = ? LIMIT 1");
        $stmt->execute([$id]);
    }
    $frag = $stmt->fetch();

    if (!$frag) {
        http_response_code(404);
        echo json_encode(["success" => false, "error" => "Fragment niet gevonden."]);
        exit;
    }

    $frag['music_track_url'] = resolveMusicUrlForTrack(
        $pdo,
        $frag['music_track_id'] ?? null,
        $frag['music_track_url'] ?? null
    );
    $frag['reflection_track_url'] = resolveReflectionUrlForTrack(
        $pdo,
        $frag['music_track_id'] ?? null,
        $frag['music_track_url'] ?? null
    );
    $albumData = resolveAlbumTracks(
        $pdo,
        $frag['music_album_id'] ?? null,
        $frag['music_album_title'] ?? null
    );
    $frag['album_cover_url'] = $albumData['album_cover_url'];
    $frag['album_tracks'] = $albumData['album_tracks'];

    echo json_encode(["success" => true, "fragment" => $frag], JSON_UNESCAPED_SLASHES);
    exit;
}

// ==============================================================================
// 3. OPEN-TELLER BIJWERKEN
// ==============================================================================
if ($action === 'record_open') {
    $slug = trim((string)($input['slug'] ?? $_GET['slug'] ?? ''));
    if ($slug !== '') {
        $stmt = $pdo->prepare("UPDATE fragments SET read_count = read_count + 1 WHERE LOWER(slug) = LOWER(?)");
        $stmt->execute([$slug]);
    }
    echo json_encode(["success" => true]);
    exit;
}

// ==============================================================================
// BEHEER-ACTIES (API-KEY VEREIST)
// ==============================================================================
if ($receivedKey !== $API_KEY) {
    http_response_code(401);
    echo json_encode(["success" => false, "error" => "Unauthorized: Ongeldige API Key."]);
    exit;
}

// 4. ADMIN LIJST (inclusief alleen-via-link fragmenten)
if ($action === 'list_admin') {
    $stmt = $pdo->query("SELECT * FROM fragments ORDER BY updated_at DESC, id DESC");
    echo json_encode(["success" => true, "fragments" => $stmt->fetchAll()], JSON_UNESCAPED_SLASHES);
    exit;
}

// 5. OPSLAAN (NIEUW OF BIJWERKEN)
if ($action === 'save_fragment') {
    $id = isset($input['id']) && !empty($input['id']) ? (int)$input['id'] : null;
    $title = trim((string)($input['title'] ?? ''));
    $subtitle = trim((string)($input['subtitle'] ?? ''));
    $chapter_title = trim((string)($input['chapter_title'] ?? ''));
    $author = trim((string)($input['author'] ?? 'Paul van Geenen')) ?: 'Paul van Geenen';
    $publisher = trim((string)($input['publisher'] ?? 'Lion Books')) ?: 'Lion Books';
    $teaser = trim((string)($input['teaser'] ?? ''));
    $cover_image = trim((string)($input['cover_image'] ?? ''));
    $end_image = trim((string)($input['end_image'] ?? ''));
    $body_text = (string)($input['body_text'] ?? '');
    $music_track_id = isset($input['music_track_id']) && trim((string)$input['music_track_id']) !== '' ? trim((string)$input['music_track_id']) : null;
    $music_track_title = isset($input['music_track_title']) && trim((string)$input['music_track_title']) !== '' ? trim((string)$input['music_track_title']) : null;
    $music_track_url = isset($input['music_track_url']) && trim((string)$input['music_track_url']) !== '' ? trim((string)$input['music_track_url']) : null;
    $music_album_id = isset($input['music_album_id']) && trim((string)$input['music_album_id']) !== '' ? trim((string)$input['music_album_id']) : null;
    $music_album_title = isset($input['music_album_title']) && trim((string)$input['music_album_title']) !== '' ? trim((string)$input['music_album_title']) : null;
    $item_type = (isset($input['item_type']) && trim((string)$input['item_type']) === 'fragment') ? 'fragment' : 'ebook';
    $is_public = (!empty($input['is_public']) && $input['is_public'] !== '0' && $input['is_public'] !== false) ? 1 : 0;

    if ($title === '' || trim($body_text) === '') {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "Titel en tekst zijn verplicht."]);
        exit;
    }

    $rawSlug = trim((string)($input['slug'] ?? ''));
    $baseSlug = slugify($rawSlug !== '' ? $rawSlug : $title);
    $slug = $baseSlug;
    $suffix = 2;
    while (true) {
        $chk = $pdo->prepare("SELECT id FROM fragments WHERE LOWER(slug) = LOWER(?) AND (? IS NULL OR id != ?) LIMIT 1");
        $chk->execute([$slug, $id, $id]);
        if (!$chk->fetch()) break;
        $slug = $baseSlug . '-' . $suffix;
        $suffix++;
    }

    if ($id) {
        $stmt = $pdo->prepare("
            UPDATE fragments
            SET slug = ?, title = ?, subtitle = ?, chapter_title = ?, author = ?, publisher = ?,
                teaser = ?, cover_image = ?, end_image = ?, body_text = ?,
                music_track_id = ?, music_track_title = ?, music_track_url = ?,
                music_album_id = ?, music_album_title = ?, item_type = ?, is_public = ?
            WHERE id = ?
        ");
        $stmt->execute([
            $slug, $title, $subtitle, $chapter_title, $author, $publisher,
            $teaser, $cover_image, $end_image, $body_text,
            $music_track_id, $music_track_title, $music_track_url,
            $music_album_id, $music_album_title, $item_type, $is_public, $id
        ]);
        echo json_encode(["success" => true, "id" => $id, "slug" => $slug, "item_type" => $item_type, "message" => "Opgeslagen!"]);
    } else {
        $stmt = $pdo->prepare("
            INSERT INTO fragments (slug, title, subtitle, chapter_title, author, publisher, teaser, cover_image, end_image, body_text, music_track_id, music_track_title, music_track_url, music_album_id, music_album_title, item_type, is_public)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ");
        $stmt->execute([
            $slug, $title, $subtitle, $chapter_title, $author, $publisher,
            $teaser, $cover_image, $end_image, $body_text,
            $music_track_id, $music_track_title, $music_track_url,
            $music_album_id, $music_album_title, $item_type, $is_public
        ]);
        echo json_encode(["success" => true, "id" => (int)$pdo->lastInsertId(), "slug" => $slug, "item_type" => $item_type, "message" => "Opgeslagen!"]);
    }
    exit;
}

// 6. VERWIJDEREN
if ($action === 'delete_fragment') {
    $id = (int)($input['id'] ?? $_GET['id'] ?? 0);
    if (!$id) {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "Geen geldig ID opgegeven."]);
        exit;
    }
    $stmt = $pdo->prepare("DELETE FROM fragments WHERE id = ?");
    $stmt->execute([$id]);
    echo json_encode(["success" => true, "message" => "Fragment verwijderd."]);
    exit;
}

http_response_code(400);
echo json_encode(["success" => false, "error" => "Onbekende actie: {$action}"]);
