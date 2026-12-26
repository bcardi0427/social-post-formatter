/**
 * Pure ES-module RTF and HTML-to-Markdown parser (zero dependencies, browser + Node).
 */

const CP1252_HIGH = {
  0x80: '\u20ac', // €
  0x82: '\u201a', // ‚
  0x83: '\u0192', // ƒ
  0x84: '\u201e', // „
  0x85: '\u2026', // …
  0x86: '\u2020', // †
  0x87: '\u2021', // ‡
  0x88: '\u02c6', // ˆ
  0x89: '\u2030', // ‰
  0x8a: '\u0160', // Š
  0x8b: '\u2039', // ‹
  0x8c: '\u0152', // Œ
  0x8e: '\u017d', // Ž
  0x91: '\u2018', // ‘
  0x92: '\u2019', // ’
  0x93: '\u201c', // “
  0x94: '\u201d', // ”
  0x95: '\u2022', // •
  0x96: '\u2013', // –
  0x97: '\u2014', // —
  0x98: '\u02dc', // ˜
  0x99: '\u2122', // ™
  0x9a: '\u0161', // š
  0x9b: '\u203a', // ›
  0x9c: '\u0153', // œ
  0x9e: '\u017e', // ž
  0x9f: '\u0178', // Ÿ
};

const SKIP_DESTINATIONS = new Set([
  'colortbl',
  'stylesheet',
  'info',
  'header',
  'headerl',
  'headerr',
  'headerf',
  'footer',
  'footerl',
  'footerr',
  'footerf',
  'listtable',
  'listoverridetable',
  'revtbl',
  'rsidtbl',
  'generator',
  'nonshppict',
  'object',
  'objdata',
  'themedata',
  'colorschememapping',
  'latentstyles',
  'datastore',
  'xmlnstbl',
  'defchp',
  'defpap',
  'pgptbl',
  'filetbl',
  'operator',
  'author',
  'title',
  'subject',
  'keywords',
  'comment',
  'creatim',
  'revtim',
  'printim',
  'buptim',
]);

const MONO_FONT_PATTERN =
  /\b(courier|consolas|menlo|monaco|jetbrains|fira\s*code|cascadia|source\s*code|dejavu\s*sans\s*mono|liberation\s*mono|lucida\s*console|monospace|inconsolata|ibm\s*plex\s*mono|roboto\s*mono|ubuntu\s*mono|hack)\b/i;

function decodeCp1252Byte(byte) {
  if (byte >= 0x80 && byte <= 0x9f) {
    return CP1252_HIGH[byte] ?? String.fromCharCode(byte);
  }
  return String.fromCharCode(byte);
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined' && typeof btoa !== 'function') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function hexToBase64(hexString) {
  const clean = hexString.replace(/[^0-9a-fA-F]/g, '');
  const len = Math.floor(clean.length / 2);
  if (len === 0) return '';
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytesToBase64(bytes);
}

