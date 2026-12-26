/**
 * Zero-dependency Markdown-to-PNG Slide Card renderer for Instagram Carousels (4:5),
 * TikTok Photo Mode (9:16), and Square (1:1) posts.
 *
 * - `buildSlidePages()` is pure JS and runs in both Node (tests/CLI) and browsers.
 * - `renderSlideToDataUrl()` / `renderSlides()` draw crisp 1080px PNGs using HTML5 <canvas>
 *   completely client-side with zero server uploads.
 */

export const MAX_SLIDES = 10;

export const SLIDE_FORMATS = Object.freeze({
  ig: Object.freeze({
    id: 'ig',
    label: 'IG 4:5',
    fullLabel: 'Instagram Carousel (1080×1350)',
    width: 1080,
    height: 1350,
    padX: 88,
    padY: 112,
    headerReserve: 64,
    footerReserve: 92,
    maxCharsPerLine: 34,
    bodyFontSize: 40,
    bodyLineHeight: 58,
    h1Size: 62,
    h1LineHeight: 76,
    h2Size: 48,
    h2LineHeight: 62,
    blockGap: 26,
  }),
  tt: Object.freeze({
    id: 'tt',
    label: 'TikTok 9:16',
    fullLabel: 'TikTok Photo Mode (1080×1920)',
    width: 1080,
    height: 1920,
    padX: 92,
    padY: 180,
    headerReserve: 72,
    footerReserve: 150,
    maxCharsPerLine: 32,
    bodyFontSize: 44,
    bodyLineHeight: 66,
    h1Size: 68,
    h1LineHeight: 84,
    h2Size: 52,
    h2LineHeight: 68,
    blockGap: 32,
  }),
  sq: Object.freeze({
    id: 'sq',
    label: 'Square 1:1',
    fullLabel: 'Square Card (1080×1080)',
    width: 1080,
    height: 1080,
    padX: 84,
    padY: 88,
    headerReserve: 56,
    footerReserve: 84,
    maxCharsPerLine: 36,
    bodyFontSize: 36,
    bodyLineHeight: 52,
    h1Size: 54,
    h1LineHeight: 66,
    h2Size: 42,
    h2LineHeight: 54,
    blockGap: 22,
  }),
});

export const SLIDE_THEMES = Object.freeze({
  dark: Object.freeze({
    id: 'dark',
    label: 'Dark',
    bgStops: ['#0b1120', '#162036'],
    cardBg: '#1e293b',
    cardBorder: 'rgba(148, 163, 184, 0.22)',
    text: '#f8fafc',
    muted: '#94a3b8',
    accent: '#818cf8',
    pillBg: 'rgba(129, 140, 248, 0.18)',
    pillText: '#c7d2fe',
    quoteBar: '#818cf8',
    codeBg: 'rgba(15, 23, 42, 0.72)',
    codeText: '#e2e8f0',
  }),
  light: Object.freeze({
    id: 'light',
    label: 'Light',
    bgStops: ['#f1f5f9', '#e2e8f0'],
    cardBg: '#ffffff',
    cardBorder: 'rgba(15, 23, 42, 0.08)',
    text: '#0f172a',
    muted: '#64748b',
    accent: '#4f46e5',
    pillBg: 'rgba(79, 70, 229, 0.10)',
    pillText: '#4338ca',
    quoteBar: '#4f46e5',
    codeBg: '#f1f5f9',
    codeText: '#1e293b',
  }),
  gradient: Object.freeze({
    id: 'gradient',
    label: 'Gradient',
    bgStops: ['#4f46e5', '#7c3aed', '#0f172a'],
    cardBg: 'rgba(255, 255, 255, 0.11)',
    cardBorder: 'rgba(255, 255, 255, 0.24)',
    text: '#ffffff',
    muted: 'rgba(241, 245, 249, 0.78)',
    accent: '#fde68a',
    pillBg: 'rgba(255, 255, 255, 0.18)',
    pillText: '#ffffff',
    quoteBar: '#fde68a',
    codeBg: 'rgba(15, 23, 42, 0.42)',
    codeText: '#f8fafc',
  }),
});

/**
 * Strip YAML front matter when present at the top of a Markdown document.
 */
function stripYamlFrontMatter(text) {
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '');
}

/**
 * Strip inline Markdown markers into readable plain text for canvas rendering.
 */
