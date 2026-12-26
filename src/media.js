import {
  htmlToMarkdown,
  isHtmlInput,
  isMermaidInput,
  isRtfInput,
  parseRtfToMarkdown,
} from './rtf-parser.js';

const ALLOWED_IMAGE_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.avif',
]);

const DATA_MIME_TO_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'image/avif': '.avif',
};

export const FENCED_CODE_REGEX = /^[ \t]{0,3}```([^\n]*)\n([\s\S]*?)^[ \t]{0,3}```[ \t]*$/gm;
export const INLINE_CODE_REGEX = /(?<!`)(`+)(?!`)([^\n]+?)(?<!`)\1(?!`)/g;
export const LINKED_IMAGE_REGEX = /\[!\[([^\]\n]*)\]\(((?:<[^>\n]+>|[^\s()\n]+|\([^\s()\n]*\))+(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?)\)\]\(((?:[^\s()\n]+|\([^\s()\n]*\))+)\)/g;
export const OBSIDIAN_IMAGE_REGEX = /!\[\[([^\]|\n]+)(?:\|([^\]\n]*))?\]\]/g;
export const MARKDOWN_IMAGE_REGEX = /!\[([^\]\n]*)\]\(((?:<[^>\n]+>|[^\s()\n]+|\([^\s()\n]*\))+(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?)\)/g;
export const HTML_IMG_REGEX = /<img\b[^>]*>/gi;

/**
 * Strips leading YAML front matter (`---\n...\n---`) if present.
 */
export function stripLeadingFrontMatter(text) {
  return text.replace(/^---[ \t]*\n(?:(?!\n)[\s\S]*?\n)?---[ \t]*(?:\n+|$)/, '');
}

/**
 * Normalizes a document or file name into a filesystem-safe base name.
 *
 * @param {string} [name]
 * @returns {string}
 */
export function sanitizeBaseName(name) {
  if (!name || typeof name !== 'string') return 'skool-post';
  const stripped = name.trim().replace(/\.(md|markdown|rtf|docx|html|htm|mmd|mermaid|txt)$/i, '');
  const safe = stripped
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return safe || 'skool-post';
}

/**
 * Checks if a fenced code block info string specifies Mermaid.
 *
 * @param {string} [info]
 * @returns {boolean}
 */
export function isMermaidFenceInfo(info = '') {
  const lang = String(info).trim().split(/\s+/)[0]?.toLowerCase() || '';
  return lang === 'mermaid';
}

/**
 * Parses the inside of `![alt](...)` into a clean source string (handling `<url with spaces>` and optional `"title"`).
 *
 * @param {string} rawTarget
 * @returns {string}
 */
export function parseImageTarget(rawTarget) {
  const trimmed = String(rawTarget || '').trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('<')) {
    const closeIdx = trimmed.indexOf('>');
    if (closeIdx > 1) {
      return trimmed.slice(1, closeIdx).trim();
    }
  }

  // Strip optional trailing title: `"title"` or `'title'`
  const withoutTitle = trimmed.replace(/[ \t]+(?:"[^"\n]*"|'[^'\n]*')[ \t]*$/, '');
  return withoutTitle.trim();
}

/**
 * Extracts `src` and `alt` attributes from an HTML `<img>` tag, or returns null if `src` is missing.
 *
 * @param {string} tagHtml
 * @returns {{ src: string, alt: string } | null}
 */
export function parseHtmlImgTag(tagHtml) {
  const srcMatch = tagHtml.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
  if (!srcMatch) return null;
  const src = (srcMatch[1] ?? srcMatch[2] ?? srcMatch[3] ?? '').trim();
  if (!src) return null;

  const altMatch = tagHtml.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
  const alt = (altMatch?.[1] ?? altMatch?.[2] ?? altMatch?.[3] ?? '').trim();
  return { src, alt };
}

/**
 * Classifies an image source as `data`, `remote`, or `local`.
 *
 * @param {string} src
 * @returns {'data' | 'remote' | 'local'}
 */
export function classifyImageSrc(src) {
  const trimmed = String(src || '').trim();
  if (/^data:/i.test(trimmed)) return 'data';
  if (/^https?:\/\//i.test(trimmed)) return 'remote';
  return 'local';
}

/**
 * Infers an image file extension (`.png`, `.jpg`, `.svg`, etc.) from a source URL, path, or data URI.
 *
 * @param {string} src
 * @returns {string}
 */
export function inferImageExtension(src) {
  const trimmed = String(src || '').trim();
  if (/^data:/i.test(trimmed)) {
    const mimeMatch = trimmed.match(/^data:([^;,]+)/i);
    const mime = mimeMatch?.[1]?.toLowerCase() || '';
    return DATA_MIME_TO_EXT[mime] || '.png';
  }

  const cleanPath = trimmed.split(/[?#]/)[0];
  const extMatch = cleanPath.match(/(\.[a-zA-Z0-9]+)$/);
  if (extMatch) {
    const ext = extMatch[1].toLowerCase();
    if (ALLOWED_IMAGE_EXTS.has(ext)) {
      return ext;
    }
  }
  return '.png';
}

/**
 * Creates a standardized Skool text placeholder for an extracted Mermaid diagram or image.
 *
 * @param {{ type: 'mermaid' | 'image', index: number, filename: string, alt?: string }} item
 * @returns {string}
 */
export function formatMediaPlaceholder(item) {
  if (item.type === 'mermaid') {
    return `[📷 Attach Diagram ${item.index}: ${item.filename}]`;
  }
  const altSuffix = item.alt ? ` (${item.alt})` : '';
  return `[📷 Attach Image ${item.index}${altSuffix}: ${item.filename}]`;
}

function buildMermaidItem(index, code, safeBase, order) {
  return {
    id: `mermaid-${index}`,
    type: 'mermaid',
    index,
    order,
    label: `Mermaid Diagram ${index}`,
    code,
    filename: `${safeBase}-mermaid-${index}.png`,
  };
}

function buildImageItem(index, alt, src, safeBase, order) {
  const kind = classifyImageSrc(src);
  const ext = inferImageExtension(src);
  return {
    id: `image-${index}`,
    type: 'image',
    index,
    order,
    alt: String(alt || '').trim(),
    src,
    kind,
    filename: `${safeBase}-image-${index}${ext}`,
  };
}

/**
 * Finds all linked Markdown images, Obsidian `![[...]]` embeds, standalone Markdown images, and HTML `<img>` tags
 * in left-to-right document order, resolving overlapping matches without duplicates.
 *
 * @param {string} text
 * @returns {Array<{ kind: 'linked-md' | 'obsidian' | 'md' | 'html', start: number, end: number, alt: string, src: string, linkUrl?: string }>}
 */
export function findOrderedImageMatches(text) {
  const patterns = [
    { kind: 'linked-md', regex: new RegExp(LINKED_IMAGE_REGEX.source, 'g') },
    { kind: 'obsidian', regex: new RegExp(OBSIDIAN_IMAGE_REGEX.source, 'g') },
    { kind: 'md', regex: new RegExp(MARKDOWN_IMAGE_REGEX.source, 'g') },
    { kind: 'html', regex: new RegExp(HTML_IMG_REGEX.source, 'gi') },
  ];

  const candidates = [];
  for (const { kind, regex } of patterns) {
    for (const m of text.matchAll(regex)) {
      candidates.push({
        kind,
        start: m.index,
        end: m.index + m[0].length,
        match: m,
      });
    }
  }

  candidates.sort((a, b) => a.start - b.start || b.end - a.end);

  const ordered = [];
  let cursor = 0;
  for (const entry of candidates) {
    if (entry.start < cursor) continue;
    cursor = entry.end;

    if (entry.kind === 'linked-md') {
      const src = parseImageTarget(entry.match[2]);
      if (!src) continue;
      ordered.push({
        kind: 'linked-md',
        start: entry.start,
        end: entry.end,
        alt: entry.match[1],
        src,
        linkUrl: entry.match[3],
      });
    } else if (entry.kind === 'obsidian') {
      const src = entry.match[1].trim();
      if (!src) continue;
      const alt = (entry.match[2] ?? entry.match[1]).trim();
      ordered.push({
        kind: 'obsidian',
        start: entry.start,
        end: entry.end,
        alt,
        src,
      });
    } else if (entry.kind === 'md') {
      const src = parseImageTarget(entry.match[2]);
      if (!src) continue;
      ordered.push({
        kind: 'md',
        start: entry.start,
        end: entry.end,
        alt: entry.match[1],
        src,
      });
    } else {
      const parsed = parseHtmlImgTag(entry.match[0]);
      if (!parsed) continue;
      ordered.push({
        kind: 'html',
        start: entry.start,
        end: entry.end,
        alt: parsed.alt,
        src: parsed.src,
      });
    }
  }

  return ordered;
}

/**
 * Scans a non-fenced text segment for inline images in exact left-to-right order,
 * ignoring anything inside inline backtick code spans.
 */
function scanSegmentForImages(segment, baseOffset, rawItems, safeBase) {
  // Blank out inline code spans with spaces of equal length so offsets stay exact.
  const masked = segment.replace(INLINE_CODE_REGEX, (m) => ' '.repeat(m.length));

  for (const entry of findOrderedImageMatches(masked)) {
    rawItems.push({
      offset: baseOffset + entry.start,
      type: 'image',
      alt: entry.alt,
      src: entry.src,
      safeBase,
    });
  }
}

/**
 * Extracts all Mermaid fenced blocks and Markdown/HTML images from a Markdown document
 * in document appearance order while ignoring non-mermaid code fences and inline code spans.
 *
 * @param {string} markdown
 * @param {{ baseName?: string, stripFrontMatter?: boolean }} [options]
 * @returns {{
 *   items: Array<ReturnType<typeof buildMermaidItem> | ReturnType<typeof buildImageItem>>,
 *   mermaidBlocks: Array<ReturnType<typeof buildMermaidItem>>,
 *   images: Array<ReturnType<typeof buildImageItem>>
 * }}
 */
export function extractMedia(markdown, { baseName = 'skool-post', stripFrontMatter = true } = {}) {
  if (markdown === null || markdown === undefined || markdown === '') {
    return { items: [], mermaidBlocks: [], images: [] };
  }

  const safeBase = sanitizeBaseName(baseName);
  const rawInput = String(markdown);
  let normalizedInput;
  if (isRtfInput(rawInput)) {
    normalizedInput = parseRtfToMarkdown(rawInput).markdown;
  } else if (isHtmlInput(rawInput)) {
    normalizedInput = htmlToMarkdown(rawInput);
  } else if (isMermaidInput(rawInput)) {
    normalizedInput = `\`\`\`mermaid\n${rawInput.trim()}\n\`\`\``;
  } else {
    normalizedInput = rawInput;
  }
  let text = normalizedInput.replace(/\r\n?/g, '\n');
  if (stripFrontMatter) {
    text = stripLeadingFrontMatter(text);
  }

  const rawItems = [];
  let cursor = 0;
  const fenceRegex = new RegExp(FENCED_CODE_REGEX.source, 'gm');

  for (const match of text.matchAll(fenceRegex)) {
    const start = match.index;
    if (start > cursor) {
      scanSegmentForImages(text.slice(cursor, start), cursor, rawItems, safeBase);
    }

    const info = match[1] || '';
    const body = match[2] || '';
    if (isMermaidFenceInfo(info)) {
      const cleanBody = body.endsWith('\n') ? body.slice(0, -1) : body;
      rawItems.push({
        offset: start,
        type: 'mermaid',
        code: cleanBody,
        safeBase,
      });
    }

    cursor = start + match[0].length;
  }

  if (cursor < text.length) {
    scanSegmentForImages(text.slice(cursor), cursor, rawItems, safeBase);
  }

  rawItems.sort((a, b) => a.offset - b.offset);

  const items = [];
  const mermaidBlocks = [];
  const images = [];
  let mermaidCount = 0;
  let imageCount = 0;

  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i];
    const order = i + 1;
    if (raw.type === 'mermaid') {
      mermaidCount += 1;
      const item = buildMermaidItem(mermaidCount, raw.code, safeBase, order);
      items.push(item);
      mermaidBlocks.push(item);
    } else {
      imageCount += 1;
      const item = buildImageItem(imageCount, raw.alt, raw.src, safeBase, order);
      items.push(item);
      images.push(item);
    }
  }

  return { items, mermaidBlocks, images };
}