/**
 * Returns true if the input string looks like an RTF document.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isRtfInput(text) {
  return typeof text === 'string' && /^\s*\{\\rtf(?:\d|\b)/i.test(text);
}

/**
 * Returns true if the input string looks like a full HTML document (`<!DOCTYPE html>`, `<html>`, or `<body>`).
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isHtmlInput(text) {
  return typeof text === 'string' && /^\s*(?:<!doctype\s+html\b|<html\b|<body\b)/i.test(text);
}

/**
 * Returns true if the input string looks like a standalone Mermaid diagram source file (`.mmd` / `.mermaid`).
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isMermaidInput(text) {
  if (typeof text !== 'string') return false;
  let rest = text.replace(/^\uFEFF/, '');
  while (true) {
    const next = rest
      .replace(/^[ \t]*\r?\n/, '')
      .replace(/^[ \t]*%%\{[\s\S]*?\}%%[ \t]*(?:\r?\n|$)/, '')
      .replace(/^[ \t]*%%[^\n]*(?:\n|$)/, '');
    if (next === rest) break;
    rest = next;
  }
  rest = rest.trimStart();
  return /^(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|gantt|pie|mindmap|timeline|xychart-beta|gitGraph|journey|quadrantChart|C4Context)\b/.test(
    rest
  );
}

function makeDefaultState() {
  return {
    bold: false,
    italic: false,
    strike: false,
    underline: false,
    fontIndex: -1,
    fontSizeHalfPts: 24,
    headingLevel: 0,
    ucSkip: 1,
    dest: 'normal',
    isFontEntry: false,
  };
}

function cloneState(s) {
  return { ...s };
}

function styleKey(span) {
  return `${span.mono ? 1 : 0}${span.bold ? 1 : 0}${span.italic ? 1 : 0}${span.strike ? 1 : 0}${span.underline ? 1 : 0}`;
}

function wrapStyledSpan(span) {
  const text = span.text;
  if (!text) return '';

  // Keep leading/trailing whitespace outside emphasis markers so Markdown renders cleanly.
  const leadMatch = text.match(/^[ \t]+/);
  const trailMatch = text.match(/[ \t]+$/);
  const lead = leadMatch ? leadMatch[0] : '';
  const trail = trailMatch && trailMatch[0].length < text.length ? trailMatch[0] : '';
  let core = text.slice(lead.length, text.length - trail.length);
  if (!core) return text;

  if (span.mono) {
    core = core.includes('`') ? `\`\`${core}\`\`` : `\`${core}\``;
  } else {
    if (span.bold && span.italic) {
      core = `***${core}***`;
    } else if (span.bold) {
      core = `**${core}**`;
    } else if (span.italic) {
      core = `*${core}*`;
    }
    if (span.strike) {
      core = `~~${core}~~`;
    }
    if (span.underline) {
      core = `<u>${core}</u>`;
    }
  }

  return `${lead}${core}${trail}`;
}

function coalesceSpans(spans) {
  const merged = [];
  for (const span of spans) {
    if (!span.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && !prev.raw && !span.raw && styleKey(prev) === styleKey(span)) {
      prev.text += span.text;
    } else {
      merged.push({ ...span });
    }
  }
  return merged;
}

function formatParagraph(para) {
  if (para.rawLine !== undefined) {
    return para.rawLine;
  }

  const merged = coalesceSpans(para.spans);
  const plainText = merged.map((s) => s.text).join('');
  if (!plainText.trim()) {
    return '';
  }

  // Handle list marker text collected from \pntext / \listtext.
  let listPrefix = '';
  const markerRaw = (para.listMarker || '').trim();
  if (markerRaw) {
    if (/^[•·o◦▪\-–*]$/.test(markerRaw) || markerRaw === '\u2022') {
      listPrefix = '- ';
    } else if (/^\d+[.)]$/.test(markerRaw)) {
      listPrefix = `${markerRaw} `;
    }
  }

  // Handle paragraphs that begin with a literal bullet glyph (e.g., \bullet).
  if (!listPrefix && merged.length > 0 && !merged[0].raw) {
    const bulletMatch = merged[0].text.match(/^[ \t]*[\u2022\u00b7][ \t]*/);
    if (bulletMatch) {
      listPrefix = '- ';
      merged[0].text = merged[0].text.slice(bulletMatch[0].length);
    }
  }

  const hasNewline = plainText.includes('\n');

  // Determine heading level only for non-list, single-line paragraphs.
  let headingLevel = 0;
  if (!listPrefix && !hasNewline) {
    if (para.headingLevel >= 1 && para.headingLevel <= 4) {
      headingLevel = para.headingLevel;
    } else if (para.maxFontSize >= 36) {
      headingLevel = 1;
    } else if (para.maxFontSize >= 30) {
      headingLevel = 2;
    } else if (para.maxFontSize >= 26 && para.allTextBold) {
      headingLevel = 3;
    }
  }

  // Strip redundant bold wrappers inside headings (headings are already styled by converter).
  const renderedParts = merged.map((span) => {
    if (span.raw) return span.text;
    if (headingLevel > 0) {
      const stripped = { ...span, bold: false };
      if (headingLevel === 3) stripped.italic = false;
      return wrapStyledSpan(stripped);
    }
    return wrapStyledSpan(span);
  });

  const body = renderedParts.join('').replace(/[ \t]+$/gm, '').trim();
  if (!body) return '';

  if (headingLevel > 0) {
    return `${'#'.repeat(headingLevel)} ${body}`;
  }
  return `${listPrefix}${body}`;
}