function cleanInlineMarkdown(raw, { obsidianCleanup = true } = {}) {
  let s = String(raw || '');
  if (obsidianCleanup) {
    // Obsidian image embeds are omitted from text cards
    s = s.replace(/!\[\[[^\]]+\]\]/g, '');
    // [[Page|Label]] -> Label, [[Page]] -> Page
    s = s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2');
    s = s.replace(/\[\[([^\]]+)\]\]/g, '$1');
    // ==highlight== -> highlight
    s = s.replace(/==([^=\n]+)==/g, '$1');
  }
  // Remove inline Markdown images
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  // Links: [Label](url) -> Label
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
  // Inline code backticks
  s = s.replace(/`+([^`]+)`+/g, '$1');
  // HTML tags like <u>...</u>
  s = s.replace(/<\/?u>/gi, '');
  // Bold / italic / strikethrough markers
  s = s.replace(/(\*\*\*|___)(.*?)\1/g, '$2');
  s = s.replace(/(\*\*|__)(.*?)\1/g, '$2');
  s = s.replace(/~~(.*?)~~/g, '$1');
  s = s.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '$1');
  s = s.replace(/(?<![a-zA-Z0-9])_([^_\n]+)_(?![a-zA-Z0-9])/g, '$1');
  return s.replace(/[ \t]+/g, ' ').trim();
}

/**
 * Word-wrap text into lines of at most `maxChars` characters (pure JS estimate for pagination).
 */
export function wrapTextByChars(text, maxChars) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Parse Markdown into simplified slide content blocks.
 */
export function parseMarkdownForSlides(
  markdown,
  { stripFrontMatter = true, obsidianCleanup = true } = {}
) {
  let source = String(markdown || '').replace(/\r\n?/g, '\n');
  if (stripFrontMatter) {
    source = stripYamlFrontMatter(source);
  }
  const lines = source.split('\n');
  const blocks = [];
  let inFence = false;
  let fenceLang = '';
  let paraBuf = [];

  const flushPara = () => {
    if (paraBuf.length === 0) return;
    const text = cleanInlineMarkdown(paraBuf.join(' '), { obsidianCleanup });
    if (text) blocks.push({ type: 'p', text });
    paraBuf = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (/^```/.test(trimmed)) {
      if (!inFence) {
        flushPara();
        inFence = true;
        fenceLang = trimmed.slice(3).trim().toLowerCase();
      } else {
        inFence = false;
        fenceLang = '';
      }
      continue;
    }

    if (inFence) {
      // Skip Mermaid diagram source on text slide cards
      if (fenceLang === 'mermaid') continue;
      if (trimmed) blocks.push({ type: 'code', text: rawLine });
      continue;
    }

    if (!trimmed) {
      flushPara();
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      flushPara();
      blocks.push({ type: 'hr', text: '' });
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      flushPara();
      const level = headingMatch[1].length;
      const text = cleanInlineMarkdown(headingMatch[2], { obsidianCleanup });
      if (text) blocks.push({ type: level === 1 ? 'h1' : 'h2', text });
      continue;
    }

    const quoteMatch = trimmed.match(/^>+\s*(.*)$/);
    if (quoteMatch) {
      flushPara();
      const text = cleanInlineMarkdown(quoteMatch[1], { obsidianCleanup });
      if (text) blocks.push({ type: 'quote', text });
      continue;
    }

    const bulletMatch = trimmed.match(/^(?:[-*+]|\d+\.)\s+(.*)$/);
    if (bulletMatch) {
      flushPara();
      const text = cleanInlineMarkdown(bulletMatch[1], { obsidianCleanup });
      if (text) blocks.push({ type: 'bullet', text });
      continue;
    }

    // Skip GFM table separator rows and render table cells cleanly as bullets
    if (/^\|[\s:|-]+\|$/.test(trimmed)) {
      flushPara();
      continue;
    }
    if (/^\|.*\|$/.test(trimmed)) {
      flushPara();
      const cells = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => cleanInlineMarkdown(c, { obsidianCleanup }))
        .filter(Boolean);
      if (cells.length > 0) {
        blocks.push({ type: 'bullet', text: cells.join(' — ') });
      }
      continue;
    }

    paraBuf.push(trimmed);
  }

  flushPara();
  return blocks;
}

/**
 * Estimate block height in pixels for pagination (matches canvas font metrics conservatively).
 */
