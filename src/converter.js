import {
  FACEBOOK_HORIZONTAL_RULE,
  HORIZONTAL_RULE,
  toMonospace,
  toSansBold,
  toSansBoldItalic,
  toSansBoldUpper,
  toSansItalic,
  toSerifBold,
  toSerifBoldItalic,
  toSerifItalic,
  toStrikethrough,
  toUnderline,
} from './unicode-maps.js';

import {
  FENCED_CODE_REGEX,
  INLINE_CODE_REGEX,
  classifyImageSrc,
  extractMedia,
  findOrderedImageMatches,
  formatMediaPlaceholder,
  inferImageExtension,
  isMermaidFenceInfo,
  sanitizeBaseName,
  stripLeadingFrontMatter,
} from './media.js';

import { htmlToMarkdown, isRtfInput, parseRtfToMarkdown } from './rtf-parser.js';

export { extractMedia, sanitizeBaseName, formatMediaPlaceholder, isRtfInput, parseRtfToMarkdown, htmlToMarkdown };

export const DEFAULT_OPTIONS = Object.freeze({
  mode: 'enhanced',
  target: 'skool',
  fontStyle: 'auto',
  bullets: true,
  inlineCode: true,
  links: true,
  strikethrough: true,
  underline: true,
  blockquotes: true,
  h4: true,
  urlSafeUnderscores: true,
  stripFrontMatter: true,
  extractMedia: true,
  protectSocialTags: false,
});

export const STRICT_OPTIONS = Object.freeze({
  mode: 'strict',
  target: 'skool',
  fontStyle: 'auto',
  bullets: false,
  inlineCode: false,
  links: false,
  strikethrough: false,
  underline: false,
  blockquotes: false,
  h4: false,
  urlSafeUnderscores: false,
  stripFrontMatter: false,
  extractMedia: false,
  protectSocialTags: false,
});

/**
 * Resolves conversion options against DEFAULT_OPTIONS (enhanced) or STRICT_OPTIONS (strict).
 * Explicit overrides take precedence over mode defaults.
 *
 * @param {Partial<typeof DEFAULT_OPTIONS>} [options]
 * @returns {typeof DEFAULT_OPTIONS}
 */
export function resolveOptions(options = {}) {
  const safeOptions = options && typeof options === 'object' ? options : {};
  const isStrict = safeOptions.mode === 'strict';
  const base = isStrict ? STRICT_OPTIONS : DEFAULT_OPTIONS;
  const resolved = { ...base };
  for (const key of Object.keys(base)) {
    if (safeOptions[key] !== undefined) {
      resolved[key] = safeOptions[key];
    }
  }
  resolved.mode = isStrict ? 'strict' : 'enhanced';
  resolved.target = safeOptions.target === 'facebook' ? 'facebook' : 'skool';
  resolved.fontStyle =
    safeOptions.fontStyle === 'sans' || safeOptions.fontStyle === 'serif' || safeOptions.fontStyle === 'auto'
      ? safeOptions.fontStyle
      : 'auto';

  if (resolved.target === 'facebook' && !isStrict && safeOptions.protectSocialTags === undefined) {
    resolved.protectSocialTags = true;
  }

  return resolved;
}

/**
 * Normalizes Markdown or RTF input into Markdown text.
 *
 * @param {string} input
 * @param {{ inputFormat?: 'auto' | 'markdown' | 'rtf' }} [options]
 * @returns {string}
 */
export function normalizeInputToMarkdown(input, { inputFormat = 'auto' } = {}) {
  if (input === null || input === undefined || input === '') return '';
  const str = String(input);
  if (inputFormat === 'rtf' || (inputFormat !== 'markdown' && isRtfInput(str))) {
    return parseRtfToMarkdown(str).markdown;
  }
  return str;
}