function parseHyperlinkUrl(fldinstText) {
  const match = fldinstText.match(/HYPERLINK\s+(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
  if (!match) return '';
  return (match[1] || match[2] || match[3] || '').trim();
}

/**
 * Parses an RTF document string into clean Markdown (plus base64 data-URI images for embedded \pict blips).
 *
 * @param {string} rtfText
 * @returns {{ markdown: string }}
 */
export function parseRtfToMarkdown(rtfText) {
  if (!rtfText || typeof rtfText !== 'string') {
    return { markdown: '' };
  }

  const len = rtfText.length;
  const stack = [];
  let state = makeDefaultState();

  const fontTable = new Map();
  let currentFontEntry = null;
  let defaultFontIndex = 0;

  let paragraphs = [];
  let currentPara = createParagraph();

  let imageCount = 0;
  let pictState = null;

  // Field tracking for HYPERLINK {\field{\*\fldinst{...}}{\fldrslt{...}}}
  const fieldStack = [];

  // UTF-16 surrogate pair accumulator for \uN sequences
  let pendingHighSurrogate = null;
  let skipFallbackChars = 0;

  function createParagraph() {
    return {
      spans: [],
      headingLevel: 0,
      listMarker: '',
      maxFontSize: 0,
      hasNonSpaceText: false,
      allTextBold: true,
    };
  }

  function flushParagraph() {
    paragraphs.push(currentPara);
    currentPara = createParagraph();
  }

  function isMonoFont(index) {
    const target = index >= 0 ? index : defaultFontIndex;
    const info = fontTable.get(target);
    return Boolean(info && info.isMono);
  }

  function appendCharText(str) {
    if (!str) return;

    if (state.dest === 'fonttbl') {
      if (currentFontEntry) {
        currentFontEntry.name += str;
      }
      return;
    }

    if (state.dest === 'pict') {
      if (pictState && pictState.mime) {
        pictState.hex += str;
      }
      return;
    }

    if (state.dest === 'fldinst') {
      const top = fieldStack[fieldStack.length - 1];
      if (top) top.inst += str;
      return;
    }

    if (state.dest === 'pntext' || state.dest === 'listtext') {
      currentPara.listMarker += str;
      return;
    }

    if (state.dest === 'skip') {
      return;
    }

    if (state.dest === 'fldrslt') {
      const top = fieldStack[fieldStack.length - 1];
      if (top) {
        top.resultSpans.push({
          text: str,
          bold: state.bold,
          italic: state.italic,
          strike: state.strike,
          underline: state.underline,
          mono: isMonoFont(state.fontIndex),
        });
      }
      return;
    }

    // Normal visible text
    if (str.trim().length > 0) {
      currentPara.hasNonSpaceText = true;
      if (state.fontSizeHalfPts > currentPara.maxFontSize) {
        currentPara.maxFontSize = state.fontSizeHalfPts;
      }
      if (!state.bold) {
        currentPara.allTextBold = false;
      }
    }

    currentPara.spans.push({
      text: str,
      bold: state.bold,
      italic: state.italic,
      strike: state.strike,
      underline: state.underline,
      mono: isMonoFont(state.fontIndex),
    });
  }

  function flushPendingSurrogate() {
    if (pendingHighSurrogate !== null) {
      appendCharText('\uFFFD');
      pendingHighSurrogate = null;
    }
  }

  function emitUnicodeCodeUnit(codeUnit) {
    if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
      flushPendingSurrogate();
      pendingHighSurrogate = codeUnit;
      return;
    }
    if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
      if (pendingHighSurrogate !== null) {
        const cp =
          0x10000 + ((pendingHighSurrogate - 0xd800) << 10) + (codeUnit - 0xdc00);
        pendingHighSurrogate = null;
        appendCharText(String.fromCodePoint(cp));
        return;
      }
      appendCharText('\uFFFD');
      return;
    }
    flushPendingSurrogate();
    appendCharText(String.fromCodePoint(codeUnit));
  }

  function finalizeFontEntry() {
    if (currentFontEntry && currentFontEntry.id >= 0) {
      const cleanName = currentFontEntry.name.replace(/;+\s*$/, '').trim();
      const isMono = currentFontEntry.isMono || MONO_FONT_PATTERN.test(cleanName);
      fontTable.set(currentFontEntry.id, { name: cleanName, isMono });
    }
    currentFontEntry = null;
  }

  let i = 0;
  let pendingIgnorable = false;

  while (i < len) {
    const ch = rtfText[i];

    if (ch === '{') {
      flushPendingSurrogate();
      stack.push(cloneState(state));
      state = cloneState(state);
      pendingIgnorable = false;
      i += 1;
      continue;
    }

    if (ch === '}') {
      flushPendingSurrogate();

      if (state.dest === 'fonttbl' && state.isFontEntry) {
        finalizeFontEntry();
      }

      if (state.dest === 'pict' && pictState && pictState.mime && pictState.hex) {
        const b64 = hexToBase64(pictState.hex);
        if (b64) {
          imageCount += 1;
          // Emit embedded picture as its own paragraph so extractMedia detects it cleanly.
          if (currentPara.spans.length > 0 && currentPara.hasNonSpaceText) {
            flushParagraph();
          }
          paragraphs.push({
            rawLine: `![RTF Image ${imageCount}](data:${pictState.mime};base64,${b64})`,
          });
          currentPara = createParagraph();
        }
        pictState = null;
      }

      const prevState = stack.pop();
      if (prevState) {
        // Closing a \field group: emit formatted hyperlink if one was collected.
        if (state.dest === 'normal' || state.dest === 'fldrslt' || state.dest === 'fldinst') {
          const topField = fieldStack[fieldStack.length - 1];
          if (topField && topField.depth === stack.length + 1) {
            fieldStack.pop();
            const url = parseHyperlinkUrl(topField.inst);
            const mergedLabel = coalesceSpans(topField.resultSpans);
            const plainLabel = mergedLabel.map((s) => s.text).join('').trim();
            if (url) {
              const md =
                plainLabel && plainLabel !== url
                  ? `[${plainLabel}](${url})`
                  : url;
              currentPara.hasNonSpaceText = true;
              currentPara.spans.push({ text: md, raw: true });
            } else if (plainLabel) {
              for (const s of mergedLabel) {
                currentPara.spans.push(s);
              }
            }
          }
        }
        state = prevState;
      }
      pendingIgnorable = false;
      i += 1;
      continue;
    }

    if (ch === '\\') {
      const next = rtfText[i + 1];
      if (next === undefined) break;

      // Escaped literal characters
      if (next === '\\' || next === '{' || next === '}') {
        if (skipFallbackChars > 0) {
          skipFallbackChars -= 1;
        } else {
          flushPendingSurrogate();
          appendCharText(next);
        }
        i += 2;
        continue;
      }

      // Ignorable destination prefix: {\*\...}
      if (next === '*') {
        pendingIgnorable = true;
        i += 2;
        continue;
      }

      // Hex escape: \'hh (Windows-1252)
      if (next === "'") {
        const hex = rtfText.slice(i + 2, i + 4);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          if (skipFallbackChars > 0) {
            skipFallbackChars -= 1;
          } else {
            flushPendingSurrogate();
            const byte = parseInt(hex, 16);
            appendCharText(decodeCp1252Byte(byte));
          }
          i += 4;
          continue;
        }
        i += 2;
        continue;
      }

      // Non-breaking space, optional hyphen, non-breaking hyphen, newline escape
      if (next === '~') {
        flushPendingSurrogate();
        appendCharText(' ');
        i += 2;
        continue;
      }
      if (next === '_') {
        flushPendingSurrogate();
        appendCharText('-');
        i += 2;
        continue;
      }
      if (next === '-') {
        i += 2;
        continue;
      }
      if (next === '\r' || next === '\n') {
        if (state.dest === 'normal') {
          flushPendingSurrogate();
          flushParagraph();
        }
        i += 2;
        if (next === '\r' && rtfText[i] === '\n') i += 1;
        continue;
      }

      // Control word: \[a-zA-Z]+[-]?[0-9]*[ ]?
      const wordMatch = rtfText.slice(i + 1).match(/^([a-zA-Z]+)(-?\d+)? ?/);
      if (!wordMatch) {
        i += 2;
        continue;
      }

      const word = wordMatch[1].toLowerCase();
      const param = wordMatch[2] !== undefined ? parseInt(wordMatch[2], 10) : null;
      i += 1 + wordMatch[0].length;

      // Handle Unicode escape \uN
      if (word === 'u' && param !== null) {
        const codeUnit = param < 0 ? param + 65536 : param;
        emitUnicodeCodeUnit(codeUnit);
        skipFallbackChars = state.ucSkip;
        pendingIgnorable = false;
        continue;
      }

      flushPendingSurrogate();

      if (pendingIgnorable) {
        pendingIgnorable = false;
        if (word === 'fldinst') {
          state.dest = 'fldinst';
          continue;
        }
        if (word === 'shppict') {
          // Keep normal descent so child \pict is parsed.
          continue;
        }
        if (word === 'pntext' || word === 'listtext') {
          state.dest = word;
          continue;
        }
        state.dest = 'skip';
        continue;
      }

      // Destination transitions
      if (word === 'fonttbl') {
        state.dest = 'fonttbl';
        continue;
      }
      if (word === 'field') {
        fieldStack.push({ depth: stack.length, inst: '', resultSpans: [] });
        continue;
      }
      if (word === 'fldinst') {
        state.dest = 'fldinst';
        continue;
      }
      if (word === 'fldrslt') {
        state.dest = 'fldrslt';
        continue;
      }
      if (word === 'pict') {
        if (state.dest !== 'skip') {
          state.dest = 'pict';
          pictState = { mime: null, hex: '' };
        }
        continue;
      }
      if (word === 'pntext' || word === 'listtext') {
        state.dest = word;
        continue;
      }
      if (SKIP_DESTINATIONS.has(word)) {
        state.dest = 'skip';
        continue;
      }

      // Inside font table
      if (state.dest === 'fonttbl') {
        if (word === 'f' && param !== null) {
          finalizeFontEntry();
          currentFontEntry = { id: param, name: '', isMono: false };
          state.isFontEntry = true;
        } else if (word === 'fmodern' && currentFontEntry) {
          currentFontEntry.isMono = true;
        }
        continue;
      }

      // Inside pict block
      if (state.dest === 'pict' && pictState) {
        if (word === 'pngblip') pictState.mime = 'image/png';
        else if (word === 'jpegblip') pictState.mime = 'image/jpeg';
        continue;
      }

      if (state.dest === 'skip') {
        continue;
      }

      // Global/document control words
      if (word === 'deff' && param !== null) {
        defaultFontIndex = param;
      } else if (word === 'uc' && param !== null) {
        state.ucSkip = Math.max(0, param);
      } else if (word === 'f' && param !== null) {
        state.fontIndex = param;
      } else if (word === 'fs' && param !== null) {
        state.fontSizeHalfPts = param;
      } else if (word === 'plain') {
        state.bold = false;
        state.italic = false;
        state.strike = false;
        state.underline = false;
        state.fontIndex = -1;
        state.fontSizeHalfPts = 24;
      } else if (word === 'pard') {
        state.headingLevel = 0;
        currentPara.headingLevel = 0;
      } else if (word === 'b') {
        state.bold = param !== 0;
      } else if (word === 'i') {
        state.italic = param !== 0;
      } else if (word === 'strike' || word === 'striked') {
        state.strike = param !== 0;
      } else if (
        word === 'ul' ||
        word === 'uld' ||
        word === 'uldb' ||
        word === 'ulth' ||
        word === 'ulw'
      ) {
        state.underline = param !== 0;
      } else if (word === 'ulnone') {
        state.underline = false;
      } else if (word === 's' && param !== null && param >= 1 && param <= 4) {
        state.headingLevel = param;
        currentPara.headingLevel = param;
      } else if (word === 'outlinelevel' && param !== null && param >= 0 && param <= 3) {
        state.headingLevel = param + 1;
        currentPara.headingLevel = param + 1;
      } else if (word === 'par' || word === 'sect' || word === 'page') {
        if (state.dest === 'normal') {
          flushParagraph();
        }
      } else if (word === 'line') {
        appendCharText('\n');
      } else if (word === 'tab') {
        appendCharText('  ');
      } else if (word === 'bullet') {
        appendCharText('\u2022');
      } else if (word === 'endash') {
        appendCharText('\u2013');
      } else if (word === 'emdash') {
        appendCharText('\u2014');
      } else if (word === 'lquote') {
        appendCharText('\u2018');
      } else if (word === 'rquote') {
        appendCharText('\u2019');
      } else if (word === 'ldblquote') {
        appendCharText('\u201c');
      } else if (word === 'rdblquote') {
        appendCharText('\u201d');
      }
      continue;
    }

    // Raw CR/LF in RTF source are ignored outside control words.
    if (ch === '\r' || ch === '\n') {
      i += 1;
      continue;
    }

    if (skipFallbackChars > 0) {
      skipFallbackChars -= 1;
      i += 1;
      continue;
    }

    // Handle semicolon finishing a font table entry.
    if (state.dest === 'fonttbl' && ch === ';') {
      finalizeFontEntry();
      i += 1;
      continue;
    }

    flushPendingSurrogate();
    appendCharText(ch);
    i += 1;
  }

  flushPendingSurrogate();
  if (currentPara.spans.length > 0 || currentPara.listMarker) {
    flushParagraph();
  }

  const lines = paragraphs.map(formatParagraph);
  // Collapse runs of 3+ blank lines down to a single blank line and trim outer blank lines.
  const cleaned = lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');

  return { markdown: cleaned };
}

