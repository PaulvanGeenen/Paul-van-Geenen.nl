<?php
/**
 * ==============================================================================
 * Dynamic Open Graph + SEO / AI Crawler Renderer
 * ==============================================================================
 * Injecteert per gedeelde Logboek-aantekening (/logboek?v=...), Soundtrack
 * (/music?v=..., /music?album=...), en alle publieke pagina's (/, /boeken,
 * /boeken/<slug>, /de-echo, /fragmenten, /over-mij, /music, /inkijkexemplaar,
 * /contact, /mri-scan, /privacy) automatisch:
 *   - Unieke <title>, <meta name="description"> & Open Graph tags
 *   - <link rel="canonical"> (https://lionbooks.nl/...)
 *   - Schema.org JSON-LD (WebSite, Organization, Person, Book, MusicAlbum, ...)
 *   - Leesbare semantische HTML in <div id="root"> voor zoekmachines & AI-bots
 *     (wordt direct overgenomen zodra React laadt)
 */

header("Content-Type: text/html; charset=UTF-8");
header("Cache-Control: no-cache, no-store, must-revalidate");
header("Pragma: no-cache");
header("Expires: 0");

$indexPath = dirname(__DIR__) . '/index.html';
if (!file_exists($indexPath)) {
    http_response_code(404);
    echo "index.html niet gevonden.";
    exit;
}

$html = file_get_contents($indexPath);
$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$host = $_SERVER['HTTP_HOST'] ?? 'lionbooks.nl';
$origin = $scheme . '://' . $host;
$canonicalOrigin = 'https://lionbooks.nl';
$reqUri = $_SERVER['REQUEST_URI'] ?? '/';
$path = rtrim(strtolower(parse_url($reqUri, PHP_URL_PATH) ?: '/'), '/');
if ($path === '') $path = '/';

function esc(string $v): string {
    return htmlspecialchars($v, ENT_QUOTES | ENT_HTML5, 'UTF-8');
}

function getPdoConnection(): ?PDO {
    $db_host = getenv('DB_HOST') ?: '127.0.0.1';
    $db_name = getenv('DB_NAME') ?: 'paulw6_Music';
    $db_user = getenv('DB_USER') ?: 'paulw6_Music';
    $db_pass = getenv('DB_PASS') ?: 'MusicWasMyFirstLove1965!';
    $db_port = 3306;

    foreach (array_unique([$db_host, '127.0.0.1', 'localhost;port=3306', 'localhost']) as $candidateHost) {
        try {
            $dsn = (strpos($candidateHost, ';') !== false)
                ? "mysql:host={$candidateHost};dbname={$db_name};charset=utf8mb4"
                : "mysql:host={$candidateHost};port={$db_port};dbname={$db_name};charset=utf8mb4";
            return new PDO($dsn, $db_user, $db_pass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_TIMEOUT => 2
            ]);
        } catch (PDOException $e) {}
    }
    return null;
}

function decodeLogboekV(string $code): ?int {
    $b64 = strtr($code, '-_', '+/');
    $pad = strlen($b64) % 4;
    if ($pad > 0) $b64 .= str_repeat('=', 4 - $pad);
    $decoded = base64_decode($b64, true);
    if ($decoded === false) return null;

    $salt = 0x5e8a4d29;
    $raw = '';
    $len = strlen($decoded);
    for ($i = 0; $i < $len; $i++) {
        $mask = ((($i + 1) * 41) + ($salt >> ($i % 8))) & 0xff;
        $raw .= chr(ord($decoded[$i]) ^ $mask);
    }
    if (str_starts_with($raw, 'lb~')) {
        $idStr = substr($raw, 3);
        if (ctype_digit($idStr)) return (int)$idStr;
    }
    return null;
}

function decodeMusicV(string $code): ?string {
    $b64 = strtr($code, '-_', '+/');
    $pad = strlen($b64) % 4;
    if ($pad > 0) $b64 .= str_repeat('=', 4 - $pad);
    $decoded = base64_decode($b64, true);
    if ($decoded === false) return null;

    $salt = 0x7a3c9b14;
    $raw = '';
    $len = strlen($decoded);
    for ($i = 0; $i < $len; $i++) {
        $mask = ((($i + 1) * 37) + ($salt >> ($i % 8))) & 0xff;
        $raw .= chr(ord($decoded[$i]) ^ $mask);
    }
    $parts = explode('~', $raw);
    if (count($parts) === 2 && $parts[0] !== '') {
        return $parts[0];
    }
    return null;
}

function formatDutchDate(string $datumStr): string {
    $parts = explode('-', $datumStr);
    if (count($parts) !== 3) return $datumStr;
    $months = [
        1 => 'januari', 2 => 'februari', 3 => 'maart', 4 => 'april', 5 => 'mei', 6 => 'juni',
        7 => 'juli', 8 => 'augustus', 9 => 'september', 10 => 'oktober', 11 => 'november', 12 => 'december'
    ];
    $y = (int)$parts[0];
    $m = (int)$parts[1];
    $d = (int)$parts[2];
    if (!$y || !isset($months[$m]) || !$d) return $datumStr;
    return "{$d} {$months[$m]} {$y}";
}

function encodeUrlPath(string $relPath): string {
    $trimmed = ltrim($relPath, '/');
    $segments = explode('/', $trimmed);
    $encoded = array_map(fn($s) => rawurlencode(rawurldecode($s)), $segments);
    return '/' . implode('/', $encoded);
}

function findTrackCoverUrl(string $foldername, string $title, ?string $albumCover, string $origin): ?string {
    $wwwDir = dirname(__DIR__);
    $trackDir = $wwwDir . '/@music/' . $foldername;

    if (is_dir($trackDir)) {
        $files = @scandir($trackDir) ?: [];
        $baseUrl = $origin . '/@music/' . rawurlencode($foldername);

        $titleLower = strtolower(trim($title));
        $exactMatch = null;
        $portraitMatch = null;
        $landscapeMatch = null;
        $anyJpg = null;

        foreach ($files as $f) {
            if ($f === '.' || $f === '..') continue;
            $ext = strtolower(pathinfo($f, PATHINFO_EXTENSION));
            if (!in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true)) continue;

            $fLower = strtolower($f);
            // Sla barcode / QR bestanden over zodat die nooit als soundtrack-cover op socials komen
            if (str_contains($fLower, 'barcode') || str_contains($fLower, 'qrcode')) continue;

            $nameNoExt = strtolower(pathinfo($f, PATHINFO_FILENAME));
            if ($nameNoExt === $titleLower) {
                $exactMatch = $baseUrl . '/' . rawurlencode($f);
            } elseif (str_contains($fLower, 'portrait') || str_contains($fLower, 'staand')) {
                if (!$portraitMatch) $portraitMatch = $baseUrl . '/' . rawurlencode($f);
            } elseif (str_contains($fLower, 'landscape') || str_contains($fLower, 'liggend')) {
                if (!$landscapeMatch) $landscapeMatch = $baseUrl . '/' . rawurlencode($f);
            } elseif (!str_contains($fLower, 'thumb')) {
                if (!$anyJpg) $anyJpg = $baseUrl . '/' . rawurlencode($f);
            }
        }

        if ($exactMatch) return $exactMatch;
        if ($portraitMatch) return $portraitMatch;
        if ($landscapeMatch) return $landscapeMatch;
        if ($anyJpg) return $anyJpg;
    }

    if (!empty($albumCover)) {
        if (str_starts_with($albumCover, 'http')) return $albumCover;
        return $origin . encodeUrlPath($albumCover);
    }

    return null;
}

function replaceMetaTag(string $html, string $pattern, string $replacement): string {
    return preg_replace_callback($pattern, fn() => $replacement, $html);
}