function getStyleSet(opts) {
  const useSans =
    opts.fontStyle === 'sans' || (opts.fontStyle === 'auto' && opts.target === 'facebook');
  return {
    h1: toSansBoldUpper,
    h2: useSans ? toSansBold : toSerifBold,
    h3: toSansItalic,
    h4: toSansBold,
    bold: useSans ? toSansBold : toSerifBold,
    italic: useSans ? toSansItalic : toSerifItalic,
    boldItalic: useSans ? toSansBoldItalic : toSerifBoldItalic,
    divider: opts.target === 'facebook' ? FACEBOOK_HORIZONTAL_RULE : HORIZONTAL_RULE,
  };
}

const TOKEN_START = '\uE000\uE002';
const TOKEN_END = '\uE003\uE001';
const TOKEN_REGEX = /\uE000\uE002([\uE010-\uE019]+)\uE003\uE001/g;

function encodeTokenIndex(index) {
  return String(index)
    .split('')
    .map((digit) => String.fromCodePoint(0xe010 + Number(digit)))
    .join('');
}

function decodeTokenIndex(encoded) {
  let digits = '';
  for (const ch of encoded) {
    digits += String(ch.codePointAt(0) - 0xe010);
  }
  return Number(digits);
}

function makePlaceholder(tokens, entry) {
  const index = tokens.length;
  tokens.push(entry);
  return `${TOKEN_START}${encodeTokenIndex(index)}${TOKEN_END}`;
}

/**
 * Applies a Unicode style function to text while preserving PUA placeholders untouched.
 */
function styleOutsidePlaceholders(text, styleFn) {
  if (!text) return '';
  let out = '';
  let lastIndex = 0;
  TOKEN_REGEX.lastIndex = 0;
  for (const match of text.matchAll(TOKEN_REGEX)) {
    if (match.index > lastIndex) {
      out += styleFn(text.slice(lastIndex, match.index));
    }
    out += match[0];
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    out += styleFn(text.slice(lastIndex));
  }
  return out;
}

function getUnderscoreItalicRegex(urlSafeUnderscores) {
  if (urlSafeUnderscores) {
    return /(?<![A-Za-z0-9])_(?!\s)((?:[^_\n]|(?<=[A-Za-z0-9])_(?=[A-Za-z0-9]))+?)(?<!\s)_(?![A-Za-z0-9])/g;
  }
  return /_(?!\s)([^_\n]+?)(?<!\s)_/g;
}

function getUnderscoreBoldRegex(urlSafeUnderscores) {
  if (urlSafeUnderscores) {
    return /(?<![A-Za-z0-9_])__(?!\s|_)(.+?)(?<!\s)__(?![A-Za-z0-9_])/g;
  }
  return /(?<!_)__(?!\s|_)(.+?)(?<!\s)__(?!_)/g;
}

function getUnderscoreBoldItalicRegex(urlSafeUnderscores) {
  if (urlSafeUnderscores) {
    return /(?<![A-Za-z0-9])___(?!\s)([^\n]+?)(?<!\s)___(?![A-Za-z0-9])/g;
  }
  return /___(?!\s)([^\n]+?)(?<!\s)___/g;
}

/**
 * Resolves PUA placeholders inside a string, optionally applying a style upgrade
 * (e.g., upgrading nested bold or link labels inside italic or bold spans).
 */
function resolveTokens(text, tokens, opts, styles, { upgradeBoldToBoldItalic = false, linkLabelStyleFn = null } = {}) {
  return text.replace(TOKEN_REGEX, (full, encoded) => {
    const idx = decodeTokenIndex(encoded);
    const entry = tokens[idx];
    if (!entry) return full;
    if (entry.type === 'raw') {
      return entry.value;
    }
    if (entry.type === 'link') {
      const styledLabel = linkLabelStyleFn
        ? styleAndResolve(entry.rawLabel, tokens, opts, styles, linkLabelStyleFn)
        : entry.formattedLabel;
      if (opts.target === 'facebook') {
        if (entry.rawLabel.trim() === entry.url.trim()) {
          return entry.url;
        }
        return `${styledLabel} \u2014 ${entry.url}`;
      }
      return `${styledLabel} (${entry.url})`;
    }
    if (entry.type === 'bold') {
      return renderBoldBody(entry.body, tokens, opts, styles, upgradeBoldToBoldItalic);
    }
    return full;
  });
}