const HTML_VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const HTML_BLOCK_OPEN_CLOSES_P = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'div',
  'dl',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'ul',
]);

const HTML_NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  mdash: '\u2014',
  ndash: '\u2013',
  hellip: '\u2026',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  bull: '\u2022',
  copy: '\u00a9',
  reg: '\u00ae',
  trade: '\u2122',
};

function decodeHtmlEntities(str) {
  if (!str || !str.includes('&')) return str || '';
  return str.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (full, entity) => {
    if (entity[0] === '#') {
      const cp =
        entity[1] === 'x' || entity[1] === 'X'
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10);
      if (!Number.isNaN(cp) && cp >= 0 && cp <= 0x10ffff) {
        return String.fromCodePoint(cp);
      }
      return full;
    }
    const lower = entity.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(HTML_NAMED_ENTITIES, lower)) {
      return HTML_NAMED_ENTITIES[lower];
    }
    return full;
  });
}

function findHtmlTagEnd(src, startIdx) {
  let quote = null;
  for (let i = startIdx; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function createLiteElement(tagName, attrs = {}) {
  return {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    attrs,
    childNodes: [],
    get children() {
      return this.childNodes.filter((c) => c.nodeType === 1);
    },
    get textContent() {
      return this.childNodes
        .map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent || ''))
        .join('');
    },
    getAttribute(name) {
      const key = String(name).toLowerCase();
      return Object.prototype.hasOwnProperty.call(this.attrs, key) ? this.attrs[key] : null;
    },
  };
}

