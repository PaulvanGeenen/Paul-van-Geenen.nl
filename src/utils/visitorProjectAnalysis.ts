export interface AnalysisRecommendation {
  title: string;
  detail: string;
  priority: 'hoog' | 'tip';
}

export interface ProjectAnalysisResult {
  scopeLabel: string;
  targetPath: string;
  totalSessions: number;
  quickBounces: number; // 0-10s
  shortVisits: number; // 11-59s
  realReaders: number; // >= 60s
  deepReaders: number; // >= 300s (5m+)
  avgDurationAllSeconds: number;
  avgDurationActiveSeconds: number; // > 10s
  maxDurationSeconds: number;
  totalClicks: number;
  openBookClicks: number;
  nextPageClicks: number;
  prevPageClicks: number;
  musicClicks: number;
  albumClicks: number;
  podcastClicks: number;
  topReferrers: { name: string; count: number; realReadersCount: number }[];
  topCities: { name: string; count: number; realReadersCount: number }[];
  deviceBreakdown: {
    mobilePhone: number;
    tablet: number;
    desktop: number;
  };
  musicStats: {
    matchedTracksCount: number;
    completedCount: number;
    partialCount: number;
    likesCount: number;
  };
  summaryBullets: string[];
  recommendations: AnalysisRecommendation[];
  copyText: string;
}

