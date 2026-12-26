/**
 * Pure ES-module Microsoft Word (.docx) to Markdown parser.
 * 100% zero-dependency, browser + Node 18+ compatible (uses DataView + Web Streams DecompressionStream).
 * No `node:*` imports so browsers can load this module directly.
 */

const EOCD_SIGNATURE = 0x06054b50;
const CEN_SIGNATURE = 0x02014b50;
const LOC_SIGNATURE = 0x04034b50;

const MONO_FONT_PATTERN =
  /\b(consolas|courier|menlo|monaco|monospace|cascadia|jetbrains|fira\s*code|source\s*code|inconsolata|lucida\s*console|ibm\s*plex\s*mono|roboto\s*mono|ubuntu\s*mono|dejavu\s*sans\s*mono|liberation\s*mono|hack)\b/i;

const EXT_TO_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
};

function toUint8Array(input) {
  if (!input) return null;
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  return null;
}

/**
 * Checks whether an ArrayBuffer or Uint8Array begins with PKZIP magic bytes.
 *
 * @param {ArrayBuffer | Uint8Array} input
 * @returns {boolean}
 */
export function isDocxBuffer(input) {
  const bytes = toUint8Array(input);
  if (!bytes || bytes.byteLength < 4) return false;
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

/**
 * Checks whether a filename ends with `.docx` (case-insensitive).
 *
 * @param {string} filename
 * @returns {boolean}
 */
export function isDocxFilename(filename) {
  return typeof filename === 'string' && /\.docx$/i.test(filename.trim());
}

/**
 * Encodes a Uint8Array to base64 in chunks without requiring Node's `Buffer`.
 *
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Decompresses raw DEFLATE bytes via the built-in Web Streams `DecompressionStream('deflate-raw')`.
 *
 * @param {Uint8Array} compressed
 * @returns {Promise<Uint8Array>}
 */
async function inflateRawBytes(compressed) {
  if (compressed.byteLength === 0) return new Uint8Array(0);
  const ds = new DecompressionStream('deflate-raw');
  const readPromise = new Response(ds.readable).arrayBuffer();
  const writer = ds.writable.getWriter();
  const chunk = compressed.slice();
  const writePromise = writer.write(chunk).then(() => writer.close());
  const [ab] = await Promise.all([readPromise, writePromise]);
  return new Uint8Array(ab);
}

/**
 * Zero-dependency PKZIP reader that indexes Central Directory headers and extracts entries on demand.
 *
 * @param {Uint8Array} bytes
 */
function openZipArchive(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minEocdOffset = Math.max(0, bytes.byteLength - 65557);
  let eocdOffset = -1;

  for (let pos = bytes.byteLength - 22; pos >= minEocdOffset; pos--) {
    if (view.getUint32(pos, true) === EOCD_SIGNATURE) {
      const commentLen = view.getUint16(pos + 20, true);
      if (pos + 22 + commentLen <= bytes.byteLength) {
        eocdOffset = pos;
        break;
      }
    }
  }

  if (eocdOffset < 0) {
    throw new Error('Invalid .docx archive: End of Central Directory record not found');
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  const entries = new Map();
  let offset = cdOffset;

  for (let i = 0; i < entryCount && offset + 46 <= bytes.byteLength; i++) {
    if (view.getUint32(offset, true) !== CEN_SIGNATURE) {
      throw new Error('Invalid .docx archive: corrupted Central Directory header');
    }

    const compressionMethod = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const rawName = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    const normalizedName = rawName.replace(/\\/g, '/').replace(/^\/+/, '');

    entries.set(normalizedName, {
      name: normalizedName,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    offset += 46 + nameLen + extraLen + commentLen;
  }

  async function readEntryBytes(path) {
    const cleanPath = path.replace(/\\/g, '/').replace(/^\/+/, '');
    const entry = entries.get(cleanPath);
    if (!entry) return null;

    const loc = entry.localHeaderOffset;
    if (loc + 30 > bytes.byteLength || view.getUint32(loc, true) !== LOC_SIGNATURE) {
      throw new Error(`Invalid .docx archive: corrupted local header for ${cleanPath}`);
    }

    const localNameLen = view.getUint16(loc + 26, true);
    const localExtraLen = view.getUint16(loc + 28, true);
    const dataStart = loc + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + entry.compressedSize;

    if (dataEnd > bytes.byteLength) {
      throw new Error(`Invalid .docx archive: truncated entry data for ${cleanPath}`);
    }

    const slice = bytes.subarray(dataStart, dataEnd);
    if (entry.compressionMethod === 0) {
      return slice;
    }
    if (entry.compressionMethod === 8) {
      return inflateRawBytes(slice);
    }
    throw new Error(`Unsupported ZIP compression method ${entry.compressionMethod} in ${cleanPath}`);
  }

  async function readEntryText(path) {
    const data = await readEntryBytes(path);
    if (!data) return null;
    return decoder.decode(data);
  }

  return {
    entries,
    readEntryBytes,
    readEntryText,
  };
}

/**
 * Decodes XML character and named entities.
 *
 * @param {string} str
 * @returns {string}
 */
export function decodeXmlEntities(str) {
  if (!str || !str.includes('&')) return str || '';
  return str.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (full, entity) => {
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default: {
        const cp =
          entity[1] === 'x' || entity[1] === 'X'
            ? parseInt(entity.slice(2), 16)
            : parseInt(entity.slice(1), 10);
        if (!Number.isNaN(cp) && cp >= 0 && cp <= 0x10ffff) {
          return String.fromCodePoint(cp);
        }
        return full;
      }
    }
  });
}

function findTagEnd(xml, startIdx) {
  let quote = null;
  for (let i = startIdx; i < xml.length; i++) {
    const ch = xml[i];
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

function getLocalName(tagName) {
  const colonIdx = tagName.indexOf(':');
  return colonIdx >= 0 ? tagName.slice(colonIdx + 1) : tagName;
}

function parseXmlAttributes(attrText) {
  const attrs = Object.create(null);
  if (!attrText) return attrs;
  const attrRegex = /([a-zA-Z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (const m of attrText.matchAll(attrRegex)) {
    const name = m[1];
    const value = decodeXmlEntities(m[2] ?? m[3] ?? '');
    attrs[name] = value;
    const local = getLocalName(name);
    if (!(local in attrs)) {
      attrs[local] = value;
    }
  }
  return attrs;
}

/**
 * Minimal, pure-JS XML tree parser for OOXML documents (works identically in browser and Node).
 *
 * @param {string} xml
 */
function parseXml(xml) {
  const root = { type: 'element', tag: '#document', local: '#document', attrs: {}, children: [] };
  if (!xml) return root;

  const stack = [root];
  let i = 0;
  const len = xml.length;

  while (i < len) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) {
      const text = decodeXmlEntities(xml.slice(i));
      if (text) stack[stack.length - 1].children.push({ type: 'text', value: text });
      break;
    }

    if (lt > i) {
      const text = decodeXmlEntities(xml.slice(i, lt));
      if (text) stack[stack.length - 1].children.push({ type: 'text', value: text });
    }

    if (xml.startsWith('<!--', lt)) {
      const endComment = xml.indexOf('-->', lt + 4);
      i = endComment >= 0 ? endComment + 3 : len;
      continue;
    }

    if (xml.startsWith('<![CDATA[', lt)) {
      const endCdata = xml.indexOf(']]>', lt + 9);
      const raw = endCdata >= 0 ? xml.slice(lt + 9, endCdata) : xml.slice(lt + 9);
      if (raw) stack[stack.length - 1].children.push({ type: 'text', value: raw });
      i = endCdata >= 0 ? endCdata + 3 : len;
      continue;
    }

    if (xml.startsWith('<?', lt)) {
      const endPi = xml.indexOf('?>', lt + 2);
      i = endPi >= 0 ? endPi + 2 : len;
      continue;
    }

    if (xml.startsWith('<!', lt)) {
      const endDecl = findTagEnd(xml, lt + 2);
      i = endDecl >= 0 ? endDecl + 1 : len;
      continue;
    }

    const gt = findTagEnd(xml, lt + 1);
    if (gt < 0) break;

    const inner = xml.slice(lt + 1, gt).trim();
    i = gt + 1;
    if (!inner) continue;

    if (inner[0] === '/') {
      const closeTag = inner.slice(1).trim();
      const closeLocal = getLocalName(closeTag);
      for (let s = stack.length - 1; s > 0; s--) {
        if (stack[s].tag === closeTag || stack[s].local === closeLocal) {
          stack.length = s;
          break;
        }
      }
      continue;
    }

    const selfClosing = inner.endsWith('/');
    const content = selfClosing ? inner.slice(0, -1).trim() : inner;
    const spaceMatch = content.match(/^([^\s/]+)([\s\S]*)$/);
    if (!spaceMatch) continue;

    const tag = spaceMatch[1];
    const attrs = parseXmlAttributes(spaceMatch[2]);
    const node = {
      type: 'element',
      tag,
      local: getLocalName(tag),
      attrs,
      children: [],
    };

    stack[stack.length - 1].children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
  }

  return root;
}

function findChild(node, localName) {
  if (!node || !node.children) return null;
  for (const child of node.children) {
    if (child.type === 'element' && child.local === localName) return child;
  }
  return null;
}

function findChildren(node, localName) {
  if (!node || !node.children) return [];
  return node.children.filter((c) => c.type === 'element' && c.local === localName);
}

function findDescendants(node, localName, out = []) {
  if (!node || !node.children) return out;
  for (const child of node.children) {
    if (child.type === 'element') {
      if (child.local === localName) out.push(child);
      findDescendants(child, localName, out);
    }
  }
  return out;
}

function getElementText(node) {
  if (!node) return '';
  if (node.type === 'text') return node.value;
  let out = '';
  for (const child of node.children) {
    out += getElementText(child);
  }
  return out;
}

function isXmlToggleOn(propNode) {
  if (!propNode) return false;
  const val = propNode.attrs['w:val'] ?? propNode.attrs.val;
  if (val === undefined) return true;
  const lower = String(val).toLowerCase();
  return lower !== '0' && lower !== 'false' && lower !== 'off' && lower !== 'none';
}

function parseRelationships(relsXml) {
  const map = new Map();
  if (!relsXml) return map;
  const tree = parseXml(relsXml);
  for (const rel of findDescendants(tree, 'Relationship')) {
    const id = rel.attrs.Id;
    const target = rel.attrs.Target;
    const type = rel.attrs.Type || '';
    const targetMode = rel.attrs.TargetMode || '';
    if (id && target) {
      map.set(id, { target, type, targetMode });
    }
  }
  return map;
}

function parseStyles(stylesXml) {
  const map = new Map();
  if (!stylesXml) return map;
  const tree = parseXml(stylesXml);
  for (const style of findDescendants(tree, 'style')) {
    const styleId = style.attrs['w:styleId'] ?? style.attrs.styleId;
    if (!styleId) continue;
    const nameNode = findChild(style, 'name');
    const name = nameNode ? (nameNode.attrs['w:val'] ?? nameNode.attrs.val ?? '') : '';
    const pPr = findChild(style, 'pPr');
    const outlineNode = pPr ? findChild(pPr, 'outlineLvl') : null;
    const outlineVal = outlineNode ? parseInt(outlineNode.attrs['w:val'] ?? outlineNode.attrs.val, 10) : NaN;
    map.set(styleId, {
      name,
      outlineLvl: !Number.isNaN(outlineVal) ? outlineVal : null,
    });
  }
  return map;
}

function parseNumbering(numberingXml) {
  const abstractNums = new Map();
  const nums = new Map();
  if (!numberingXml) return { abstractNums, nums };

  const tree = parseXml(numberingXml);

  for (const abs of findDescendants(tree, 'abstractNum')) {
    const absId = abs.attrs['w:abstractNumId'] ?? abs.attrs.abstractNumId;
    if (absId === undefined) continue;
    const levels = new Map();
    for (const lvl of findChildren(abs, 'lvl')) {
      const ilvl = parseInt(lvl.attrs['w:ilvl'] ?? lvl.attrs.ilvl ?? '0', 10) || 0;
      const fmtNode = findChild(lvl, 'numFmt');
      const startNode = findChild(lvl, 'start');
      const numFmt = fmtNode ? (fmtNode.attrs['w:val'] ?? fmtNode.attrs.val ?? 'bullet') : 'bullet';
      const start = startNode ? parseInt(startNode.attrs['w:val'] ?? startNode.attrs.val ?? '1', 10) || 1 : 1;
      levels.set(ilvl, { numFmt, start });
    }
    abstractNums.set(String(absId), levels);
  }

  for (const num of findDescendants(tree, 'num')) {
    const numId = num.attrs['w:numId'] ?? num.attrs.numId;
    if (numId === undefined) continue;
    const absIdNode = findChild(num, 'abstractNumId');
    const absId = absIdNode ? String(absIdNode.attrs['w:val'] ?? absIdNode.attrs.val ?? '') : '';
    const overrides = new Map();
    for (const ovr of findChildren(num, 'lvlOverride')) {
      const ilvl = parseInt(ovr.attrs['w:ilvl'] ?? ovr.attrs.ilvl ?? '0', 10) || 0;
      const startOvr = findChild(ovr, 'startOverride');
      const innerLvl = findChild(ovr, 'lvl');
      const fmtNode = innerLvl ? findChild(innerLvl, 'numFmt') : null;
      overrides.set(ilvl, {
        numFmt: fmtNode ? (fmtNode.attrs['w:val'] ?? fmtNode.attrs.val) : undefined,
        start: startOvr ? parseInt(startOvr.attrs['w:val'] ?? startOvr.attrs.val ?? '1', 10) : undefined,
      });
    }
    nums.set(String(numId), { abstractNumId: absId, overrides });
  }

  return { abstractNums, nums };
}

function resolveWordTargetPath(target) {
  const clean = String(target || '').replace(/\\/g, '/').trim();
  if (!clean) return '';
  if (clean.startsWith('/')) {
    return clean.replace(/^\/+/, '');
  }
  const baseParts = ['word'];
  for (const seg of clean.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      baseParts.pop();
    } else {
      baseParts.push(seg);
    }
  }
  return baseParts.join('/');
}

function inferMimeFromPath(filePath) {
  const dotIdx = filePath.lastIndexOf('.');
  if (dotIdx < 0) return 'image/png';
  const ext = filePath.slice(dotIdx).toLowerCase();
  return EXT_TO_MIME[ext] || 'image/png';
}

function styleKey(span) {
  return `${span.mono ? 1 : 0}${span.bold ? 1 : 0}${span.italic ? 1 : 0}${span.strike ? 1 : 0}${span.underline ? 1 : 0}`;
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

function wrapSingleLineStyled(text, span) {
  if (!text) return '';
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

function wrapStyledSpan(span) {
  if (!span.text) return '';
  if (span.raw) return span.text;
  if (!span.text.includes('\n')) {
    return wrapSingleLineStyled(span.text, span);
  }
  return span.text
    .split('\n')
    .map((line) => wrapSingleLineStyled(line, span))
    .join('\n');
}

function classifyParagraphStyle(styleId, stylesMap) {
  const info = styleId ? stylesMap.get(styleId) : null;
  const candidates = [styleId || '', info?.name || ''].map((s) => s.trim().toLowerCase());

  for (const val of candidates) {
    if (!val) continue;
    if (val === 'title' || val === 'heading1' || val === 'heading 1') {
      return { headingLevel: 1, isQuote: false };
    }
    if (val === 'subtitle' || val === 'heading2' || val === 'heading 2') {
      return { headingLevel: 2, isQuote: false };
    }
    if (val === 'heading3' || val === 'heading 3') {
      return { headingLevel: 3, isQuote: false };
    }
    if (val === 'heading4' || val === 'heading 4') {
      return { headingLevel: 4, isQuote: false };
    }
    if (
      val === 'quote' ||
      val === 'intensequote' ||
      val === 'intense quote' ||
      val === 'blocktext' ||
      val === 'block text'
    ) {
      return { headingLevel: 0, isQuote: true };
    }
  }

  if (info && info.outlineLvl !== null && info.outlineLvl >= 0 && info.outlineLvl <= 3) {
    return { headingLevel: info.outlineLvl + 1, isQuote: false };
  }

  return { headingLevel: 0, isQuote: false };
}

function parseRunStyle(rPr) {
  const style = {
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    mono: false,
    fontSizeHalfPts: 0,
  };
  if (!rPr) return style;

  style.bold = isXmlToggleOn(findChild(rPr, 'b'));
  style.italic = isXmlToggleOn(findChild(rPr, 'i'));
  style.underline = isXmlToggleOn(findChild(rPr, 'u'));
  style.strike = isXmlToggleOn(findChild(rPr, 'strike')) || isXmlToggleOn(findChild(rPr, 'dstrike'));

  const rFonts = findChild(rPr, 'rFonts');
  if (rFonts) {
    const fontNames = [
      rFonts.attrs['w:ascii'] ?? rFonts.attrs.ascii ?? '',
      rFonts.attrs['w:hAnsi'] ?? rFonts.attrs.hAnsi ?? '',
      rFonts.attrs['w:cs'] ?? rFonts.attrs.cs ?? '',
    ].join(' ');
    if (MONO_FONT_PATTERN.test(fontNames)) {
      style.mono = true;
    }
  }

  const rStyle = findChild(rPr, 'rStyle');
  if (rStyle) {
    const rsVal = String(rStyle.attrs['w:val'] ?? rStyle.attrs.val ?? '');
    if (/\b(code|verbatim|monospace)\b/i.test(rsVal)) {
      style.mono = true;
    }
  }

  const szNode = findChild(rPr, 'sz');
  if (szNode) {
    const sz = parseInt(szNode.attrs['w:val'] ?? szNode.attrs.val ?? '0', 10);
    if (!Number.isNaN(sz) && sz > 0) {
      style.fontSizeHalfPts = sz;
    }
  }

  return style;
}

/**
 * Parses a `.docx` ArrayBuffer or Uint8Array into clean Markdown (including embedded base64 images and GFM tables).
 *
 * @param {ArrayBuffer | Uint8Array} input
 * @returns {Promise<{ markdown: string }>}
 */
export async function parseDocxToMarkdown(input) {
  const bytes = toUint8Array(input);
  if (!bytes || !isDocxBuffer(bytes)) {
    throw new Error('Invalid .docx input: expected PKZIP ArrayBuffer or Uint8Array');
  }

  const zip = openZipArchive(bytes);
  const docXml = await zip.readEntryText('word/document.xml');
  if (!docXml) {
    throw new Error('Invalid .docx archive: missing word/document.xml');
  }

  const [relsXml, numberingXml, stylesXml] = await Promise.all([
    zip.readEntryText('word/_rels/document.xml.rels'),
    zip.readEntryText('word/numbering.xml'),
    zip.readEntryText('word/styles.xml'),
  ]);

  const rels = parseRelationships(relsXml);
  const numbering = parseNumbering(numberingXml);
  const stylesMap = parseStyles(stylesXml);
  const mediaDataUriCache = new Map();
  const listCounters = new Map();
  let imageCounter = 0;

  async function resolveImageDataUri(relId) {
    if (!relId) return null;
    const rel = rels.get(relId);
    if (!rel || !rel.target) return null;
    if (/^https?:\/\//i.test(rel.target)) {
      return rel.target;
    }
    const zipPath = resolveWordTargetPath(rel.target);
    if (!zipPath) return null;

    if (mediaDataUriCache.has(zipPath)) {
      return mediaDataUriCache.get(zipPath);
    }

    const imgBytes = await zip.readEntryBytes(zipPath);
    if (!imgBytes || imgBytes.byteLength === 0) return null;

    const mime = inferMimeFromPath(zipPath);
    const b64 = bytesToBase64(imgBytes);
    const dataUri = `data:${mime};base64,${b64}`;
    mediaDataUriCache.set(zipPath, dataUri);
    return dataUri;
  }

  async function extractDrawingImages(containerNode) {
    const uris = [];
    for (const blip of findDescendants(containerNode, 'blip')) {
      const embedId = blip.attrs['r:embed'] ?? blip.attrs.embed ?? blip.attrs['r:link'];
      const uri = await resolveImageDataUri(embedId);
      if (uri) uris.push(uri);
    }
    for (const imgData of findDescendants(containerNode, 'imagedata')) {
      const relId = imgData.attrs['r:id'] ?? imgData.attrs.id;
      const uri = await resolveImageDataUri(relId);
      if (uri) uris.push(uri);
    }
    return uris;
  }

  function nextListPrefix(numId, ilvl) {
    const numInfo = numbering.nums.get(numId);
    const absLevels = numInfo ? numbering.abstractNums.get(numInfo.abstractNumId) : null;
    const baseLevel = absLevels ? absLevels.get(ilvl) : null;
    const ovr = numInfo?.overrides?.get(ilvl);

    const numFmt = ovr?.numFmt ?? baseLevel?.numFmt ?? 'bullet';
    const startVal = ovr?.start ?? baseLevel?.start ?? 1;
    const indent = '  '.repeat(Math.max(0, ilvl));

    // Reset deeper levels for the same numId when stepping out to a shallower level
    const prefixKey = `${numId}:`;
    for (const key of Array.from(listCounters.keys())) {
      if (key.startsWith(prefixKey)) {
        const keyLvl = parseInt(key.slice(prefixKey.length), 10);
        if (keyLvl > ilvl) listCounters.delete(key);
      }
    }

    if (numFmt === 'bullet' || numFmt === 'none') {
      return `${indent}- `;
    }

    const counterKey = `${numId}:${ilvl}`;
    const current = listCounters.has(counterKey) ? listCounters.get(counterKey) + 1 : startVal;
    listCounters.set(counterKey, current);
    return `${indent}${current}. `;
  }

  async function collectInlineNodes(nodes, ctx) {
    for (const child of nodes) {
      if (child.type !== 'element') continue;
      const local = child.local;

      if (local === 'pPr' || local === 'del' || local === 'bookmarkStart' || local === 'bookmarkEnd') {
        continue;
      }

      if (local === 'r') {
        const rStyle = parseRunStyle(findChild(child, 'rPr'));
        for (const rc of child.children) {
          if (rc.type !== 'element') continue;
          if (rc.local === 't') {
            const txt = getElementText(rc);
            if (txt) {
              if (txt.trim().length > 0) {
                ctx.hasNonSpaceText = true;
                if (rStyle.fontSizeHalfPts > ctx.maxFontSize) {
                  ctx.maxFontSize = rStyle.fontSizeHalfPts;
                }
                if (!rStyle.bold) {
                  ctx.allTextBold = false;
                }
              }
              ctx.spans.push({
                text: txt,
                bold: rStyle.bold,
                italic: rStyle.italic,
                underline: rStyle.underline,
                strike: rStyle.strike,
                mono: rStyle.mono,
              });
            }
          } else if (rc.local === 'tab') {
            ctx.spans.push({ text: '  ', ...rStyle });
          } else if (rc.local === 'br' || rc.local === 'cr') {
            ctx.spans.push({ text: '\n', ...rStyle });
          } else if (rc.local === 'noBreakHyphen') {
            ctx.spans.push({ text: '-', ...rStyle });
          } else if (rc.local === 'drawing' || rc.local === 'pict' || rc.local === 'object') {
            const uris = await extractDrawingImages(rc);
            for (const uri of uris) {
              imageCounter += 1;
              ctx.images.push(`![Word Image ${imageCounter}](${uri})`);
            }
          }
        }
        continue;
      }

      if (local === 'hyperlink') {
        const rId = child.attrs['r:id'] ?? child.attrs.id;
        const anchor = child.attrs['w:anchor'] ?? child.attrs.anchor;
        let url = '';
        if (rId && rels.has(rId)) {
          url = rels.get(rId).target || '';
          if (url && anchor && !url.includes('#')) {
            url = `${url}#${anchor}`;
          }
        } else if (anchor) {
          url = `#${anchor}`;
        }

        const linkCtx = {
          spans: [],
          images: [],
          maxFontSize: 0,
          hasNonSpaceText: false,
          allTextBold: true,
        };
        await collectInlineNodes(child.children, linkCtx);

        for (const imgMd of linkCtx.images) {
          ctx.images.push(imgMd);
        }

        const mergedLinkSpans = coalesceSpans(linkCtx.spans);
        const plainLabel = mergedLinkSpans.map((s) => s.text).join('').trim();

        if (/^https?:\/\//i.test(url)) {
          const md = !plainLabel || plainLabel === url.trim() ? url.trim() : `[${plainLabel}](${url.trim()})`;
          ctx.hasNonSpaceText = true;
          ctx.spans.push({ text: md, raw: true });
        } else {
          for (const s of mergedLinkSpans) {
            ctx.spans.push(s);
          }
          if (linkCtx.hasNonSpaceText) {
            ctx.hasNonSpaceText = true;
            if (!linkCtx.allTextBold) ctx.allTextBold = false;
            if (linkCtx.maxFontSize > ctx.maxFontSize) ctx.maxFontSize = linkCtx.maxFontSize;
          }
        }
        continue;
      }

      if (local === 'fldSimple') {
        const instr = child.attrs['w:instr'] ?? child.attrs.instr ?? '';
        const match = instr.match(/HYPERLINK\s+(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
        const url = match ? (match[1] || match[2] || match[3] || '').trim() : '';

        const fldCtx = {
          spans: [],
          images: [],
          maxFontSize: 0,
          hasNonSpaceText: false,
          allTextBold: true,
        };
        await collectInlineNodes(child.children, fldCtx);
        for (const imgMd of fldCtx.images) ctx.images.push(imgMd);

        const merged = coalesceSpans(fldCtx.spans);
        const plainLabel = merged.map((s) => s.text).join('').trim();
        if (/^https?:\/\//i.test(url)) {
          const md = !plainLabel || plainLabel === url ? url : `[${plainLabel}](${url})`;
          ctx.hasNonSpaceText = true;
          ctx.spans.push({ text: md, raw: true });
        } else {
          for (const s of merged) ctx.spans.push(s);
        }
        continue;
      }

      if (local === 'sdt') {
        const sdtContent = findChild(child, 'sdtContent');
        if (sdtContent) {
          await collectInlineNodes(sdtContent.children, ctx);
        }
        continue;
      }

      if (local === 'ins' || local === 'smartTag') {
        await collectInlineNodes(child.children, ctx);
      }
    }
  }

  async function renderParagraph(pNode, { inTableCell = false } = {}) {
    const pPr = findChild(pNode, 'pPr');
    let headingLevel = 0;
    let isQuote = false;
    let listPrefix = '';
    let hasBottomRule = false;

    if (pPr) {
      const pStyleNode = findChild(pPr, 'pStyle');
      const styleId = pStyleNode ? (pStyleNode.attrs['w:val'] ?? pStyleNode.attrs.val ?? '') : '';
      if (styleId) {
        const classified = classifyParagraphStyle(styleId, stylesMap);
        headingLevel = classified.headingLevel;
        isQuote = classified.isQuote;
      }

      const outlineNode = findChild(pPr, 'outlineLvl');
      if (outlineNode && headingLevel === 0) {
        const lvl = parseInt(outlineNode.attrs['w:val'] ?? outlineNode.attrs.val ?? '', 10);
        if (!Number.isNaN(lvl) && lvl >= 0 && lvl <= 3) {
          headingLevel = lvl + 1;
        }
      }

      if (!inTableCell) {
        const numPr = findChild(pPr, 'numPr');
        if (numPr) {
          const ilvlNode = findChild(numPr, 'ilvl');
          const numIdNode = findChild(numPr, 'numId');
          const numId = numIdNode ? String(numIdNode.attrs['w:val'] ?? numIdNode.attrs.val ?? '0') : '0';
          const ilvl = ilvlNode ? parseInt(ilvlNode.attrs['w:val'] ?? ilvlNode.attrs.val ?? '0', 10) || 0 : 0;
          if (numId !== '0') {
            listPrefix = nextListPrefix(numId, ilvl);
          }
        }
      }

      const pBdr = findChild(pPr, 'pBdr');
      if (pBdr) {
        const bottom = findChild(pBdr, 'bottom');
        const bVal = bottom ? (bottom.attrs['w:val'] ?? bottom.attrs.val ?? 'none') : 'none';
        if (bVal && bVal !== 'none' && bVal !== 'nil') {
          hasBottomRule = true;
        }
      }
    }

    const ctx = {
      spans: [],
      images: [],
      maxFontSize: 0,
      hasNonSpaceText: false,
      allTextBold: true,
    };

    await collectInlineNodes(pNode.children, ctx);

    const merged = coalesceSpans(ctx.spans);
    const plainText = merged.map((s) => s.text).join('');
    const blocks = [];

    if (plainText.trim()) {
      const hasNewline = plainText.includes('\n');

      if (!inTableCell && !listPrefix && !isQuote && headingLevel === 0 && !hasNewline) {
        if (ctx.maxFontSize >= 36) {
          headingLevel = 1;
        } else if (ctx.maxFontSize >= 30) {
          headingLevel = 2;
        } else if (ctx.maxFontSize >= 26 && ctx.hasNonSpaceText && ctx.allTextBold) {
          headingLevel = 3;
        }
      }

      const rendered = merged
        .map((span) => {
          if (span.raw) return span.text;
          if (headingLevel > 0) {
            return wrapStyledSpan({ ...span, bold: false });
          }
          return wrapStyledSpan(span);
        })
        .join('');

      if (inTableCell) {
        const cleanCell = rendered.replace(/\s*\n+\s*/g, ' ').trim();
        if (cleanCell) blocks.push({ kind: 'cell', text: cleanCell });
      } else if (headingLevel > 0) {
        const cleanHeading = rendered.replace(/\s*\n+\s*/g, ' ').trim();
        if (cleanHeading) {
          blocks.push({ kind: 'heading', text: `${'#'.repeat(headingLevel)} ${cleanHeading}` });
        }
      } else if (isQuote) {
        const quoteLines = rendered
          .trim()
          .split('\n')
          .map((l) => `> ${l.trimEnd()}`)
          .join('\n');
        blocks.push({ kind: 'quote', text: quoteLines });
      } else if (listPrefix) {
        const cleanItem = rendered.replace(/\s*\n+\s*/g, ' ').trim();
        if (cleanItem) {
          blocks.push({ kind: 'list', text: `${listPrefix}${cleanItem}` });
        }
      } else {
        const cleanPara = rendered.replace(/[ \t]+$/gm, '').trim();
        if (cleanPara) {
          blocks.push({ kind: 'para', text: cleanPara });
        }
      }
    } else if (!inTableCell && hasBottomRule && ctx.images.length === 0) {
      blocks.push({ kind: 'hr', text: '---' });
    }

    for (const imgMd of ctx.images) {
      blocks.push({ kind: 'image', text: imgMd });
    }

    return blocks;
  }

  async function renderTable(tblNode) {
    const rows = [];
    const trailingImages = [];

    for (const tr of findChildren(tblNode, 'tr')) {
      const cells = [];
      for (const tc of findChildren(tr, 'tc')) {
        const cellTexts = [];
        for (const child of tc.children) {
          if (child.type !== 'element') continue;
          if (child.local === 'p') {
            const pBlocks = await renderParagraph(child, { inTableCell: true });
            for (const b of pBlocks) {
              if (b.kind === 'image') trailingImages.push(b);
              else if (b.text) cellTexts.push(b.text);
            }
          }
        }
        const joined = cellTexts.join(' ').replace(/\|/g, '\\|').trim();
        cells.push(joined);
      }
      if (cells.length > 0) {
        rows.push(cells);
      }
    }

    const blocks = [];
    if (rows.length > 0) {
      const colCount = Math.max(...rows.map((r) => r.length), 0);
      if (colCount > 0) {
        const normalized = rows.map((r) => {
          const copy = r.slice();
          while (copy.length < colCount) copy.push('');
          return copy;
        });
        const header = `| ${normalized[0].join(' | ')} |`;
        const divider = `| ${Array(colCount).fill('---').join(' | ')} |`;
        const body = normalized.slice(1).map((r) => `| ${r.join(' | ')} |`);
        blocks.push({
          kind: 'table',
          text: [header, divider, ...body].join('\n'),
        });
      }
    }

    for (const img of trailingImages) {
      blocks.push(img);
    }
    return blocks;
  }

  const docTree = parseXml(docXml);
  const documentEl = findChild(docTree, 'document') || docTree;
  const bodyEl = findChild(documentEl, 'body') || documentEl;

  const allBlocks = [];

  async function walkBodyNodes(nodes) {
    for (const node of nodes) {
      if (node.type !== 'element') continue;
      if (node.local === 'p') {
        const blocks = await renderParagraph(node);
        allBlocks.push(...blocks);
      } else if (node.local === 'tbl') {
        const blocks = await renderTable(node);
        allBlocks.push(...blocks);
      } else if (node.local === 'sdt') {
        const sdtContent = findChild(node, 'sdtContent');
        if (sdtContent) await walkBodyNodes(sdtContent.children);
      }
    }
  }

  await walkBodyNodes(bodyEl.children);

  let out = '';
  for (let idx = 0; idx < allBlocks.length; idx++) {
    const curr = allBlocks[idx];
    if (idx > 0) {
      const prev = allBlocks[idx - 1];
      const sep = prev.kind === 'list' && curr.kind === 'list' ? '\n' : '\n\n';
      out += sep;
    }
    out += curr.text;
  }

  return {
    markdown: out.replace(/\n{3,}/g, '\n\n').trim(),
  };
}
