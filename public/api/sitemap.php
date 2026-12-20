<?php
/**
 * Dynamische XML Sitemap voor Lion Books Publishing / Paul van Geenen
 * Bereikbaar via https://lionbooks.nl/sitemap.xml (rewrite in .htaccess)
 */

header("Content-Type: application/xml; charset=UTF-8");
header("Vary: Host");
header("Cache-Control: no-cache, no-store, must-revalidate");

$rawHost = strtolower(trim((string)($_SERVER['HTTP_HOST'] ?? 'lionbooks.nl')));
$rawHost = preg_replace('/:\d+$/', '', $rawHost);
$allowedHosts = ['lionbooks.nl', 'www.lionbooks.nl', 'paulvangeenen.nl', 'www.paulvangeenen.nl'];
$safeHost = in_array($rawHost, $allowedHosts, true) ? $rawHost : 'lionbooks.nl';
$base = 'https://' . $safeHost;
$today = date('Y-m-d');

$urls = [
    ['loc' => "{$base}/", 'changefreq' => 'weekly', 'priority' => '1.0'],
    ['loc' => "{$base}/boeken", 'changefreq' => 'weekly', 'priority' => '0.9'],
    ['loc' => "{$base}/boeken/koester-het-leven-de-weg-ernaartoe", 'changefreq' => 'monthly', 'priority' => '0.9'],
    ['loc' => "{$base}/boeken/koester-het-leven-de-eerste-21-jaar", 'changefreq' => 'monthly', 'priority' => '0.9'],
    ['loc' => "{$base}/boeken/de-geboorte-van-de-leeuw", 'changefreq' => 'monthly', 'priority' => '0.9'],
    ['loc' => "{$base}/boeken/de-echo", 'changefreq' => 'monthly', 'priority' => '0.9'],
    ['loc' => "{$base}/inkijkexemplaar/de-geboorte-van-de-leeuw", 'changefreq' => 'monthly', 'priority' => '0.8'],
    ['loc' => "{$base}/de-echo", 'changefreq' => 'monthly', 'priority' => '0.8'],
    ['loc' => "{$base}/fragmenten", 'changefreq' => 'monthly', 'priority' => '0.8'],
    ['loc' => "{$base}/over-mij", 'changefreq' => 'monthly', 'priority' => '0.8'],
    ['loc' => "{$base}/music", 'changefreq' => 'weekly', 'priority' => '0.9'],
    ['loc' => "{$base}/logboek", 'changefreq' => 'weekly', 'priority' => '0.7'],
    ['loc' => "{$base}/mri-scan", 'changefreq' => 'yearly', 'priority' => '0.5'],
    ['loc' => "{$base}/contact", 'changefreq' => 'yearly', 'priority' => '0.5'],
    ['loc' => "{$base}/privacy", 'changefreq' => 'yearly', 'priority' => '0.3'],
];

// Voeg alle zichtbare muziekalbums uit TransIP MySQL toe
try {
    $db_host = getenv('DB_HOST') ?: '127.0.0.1';
    $db_name = getenv('DB_NAME') ?: 'paulw6_Music';
    $db_user = getenv('DB_USER') ?: 'paulw6_Music';
    $db_pass = getenv('DB_PASS') ?: 'MusicWasMyFirstLove1965!';
    $db_port = 3306;

    $pdo = null;
    foreach (array_unique([$db_host, '127.0.0.1', 'localhost;port=3306', 'localhost']) as $candidateHost) {
        try {
            $dsn = (strpos($candidateHost, ';') !== false)
                ? "mysql:host={$candidateHost};dbname={$db_name};charset=utf8mb4"
                : "mysql:host={$candidateHost};port={$db_port};dbname={$db_name};charset=utf8mb4";
            $pdo = new PDO($dsn, $db_user, $db_pass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_TIMEOUT => 2
            ]);
            break;
        } catch (PDOException $e) {}
    }

    if ($pdo) {
        $stmt = $pdo->query("SELECT title FROM albums WHERE COALESCE(is_hidden, 0) = 0 ORDER BY order_num ASC, id ASC");
        foreach ($stmt->fetchAll() as $alb) {
            $title = trim((string)($alb['title'] ?? ''));
            if ($title === '') continue;
            $urls[] = [
                'loc' => "{$base}/music?album=" . rawurlencode($title),
                'changefreq' => 'weekly',
                'priority' => '0.8',
            ];
        }
    }
} catch (Throwable $e) {
    // Ga gewoon door met de statische URL's als DB tijdelijk niet bereikbaar is
}

echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
echo '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
foreach ($urls as $u) {
    $loc = htmlspecialchars($u['loc'], ENT_XML1, 'UTF-8');
    echo "  <url>\n";
    echo "    <loc>{$loc}</loc>\n";
    echo "    <lastmod>{$today}</lastmod>\n";
    echo "    <changefreq>{$u['changefreq']}</changefreq>\n";
    echo "    <priority>{$u['priority']}</priority>\n";
    echo "  </url>\n";
}
echo "</urlset>\n";