export function formatDurationCompact(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

function getSessionDurationForPath(session: any, targetPath: string): number {
  if (targetPath === 'all') {
    return Number(session.durationSeconds || 0);
  }
  const pages = Array.isArray(session.pages) ? session.pages : [];
  const matchingPages = pages.filter((p: any) => p.path === targetPath);
  const pathSum = matchingPages.reduce((acc: number, p: any) => acc + Number(p.durationSeconds || 0), 0);
  if (pathSum > 0) return pathSum;
  // Fallback: if user only visited this single page, use session.durationSeconds
  if (pages.length <= 1) return Number(session.durationSeconds || 0);
  return 0;
}

function extractSlugWords(targetPath: string): string[] {
  if (!targetPath || targetPath === 'all') return [];
  const lastSeg = targetPath.split('/').filter(Boolean).pop() || '';
  return lastSeg
    .toLowerCase()
    .split(/[-_\s]+/)
    .filter((w) => w.length >= 4 && !['verhaal', 'inkijkexemplaar', 'boeken', 'boek'].includes(w));
}

export function buildAvailableAnalysisPaths(visitorSessions: any[]): { path: string; label: string; count: number }[] {
  const counts: Record<string, number> = {};
  visitorSessions.forEach((s) => {
    const seen = new Set<string>();
    (s.pages || []).forEach((p: any) => {
      const path = p.path || '/';
      if (!seen.has(path)) {
        seen.add(path);
        counts[path] = (counts[path] || 0) + 1;
      }
    });
  });

  return Object.entries(counts)
    .map(([path, count]) => ({
      path,
      count,
      label: `${path} (${count} sessies)`,
    }))
    .sort((a, b) => {
      // Prioritize /verhaal/ and /inkijkexemplaar/ first, then by count
      const aStory = a.path.startsWith('/verhaal/') || a.path.startsWith('/inkijkexemplaar/') ? 1 : 0;
      const bStory = b.path.startsWith('/verhaal/') || b.path.startsWith('/inkijkexemplaar/') ? 1 : 0;
      if (aStory !== bStory) return bStory - aStory;
      return b.count - a.count;
    });
}

export function generateProjectAnalysis(params: {
  targetPath: string;
  visitorSessions: any[];
  musicListens: any[];
  scans: any[];
}): ProjectAnalysisResult {
  const { targetPath, visitorSessions, musicListens } = params;
  const scopeLabel = targetPath === 'all' ? 'Hele website (actieve sessies)' : targetPath;

  const matchingSessions =
    targetPath === 'all'
      ? visitorSessions
      : visitorSessions.filter((s) => (s.pages || []).some((p: any) => p.path === targetPath));

  let quickBounces = 0;
  let shortVisits = 0;
  let realReaders = 0;
  let deepReaders = 0;
  let totalDurationAll = 0;
  let activeDurationSum = 0;
  let activeDurationCount = 0;
  let maxDurationSeconds = 0;

  let totalClicks = 0;
  let openBookClicks = 0;
  let nextPageClicks = 0;
  let prevPageClicks = 0;
  let musicClicks = 0;
  let albumClicks = 0;
  let podcastClicks = 0;

  const refMap: Record<string, { count: number; realReadersCount: number }> = {};
  const cityMap: Record<string, { count: number; realReadersCount: number }> = {};
  let mobilePhone = 0;
  let tablet = 0;
  let desktop = 0;

  matchingSessions.forEach((s) => {
    const dur = getSessionDurationForPath(s, targetPath);
    totalDurationAll += dur;
    if (dur > maxDurationSeconds) maxDurationSeconds = dur;

    const isReal = dur >= 60;
    if (dur <= 10) quickBounces += 1;
    else if (dur < 60) shortVisits += 1;
    else realReaders += 1;

    if (dur >= 300) deepReaders += 1;
    if (dur > 10) {
      activeDurationSum += dur;
      activeDurationCount += 1;
    }

    const ref = s.referrer || 'Direct / Bladwijzer';
    if (!refMap[ref]) refMap[ref] = { count: 0, realReadersCount: 0 };
    refMap[ref].count += 1;
    if (isReal) refMap[ref].realReadersCount += 1;

    const city = s.city || 'Onbekend';
    if (!cityMap[city]) cityMap[city] = { count: 0, realReadersCount: 0 };
    cityMap[city].count += 1;
    if (isReal) cityMap[city].realReadersCount += 1;

    const dev = String(s.deviceType || '').toLowerCase();
    if (dev.includes('ipad') || dev.includes('tablet')) tablet += 1;
    else if (dev.includes('telefoon') || dev.includes('iphone') || dev.includes('android') || dev.includes('mobiel')) mobilePhone += 1;
    else desktop += 1;

    const clicks = Array.isArray(s.clicks) ? s.clicks : [];
    clicks.forEach((c: any) => {
      if (targetPath !== 'all' && c.path && c.path !== targetPath) return;
      totalClicks += 1;
      const label = String(c.elementText || c.elementId || '').toLowerCase();
      if (label.includes('open boek') || label.includes('open verhaal')) openBookClicks += 1;
      else if (label.includes('volgende pagina')) nextPageClicks += 1;
      else if (label.includes('vorige pagina')) prevPageClicks += 1;
      else if (label.includes('luister muziek')) musicClicks += 1;
      else if (label.includes('speel album')) albumClicks += 1;
      else if (label.includes('podcast') || label.includes('auteur vertelt') || label.includes('reflectie')) podcastClicks += 1;
    });
  });

  const totalSessions = matchingSessions.length;
  const avgDurationAllSeconds = totalSessions > 0 ? Math.round(totalDurationAll / totalSessions) : 0;
  const avgDurationActiveSeconds = activeDurationCount > 0 ? Math.round(activeDurationSum / activeDurationCount) : 0;

  const topReferrers = Object.entries(refMap)
    .map(([name, info]) => ({ name, ...info }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const topCities = Object.entries(cityMap)
    .map(([name, info]) => ({ name, ...info }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  // Correlate musicListens
  const slugWords = extractSlugWords(targetPath);
  const relevantListens =
    targetPath === 'all' || slugWords.length === 0
      ? musicListens
      : musicListens.filter((l) => {
          const title = String(l.trackTitle || l.song || '').toLowerCase();
          return slugWords.some((w) => title.includes(w));
        });

  let completedCount = 0;
  let partialCount = 0;
  let likesCount = 0;
  relevantListens.forEach((l) => {
    if (l.completed === true || l.completed === 1 || l.completed === '1') completedCount += 1;
    else partialCount += 1;
    if (l.rating === 'up') likesCount += 1;
  });

  // Build readable Dutch summary bullets
  const summaryBullets: string[] = [];
  if (totalSessions === 0) {
    summaryBullets.push('Er zijn nog geen gelogde sessies voor deze selectie.');
  } else {
    const bouncePct = Math.round((quickBounces / totalSessions) * 100);
    const realPct = Math.round((realReaders / totalSessions) * 100);
    summaryBullets.push(
      `Van de ${totalSessions} geregistreerde sessies klikten ${quickBounces} bezoekers (${bouncePct}%) binnen 10 seconden weg (vaak snelle social-klikkers).`
    );
    summaryBullets.push(
      `${realReaders} bezoekers (${realPct}%) bleven echt lezen (>1 minuut), waarvan ${deepReaders} diepe lezers langer dan 5 minuten (piek: ${formatDurationCompact(maxDurationSeconds)}).`
    );
    if (activeDurationCount > 0) {
      summaryBullets.push(
        `Zonder de 0-10s klikkers ligt de echte gemiddelde lees-/luistertijd op ${formatDurationCompact(avgDurationActiveSeconds)} (overal gemiddeld: ${formatDurationCompact(avgDurationAllSeconds)}).`
      );
    }
    if (openBookClicks > 0 || nextPageClicks > 0) {
      summaryBullets.push(
        `Het boek werd ${openBookClicks}x geopend met ${nextPageClicks}x "Volgende pagina" en ${prevPageClicks}x "Vorige pagina".`
      );
    }
    if (musicClicks > 0 || albumClicks > 0 || podcastClicks > 0) {
      summaryBullets.push(
        `Audio-interactie: ${musicClicks}x "Luister muziek", ${albumClicks}x "Speel album" en ${podcastClicks}x Podcast/Reflectie.`
      );
    }
    if (relevantListens.length > 0) {
      summaryBullets.push(
        `In de luisterlogs zijn ${relevantListens.length} afspelingen geregistreerd: ${completedCount}x volledig beluisterd en ${partialCount}x deels.`
      );
    }
    if (topCities.length > 0) {
      const topCityNames = topCities
        .filter((c) => c.name !== 'Onbekend')
        .slice(0, 3)
        .map((c) => `${c.name} (${c.count}x)`)
        .join(', ');
      if (topCityNames) {
        summaryBullets.push(`Sterkste regio's: ${topCityNames}.`);
      }
    }
  }

  // Build actionable recommendations ("Advies om nog meer resultaat te halen")
  const recommendations: AnalysisRecommendation[] = [];

  if (totalSessions > 0) {
    const bouncePct = (quickBounces / totalSessions) * 100;
    const fbRef = topReferrers.find((r) => r.name.toLowerCase().includes('facebook'));
    if (bouncePct >= 35 && fbRef) {
      recommendations.push({
        priority: 'hoog',
        title: 'Verlaag snelle Facebook-afhakers (0-10s)',
        detail: `${Math.round(bouncePct)}% haakt binnen 10 seconden af. Zet in je Facebook-post direct een korte haak + leestijd (bijv. "Kort interactief verhaal met muziek — ±5 min lezen") zodat mensen niet verrast zijn dat ze op een eBook landen.`,
      });
    }

    if (targetPath !== 'all' && openBookClicks < Math.max(2, realReaders * 0.45)) {
      recommendations.push({
        priority: 'hoog',
        title: 'Zet lezers sneller aan tot omslaan',
        detail: `Er zijn ${totalSessions} sessies maar slechts ${openBookClicks} geregistreerde "Open boek"-kliks. Benoem in je begeleidende tekst expliciet: "Klik op Open boek (of de pijl rechts) om de bladzijden om te slaan."`,
      });
    }

    if (podcastClicks === 0 || (musicClicks > 0 && podcastClicks < musicClicks * 0.35)) {
      recommendations.push({
        priority: 'tip',
        title: 'Breng de Podcast actiever onder de aandacht',
        detail: `Muziek trekt duidelijk aandacht (${musicClicks}x), maar de Podcast-knop wordt nog relatief weinig ingedrukt (${podcastClicks}x). Plaats een opmerking onder je eigen Facebook-post: "Tip: na het lezen kun je onderin ook de 23-minuten Podcast over het verhaal beluisteren."`,
      });
    }

    const mobilePct = totalSessions > 0 ? Math.round(((mobilePhone + tablet) / totalSessions) * 100) : 0;
    if (mobilePct >= 65) {
      recommendations.push({
        priority: 'tip',
        title: `Speel in op mobiel gebruik (${mobilePct}%)`,
        detail: `Veruit de meeste bezoekers lezen op telefoon/tablet. Zet onderaan je social post een korte tip: "🎧 Het mooist met oortjes of op een tablet/laptop." Dat verhoogt de luisterduur van je muziek en podcast flink.`,
      });
    }

    const realTopCity = topCities.find((c) => c.name !== 'Onbekend' && c.realReadersCount >= 2);
    if (realTopCity) {
      recommendations.push({
        priority: 'tip',
        title: `Bouw voort op lokale betrokkenheid (${realTopCity.name})`,
        detail: `In ${realTopCity.name} zitten aantoonbaar meerdere echte lezers (${realTopCity.realReadersCount}x >1 min). Reageer na 1-2 dagen op je eigen post in de dorpsgroep (of deel een korte quote/muziekfragment) om het algoritme opnieuw aan te jagen zonder opdringerig te zijn.`,
      });
    }

    if (deepReaders >= 2) {
      recommendations.push({
        priority: 'tip',
        title: 'Gebruik de emotionele piek voor vervolgstappen',
        detail: `${deepReaders} lezers bleven 5+ minuten hangen. Voeg op de laatste pagina van het eBook of in je nabeschouwing een warme verwijzing toe naar je boekenpagina (/boeken) of Spotify-soundtrack zodat geraakte lezers direct door kunnen.`,
      });
    }

    if (relevantListens.length > 0 && partialCount > completedCount * 2) {
      recommendations.push({
        priority: 'tip',
        title: 'Meer luisteraars het hele nummer laten uitluisteren',
        detail: `Veel luisterbeurten stoppen na de eerste 10-30 seconden (${partialCount}x deels vs. ${completedCount}x volledig). Vertel in de intro van het verhaal kort wat de luisteraar muzikaal kan verwachten zodat ze blijven hangen.`,
      });
    }
  }

  if (recommendations.length === 0) {
    recommendations.push({
      priority: 'tip',
      title: 'Verzamel eerst meer sessies',
      detail: 'Zodra er meer bezoekers op deze pagina zijn geweest, verschijnen hier gerichte adviezen op basis van leestijd, klikgedrag en herkomst.',
    });
  }

  const copyLines = [
    `📊 Projectanalyse: ${scopeLabel}`,
    `• Sessies: ${totalSessions} (snelle klikkers 0-10s: ${quickBounces}, korte kijkers: ${shortVisits}, echte lezers >1m: ${realReaders}, diepe lezers 5m+: ${deepReaders})`,
    `• Gem. leestijd actieve lezers (>10s): ${formatDurationCompact(avgDurationActiveSeconds)} (piek: ${formatDurationCompact(maxDurationSeconds)})`,
    `• Boek & Audio kliks: Open boek (${openBookClicks}), Volgende pagina (${nextPageClicks}), Luister muziek (${musicClicks}), Speel album (${albumClicks}), Podcast (${podcastClicks})`,
    '',
    '💡 Belangrijkste conclusies:',
    ...summaryBullets.map((b) => `- ${b}`),
    '',
    '🚀 Advies voor meer resultaat:',
    ...recommendations.map((r) => `- ${r.title}: ${r.detail}`),
  ];

  return {
    scopeLabel,
    targetPath,
    totalSessions,
    quickBounces,
    shortVisits,
    realReaders,
    deepReaders,
    avgDurationAllSeconds,
    avgDurationActiveSeconds,
    maxDurationSeconds,
    totalClicks,
    openBookClicks,
    nextPageClicks,
    prevPageClicks,
    musicClicks,
    albumClicks,
    podcastClicks,
    topReferrers,
    topCities,
    deviceBreakdown: { mobilePhone, tablet, desktop },
    musicStats: {
      matchedTracksCount: relevantListens.length,
      completedCount,
      partialCount,
      likesCount,
    },
    summaryBullets,
    recommendations,
    copyText: copyLines.join('\n'),
  };
}