function estimateBlockHeight(block, spec) {
  if (block.type === 'hr') return 28;
  let maxChars = spec.maxCharsPerLine;
  let lineHeight = spec.bodyLineHeight;
  if (block.type === 'h1') {
    maxChars = Math.max(18, Math.floor(spec.maxCharsPerLine * 0.68));
    lineHeight = spec.h1LineHeight;
  } else if (block.type === 'h2') {
    maxChars = Math.max(20, Math.floor(spec.maxCharsPerLine * 0.82));
    lineHeight = spec.h2LineHeight;
  } else if (block.type === 'bullet' || block.type === 'quote') {
    maxChars = Math.max(20, spec.maxCharsPerLine - 3);
  } else if (block.type === 'code') {
    lineHeight = Math.round(spec.bodyLineHeight * 0.82);
  }
  const lines = wrapTextByChars(block.text, maxChars);
  return Math.max(1, lines.length) * lineHeight + spec.blockGap;
}

/**
 * Split a Markdown document into paginated slide objects ready for canvas rendering.
 */
export function buildSlidePages(
  markdown,
  {
    format = 'ig',
    maxSlides = MAX_SLIDES,
    stripFrontMatter = true,
    obsidianCleanup = true,
  } = {}
) {
  const spec = SLIDE_FORMATS[format] || SLIDE_FORMATS.ig;
  const blocks = parseMarkdownForSlides(markdown, { stripFrontMatter, obsidianCleanup });
  if (blocks.length === 0) {
    return { pages: [], truncated: false, totalBeforeCap: 0 };
  }

  const cardInnerPad = 58 * 2;
  const availableHeight =
    spec.height - spec.padY * 2 - spec.headerReserve - spec.footerReserve - cardInnerPad;

  const rawPages = [];
  let current = [];
  let usedHeight = 0;

  for (const block of blocks) {
    if (block.type === 'hr') {
      if (current.length > 0) {
        rawPages.push(current);
        current = [];
        usedHeight = 0;
      }
      continue;
    }

    const est = estimateBlockHeight(block, spec);
    if (current.length > 0 && usedHeight + est > availableHeight) {
      rawPages.push(current);
      current = [];
      usedHeight = 0;
    }

    current.push(block);
    usedHeight += est;
  }

  if (current.length > 0) {
    rawPages.push(current);
  }

  const totalBeforeCap = rawPages.length;
  const truncated = totalBeforeCap > maxSlides;
  const capped = truncated ? rawPages.slice(0, maxSlides) : rawPages;

  const pages = capped.map((pageBlocks, idx) => ({
    index: idx + 1,
    total: capped.length,
    blocks: pageBlocks,
  }));

  return { pages, truncated, totalBeforeCap };
}

/**
 * Word-wrap text using actual canvas measureText() widths for crisp typography.
 */
