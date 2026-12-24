export interface CustomFragmentRecord {
  id?: number;
  slug: string;
  title: string;
  subtitle?: string;
  chapter_title?: string;
  author?: string;
  publisher?: string;
  teaser?: string;
  cover_image?: string;
  end_image?: string;
  body_text: string;
  music_track_id?: string | null;
  music_track_title?: string | null;
  music_track_url?: string | null;
  music_album_id?: string | null;
  music_album_title?: string | null;
  album_cover_url?: string | null;
  album_tracks?: Array<{
    id: string;
    title: string;
    album: string;
    foldername?: string;
    mp3_url: string;
    cover_url?: string | null;
  }>;
  reflection_track_url?: string | null;
  item_type?: 'ebook' | 'fragment' | string;
  is_public?: number | boolean;
  read_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface FragmentEpubSection {
  id: string;
  index: number;
  title: string;
  tocLabel: string | null;
  type: string;
  html: string;
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineMarkdown(raw: string): string {
  let s = escHtml(raw);
  // **bold** or __bold__
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__(.+?)__/g, '<strong>$1</strong>');
  // *italic* or _italic_
  s = s.replace(/\*([^*\n]+?)\*/g, '<em>$1</em>');
  s = s.replace(/_([^_\n]+?)_/g, '<em>$1</em>');
  return s;
}

/**
 * Wraps the very first visible character of an inline HTML paragraph in `<span class="dropcap">X</span>`,
 * skipping leading HTML tags (such as <em> or <strong>) or whitespace so the dropcap matches
 * the exact look of "De Geboorte van de Leeuw".
 */
function applyDropcapToFirstParagraph(rawParagraphText: string): string {
  const formatted = formatInlineMarkdown(rawParagraphText.trim());
  if (!formatted) return '';
  // Find first non-tag character
  let i = 0;
  while (i < formatted.length) {
    if (formatted[i] === '<') {
      const close = formatted.indexOf('>', i);
      if (close === -1) break;
      i = close + 1;
      continue;
    }
    if (/\s/.test(formatted[i])) {
      i++;
      continue;
    }
    // Check for HTML entity like &quot; or &#39;
    let charEnd = i + 1;
    if (formatted[i] === '&') {
      const semi = formatted.indexOf(';', i);
      if (semi !== -1 && semi - i <= 8) {
        charEnd = semi + 1;
      }
    }
    const firstChar = formatted.slice(i, charEnd);
    const before = formatted.slice(0, i);
    const after = formatted.slice(charEnd);
    return `${before}<span class="dropcap">${firstChar}</span>${after}`;
  }
  return formatted;
}

function buildParagraphsHtml(blockText: string, withDropcap: boolean): string {
  const normalized = blockText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return '';
  // Split on blank lines into paragraphs; single newlines inside a paragraph become <br/>
  const rawParagraphs = normalized.split(/\n\s*\n+/).map((p) => p.trim()).filter(Boolean);
  return rawParagraphs
    .map((p, idx) => {
      const lines = p.split('\n').map((l) => l.trim());
      if (idx === 0 && withDropcap) {
        const firstLine = applyDropcapToFirstParagraph(lines[0] || '');
        const restLines = lines.slice(1).map((l) => formatInlineMarkdown(l));
        return `<p>${[firstLine, ...restLines].filter(Boolean).join('<br/>')}</p>`;
      }
      return `<p>${lines.map((l) => formatInlineMarkdown(l)).join('<br/>')}</p>`;
    })
    .join('');
}

export function buildFragmentEpubSections(frag: CustomFragmentRecord): FragmentEpubSection[] {
  const sections: FragmentEpubSection[] = [];
  let idx = 0;

  const title = (frag.title || 'Fragment').trim();
  const subtitle = (frag.subtitle || '').trim();
  const author = (frag.author || 'Paul van Geenen').trim() || 'Paul van Geenen';
  const publisher = (frag.publisher || 'Lion Books').trim() || 'Lion Books';
  const versionTag = frag.updated_at ? encodeURIComponent(frag.updated_at) : '';
  const withVersion = (url: string) =>
    url && versionTag ? `${url}${url.includes('?') ? '&' : '?'}v=${versionTag}` : url;
  const coverUrl = withVersion((frag.cover_image || '').trim());
  const endUrl = withVersion((frag.end_image || '').trim());
  const year = new Date().getFullYear();

  // 1. Voorblad (indien meegegeven) + blanco binnenzijde zodat de Titelpagina altijd RECHTS staat (pagina 3)
  if (coverUrl) {
    sections.push({
      id: 'frag-cover',
      index: idx++,
      title: 'Omslag',
      tocLabel: null,
      type: 'cover',
      html: `<div class="th-6e46d8f2-0da5-4f5d-92ee-49e85b7eb49f"><div class="fullpage-image"><div class="image-full center"><img src="${escHtml(
        coverUrl
      )}" alt="${escHtml(title)}"/></div></div></div>`,
    });

    // Blanco linkerpagina (keerzijde van het omslag) zodat de titelpagina op de rechterpagina (p. 3) valt
    sections.push({
      id: 'frag-blank-verso',
      index: idx++,
      title: '',
      tocLabel: null,
      type: 'blank',
      html: '',
    });
  }

  // 2. Titelpagina (altijd aan de rechterkant, met het ronde Lion Books medaillon)
  sections.push({
    id: 'frag-titlepage',
    index: idx++,
    title: 'Titelpagina',
    tocLabel: null,
    type: 'titlepage',
    html: `<div class="th-6e46d8f2-0da5-4f5d-92ee-49e85b7eb49f">
      <div class="title">
        <div class="title-card">
          <h1>${escHtml(title)}</h1>
          ${subtitle ? `<h3>${escHtml(subtitle)}</h3>` : ''}
          <h2>${escHtml(author)}</h2>
        </div>
        <div class="publisher-details">
          <div class="publisher-logo publisher-logo--seal"><img src="/images/lion-books-title-logo.jpg" alt="${escHtml(publisher)}"/></div>
          <div>${escHtml(publisher)}</div>
        </div>
      </div>
    </div>`,
  });

  // 3. Automatische Copyrightpagina
  sections.push({
    id: 'frag-copyright',
    index: idx++,
    title: 'Copyright',
    tocLabel: null,
    type: 'frontmatter',
    html: `<div class="th-6e46d8f2-0da5-4f5d-92ee-49e85b7eb49f"><div class="copyrights"><div class="chapter-body "><div class="wrapper"><p>Copyright &copy; ${year} ${escHtml(
      author
    )}. Alle rechten voorbehouden. Geen enkel deel van deze uitgave mag worden verveelvoudigd, opgeslagen in een geautomatiseerd gegevensbestand of openbaar gemaakt, in enige vorm of op enige wijze, zonder voorafgaande schriftelijke toestemming van de auteur of uitgever.</p><p>Uitgegeven door Lion Books Publishing.<br/>Website: <a target="_blank" rel="noopener noreferrer" href="https://www.lionbooks.nl/">https://www.lionbooks.nl</a></p></div></div></div></div>`,
  });

  // 4. Tekst / Hoofdstukken (met kopregel + extra ruimte + dropcap)
  const rawBody = (frag.body_text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const chapterSplitRegex = /^##\s+(.+)$/gm;
  const matches = [...rawBody.matchAll(chapterSplitRegex)];

  if (matches.length > 0) {
    // Tekst bevat expliciete ## Hoofdstukkoppen
    const preamble = rawBody.slice(0, matches[0].index).trim();
    if (preamble) {
      const heading = (frag.chapter_title || title).trim();
      sections.push({
        id: 'frag-ch-0',
        index: idx++,
        title: heading,
        tocLabel: heading,
        type: 'chapter',
        html: `<div class="th-6e46d8f2-0da5-4f5d-92ee-49e85b7eb49f"><div class="chapter"><div class="chapter-title-card "><div class="chapter-title"><h2>${escHtml(
          heading
        )}</h2></div></div><div class="chapter-body withDropcap"><div class="wrapper">${buildParagraphsHtml(
          preamble,
          true
        )}</div></div></div></div>`,
      });
    }

    matches.forEach((m, i) => {
      const chHeading = (m[1] || '').trim();
      const start = (m.index ?? 0) + m[0].length;
      const end = i + 1 < matches.length ? matches[i + 1].index : rawBody.length;
      const chText = rawBody.slice(start, end).trim();
      if (!chText) return;
      sections.push({
        id: `frag-ch-${i + 1}`,
        index: idx++,
        title: chHeading,
        tocLabel: chHeading,
        type: 'chapter',
        html: `<div class="th-6e46d8f2-0da5-4f5d-92ee-49e85b7eb49f"><div class="chapter"><div class="chapter-title-card "><div class="chapter-title"><h2>${escHtml(
          chHeading
        )}</h2></div></div><div class="chapter-body withDropcap"><div class="wrapper">${buildParagraphsHtml(
          chText,
          true
        )}</div></div></div></div>`,
      });
    });
  } else {
    const heading = (frag.chapter_title || title).trim();
    sections.push({
      id: 'frag-ch-main',
      index: idx++,
      title: heading,
      tocLabel: heading,
      type: 'chapter',
      html: `<div class="th-6e46d8f2-0da5-4f5d-92ee-49e85b7eb49f"><div class="chapter"><div class="chapter-title-card "><div class="chapter-title"><h2>${escHtml(
        heading
      )}</h2></div></div><div class="chapter-body withDropcap"><div class="wrapper">${buildParagraphsHtml(
        rawBody,
        true
      )}</div></div></div></div>`,
    });
  }

  // 5. Full-page eind-illustratie (optioneel)
  if (endUrl) {
    sections.push({
      id: 'frag-end-image',
      index: idx++,
      title: 'Illustratie',
      tocLabel: 'Illustratie',
      type: 'fpi',
      html: `<div class="th-6e46d8f2-0da5-4f5d-92ee-49e85b7eb49f"><div class="fullpage-image"><div class="image-full center"><img src="${escHtml(
        endUrl
      )}" alt="${escHtml(title)}"/></div></div></div>`,
    });
  }

  return sections;
}