function prepareOgImage(string $imageUrl, string $defaultOrigin = 'https://lionbooks.nl'): array {
    $result = ['url' => $imageUrl, 'width' => null, 'height' => null];
    try {
        $wwwDir = realpath(dirname(__DIR__));
        if (!$wwwDir) return $result;

        $parsedPath = parse_url($imageUrl, PHP_URL_PATH) ?: '';
        if ($parsedPath === '') return $result;

        $relPath = ltrim(rawurldecode($parsedPath), '/');
        $candidate = realpath($wwwDir . '/' . $relPath);
        if (!$candidate || !str_starts_with($candidate, $wwwDir . DIRECTORY_SEPARATOR) || !is_file($candidate)) {
            return $result;
        }

        $info = @getimagesize($candidate);
        if ($info && !empty($info[0]) && !empty($info[1])) {
            $result['width'] = (int)$info[0];
            $result['height'] = (int)$info[1];
        }

        $size = @filesize($candidate);
        if ($size !== false && $size > 220 * 1024 && function_exists('imagecreatetruecolor') && function_exists('imagejpeg')) {
            $cacheDir = $wwwDir . '/images/og';
            if (!is_dir($cacheDir)) {
                @mkdir($cacheDir, 0755, true);
            }
            $cacheFile = md5($relPath) . '.jpg';
            $cachePath = $cacheDir . '/' . $cacheFile;
            $srcMtime = @filemtime($candidate) ?: 0;

            if (!is_file($cachePath) || (@filemtime($cachePath) ?: 0) < $srcMtime) {
                $ext = strtolower(pathinfo($candidate, PATHINFO_EXTENSION));
                $srcImg = null;
                if ($ext === 'jpg' || $ext === 'jpeg') $srcImg = @imagecreatefromjpeg($candidate);
                elseif ($ext === 'png') $srcImg = @imagecreatefrompng($candidate);
                elseif ($ext === 'webp' && function_exists('imagecreatefromwebp')) $srcImg = @imagecreatefromwebp($candidate);

                if ($srcImg && $result['width'] && $result['height']) {
                    $origW = $result['width'];
                    $origH = $result['height'];
                    $maxSide = 1000;
                    if ($origW > $maxSide || $origH > $maxSide) {
                        if ($origW >= $origH) {
                            $newW = $maxSide;
                            $newH = max(1, (int)round($origH * ($maxSide / $origW)));
                        } else {
                            $newH = $maxSide;
                            $newW = max(1, (int)round($origW * ($maxSide / $origH)));
                        }
                    } else {
                        $newW = $origW;
                        $newH = $origH;
                    }

                    $dstImg = @imagecreatetruecolor($newW, $newH);
                    if ($dstImg) {
                        $bg = @imagecolorallocate($dstImg, 12, 10, 9);
                        if ($bg !== false) @imagefill($dstImg, 0, 0, $bg);
                        @imagecopyresampled($dstImg, $srcImg, 0, 0, 0, 0, $newW, $newH, $origW, $origH);
                        @imagejpeg($dstImg, $cachePath, 80);
                        @imagedestroy($dstImg);
                    }
                    @imagedestroy($srcImg);
                }
            }

            if (is_file($cachePath) && (@filesize($cachePath) ?: PHP_INT_MAX) < $size) {
                $cacheInfo = @getimagesize($cachePath);
                if ($cacheInfo && !empty($cacheInfo[0]) && !empty($cacheInfo[1])) {
                    $result['width'] = (int)$cacheInfo[0];
                    $result['height'] = (int)$cacheInfo[1];
                }
                $parsedOrigin = '';
                $pScheme = parse_url($imageUrl, PHP_URL_SCHEME);
                $pHost = parse_url($imageUrl, PHP_URL_HOST);
                if ($pScheme && $pHost) {
                    $parsedOrigin = $pScheme . '://' . $pHost;
                }
                $result['url'] = ($parsedOrigin ?: $defaultOrigin) . '/images/og/' . $cacheFile;
            }
        }
    } catch (Throwable $e) {}

    return $result;
}

function applyOgMeta(string $html, ?string $title, ?string $description, ?string $imageUrl, string $pageUrl, ?string $siteName = null): string {
    if ($siteName !== null && $siteName !== '') {
        $sn = esc($siteName);
        $html = replaceMetaTag($html, '/<meta\s+property="og:site_name"\s+content="[^"]*"\s*\/?>/i', "<meta property=\"og:site_name\" content=\"{$sn}\" />");
        $html = replaceMetaTag($html, '/<meta\s+name="application-name"\s+content="[^"]*"\s*\/?>/i', "<meta name=\"application-name\" content=\"{$sn}\" />");
        $html = replaceMetaTag($html, '/<meta\s+name="apple-mobile-web-app-title"\s+content="[^"]*"\s*\/?>/i', "<meta name=\"apple-mobile-web-app-title\" content=\"{$sn}\" />");
    }

    if ($title !== null && $title !== '') {
        $t = esc($title);
        $html = replaceMetaTag($html, '/<title>.*?<\/title>/is', "<title>{$t}</title>");
        $html = replaceMetaTag($html, '/<meta\s+name="title"\s+content="[^"]*"\s*\/?>/i', "<meta name=\"title\" content=\"{$t}\" />");
        $html = replaceMetaTag($html, '/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i', "<meta property=\"og:title\" content=\"{$t}\" />");
        $html = replaceMetaTag($html, '/<meta\s+itemprop="name"\s+content="[^"]*"\s*\/?>/i', "<meta itemprop=\"name\" content=\"{$t}\" />");
        $html = replaceMetaTag($html, '/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i', "<meta name=\"twitter:title\" content=\"{$t}\" />");
    }

    if ($description !== null && $description !== '') {
        $d = esc($description);
        $html = replaceMetaTag($html, '/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i', "<meta name=\"description\" content=\"{$d}\" />");
        $html = replaceMetaTag($html, '/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i', "<meta property=\"og:description\" content=\"{$d}\" />");
        $html = replaceMetaTag($html, '/<meta\s+itemprop="description"\s+content="[^"]*"\s*\/?>/i', "<meta itemprop=\"description\" content=\"{$d}\" />");
        $html = replaceMetaTag($html, '/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i', "<meta name=\"twitter:description\" content=\"{$d}\" />");
    }

    $u = esc($pageUrl);
    $html = replaceMetaTag($html, '/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i', "<meta property=\"og:url\" content=\"{$u}\" />");
    $html = replaceMetaTag($html, '/<meta\s+name="twitter:url"\s+content="[^"]*"\s*\/?>/i', "<meta name=\"twitter:url\" content=\"{$u}\" />");

    if ($imageUrl !== null && $imageUrl !== '') {
        $prepared = prepareOgImage($imageUrl);
        $finalUrl = $prepared['url'];
        $img = esc($finalUrl);
        $ext = strtolower(pathinfo(parse_url($finalUrl, PHP_URL_PATH) ?: '', PATHINFO_EXTENSION));
        $mime = ($ext === 'png') ? 'image/png' : (($ext === 'webp') ? 'image/webp' : 'image/jpeg');

        $html = replaceMetaTag($html, '/<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i', "<meta property=\"og:image\" content=\"{$img}\" />");
        $html = replaceMetaTag($html, '/<meta\s+property="og:image:secure_url"\s+content="[^"]*"\s*\/?>/i', "<meta property=\"og:image:secure_url\" content=\"{$img}\" />");
        $html = replaceMetaTag($html, '/<meta\s+property="og:image:type"\s+content="[^"]*"\s*\/?>/i', "<meta property=\"og:image:type\" content=\"{$mime}\" />");
        if ($title !== null && $title !== '') {
            $tAlt = esc($title);
            $html = replaceMetaTag($html, '/<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i', "<meta property=\"og:image:alt\" content=\"{$tAlt}\" />");
        }
        $html = replaceMetaTag(
            $html,
            '/<meta\s+property="og:image:width"\s+content="[^"]*"\s*\/?>/i',
            $prepared['width'] ? "<meta property=\"og:image:width\" content=\"{$prepared['width']}\" />" : ''
        );
        $html = replaceMetaTag(
            $html,
            '/<meta\s+property="og:image:height"\s+content="[^"]*"\s*\/?>/i',
            $prepared['height'] ? "<meta property=\"og:image:height\" content=\"{$prepared['height']}\" />" : ''
        );
        $html = replaceMetaTag($html, '/<meta\s+itemprop="image"\s+content="[^"]*"\s*\/?>/i', "<meta itemprop=\"image\" content=\"{$img}\" />");
        $html = replaceMetaTag($html, '/<link\s+rel="image_src"\s+href="[^"]*"\s*\/?>/i', "<link rel=\"image_src\" href=\"{$img}\" />");
        $html = replaceMetaTag($html, '/<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i', "<meta name=\"twitter:image\" content=\"{$img}\" />");
    }

    return $html;
}