function styleAndResolve(text, tokens, opts, styles, styleFn) {
  const styled = styleOutsidePlaceholders(text, styleFn);
  return resolveTokens(styled, tokens, opts, styles, { linkLabelStyleFn: styleFn });
}

function renderBoldBody(body, tokens, opts, styles, asBoldItalic = false) {
  const outerFn = asBoldItalic ? styles.boldItalic : styles.bold;
  const nestedItalicFn = styles.boldItalic;

  let working = body;
  // Convert nested *italic* or _italic_ inside **bold** directly to bold-italic.
  working = working.replace(/(?<!\*)\*(?!\s|\*)([^*\n]+?)(?<!\s)\*(?!\*)/g, (_, inner) =>
    makePlaceholder(tokens, {
      type: 'raw',
      value: styleAndResolve(inner, tokens, opts, styles, nestedItalicFn),
    })
  );
  working = working.replace(getUnderscoreItalicRegex(opts.urlSafeUnderscores), (_, inner) =>
    makePlaceholder(tokens, {
      type: 'raw',
      value: styleAndResolve(inner, tokens, opts, styles, nestedItalicFn),
    })
  );

  if (opts.strikethrough) {
    working = working.replace(/~~(?!\s)([^\n]+?)(?<!\s)~~/g, (_, inner) => {
      const styledInner = styleAndResolve(inner, tokens, opts, styles, outerFn);
      return makePlaceholder(tokens, { type: 'raw', value: toStrikethrough(styledInner) });
    });
  }

  if (opts.underline) {
    working = working.replace(/<u>([^\n]+?)<\/u>/gi, (_, inner) => {
      const styledInner = styleAndResolve(inner, tokens, opts, styles, outerFn);
      return makePlaceholder(tokens, { type: 'raw', value: toUnderline(styledInner) });
    });
  }

  return styleAndResolve(working, tokens, opts, styles, outerFn);
}

/**
 * Protects inline code, extracted images, Markdown links, and bare URLs with PUA placeholders
 * before heading or inline emphasis formatting runs.
 */