function parseHtmlAttributes(attrStr) {
  const attrs = Object.create(null);
  if (!attrStr) return attrs;
  const regex = /([a-zA-Z_:@][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const m of attrStr.matchAll(regex)) {
    const key = m[1].toLowerCase();
    const rawVal = m[2] ?? m[3] ?? m[4] ?? '';
    attrs[key] = decodeHtmlEntities(rawVal);
  }
  return attrs;
}

/**
 * Pure-JS HTML parser fallback for Node environments where `DOMParser` is unavailable.
 */
function parseHtmlLite(html) {
  const root = createLiteElement('body');
  const stack = [root];
  let i = 0;
  const len = html.length;

  const topTag = () => stack[stack.length - 1].tagName.toLowerCase();

  function popToTag(targetLower, stopTags = null) {
    for (let s = stack.length - 1; s > 0; s--) {
      const t = stack[s].tagName.toLowerCase();
      if (t === targetLower) {
        stack.length = s;
        return true;
      }
      if (stopTags && stopTags.has(t)) {
        return false;
      }
    }
    return false;
  }

  while (i < len) {
    const lt = html.indexOf('<', i);
    if (lt < 0) {
      const text = decodeHtmlEntities(html.slice(i));
      if (text) stack[stack.length - 1].childNodes.push({ nodeType: 3, nodeValue: text });
      break;
    }

    if (lt > i) {
      const text = decodeHtmlEntities(html.slice(i, lt));
      if (text) stack[stack.length - 1].childNodes.push({ nodeType: 3, nodeValue: text });
    }

    if (html.startsWith('<!--', lt)) {
      const endComment = html.indexOf('-->', lt + 4);
      i = endComment >= 0 ? endComment + 3 : len;
      continue;
    }

    if (html.startsWith('<!', lt) || html.startsWith('<?', lt)) {
      const endDecl = findHtmlTagEnd(html, lt + 2);
      i = endDecl >= 0 ? endDecl + 1 : len;
      continue;
    }

    const gt = findHtmlTagEnd(html, lt + 1);
    if (gt < 0) {
      const text = decodeHtmlEntities(html.slice(lt));
      if (text) stack[stack.length - 1].childNodes.push({ nodeType: 3, nodeValue: text });
      break;
    }

    const rawTag = html.slice(lt + 1, gt).trim();
    i = gt + 1;
    if (!rawTag) continue;

    if (rawTag[0] === '/') {
      const closeName = rawTag.slice(1).trim().split(/\s+/)[0]?.toLowerCase();
      if (closeName) popToTag(closeName);
      continue;
    }

    const selfClosing = rawTag.endsWith('/');
    const cleanTag = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
    const match = cleanTag.match(/^([a-zA-Z][a-zA-Z0-9:-]*)([\s\S]*)$/);
    if (!match) continue;

    const tag = match[1].toLowerCase();
    const attrs = parseHtmlAttributes(match[2]);

    // Skip raw-text / non-visual containers (<script>, <style>, <head>) cleanly
    if (tag === 'script' || tag === 'style') {
      if (!selfClosing) {
        const closeRe = new RegExp(`<\\/${tag}\\s*>`, 'ig');
        closeRe.lastIndex = i;
        const closeMatch = closeRe.exec(html);
        i = closeMatch ? closeMatch.index + closeMatch[0].length : len;
      }
      continue;
    }

    // Handle implicit HTML tag closures
    if (tag === 'li' && topTag() === 'li') {
      stack.pop();
    } else if (tag === 'li') {
      popToTag('li', new Set(['ul', 'ol']));
    } else if ((tag === 'td' || tag === 'th') && (topTag() === 'td' || topTag() === 'th')) {
      stack.pop();
    } else if (tag === 'tr') {
      if (topTag() === 'td' || topTag() === 'th') stack.pop();
      if (topTag() === 'tr') stack.pop();
    } else if (HTML_BLOCK_OPEN_CLOSES_P.has(tag)) {
      popToTag('p', new Set(['td', 'th', 'li', 'blockquote', 'body']));
    }

    const el = createLiteElement(tag, attrs);
    stack[stack.length - 1].childNodes.push(el);

    if (!selfClosing && !HTML_VOID_TAGS.has(tag)) {
      stack.push(el);
    }
  }

  return root;
}

/**
 * Lightweight HTML-to-Markdown converter for browser Rich Paste & `.html` files (Word / Google Docs / Notion / Web).
 * Works identically in browsers (via `DOMParser`) and in Node (via zero-dependency pure-JS HTML parser).
 *
 * @param {string} html
 * @returns {string}
 */
export function htmlToMarkdown(html) {
  if (!html || typeof html !== 'string') return '';

  let rootBody;
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    rootBody = doc.body;
  } else {
    rootBody = parseHtmlLite(html);
  }

  function wrapInline(content, prefix, suffix = prefix) {
    if (!content) return '';
    const leadMatch = content.match(/^[ \t]+/);
    const trailMatch = content.match(/[ \t]+$/);
    const lead = leadMatch ? leadMatch[0] : '';
    const trail = trailMatch && trailMatch[0].length < content.length ? trailMatch[0] : '';
    const core = content.slice(lead.length, content.length - trail.length);
    if (!core) return content;
    return `${lead}${prefix}${core}${suffix}${trail}`;
  }

  function collectTableRows(tableNode) {
    const trs = [];
    for (const child of Array.from(tableNode.children)) {
      const cTag = child.tagName.toLowerCase();
      if (cTag === 'tr') {
        trs.push(child);
      } else if (cTag === 'thead' || cTag === 'tbody' || cTag === 'tfoot') {
        for (const sub of Array.from(child.children)) {
          if (sub.tagName.toLowerCase() === 'tr') trs.push(sub);
        }
      }
    }
    return trs;
  }

  function convertNode(node, ctx = {}) {
    if (node.nodeType === 3) {
      return node.nodeValue.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
    }
    if (node.nodeType !== 1) return '';

    const tag = node.tagName.toLowerCase();
    if (
      tag === 'script' ||
      tag === 'style' ||
      tag === 'meta' ||
      tag === 'head' ||
      tag === 'noscript' ||
      tag === 'template'
    ) {
      return '';
    }

    if (tag === 'br') return '\n';
    if (tag === 'hr') return '\n\n---\n\n';

    if (tag === 'img') {
      const src = (node.getAttribute('src') || '').trim();
      if (!src) return '';
      const alt = (node.getAttribute('alt') || '').replace(/\s+/g, ' ').trim();
      return `![${alt}](${src})`;
    }

    if (tag === 'pre') {
      const codeChild =
        node.children.length === 1 && node.children[0].tagName.toLowerCase() === 'code'
          ? node.children[0]
          : null;
      const langMatch = (codeChild?.getAttribute('class') || '').match(
        /\blanguage-([a-zA-Z0-9_-]+)/
      );
      const lang = langMatch ? langMatch[1] : '';
      const codeText = (node.textContent || '').replace(/^\r?\n/, '').replace(/\r?\n$/, '');
      return `\n\n\`\`\`${lang}\n${codeText}\n\`\`\`\n\n`;
    }

    if (tag === 'code') {
      const text = node.textContent || '';
      return text.includes('`') ? `\`\`${text}\`\`` : `\`${text}\``;
    }

    const style = (node.getAttribute('style') || '').toLowerCase();
    const childText = () =>
      Array.from(node.childNodes)
        .map((c) => convertNode(c, ctx))
        .join('');

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
      const level = Math.min(4, Number(tag[1]));
      const inner = childText().replace(/\s+/g, ' ').trim();
      return inner ? `\n\n${'#'.repeat(level)} ${inner}\n\n` : '';
    }

    if (tag === 'table') {
      const trNodes = collectTableRows(node);
      const rows = [];
      for (const tr of trNodes) {
        const cells = Array.from(tr.children)
          .filter((el) => {
            const ct = el.tagName.toLowerCase();
            return ct === 'th' || ct === 'td';
          })
          .map((cell) =>
            Array.from(cell.childNodes)
              .map((c) => convertNode(c, { ...ctx, inTableCell: true }))
              .join('')
              .replace(/\s+/g, ' ')
              .replace(/\|/g, '\\|')
              .trim()
          );
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length === 0) return '';
      const colCount = Math.max(...rows.map((r) => r.length), 0);
      if (colCount === 0) return '';
      const normalized = rows.map((r) => {
        const copy = r.slice();
        while (copy.length < colCount) copy.push('');
        return copy;
      });
      const header = `| ${normalized[0].join(' | ')} |`;
      const divider = `| ${Array(colCount).fill('---').join(' | ')} |`;
      const body = normalized.slice(1).map((r) => `| ${r.join(' | ')} |`);
      return `\n\n${[header, divider, ...body].join('\n')}\n\n`;
    }

    if (tag === 'blockquote') {
      const inner = childText().trim();
      if (!inner) return '';
      const quoted = inner
        .split(/\n/)
        .map((l) => `> ${l}`)
        .join('\n');
      return `\n\n${quoted}\n\n`;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(node.children).filter((el) => el.tagName.toLowerCase() === 'li');
      const lines = items.map((li, idx) => {
        const rawInner = Array.from(li.childNodes)
          .map((c) => convertNode(c, { ...ctx, listDepth: (ctx.listDepth || 0) + 1 }))
          .join('')
          .replace(/^\n+|\n+$/g, '');
        const nlIdx = rawInner.indexOf('\n');
        const inner =
          nlIdx >= 0
            ? `${rawInner.slice(0, nlIdx).trim()}\n${rawInner.slice(nlIdx + 1).replace(/^[ \t]*\n+/, '')}`
            : rawInner.trim();
        const indent = '  '.repeat(ctx.listDepth || 0);
        const marker = tag === 'ol' ? `${idx + 1}. ` : '- ';
        return `${indent}${marker}${inner}`;
      });
      return `\n${lines.join('\n')}\n`;
    }

    if (tag === 'li') {
      return childText();
    }

    if (tag === 'a') {
      const href = (node.getAttribute('href') || '').trim();
      const label = childText().trim();
      if (!href || !/^https?:\/\//i.test(href)) return label;
      if (!label || label === href) return href;
      return `[${label}](${href})`;
    }

    let out = childText();

    const isBold =
      tag === 'strong' ||
      tag === 'b' ||
      /font-weight\s*:\s*(bold|bolder|[6-9]00)\b/.test(style);
    const isItalic = tag === 'em' || tag === 'i' || /font-style\s*:\s*italic\b/.test(style);
    const isStrike =
      tag === 's' ||
      tag === 'strike' ||
      tag === 'del' ||
      /text-decoration[^;]*line-through/.test(style);
    const isUnderline = tag === 'u' || /text-decoration[^;]*underline/.test(style);

    if (isBold && isItalic) out = wrapInline(out, '***');
    else if (isBold) out = wrapInline(out, '**');
    else if (isItalic) out = wrapInline(out, '*');

    if (isStrike) out = wrapInline(out, '~~');
    if (isUnderline) out = wrapInline(out, '<u>', '</u>');

    if (tag === 'p' || tag === 'div') {
      const trimmed = out.trim();
      if (ctx.inTableCell) return trimmed ? `${trimmed} ` : '';
      return trimmed ? `\n\n${trimmed}\n\n` : '\n';
    }

    return out;
  }

  const rawMd = convertNode(rootBody);
  const parts = rawMd.split(/(```[\s\S]*?```)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      return part
        .replace(/\n[ \t]+(?=\n)/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/^(?![ \t]*(?:[-*] |\d+\. |> ))[ \t]+/gm, '')
        .replace(/\n{3,}/g, '\n\n');
    })
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