function injectSeo(string $html, string $canonicalUrl, ?array $jsonLd = null, ?string $semanticHtml = null, ?string $ogType = null): string {
    $cEsc = esc($canonicalUrl);
    if (preg_match('/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i', $html)) {
        $html = replaceMetaTag($html, '/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i', "<link rel=\"canonical\" href=\"{$cEsc}\" />");
    } else {
        $html = str_replace('</head>', "    <link rel=\"canonical\" href=\"{$cEsc}\" />\n  </head>", $html);
    }

    if ($ogType !== null && $ogType !== '') {
        $ot = esc($ogType);
        $html = replaceMetaTag($html, '/<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i', "<meta property=\"og:type\" content=\"{$ot}\" />");
    }

    if ($jsonLd !== null && !empty($jsonLd)) {
        $encoded = json_encode($jsonLd, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($encoded !== false) {
            $script = "    <script type=\"application/ld+json\">{$encoded}</script>\n";
            $html = str_replace('</head>', $script . '  </head>', $html);
        }
    }

    if ($semanticHtml !== null && $semanticHtml !== '') {
        $rootContent = '<div id="root"><main style="background:#0c0a09;color:#e7e5e4;font-family:Georgia,serif;max-width:860px;margin:0 auto;padding:48px 24px;min-height:100vh;line-height:1.7;">'
            . $semanticHtml
            . '</main></div>';
        $html = str_replace('<div id="root"></div>', $rootContent, $html);
    }

    return $html;
}

function buildNavFooterHtml(string $base): string {
    return '<nav aria-label="Hoofdnavigatie" style="margin-top:32px;padding-top:20px;border-top:1px solid #292524;font-size:14px;">'
        . '<a href="' . $base . '/" style="color:#d4af37;margin-right:16px;">Home</a>'
        . '<a href="' . $base . '/boeken" style="color:#d4af37;margin-right:16px;">Boeken</a>'
        . '<a href="' . $base . '/de-echo" style="color:#d4af37;margin-right:16px;">De Echo</a>'
        . '<a href="' . $base . '/fragmenten" style="color:#d4af37;margin-right:16px;">Fragmenten</a>'
        . '<a href="' . $base . '/music" style="color:#d4af37;margin-right:16px;">Muziek (ROAR)</a>'
        . '<a href="' . $base . '/over-mij" style="color:#d4af37;margin-right:16px;">Over Paul van Geenen</a>'
        . '<a href="' . $base . '/logboek" style="color:#d4af37;margin-right:16px;">Logboek</a>'
        . '<a href="' . $base . '/contact" style="color:#d4af37;">Contact</a>'
        . '</nav>';
}

// ==============================================================================
// GESTRUCTUREERDE BOEKDATA (synchroon met src/data/books.ts)
// ==============================================================================
$SEO_BOOKS = [
    'koester-het-leven-de-weg-ernaartoe' => [
        'slug' => 'koester-het-leven-de-weg-ernaartoe',
        'order' => 1,
        'title' => 'Koester het Leven: de weg ernaartoe',
        'subtitle' => 'Het begin van een reis',
        'teaser' => 'Waarom ik begon met schrijven. De ontstaansgeschiedenis, de tumor en Angelica’s boekje.',
        'cover' => '/images/banner-boek-1.jpg',
        'buyUrl' => 'https://www.bravenewbooks.nl/paulvangeenen',
        'genre' => 'Autobiografie / Memoires',
        'description' => [
            'Wat doe je als er in de stilte van je vertrouwde leven plotseling iets ontwaakt dat onophoudelijk tegen je begint te fluisteren?',
            'Voor de buitenwereld en mijn gezin leek alles normaal. Maar achter die façade droeg ik bijna een jaar een loodzwaar en verstikkend geheim met me mee. Om iedereen te beschermen tegen mijn donkerste nachtmerries, besloot ik de strijd met deze onzichtbare, innerlijke demon helemaal alleen aan te gaan.',
            'Het was het begin van een beklemmende tocht door een kille, onzekere wereld. Een reis waarin de dreiging om mijn toekomst – en letterlijk mijn eigen gezicht en glimlach – voorgoed te verliezen, met de dag groter werd.',
            'Dit is het waargebeurde verhaal van het jaar dat ik het liefst wil vergeten, maar dat me dwong de stilte te doorbreken en te vechten tegen een vijand die me van binnenuit probeerde klein te krijgen.',
            'Toen de storm na een slopende strijd eindelijk ging liggen, ontwaakte er door een onverwacht, hartverscheurend gebaar van mijn dochter een ongekende oerkracht in mij.',
            'Dit boek is de loodzware, maar majestueuze proloog op mijn schrijverschap.',
        ],
        'excerpt' => 'Ik ontwaak heel langzaam, alsof ik uit een diepe, warme zee naar boven drijf. Alles is zacht, gedempt, ver weg. “De operatie is goed verlopen. Alles is volgens plan gegaan. De chirurg is tevreden. U bent er goed doorheen gekomen.”',
    ],
    'koester-het-leven-de-eerste-21-jaar' => [
        'slug' => 'koester-het-leven-de-eerste-21-jaar',
        'order' => 2,
        'title' => 'Koester het Leven: mijn eerste 21 jaar',
        'subtitle' => 'De vorming van een zwijger',
        'teaser' => 'Jeugd, couveuse, blikseminslag, de stilte en de vlucht in het orgel en computercode.',
        'cover' => '/images/banner-boek-2.jpg',
        'buyUrl' => 'https://www.bravenewbooks.nl/paulvangeenen',
        'genre' => 'Autobiografie / Memoires',
        'description' => [
            "Op een stormachtige zomernacht in 1965 beslist een blikseminslag over leven en dood. Drie maanden te vroeg geboren, vecht ik in een glazen couveuse voor mijn laatste adem. Terwijl de hoop wegebt, zweert mijn moeder met haar hand op haar hart: 'Dit is Paul Albert. En hij blijft!'",
            'Koester het Leven: de eerste 21 jaar is het rauwe, waargebeurde verslag van een jongen die de dood meermaals in de ogen kijkt, maar weigert mee te gaan.',
            'Gedragen door een oerkrachtige familieliefde groei ik op in de veilige cocon van ons gezin. Maar achter die warme muren schuilt een eenzame strijd. Gevangen in een verlammende verlegenheid en een stem die worstelt om gehoord te worden, zoek ik wanhopig naar mijn plek in een wereld die vaak te luid is.',
            'Dit is geen gewoon dagboek. In veertig rijk geïllustreerde, losse hoofdstukken die ieder hun eigen verhaal vertellen, beleef je een herinnering die zó is aangescherpt dat je de pijn, de passie en de overlevingskracht tot in je ziel voelt.',
        ],
        'excerpt' => '“A boy,” zei Madame Rosa, zonder op te kijken. “His hands will hold music. His breath will become a song. He will fill halls and hearts with music.”',
    ],
    'de-geboorte-van-de-leeuw' => [
        'slug' => 'de-geboorte-van-de-leeuw',
        'order' => 3,
        'title' => 'De Geboorte van de Leeuw',
        'subtitle' => 'Kille toetsen en brandend parket',
        'teaser' => 'Soms spreekt een dans luider dan de waarheid — en is de stilte erna onherroepelijk.',
        'cover' => '/images/de-geboorte-van-de-leeuw-boek.jpg',
        'buyUrl' => 'https://www.bravenewbooks.nl/paulvangeenen',
        'genre' => 'Autobiografische roman',
        'description' => [
            'Op het parket waar hout en huid elkaar raken, leert een jongen van negentien dansen.',
            'Thuis heerst de verstikkende stilte van zijn vader; op school de kille zekerheid van techniek en formules. Zijn wereld bestaat uit printplaten en de veilige toetsen van het orgel. Haar wereld is vloeibaar ritme, Latijns-Amerikaanse passie en een dans die ontembaar is.',
            'Twee jonge mensen, vier decennia geleden, in een dansschool waar het nog rook naar talkpoeder en boenwas. Tussen schroom en overgave leert een verlegen jongen zijn rug te rechten — en ontwaakt de leeuw.',
            'Een waargebeurd verhaal, geschreven als een roman.',
        ],
        'excerpt' => 'In Koester het Leven ontwikkelt Paul voornamelijk zijn ratio. In De Geboorte van de Leeuw ontwikkelt hij zijn hart en vormt het de opmaat naar De Echo.',
    ],
    'de-echo' => [
        'slug' => 'de-echo',
        'order' => 4,
        'title' => 'De Echo',
        'subtitle' => 'Veertig jaar van zwijgen',
        'teaser' => 'De emotionele kern. Een 21-jarige achter het orgel en de onuitgesproken liefde voor Luna.',
        'cover' => '/images/banner-boek-3.jpg',
        'buyUrl' => 'https://www.bravenewbooks.nl/paulvangeenen',
        'genre' => 'Autobiografie / Memoires',
        'description' => [
            'Dit zijn mijn memoires. Een verhaal over zeldzame, breekbare momenten waarop de rest van je leven onherroepelijk wordt bepaald.',
            'Veertig jaar geleden was ik een jonge student, verstrikt in prestatiedruk. Mijn enige ontsnapping vond ik achter de toetsen van een gigantisch instrument. Alles veranderde toen ik de beeldschone altzangeres ontmoette. Ze wekte een allesverterende hartstocht in me los, maar onze liefde stuitte op onzichtbare muren van ongeschreven regels en angst.',
            "De Echo is iets wat je leest, ziet, hoort én voelt. Hyperrealistische foto's en vlinder-QR-codes met een zorgvuldig gekozen Spotify-soundtrack trekken je onontkoombaar het verhaal in, waardoor je de rauwe emotie tot in je diepste vezels zult ervaren.",
            "De zwaarste echo ontstaat niet door een verkeerde keuze. Hij ontstaat door de verlamming. Dat ene moment waarop het zó simpel is, maar je bevriest en helemaal níéts doet. Dát is de stilte die een meedogenloze echo achterlaat.",
            'Lees mijn verhaal en vind de kracht om op te staan en je uit te spreken, vóórdat de stilte jouw levenslange gevangenis wordt.',
        ],
        'excerpt' => '“De leeuwin is wakker. Niet langzaam. Niet voorzichtig. Ze ontploft.” Fragment uit de memoires De Echo van Paul van Geenen.',
    ],
];

$personSchema = [
    '@type' => 'Person',
    '@id' => "{$canonicalOrigin}/#paul-van-geenen",
    'name' => 'Paul van Geenen',
    'alternateName' => 'ROAR',
    'url' => "{$canonicalOrigin}/over-mij",
    'image' => "{$canonicalOrigin}/images/pvg001.jpg",
    'jobTitle' => 'Schrijver, organist en muzikant',
    'nationality' => 'NL',
];

$publisherSchema = [
    '@type' => 'Organization',
    '@id' => "{$canonicalOrigin}/#organization",
    'name' => 'Lion Books Publishing',
    'url' => "{$canonicalOrigin}/",
    'logo' => "{$canonicalOrigin}/images/lion-books-og.jpg",
    'founder' => ['@id' => "{$canonicalOrigin}/#paul-van-geenen"],
];

function buildBookSchema(array $b, string $base): array {
    return [
        '@type' => 'Book',
        'name' => $b['title'],
        'alternateName' => $b['subtitle'],
        'author' => ['@type' => 'Person', 'name' => 'Paul van Geenen', 'url' => "{$base}/over-mij"],
        'publisher' => ['@type' => 'Organization', 'name' => 'Lion Books Publishing', 'url' => "{$base}/"],
        'inLanguage' => 'nl',
        'bookFormat' => 'https://schema.org/Paperback',
        'genre' => $b['genre'],
        'position' => $b['order'],
        'isPartOf' => [
            '@type' => 'BookSeries',
            'name' => 'Koester het Leven & De Echo',
        ],
        'description' => implode(' ', array_slice($b['description'], 0, 2)),
        'image' => $base . $b['cover'],
        'url' => "{$base}/boeken/{$b['slug']}",
    ];
}

$pageUrl = $origin . $reqUri;
$pdo = getPdoConnection();

// ==============================================================================
// 1. LOGBOEK (/logboek?v=... of /logboek/<id>)
// ==============================================================================
if (str_starts_with($path, '/logboek')) {
    $canonicalUrl = "{$canonicalOrigin}/logboek";
    $ogTitle = 'Logboek | Paul van Geenen — Lion Books Publishing';
    $ogDesc = 'Actuele aantekeningen en updates van schrijver en muzikant Paul van Geenen rondom zijn boeken en muziek.';
    $ogImage = $canonicalOrigin . '/images/logboek-cover-red.jpg';
    $semanticHtml = '<h1>Logboek van Paul van Geenen</h1><p>' . esc($ogDesc) . '</p>' . buildNavFooterHtml($canonicalOrigin);
    $jsonLd = [
        '@context' => 'https://schema.org',
        '@type' => 'Blog',
        'name' => 'Logboek — Paul van Geenen',
        'url' => $canonicalUrl,
        'author' => $personSchema,
    ];

    if ($pdo) {
        $entryId = null;
        if (!empty($_GET['v'])) {
            $entryId = decodeLogboekV((string)$_GET['v']);
        } elseif (!empty($_GET['id']) && ctype_digit((string)$_GET['id'])) {
            $entryId = (int)$_GET['id'];
        } else {
            $segs = array_values(array_filter(explode('/', trim($path, '/'))));
            if (count($segs) >= 2) {
                if (ctype_digit($segs[1])) $entryId = (int)$segs[1];
                else $entryId = decodeLogboekV($segs[1]);
            }
        }

        try {
            if ($entryId) {
                $stmt = $pdo->prepare("SELECT id, datum, foto, tekst FROM logboek WHERE id = ? LIMIT 1");
                $stmt->execute([$entryId]);
                $entry = $stmt->fetch();
            } else {
                $entry = $pdo->query("SELECT id, datum, foto, tekst FROM logboek ORDER BY datum DESC, id DESC LIMIT 1")->fetch();
            }

            if ($entry) {
                $datumFmt = formatDutchDate((string)$entry['datum']);
                $ogTitle = "Logboek — {$datumFmt} | Paul van Geenen";
                $rawText = trim(preg_replace('/\s+/', ' ', (string)($entry['tekst'] ?? '')));
                $ogDesc = $rawText !== '' ? mb_substr($rawText, 0, 180) . (mb_strlen($rawText) > 180 ? '...' : '') : "Lees de logboek-aantekening van {$datumFmt} op paulvangeenen.nl";

                $foto = trim((string)($entry['foto'] ?? ''));
                $isVideo = (bool)preg_match('/\.(mp4|mov|webm|m4v|ogv)(\?|$)/i', $foto);
                if ($foto !== '' && !$isVideo) {
                    $ogImage = str_starts_with($foto, 'http') ? $foto : ($origin . encodeUrlPath($foto));
                }
                if ($entryId) {
                    $canonicalUrl = "{$canonicalOrigin}/logboek/{$entry['id']}";
                }
                $jsonLd = [
                    '@context' => 'https://schema.org',
                    '@type' => 'BlogPosting',
                    'headline' => $ogTitle,
                    'datePublished' => (string)$entry['datum'],
                    'articleBody' => $rawText,
                    'image' => $ogImage,
                    'url' => $canonicalUrl,
                    'author' => $personSchema,
                ];
                $semanticHtml = '<h1>Logboek — ' . esc($datumFmt) . '</h1><p>' . nl2br(esc((string)($entry['tekst'] ?? ''))) . '</p>' . buildNavFooterHtml($canonicalOrigin);
            }
        } catch (Throwable $e) {}
    }

    $html = applyOgMeta($html, $ogTitle, $ogDesc, $ogImage, $pageUrl);
    $html = injectSeo($html, $canonicalUrl, $jsonLd, $semanticHtml, 'article');
}

// ==============================================================================
// 2. SOUNDTRACK / MUZIEKSPELER (/music, /music?v=..., /music?album=..., /album/<slug>)
// ==============================================================================
elseif (str_starts_with($path, '/music') || str_starts_with($path, '/@music') || str_starts_with($path, '/album')) {
    $trackIdentifier = null;
    $albumParamFromPath = null;
    if (str_starts_with($path, '/album')) {
        $albSegs = array_values(array_filter(explode('/', trim($path, '/'))));
        if (count($albSegs) >= 2) {
            $albumParamFromPath = rawurldecode($albSegs[1]);
            foreach (array_slice($albSegs, 2) as $extraSeg) {
                if (preg_match('/^start-(.+)$/i', $extraSeg, $mStart) && (($_GET['og'] ?? '') === 'track')) {
                    $trackIdentifier = trim($mStart[1]);
                }
            }
        }
    } elseif (!empty($_GET['v'])) {
        $trackIdentifier = decodeMusicV((string)$_GET['v']);
    } elseif (!empty($_GET['track'])) {
        $trackIdentifier = trim((string)$_GET['track']);
    } elseif (!empty($_GET['start']) && ($_GET['og'] ?? '') === 'track') {
        $trackIdentifier = trim((string)$_GET['start']);
    } else {
        $segs = array_values(array_filter(explode('/', trim($path, '/'))));
        if (count($segs) >= 2) {
            $trackIdentifier = rawurldecode($segs[1]);
        }
    }

    $handled = false;

    if ($pdo && $trackIdentifier !== null && $trackIdentifier !== '') {
        try {
            $stmt = $pdo->prepare("
                SELECT t.id, t.title, t.foldername, a.title AS album_title, a.cover AS album_cover
                FROM tracks t
                LEFT JOIN albums a ON a.id = t.album_id
                WHERE CAST(t.id AS CHAR) = ?
                   OR LOWER(t.foldername) = LOWER(?)
                   OR LOWER(t.title) = LOWER(?)
                LIMIT 1
            ");
            $stmt->execute([$trackIdentifier, $trackIdentifier, $trackIdentifier]);
            $trk = $stmt->fetch();

            if (!$trk) {
                $stmtLike = $pdo->prepare("
                    SELECT t.id, t.title, t.foldername, a.title AS album_title, a.cover AS album_cover
                    FROM tracks t
                    LEFT JOIN albums a ON a.id = t.album_id
                    WHERE LOWER(t.foldername) LIKE LOWER(?) OR LOWER(t.title) LIKE LOWER(?)
                    LIMIT 1
                ");
                $like = '%' . $trackIdentifier . '%';
                $stmtLike->execute([$like, $like]);
                $trk = $stmtLike->fetch();
            }

            if ($trk) {
                $trackTitle = trim((string)$trk['title']);
                $albumTitle = trim((string)($trk['album_title'] ?? 'SoundTrack'));
                $folderName = (string)($trk['foldername'] ?? '');
                $geoCountry = strtoupper(trim((string)($_SERVER['HTTP_CF_IPCOUNTRY'] ?? $_SERVER['HTTP_X_COUNTRY_CODE'] ?? '')));
                $acceptLang = strtolower((string)($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? ''));
                $isNlOrBe = in_array($geoCountry, ['NL', 'BE'], true)
                    || ($geoCountry === '' && ($acceptLang === '' || str_contains($acceptLang, 'nl')));

                $shareOrigin = $canonicalOrigin;
                $ogTitle = "{$trackTitle} — {$albumTitle}";
                $ogDesc = $isNlOrBe
                    ? "Luister naar \"{$trackTitle}\" uit {$albumTitle}"
                    : "Listen to \"{$trackTitle}\" from {$albumTitle}";
                $ogImage = findTrackCoverUrl(
                    $folderName,
                    $trackTitle,
                    $trk['album_cover'] ?? null,
                    $shareOrigin
                );
                $canonicalUrl = $shareOrigin . $reqUri;
                $jsonLd = [
                    '@context' => 'https://schema.org',
                    '@type' => 'MusicRecording',
                    'name' => $trackTitle,
                    'inAlbum' => ['@type' => 'MusicAlbum', 'name' => $albumTitle],
                    'byArtist' => ['@type' => 'Person', 'name' => 'Paul van Geenen', 'alternateName' => 'ROAR'],
                    'url' => $canonicalUrl,
                ];
                $semanticHtml = '<h1>' . esc($trackTitle) . '</h1><p>' . esc($ogDesc) . '</p>' . buildNavFooterHtml($canonicalOrigin);
                $html = applyOgMeta($html, $ogTitle, $ogDesc, $ogImage, $canonicalUrl, $albumTitle);
                $html = injectSeo($html, $canonicalUrl, $jsonLd, $semanticHtml, 'website');
                $handled = true;
            }
        } catch (Throwable $e) {}
    } elseif ($pdo && (!empty($_GET['album']) || $albumParamFromPath !== null)) {
        $albumParam = trim((string)($_GET['album'] ?? $albumParamFromPath ?? ''));
        try {
            $stmtAlb = $pdo->prepare("
                SELECT id, title, artist, description, cover
                FROM albums
                WHERE CAST(id AS CHAR) = ? OR LOWER(title) = LOWER(?) OR LOWER(title) LIKE LOWER(?)
                LIMIT 1
            ");
            $stmtAlb->execute([$albumParam, $albumParam, '%' . $albumParam . '%']);
            $alb = $stmtAlb->fetch();
            if (!$alb && $albumParam !== '') {
                // Slug fallback: e.g. 'ode-ad-ecclesiam-meam' -> 'Ode ad ecclesiam meam'
                $normSlug = fn(string $s) => trim(preg_replace('/[^a-z0-9]+/', '-', strtolower(iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $s) ?: $s)), '-');
                $targetSlug = $normSlug($albumParam);
                foreach ($pdo->query("SELECT id, title, artist, description, cover FROM albums")->fetchAll() as $candAlb) {
                    if ($normSlug((string)$candAlb['title']) === $targetSlug) {
                        $alb = $candAlb;
                        break;
                    }
                }
            }
            if ($alb) {
                $albumTitle = trim((string)$alb['title']);
                $albOrigin = $canonicalOrigin;
                $geoCountry = strtoupper(trim((string)($_SERVER['HTTP_CF_IPCOUNTRY'] ?? $_SERVER['HTTP_X_COUNTRY_CODE'] ?? '')));
                $acceptLang = strtolower((string)($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? ''));
                $isNlOrBe = in_array($geoCountry, ['NL', 'BE'], true)
                    || ($geoCountry === '' && ($acceptLang === '' || str_contains($acceptLang, 'nl')));

                $rawDesc = trim((string)($alb['description'] ?? ''));
                $lowerTitle = strtolower($albumTitle);
                $lowerDesc = strtolower($rawDesc);
                $isBookAlbum = str_contains($lowerTitle, 'echo')
                    || str_contains($lowerTitle, 'leeuw')
                    || str_contains($lowerTitle, 'geboorte')
                    || str_contains($lowerTitle, 'bestemming')
                    || str_contains($lowerDesc, 'boek')
                    || str_contains($lowerDesc, 'book');

                $artistName = trim((string)($alb['artist'] ?? '')) ?: ($isBookAlbum ? 'Paul van Geenen' : 'ROAR');
                $ogTitle = $isBookAlbum ? "{$albumTitle} — Album" : "{$albumTitle} — {$artistName}";
                $ogDesc = $rawDesc !== ''
                    ? mb_substr($rawDesc, 0, 180)
                    : ($isBookAlbum
                        ? ($isNlOrBe ? "Luister naar het album \"{$albumTitle}\"" : "Listen to the album \"{$albumTitle}\"")
                        : ($isNlOrBe ? "Luister naar het album \"{$albumTitle}\" van {$artistName}" : "Listen to the album \"{$albumTitle}\" by {$artistName}"));

                $ogImage = null;
                if (!empty($alb['cover'])) {
                    $c = trim((string)$alb['cover']);
                    $ogImage = str_starts_with($c, 'http') ? $c : ($albOrigin . encodeUrlPath($c));
                } else {
                    $albumsDir = dirname(__DIR__) . '/@music/_albums';
                    if (is_dir($albumsDir)) {
                        $cleanTitle = preg_replace('/[^\w]/', '', strtolower($albumTitle));
                        foreach ((@scandir($albumsDir) ?: []) as $f) {
                            if ($f === '.' || $f === '..') continue;
                            $fClean = preg_replace('/[^\w]/', '', strtolower($f));
                            if ($cleanTitle !== '' && (str_contains($fClean, $cleanTitle) || str_contains($cleanTitle, $fClean))) {
                                $ogImage = $albOrigin . '/@music/_albums/' . rawurlencode($f);
                                break;
                            }
                        }
                    }
                    if (!$ogImage) {
                        $stmtFirst = $pdo->prepare("SELECT title, foldername FROM tracks WHERE album_id = ? ORDER BY track_order ASC, id ASC LIMIT 1");
                        $stmtFirst->execute([(int)$alb['id']]);
                        $firstTrk = $stmtFirst->fetch();
                        if ($firstTrk) {
                            $ogImage = findTrackCoverUrl((string)$firstTrk['foldername'], (string)$firstTrk['title'], null, $albOrigin);
                        }
                    }
                }

                $albumTracks = [];
                $trackSchema = [];
                try {
                    $stT = $pdo->prepare("SELECT title, track_order FROM tracks WHERE album_id = ? AND COALESCE(is_hidden, 0) = 0 ORDER BY track_order ASC, id ASC");
                    $stT->execute([(int)$alb['id']]);
                    foreach ($stT->fetchAll() as $tr) {
                        $tt = trim((string)($tr['title'] ?? ''));
                        if ($tt === '') continue;
                        $albumTracks[] = $tt;
                        $trackSchema[] = ['@type' => 'MusicRecording', 'name' => $tt];
                    }
                } catch (Throwable $e) {}

                $canonicalUrl = "{$albOrigin}/music?album=" . rawurlencode($albumTitle);
                $jsonLd = [
                    '@context' => 'https://schema.org',
                    '@type' => 'MusicAlbum',
                    'name' => $albumTitle,
                    'description' => $ogDesc,
                    'byArtist' => ['@type' => 'MusicGroup', 'name' => $artistName],
                    'publisher' => ['@type' => 'Organization', 'name' => 'Lion Books Publishing'],
                    'numTracks' => count($albumTracks),
                    'track' => $trackSchema,
                    'url' => $canonicalUrl,
                ];
                if ($ogImage) $jsonLd['image'] = $ogImage;

                $listHtml = '';
                if (!empty($albumTracks)) {
                    $listHtml = '<ol>';
                    foreach ($albumTracks as $tt) {
                        $listHtml .= '<li>' . esc($tt) . '</li>';
                    }
                    $listHtml .= '</ol>';
                }
                $semanticHtml = '<h1>' . esc($albumTitle) . '</h1>'
                    . '<p>Artiest: <strong>' . esc($artistName) . '</strong> — Lion Books Publishing</p>'
                    . '<p>' . esc($ogDesc) . '</p>'
                    . $listHtml
                    . buildNavFooterHtml($canonicalOrigin);

                $html = applyOgMeta($html, $ogTitle, $ogDesc, $ogImage, $albOrigin . $reqUri, $albumTitle);
                $html = injectSeo($html, $canonicalUrl, $jsonLd, $semanticHtml, 'website');
                $handled = true;
            }
        } catch (Throwable $e) {}
    }

    if (!$handled) {
        $canonicalUrl = "{$canonicalOrigin}/music";
        $ogTitle = 'Muziek & Soundtracks — Paul van Geenen & ROAR | Lion Books';
        $ogDesc = 'Beluister alle albums en boek-soundtracks van Paul van Geenen en ROAR via Lion Books Publishing.';
        $albumListHtml = '';
        $albumSchemas = [];
        if ($pdo) {
            try {
                $stmtAlbs = $pdo->query("SELECT title, artist, description FROM albums WHERE COALESCE(is_hidden, 0) = 0 ORDER BY order_num ASC, id ASC");
                $albumListHtml .= '<ul>';
                foreach ($stmtAlbs->fetchAll() as $a) {
                    $at = trim((string)($a['title'] ?? ''));
                    if ($at === '') continue;
                    $aa = trim((string)($a['artist'] ?? 'ROAR'));
                    $aUrl = "{$canonicalOrigin}/music?album=" . rawurlencode($at);
                    $albumListHtml .= '<li><a href="' . esc($aUrl) . '" style="color:#d4af37;">' . esc($at) . '</a> — ' . esc($aa) . '</li>';
                    $albumSchemas[] = [
                        '@type' => 'MusicAlbum',
                        'name' => $at,
                        'byArtist' => ['@type' => 'MusicGroup', 'name' => $aa],
                        'url' => $aUrl,
                    ];
                }
                $albumListHtml .= '</ul>';
            } catch (Throwable $e) {}
        }
        $jsonLd = [
            '@context' => 'https://schema.org',
            '@type' => 'CollectionPage',
            'name' => 'Muziek & Soundtracks — Lion Books Publishing & ROAR',
            'description' => $ogDesc,
            'url' => $canonicalUrl,
            'mainEntity' => $albumSchemas,
        ];
        $semanticHtml = '<h1>Muziek &amp; Soundtracks — Paul van Geenen &amp; ROAR</h1><p>' . esc($ogDesc) . '</p>' . $albumListHtml . buildNavFooterHtml($canonicalOrigin);
        $html = applyOgMeta($html, $ogTitle, $ogDesc, "{$canonicalOrigin}/images/lion-books-og.jpg", $canonicalUrl);
        $html = injectSeo($html, $canonicalUrl, $jsonLd, $semanticHtml, 'website');
    }
}

// ==============================================================================
// 3. INKIJKEXEMPLAAR (/inkijkexemplaar/<slug>)
// ==============================================================================
elseif (str_starts_with($path, '/inkijkexemplaar')) {
    $canonicalUrl = "{$canonicalOrigin}/inkijkexemplaar/de-geboorte-van-de-leeuw";
    $ogTitle = 'Inkijkexemplaar — De Geboorte van de Leeuw | Paul van Geenen';
    $ogDesc = 'Lees het inkijkexemplaar van "De Geboorte van de Leeuw" — inclusief proloog en de eerste drie hoofdstukken.';
    $ogImage = $canonicalOrigin . '/inkijk/de-geboorte-van-de-leeuw/page-01.jpg';
    $jsonLd = [
        '@context' => 'https://schema.org',
        '@type' => 'Book',
        'name' => 'De Geboorte van de Leeuw (Inkijkexemplaar)',
        'author' => $personSchema,
        'publisher' => $publisherSchema,
        'inLanguage' => 'nl',
        'description' => $ogDesc,
        'image' => $ogImage,
        'url' => $canonicalUrl,
    ];
    $semanticHtml = '<h1>Inkijkexemplaar — De Geboorte van de Leeuw</h1>'
        . '<p>' . esc($ogDesc) . '</p>'
        . '<p><a href="' . $canonicalOrigin . '/boeken/de-geboorte-van-de-leeuw" style="color:#d4af37;">Bekijk de boekpagina van De Geboorte van de Leeuw</a></p>'
        . buildNavFooterHtml($canonicalOrigin);
    $html = applyOgMeta($html, $ogTitle, $ogDesc, $ogImage, $canonicalUrl);
    $html = injectSeo($html, $canonicalUrl, $jsonLd, $semanticHtml, 'book');
}

// ==============================================================================
// 4. HOMEPAGE (/)
// ==============================================================================
elseif ($path === '/') {
    $canonicalUrl = "{$canonicalOrigin}/";
    $ogTitle = 'Lion Books Publishing | Boeken & Muziek van Paul van Geenen (ROAR)';
    $ogDesc = 'Officiële website van schrijver en muzikant Paul van Geenen (ROAR). Ontdek de vierdelige boekenreeks Koester het Leven, De Geboorte van de Leeuw en De Echo — inclusief interactieve QR-code soundtracks.';
    $bookSchemas = array_values(array_map(fn($b) => buildBookSchema($b, $canonicalOrigin), $SEO_BOOKS));
    $jsonLd = [
        '@context' => 'https://schema.org',
        '@graph' => [
            [
                '@type' => 'WebSite',
                '@id' => "{$canonicalOrigin}/#website",
                'url' => "{$canonicalOrigin}/",
                'name' => 'Lion Books Publishing',
                'inLanguage' => 'nl',
                'publisher' => ['@id' => "{$canonicalOrigin}/#organization"],
            ],
            $publisherSchema,
            $personSchema,
            [
                '@type' => 'ItemList',
                'name' => 'Boekenreeks van Paul van Geenen',
                'itemListElement' => array_map(function($b, $idx) {
                    return [
                        '@type' => 'ListItem',
                        'position' => $idx + 1,
                        'item' => $b,
                    ];
                }, $bookSchemas, array_keys($bookSchemas)),
            ],
        ],
    ];

    $booksHtml = '<ul>';
    foreach ($SEO_BOOKS as $b) {
        $booksHtml .= '<li style="margin-bottom:12px;">'
            . '<a href="' . $canonicalOrigin . '/boeken/' . esc($b['slug']) . '" style="color:#d4af37;font-weight:bold;">' . esc($b['title']) . '</a>'
            . ' — <em>' . esc($b['subtitle']) . '</em><br>'
            . esc($b['teaser'])
            . '</li>';
    }
    $booksHtml .= '</ul>';

    $semanticHtml = '<h1>Lion Books Publishing — Boeken &amp; Muziek van Paul van Geenen</h1>'
        . '<p>' . esc($ogDesc) . '</p>'
        . '<h2>De boekenreeks</h2>' . $booksHtml
        . '<h2>Muziek &amp; Soundtracks (ROAR)</h2>'
        . '<p>Naast de boekenreeks met unieke QR-code-soundtracks brengt Paul van Geenen muziek uit onder de artiestennaam <strong>ROAR</strong>, waaronder het album <a href="' . $canonicalOrigin . '/music?album=Under%20Black%20Neon" style="color:#d4af37;">Under Black Neon</a>.</p>'
        . buildNavFooterHtml($canonicalOrigin);

    $html = applyOgMeta($html, $ogTitle, $ogDesc, "{$canonicalOrigin}/images/lion-books-og.jpg", $canonicalUrl);
    $html = injectSeo($html, $canonicalUrl, $jsonLd, $semanticHtml, 'website');
}

// ==============================================================================
// 5. BOEKEN OVERZICHT (/boeken)
// ==============================================================================
elseif ($path === '/boeken') {
    $canonicalUrl = "{$canonicalOrigin}/boeken";
    $ogTitle = 'Boeken van Paul van Geenen | Lion Books Publishing';
    $ogDesc = 'Ontdek alle vier waargebeurde boeken van Paul van Geenen: Koester het Leven (deel 1 & 2), De Geboorte van de Leeuw en De Echo — met soundtracks en QR-codes.';
    $bookSchemas = array_values(array_map(fn($b) => buildBookSchema($b, $canonicalOrigin), $SEO_BOOKS));
    $jsonLd = [
        '@context' => 'https://schema.org',
        '@type' => 'CollectionPage',
        'name' => 'Boeken van Paul van Geenen',
        'description' => $ogDesc,
        'url' => $canonicalUrl,
        'mainEntity' => [
            '@type' => 'ItemList',
            'itemListElement' => array_map(fn($b, $idx) => ['@type' => 'ListItem', 'position' => $idx + 1, 'item' => $b], $bookSchemas, array_keys($bookSchemas)),
        ],
    ];
    $itemsHtml = '';
    foreach ($SEO_BOOKS as $b) {
        $itemsHtml .= '<article style="margin-bottom:28px;">'
            . '<h2><a href="' . $canonicalOrigin . '/boeken/' . esc($b['slug']) . '" style="color:#d4af37;">' . (int)$b['order'] . '. ' . esc($b['title']) . '</a></h2>'
            . '<p><em>' . esc($b['subtitle']) . '</em></p>'
            . '<p>' . esc($b['description'][0]) . '</p>'
            . '</article>';
    }
    $semanticHtml = '<h1>Boeken van Paul van Geenen</h1><p>' . esc($ogDesc) . '</p>' . $itemsHtml . buildNavFooterHtml($canonicalOrigin);
    $html = applyOgMeta($html, $ogTitle, $ogDesc, "{$canonicalOrigin}/images/lion-books-og.jpg", $canonicalUrl);
    $html = injectSeo($html, $canonicalUrl, $jsonLd, $semanticHtml, 'website');
}

// ==============================================================================
// 6. BOEK DETAIL (/boeken/<slug>)
// ==============================================================================
elseif (str_starts_with($path, '/boeken/')) {
    $slug = trim(substr($path, strlen('/boeken/')), '/');
    if (isset($SEO_BOOKS[$slug])) {
        $b = $SEO_BOOKS[$slug];
        $canonicalUrl = "{$canonicalOrigin}/boeken/{$b['slug']}";
        $ogTitle = "{$b['title']} — Paul van Geenen | Lion Books Publishing";
        $ogDesc = mb_substr($b['teaser'] . ' ' . $b['description'][0], 0, 180);
        $ogImage = $canonicalOrigin . $b['cover'];
        $jsonLd = array_merge(['@context' => 'https://schema.org'], buildBookSchema($b, $canonicalOrigin));

        $bodyHtml = '<h1>' . esc($b['title']) . '</h1>'
            . '<p><em>' . esc($b['subtitle']) . '</em> — door <strong>Paul van Geenen</strong> (Lion Books Publishing, deel ' . (int)$b['order'] . ')</p>';
        foreach ($b['description'] as $p) {
            $bodyHtml .= '<p>' . esc($p) . '</p>';
        }
        $bodyHtml .= '<blockquote style="border-left:3px solid #d4af37;padding-left:16px;color:#d6d3d1;">' . esc($b['excerpt']) . '</blockquote>';
        if ($slug === 'de-geboorte-van-de-leeuw') {
            $bodyHtml .= '<p><a href="' . $canonicalOrigin . '/inkijkexemplaar/de-geboorte-van-de-leeuw" style="color:#d4af37;">Lees het inkijkexemplaar</a></p>';
        }
        $bodyHtml .= buildNavFooterHtml($canonicalOrigin);

        $html = applyOgMeta($html, $ogTitle, $ogDesc, $ogImage, $canonicalUrl);
        $html = injectSeo($html, $canonicalUrl, $jsonLd, $bodyHtml, 'book');
    }
}

// ==============================================================================
// 7. DE ECHO — ACHTER DE SCHERMEN (/de-echo)
// ==============================================================================
elseif ($path === '/de-echo') {
    $canonicalUrl = "{$canonicalOrigin}/de-echo";
    $ogTitle = 'De Echo — Achter de schermen & Soundtracks | Paul van Geenen';
    $ogDesc = 'Ontdek de verhalen achter de hoofdstukken van De Echo: De leeuw in de kerk, Luna als eigen personage en Hoofdstuk 10 – De Demon ontwaakt.';
    $jsonLd = [
        '@context' => 'https://schema.org',
        '@type' => 'Article',
        'headline' => $ogTitle,
        'description' => $ogDesc,
        'author' => $personSchema,
        'publisher' => $publisherSchema,
        'url' => $canonicalUrl,
    ];
    $semanticHtml = '<h1>De Echo — Achter de schermen</h1>'
        . '<p>' . esc($ogDesc) . '</p>'
        . '<h2>De leeuw in de kerk</h2><p>De muziek ontwaakte de leeuw en zorgde ervoor dat hij echt opstond. Het achtergrondverhaal bij het ontstaan van de meest intense kerkscène in De Echo.</p>'
        . '<h2>Luna als eigen personage</h2><p>Hoe Paul van Geenen via wisselende perspectieven (POV) het personage Luna tot leven bracht als volwaardige tegenhanger van de jonge kerkorganist.</p>'
        . '<h2>Hoofdstuk 10 – De Demon ontwaakt</h2><p>Een psychologische deep dive van 22 minuten over zelfsabotage en de innerlijke demon in De Echo.</p>'
        . '<p><a href="' . $canonicalOrigin . '/boeken/de-echo" style="color:#d4af37;">Lees meer over het boek De Echo</a></p>'
        . buildNavFooterHtml($canonicalOrigin);
    $html = applyOgMeta($html, $ogTitle, $ogDesc, "{$canonicalOrigin}/images/banner-boek-3.jpg", $canonicalUrl);
    $html = injectSeo($html, $canonicalUrl, $jsonLd, $semanticHtml, 'article');
}

// ==============================================================================
// 8. FRAGMENTEN (/fragmenten)
// ==============================================================================
elseif ($path === '/fragmenten') {
    $canonicalUrl = "{$canonicalOrigin}/fragmenten";
    $ogTitle = 'Leesfragmenten — Boeken van Paul van Geenen | Lion Books Publishing';
    $ogDesc = 'Lees exclusieve fragmenten uit Koester het Leven (deel 1 & 2) en De Echo van Paul van Geenen.';
    $jsonLd = [
        '@context' => 'https://schema.org',
        '@type' => 'CollectionPage',
        'name' => 'Leesfragmenten — Paul van Geenen',
        'description' => $ogDesc,
        'url' => $canonicalUrl,
    ];
    $frags = '';
    foreach ($SEO_BOOKS as $b) {
        $frags .= '<article style="margin-bottom:24px;"><h2><a href="' . $canonicalOrigin . '/boeken/' . esc($b['slug']) . '" style="color:#d4af37;">' . esc($b['title']) . '</a></h2><p>' . esc($b['excerpt']) . '</p></article>';
    }
    $semanticHtml = '<h1>Leesfragmenten</h1><p>' . esc($ogDesc) . '</p>' . $frags . buildNavFooterHtml($canonicalOrigin);
    $html = applyOgMeta($html, $ogTitle, $ogDesc, "{$canonicalOrigin}/images/fragment-bg.jpg", $canonicalUrl);
    $html = injectSeo($html, $canonicalUrl, $jsonLd, $semanticHtml, 'website');
}

// ==============================================================================
// 8B. LOSSE EBOOKS & FRAGMENTEN IN EBOOK-READER (/verhaal/<slug> & /fragment/<slug>)
// ==============================================================================
elseif (str_starts_with($path, '/fragment/') || str_starts_with($path, '/verhaal/')) {
    $isStoryRoute = str_starts_with($path, '/verhaal/');
    $segs = array_values(array_filter(explode('/', trim($path, '/'))));
    $fragSlug = $segs[1] ?? '';
    $canonicalPrefix = $isStoryRoute ? '/verhaal/' : '/fragment/';
    $canonicalUrl = "{$canonicalOrigin}{$canonicalPrefix}" . rawurlencode($fragSlug);
    $ogTitle = ($isStoryRoute ? 'eBook' : 'Fragment') . ' | Paul van Geenen — Lion Books Publishing';
    $ogDesc = $isStoryRoute
        ? 'Lees dit eBook van Paul van Geenen in de digitale boeklezer van Lion Books Publishing.'
        : 'Lees dit verhaalfragment van Paul van Geenen in de digitale boeklezer van Lion Books Publishing.';
    $ogImage = "{$canonicalOrigin}/images/lion-books-og.jpg";
    $semanticHtml = '<h1>' . ($isStoryRoute ? 'eBook' : 'Fragment') . '</h1><p>' . esc($ogDesc) . '</p>' . buildNavFooterHtml($canonicalOrigin);
    $jsonLd = null;

    if ($pdo && $fragSlug !== '') {
        try {
            $stmtF = $pdo->prepare("SELECT * FROM fragments WHERE LOWER(slug) = LOWER(?) LIMIT 1");
            $stmtF->execute([$fragSlug]);
            $frag = $stmtF->fetch();
            if ($frag) {
                $fType = (($frag['item_type'] ?? 'ebook') === 'fragment') ? 'fragment' : 'ebook';
                $canonicalUrl = "{$canonicalOrigin}" . ($fType === 'ebook' ? '/verhaal/' : '/fragment/') . rawurlencode($fragSlug);
                $fTitle = trim((string)($frag['title'] ?? ''));
                $fSub = trim((string)($frag['subtitle'] ?? ''));
                $fAuthor = trim((string)($frag['author'] ?? 'Paul van Geenen')) ?: 'Paul van Geenen';
                $fTeaser = trim((string)($frag['teaser'] ?? ''));
                if ($fTeaser === '') {
                    $cleanBody = trim(preg_replace('/\s+/', ' ', strip_tags((string)($frag['body_text'] ?? ''))));
                    $fTeaser = mb_substr($cleanBody, 0, 175) . (mb_strlen($cleanBody) > 175 ? '...' : '');
                }
                $ogTitle = $fSub !== '' ? "{$fTitle} — {$fSub}" : "{$fTitle} — {$fAuthor}";
                $ogDesc = $fTeaser !== '' ? $fTeaser : $ogDesc;
                $coverImg = trim((string)($frag['cover_image'] ?? ''));
                if ($coverImg !== '') {
                    $ogImage = str_starts_with($coverImg, 'http') ? $coverImg : ($canonicalOrigin . encodeUrlPath($coverImg));
                }
                $jsonLd = [
                    '@context' => 'https://schema.org',
                    '@type' => 'Article',
                    'headline' => $fTitle,
                    'description' => $ogDesc,
                    'author' => ['@type' => 'Person', 'name' => $fAuthor],
                    'publisher' => $publisherSchema,
                    'image' => $ogImage,
                    'url' => $canonicalUrl,
                ];
                $semanticHtml = '<h1>' . esc($fTitle) . '</h1>'
                    . ($fSub !== '' ? '<p><em>' . esc($fSub) . '</em></p>' : '')
                    . '<p>' . esc($ogDesc) . '</p>'
                    . buildNavFooterHtml($canonicalOrigin);
            }
        } catch (Throwable $e) {}
    }

    $html = applyOgMeta($html, $ogTitle, $ogDesc, $ogImage, $canonicalOrigin . $reqUri, 'Lion Books Publishing');
    $html = injectSeo($html, $canonicalUrl, $jsonLd, $semanticHtml, 'article');
}

// ==============================================================================
// 9. OVER MIJ (/over-mij)
// ==============================================================================
elseif ($path === '/over-mij') {
    $canonicalUrl = "{$canonicalOrigin}/over-mij";
    $ogTitle = 'Over Paul van Geenen — Schrijver & Muzikant (ROAR) | Lion Books Publishing';
    $ogDesc = 'Biografie van Paul van Geenen: geboren in 1965, organist, auteur van de vierdelige boekenreeks Koester het Leven / De Echo en muzikant achter ROAR.';
    $ogImage = "{$canonicalOrigin}/images/pvg001.jpg";
    $jsonLd = [
        '@context' => 'https://schema.org',
        '@type' => 'ProfilePage',
        'url' => $canonicalUrl,
        'mainEntity' => $personSchema,
    ];
    $semanticHtml = '<h1>Over Paul van Geenen</h1>'
        . '<p>Geboren in een tijd van stilte vocht ik mijn allereerste strijd uit in een couveuse. Mijn ware stem vond ik hoog op het oksaal achter de klavieren van een kerkorgel, en later in de logica van computercode.</p>'
        . '<p>Op mijn zestigste dwong een tumor mij om de stilte definitief te doorbreken. In mijn reeks boeken neem ik je mee van de gewelven van een kerk naar de donkerste dalen en toppen van mijn bestaan.</p>'
        . '<p>Vandaag de dag zwijg ik niet meer. Ik spreek, ik schrijf en ik brul. Muziek — onder het label Lion Books Publishing en als artiest <strong>ROAR</strong> — en woorden hebben de leeuw in mij voorgoed doen ontwaken.</p>'
        . buildNavFooterHtml($canonicalOrigin);
    $html = applyOgMeta($html, $ogTitle, $ogDesc, $ogImage, $canonicalUrl);
    $html = injectSeo($html, $canonicalUrl, $jsonLd, $semanticHtml, 'profile');
}

// ==============================================================================
// 10. CONTACT / MRI-SCAN / PRIVACY
// ==============================================================================
elseif ($path === '/contact') {
    $canonicalUrl = "{$canonicalOrigin}/contact";
    $ogTitle = 'Contact | Paul van Geenen — Lion Books Publishing';
    $ogDesc = 'Neem contact op met Paul van Geenen (Lion Books Publishing / ROAR) voor vragen over de boeken, muziek of lezingen.';
    $semanticHtml = '<h1>Contact</h1><p>' . esc($ogDesc) . '</p>' . buildNavFooterHtml($canonicalOrigin);
    $html = applyOgMeta($html, $ogTitle, $ogDesc, "{$canonicalOrigin}/images/lion-books-og.jpg", $canonicalUrl);
    $html = injectSeo($html, $canonicalUrl, null, $semanticHtml, 'website');
} elseif ($path === '/mri-scan') {
    $canonicalUrl = "{$canonicalOrigin}/mri-scan";
    $ogTitle = 'MRI-scan — Koester het Leven | Paul van Geenen';
    $ogDesc = 'Interactieve achtergrond bij het boek Koester het Leven: de weg ernaartoe van Paul van Geenen.';
    $semanticHtml = '<h1>MRI-scan — Achtergrond bij Koester het Leven</h1><p>' . esc($ogDesc) . '</p>' . buildNavFooterHtml($canonicalOrigin);
    $html = applyOgMeta($html, $ogTitle, $ogDesc, "{$canonicalOrigin}/images/banner-boek-1.jpg", $canonicalUrl);
    $html = injectSeo($html, $canonicalUrl, null, $semanticHtml, 'website');
} elseif ($path === '/privacy') {
    $canonicalUrl = "{$canonicalOrigin}/privacy";
    $ogTitle = 'Privacybeleid | Lion Books Publishing';
    $ogDesc = 'Privacybeleid van Lion Books Publishing / Paul van Geenen.';
    $semanticHtml = '<h1>Privacybeleid</h1><p>' . esc($ogDesc) . '</p>' . buildNavFooterHtml($canonicalOrigin);
    $html = applyOgMeta($html, $ogTitle, $ogDesc, "{$canonicalOrigin}/images/lion-books-og.jpg", $canonicalUrl);
    $html = injectSeo($html, $canonicalUrl, null, $semanticHtml, 'website');
}

echo $html;