function protectInlineEntities(text, tokens, opts, styles, headingStyleFn = null, mediaState = null) {
  let working = text;

  if (opts.inlineCode) {
    working = working.replace(INLINE_CODE_REGEX, (_, _delim, rawInner) => {
      // CommonMark: strip one leading and one trailing space if both are present and inner is not all spaces.
      const codeText =
        rawInner.length >= 2 && rawInner.startsWith(' ') && rawInner.endsWith(' ') && /[^ ]/.test(rawInner)
          ? rawInner.slice(1, -1)
          : rawInner;
      return makePlaceholder(tokens, { type: 'raw', value: toMonospace(codeText) });
    });
  } else if (opts.extractMedia) {
    // Protect inline code spans even when inlineCode styling is off so example `![alt](src)` isn't extracted.
    working = working.replace(INLINE_CODE_REGEX, (fullMatch) =>
      makePlaceholder(tokens, { type: 'raw', value: fullMatch })
    );
  }

  if (opts.extractMedia && mediaState) {
    const orderedImages = findOrderedImageMatches(working);
    if (orderedImages.length > 0) {
      let rebuilt = '';
      let cursor = 0;
      for (const entry of orderedImages) {
        if (entry.start > cursor) {
          rebuilt += working.slice(cursor, entry.start);
        }
        mediaState.imageIndex += 1;
        const placeholder = formatMediaPlaceholder({
          type: 'image',
          index: mediaState.imageIndex,
          alt: String(entry.alt || '').trim(),
          src: entry.src,
          kind: classifyImageSrc(entry.src),
          filename: `${mediaState.safeBase}-image-${mediaState.imageIndex}${inferImageExtension(entry.src)}`,
        });
        const value =
          entry.kind === 'linked-md'
            ? opts.links
              ? opts.target === 'facebook'
                ? `${placeholder} \u2014 ${entry.linkUrl}`
                : `${placeholder} (${entry.linkUrl})`
              : `[${placeholder}](${entry.linkUrl})`
            : placeholder;
        rebuilt += makePlaceholder(tokens, { type: 'raw', value });
        cursor = entry.end;
      }
      if (cursor < working.length) {
        rebuilt += working.slice(cursor);
      }
      working = rebuilt;
    }
  }

  if (opts.links) {
    working = working.replace(
      /(?<!!)\[([^\]\n]+)\]\(((?:[^\s()\n]+|\([^\s()\n]*\))+)\)/g,
      (_, rawLabel, url) => {
        const formattedLabel = headingStyleFn
          ? styleAndResolve(rawLabel, tokens, opts, styles, headingStyleFn)
          : formatInlineWithTokens(rawLabel, tokens, opts, styles, { skipInlineCodeAndLinks: true }, mediaState);
        return makePlaceholder(tokens, {
          type: 'link',
          rawLabel,
          formattedLabel,
          url,
        });
      }
    );
  }

  if (opts.urlSafeUnderscores || opts.protectSocialTags) {
    working = working.replace(/https?:\/\/[^\s<>)\]]+/g, (url) =>
      makePlaceholder(tokens, { type: 'raw', value: url })
    );
  }

  if (opts.protectSocialTags) {
    // Keep #hashtags and @mentions plain ASCII so Facebook keeps them clickable & searchable.
    working = working.replace(/(^|(?<=[\s(]))#[A-Za-z][A-Za-z0-9_]{0,63}/g, (tag) =>
      makePlaceholder(tokens, { type: 'raw', value: tag })
    );
    working = working.replace(/(^|(?<=[\s(]))@[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*/g, (mention) =>
      makePlaceholder(tokens, { type: 'raw', value: mention })
    );
  }

  return working;
}

/**
 * Formats a heading's text with the given heading style function, keeping link URLs,
 * bare URLs, inline code, social tags, and extracted images safe in Enhanced mode.
 */
function formatHeading(text, styleFn, opts, styles, mediaState = null) {
  const tokens = [];
  const working = protectInlineEntities(text, tokens, opts, styles, styleFn, mediaState);
  const styled = styleOutsidePlaceholders(working, styleFn);
  return resolveTokens(styled, tokens, opts, styles);
}

/**
 * Formats inline Markdown syntax using an existing placeholder token table.
 */
function formatInlineWithTokens(
  text,
  tokens,
  opts,
  styles,
  { skipInlineCodeAndLinks = false } = {},
  mediaState = null
) {
  if (!text) return '';
  let working = text;

  if (!skipInlineCodeAndLinks) {
    working = protectInlineEntities(working, tokens, opts, styles, null, mediaState);
  } else {
    if (opts.urlSafeUnderscores || opts.protectSocialTags) {
      working = working.replace(/https?:\/\/[^\s<>)\]]+/g, (url) =>
        makePlaceholder(tokens, { type: 'raw', value: url })
      );
    }
    if (opts.protectSocialTags) {
      working = working.replace(/(^|(?<=[\s(]))#[A-Za-z][A-Za-z0-9_]{0,63}/g, (tag) =>
        makePlaceholder(tokens, { type: 'raw', value: tag })
      );
      working = working.replace(/(^|(?<=[\s(]))@[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*/g, (mention) =>
        makePlaceholder(tokens, { type: 'raw', value: mention })
      );
    }
  }

  // 1. Bold + Italic (***text*** / ___text___)
  working = working.replace(/\*\*\*(?!\s)(.+?)(?<!\s)\*\*\*/g, (_, inner) =>
    makePlaceholder(tokens, {
      type: 'raw',
      value: styleAndResolve(inner, tokens, opts, styles, styles.boldItalic),
    })
  );
  working = working.replace(getUnderscoreBoldItalicRegex(opts.urlSafeUnderscores), (_, inner) =>
    makePlaceholder(tokens, {
      type: 'raw',
      value: styleAndResolve(inner, tokens, opts, styles, styles.boldItalic),
    })
  );

  // 2. Bold (**text** / __text__)
  working = working.replace(/(?<!\*)\*\*(?!\s|\*)(.+?)(?<!\s)\*\*(?!\*)/g, (_, inner) =>
    makePlaceholder(tokens, { type: 'bold', body: inner })
  );
  working = working.replace(getUnderscoreBoldRegex(opts.urlSafeUnderscores), (_, inner) =>
    makePlaceholder(tokens, { type: 'bold', body: inner })
  );

  // 3. Italic (*text* / _text_)
  const italicRegexes = [
    /(?<!\*)\*(?!\s|\*)([^*\n]+?)(?<!\s)\*(?!\*)/g,
    getUnderscoreItalicRegex(opts.urlSafeUnderscores),
  ];
  for (const regex of italicRegexes) {
    working = working.replace(regex, (_, inner) => {
      const styled = styleOutsidePlaceholders(inner, styles.italic);
      const resolved = resolveTokens(styled, tokens, opts, styles, {
        upgradeBoldToBoldItalic: true,
        linkLabelStyleFn: styles.italic,
      });
      return makePlaceholder(tokens, { type: 'raw', value: resolved });
    });
  }

  // 4. Strikethrough (~~text~~)
  if (opts.strikethrough) {
    working = working.replace(/~~(?!\s)([^\n]+?)(?<!\s)~~/g, (_, inner) => {
      const resolved = resolveTokens(inner, tokens, opts, styles);
      return makePlaceholder(tokens, { type: 'raw', value: toStrikethrough(resolved) });
    });
  }

  // 5. Underline (<u>text</u> from HTML/RTF)
  if (opts.underline) {
    working = working.replace(/<u>([^\n]+?)<\/u>/gi, (_, inner) => {
      const resolved = resolveTokens(inner, tokens, opts, styles);
      return makePlaceholder(tokens, { type: 'raw', value: toUnderline(resolved) });
    });
  }

  return resolveTokens(working, tokens, opts, styles);
}

/**
 * Formats inline Markdown syntax (code, images, links, URLs, tags, bold-italic, bold, italic, strikethrough, underline).
 */
function formatInline(text, opts, styles, mediaState = null) {
  return formatInlineWithTokens(text, [], opts, styles, {}, mediaState);
}

/**
 * Converts a single non-code line (including blockquote prefixes, dividers, headings, bullets, and inline syntax).
 */
function convertLine(line, opts, styles, mediaState = null) {
  // Blockquotes (`> text`, `>> text`)
  if (opts.blockquotes) {
    const bqMatch = line.match(/^((?:[ \t]*>)+)(.*)$/);
    if (bqMatch) {
      const depth = (bqMatch[1].match(/>/g) || []).length;
      const prefix = Array(depth).fill('\u2502').join(' ');
      const remainder = bqMatch[2].replace(/^[ \t]/, '');
      if (!remainder) return prefix;
      return `${prefix} ${convertLine(remainder, opts, styles, mediaState)}`;
    }
  }

  // Horizontal divider (`---`) checked before bullets
  if (/^[ \t]*-{3,}[ \t]*$/.test(line)) {
    return styles.divider;
  }

  // Headings (H4 -> H3 -> H2 -> H1)
  if (opts.h4) {
    const h4Match = line.match(/^####[ \t]+(.+)$/);
    if (h4Match) {
      return formatHeading(h4Match[1], styles.h4, opts, styles, mediaState);
    }
  }

  const h3Match = line.match(/^###[ \t]+(.+)$/);
  if (h3Match) {
    return formatHeading(h3Match[1], styles.h3, opts, styles, mediaState);
  }

  const h2Match = line.match(/^##[ \t]+(.+)$/);
  if (h2Match) {
    return formatHeading(h2Match[1], styles.h2, opts, styles, mediaState);
  }

  const h1Match = line.match(/^#[ \t]+(.+)$/);
  if (h1Match) {
    return formatHeading(h1Match[1], styles.h1, opts, styles, mediaState);
  }

  // Bullet lists (`- `, `* `, `+ `)
  if (opts.bullets) {
    const bulletMatch = line.match(/^([ \t]*)[-*+][ \t]+(.*)$/);
    if (bulletMatch) {
      const normalizedIndent = bulletMatch[1].replace(/\t/g, '  ');
      const bulletChar = normalizedIndent.length >= 2 ? '\u25E6' : '\u2022';
      return `${normalizedIndent}${bulletChar} ${formatInline(bulletMatch[2], opts, styles, mediaState)}`;
    }
  }

  return formatInline(line, opts, styles, mediaState);
}

/**
 * Converts Markdown or RTF input into Skool- or Facebook-compatible Unicode text.
 *
 * @param {string} markdown
 * @param {Partial<typeof DEFAULT_OPTIONS> & { mediaBaseName?: string, inputFormat?: 'auto' | 'markdown' | 'rtf' }} [options]
 * @returns {string}
 */
export function convertMarkdownToSkool(markdown, options = {}) {
  if (markdown === null || markdown === undefined || markdown === '') {
    return '';
  }

  const opts = resolveOptions(options);
  const styles = getStyleSet(opts);
  const mediaState = {
    safeBase: sanitizeBaseName(options?.mediaBaseName || 'skool-post'),
    mermaidIndex: 0,
    imageIndex: 0,
  };
  let text = normalizeInputToMarkdown(markdown, { inputFormat: options?.inputFormat || 'auto' }).replace(
    /\r\n?/g,
    '\n'
  );

  if (opts.stripFrontMatter) {
    text = stripLeadingFrontMatter(text);
  }

  // Protect fenced code blocks (```) before line-by-line Markdown parsing.
  const fencedTokens = [];
  text = text.replace(new RegExp(FENCED_CODE_REGEX.source, 'gm'), (fullMatch, info, body) => {
    if (opts.extractMedia && isMermaidFenceInfo(info)) {
      mediaState.mermaidIndex += 1;
      const placeholder = formatMediaPlaceholder({
        type: 'mermaid',
        index: mediaState.mermaidIndex,
        filename: `${mediaState.safeBase}-mermaid-${mediaState.mermaidIndex}.png`,
      });
      return makePlaceholder(fencedTokens, { type: 'raw', value: placeholder });
    }
    const cleanBody = body.endsWith('\n') ? body.slice(0, -1) : body;
    const replacement = opts.inlineCode ? toMonospace(cleanBody) : fullMatch;
    return makePlaceholder(fencedTokens, { type: 'raw', value: replacement });
  });

  const lines = text.split('\n');
  const convertedLines = lines.map((line) => {
    if (line.startsWith(TOKEN_START) && line.endsWith(TOKEN_END)) {
      const idx = decodeTokenIndex(line.slice(TOKEN_START.length, -TOKEN_END.length));
      if (fencedTokens[idx]) {
        return fencedTokens[idx].value;
      }
    }
    return convertLine(line, opts, styles, mediaState);
  });

  return convertedLines.join('\n');
}

export const convertSocialPost = convertMarkdownToSkool;

/**
 * Estimates whether text will fold behind Facebook's "See more" link on feed cards.
 *
 * @param {string} text
 * @returns {{ folds: boolean, chars: number, lines: number, label: string }}
 */
export function getFacebookFoldInfo(text) {
  const { chars, lines } = getStats(text);
  if (lines > 4 || chars > 240) {
    return { folds: true, chars, lines, label: 'Folds behind "See more" (~line 4)' };
  }
  if (chars > 140) {
    return { folds: true, chars, lines, label: 'May fold on narrow mobile (~140+ chars)' };
  }
  return { folds: false, chars, lines, label: 'Fits above "See more"' };
}

/**
 * Computes character, line, and word statistics for a string.
 * Uses `Array.from(text).length` so astral Mathematical Alphanumeric symbols and emojis count as 1 char.
 *
 * @param {string} text
 * @returns {{ chars: number, lines: number, words: number }}
 */
export function getStats(text) {
  if (text === null || text === undefined || text === '') {
    return { chars: 0, lines: 0, words: 0 };
  }
  const str = String(text);
  const chars = Array.from(str).length;
  const lines = str.split(/\r?\n/).length;
  const trimmed = str.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  return { chars, lines, words };
}