function wrapTextCanvas(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Render a single slide page onto a newly created HTML5 <canvas> and return a PNG data URL.
 * Browser-only.
 */
export function renderSlideToDataUrl(
  page,
  {
    format = 'ig',
    theme = 'dark',
    handle = '',
    baseName = 'social-slides',
  } = {}
) {
  const spec = SLIDE_FORMATS[format] || SLIDE_FORMATS.ig;
  const palette = SLIDE_THEMES[theme] || SLIDE_THEMES.dark;

  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, spec.width, spec.height);
  palette.bgStops.forEach((stop, idx) => {
    grad.addColorStop(idx / Math.max(1, palette.bgStops.length - 1), stop);
  });
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, spec.width, spec.height);

  // Inner card
  const cardX = spec.padX;
  const cardY = spec.padY;
  const cardW = spec.width - spec.padX * 2;
  const cardH = spec.height - spec.padY * 2;
  const radius = 38;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, radius);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.cardBorder;
  ctx.stroke();
  ctx.restore();

  const innerX = cardX + 58;
  const innerW = cardW - 116;
  let y = cardY + 62;

  // Slide counter pill (top-left)
  const pillText = page.total > 1 ? `${page.index} / ${page.total}` : 'NOTE';
  ctx.font = '700 26px system-ui, -apple-system, "Segoe UI", sans-serif';
  const pillW = Math.ceil(ctx.measureText(pillText).width) + 34;
  ctx.fillStyle = palette.pillBg;
  ctx.beginPath();
  ctx.roundRect(innerX, y - 24, pillW, 44, 22);
  ctx.fill();
  ctx.fillStyle = palette.pillText;
  ctx.textBaseline = 'middle';
  ctx.fillText(pillText, innerX + 17, y - 2);

  // Format tag (top-right)
  const tagText = format === 'tt' ? 'TIKTOK' : format === 'sq' ? 'SQUARE' : 'INSTAGRAM';
  ctx.font = '600 22px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillStyle = palette.muted;
  const tagW = ctx.measureText(tagText).width;
  ctx.fillText(tagText, innerX + innerW - tagW, y - 2);

  y += spec.headerReserve;
  ctx.textBaseline = 'top';

  const maxY = cardY + cardH - spec.footerReserve - 24;

  // Clip content inside card body so extreme single blocks never bleed past footer
  ctx.save();
  ctx.beginPath();
  ctx.rect(innerX - 8, y - 10, innerW + 16, Math.max(40, maxY - y + 10));
  ctx.clip();

  for (const block of page.blocks) {
    if (y >= maxY) break;

    if (block.type === 'h1') {
      ctx.font = `800 ${spec.h1Size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillStyle = palette.text;
      const lines = wrapTextCanvas(ctx, block.text, innerW);
      for (const line of lines) {
        ctx.fillText(line, innerX, y);
        y += spec.h1LineHeight;
      }
      y += Math.round(spec.blockGap * 0.9);
    } else if (block.type === 'h2') {
      ctx.font = `700 ${spec.h2Size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillStyle = palette.accent;
      const lines = wrapTextCanvas(ctx, block.text, innerW);
      for (const line of lines) {
        ctx.fillText(line, innerX, y);
        y += spec.h2LineHeight;
      }
      y += Math.round(spec.blockGap * 0.75);
    } else if (block.type === 'bullet') {
      ctx.font = `400 ${spec.bodyFontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillStyle = palette.accent;
      ctx.fillText('•', innerX, y);
      ctx.fillStyle = palette.text;
      const lines = wrapTextCanvas(ctx, block.text, innerW - 38);
      for (const line of lines) {
        ctx.fillText(line, innerX + 38, y);
        y += spec.bodyLineHeight;
      }
      y += Math.round(spec.blockGap * 0.65);
    } else if (block.type === 'quote') {
      ctx.font = `italic 500 ${spec.bodyFontSize}px Georgia, "Times New Roman", serif`;
      const lines = wrapTextCanvas(ctx, block.text, innerW - 44);
      const qHeight = lines.length * spec.bodyLineHeight;
      ctx.fillStyle = palette.quoteBar;
      ctx.beginPath();
      ctx.roundRect(innerX, y + 6, 8, Math.max(24, qHeight - 10), 4);
      ctx.fill();
      ctx.fillStyle = palette.muted;
      for (const line of lines) {
        ctx.fillText(line, innerX + 34, y);
        y += spec.bodyLineHeight;
      }
      y += Math.round(spec.blockGap * 0.8);
    } else if (block.type === 'code') {
      const fontSize = Math.round(spec.bodyFontSize * 0.72);
      const lineH = Math.round(spec.bodyLineHeight * 0.78);
      ctx.font = `500 ${fontSize}px ui-monospace, SFMono-Regular, Consolas, monospace`;
      const lines = wrapTextCanvas(ctx, block.text, innerW - 40);
      const boxH = lines.length * lineH + 20;
      ctx.fillStyle = palette.codeBg;
      ctx.beginPath();
      ctx.roundRect(innerX, y, innerW, boxH, 12);
      ctx.fill();
      ctx.fillStyle = palette.codeText;
      let cy = y + 10;
      for (const line of lines) {
        ctx.fillText(line, innerX + 20, cy);
        cy += lineH;
      }
      y += boxH + Math.round(spec.blockGap * 0.6);
    } else {
      ctx.font = `400 ${spec.bodyFontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillStyle = palette.text;
      const lines = wrapTextCanvas(ctx, block.text, innerW);
      for (const line of lines) {
        ctx.fillText(line, innerX, y);
        y += spec.bodyLineHeight;
      }
      y += spec.blockGap;
    }
  }
  ctx.restore();

  // Footer divider + optional handle + swipe hint
  const footerY = cardY + cardH - 58;
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, footerY - 26);
  ctx.lineTo(innerX + innerW, footerY - 26);
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.font = '600 26px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillStyle = palette.muted;
  const cleanHandle = String(handle || '').trim();
  if (cleanHandle) {
    ctx.fillText(cleanHandle, innerX, footerY);
  }

  if (page.total > 1 && page.index < page.total) {
    const swipe = 'Swipe →';
    const swW = ctx.measureText(swipe).width;
    ctx.fillStyle = palette.accent;
    ctx.fillText(swipe, innerX + innerW - swW, footerY);
  }

  const safeBase = String(baseName || 'social-slides')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'social-slides';

  return {
    index: page.index,
    total: page.total,
    width: spec.width,
    height: spec.height,
    filename: `${safeBase}-slide-${page.index}.png`,
    dataUrl: canvas.toDataURL('image/png'),
  };
}
