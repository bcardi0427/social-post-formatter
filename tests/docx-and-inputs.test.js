import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

import {
  isDocxBuffer,
  isDocxFilename,
  parseDocxToMarkdown,
} from '../src/docx-parser.js';
import {
  htmlToMarkdown,
  isHtmlInput,
  isMermaidInput,
  isRtfInput,
} from '../src/rtf-parser.js';
import {
  OBSIDIAN_IMAGE_REGEX,
  extractMedia,
  sanitizeBaseName,
} from '../src/media.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SAMPLE_DOCX_PATH = path.resolve(__dirname, '..', 'samples', 'sample-post.docx');

// Valid 1x1 PNG (68 bytes)
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/**
 * Computes standard IEEE 802.3 CRC-32 for valid PKZIP headers.
 *
 * @param {Uint8Array} buf
 * @returns {number}
 */
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Pure Node PKZIP builder helper for constructing valid `.docx` archives in tests.
 *
 * @param {Array<{ name: string, data: string | Uint8Array, method?: 0 | 8 }>} files
 * @returns {Buffer}
 */
export function buildZipBuffer(files) {
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const rawData =
      typeof file.data === 'string' ? Buffer.from(file.data, 'utf8') : Buffer.from(file.data);
    const method = file.method ?? 8;
    const compressed = method === 8 ? zlib.deflateRawSync(rawData) : rawData;
    const crc = crc32(rawData);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8); // Compression method
    localHeader.writeUInt16LE(0x4000, 10); // Mod time
    localHeader.writeUInt16LE(0x5999, 12); // Mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const cenHeader = Buffer.alloc(46);
    cenHeader.writeUInt32LE(0x02014b50, 0); // Central directory file header signature
    cenHeader.writeUInt16LE(20, 4); // Version made by
    cenHeader.writeUInt16LE(20, 6); // Version needed
    cenHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    cenHeader.writeUInt16LE(method, 10);
    cenHeader.writeUInt16LE(0x4000, 12);
    cenHeader.writeUInt16LE(0x5999, 14);
    cenHeader.writeUInt32LE(crc, 16);
    cenHeader.writeUInt32LE(compressed.length, 20);
    cenHeader.writeUInt32LE(rawData.length, 24);
    cenHeader.writeUInt16LE(nameBuf.length, 28);
    cenHeader.writeUInt16LE(0, 30); // Extra len
    cenHeader.writeUInt16LE(0, 32); // Comment len
    cenHeader.writeUInt16LE(0, 34); // Disk start
    cenHeader.writeUInt16LE(0, 36); // Internal attrs
    cenHeader.writeUInt32LE(0, 38); // External attrs
    cenHeader.writeUInt32LE(localOffset, 42);

    centralParts.push(cenHeader, nameBuf);
    localOffset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(localOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function buildMinimalDocxBuffer({
  documentXml,
  relsXml = '',
  numberingXml = '',
  stylesXml = '',
  media = [],
  method = 8,
}) {
  const entries = [
    {
      name: '[Content_Types].xml',
      method,
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      method,
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    },
    {
      name: 'word/document.xml',
      method,
      data: documentXml,
    },
  ];

  if (relsXml) {
    entries.push({ name: 'word/_rels/document.xml.rels', method, data: relsXml });
  }
  if (numberingXml) {
    entries.push({ name: 'word/numbering.xml', method, data: numberingXml });
  }
  if (stylesXml) {
    entries.push({ name: 'word/styles.xml', method, data: stylesXml });
  }
  for (const item of media) {
    entries.push({ name: item.name, method: item.method ?? 0, data: item.data });
  }

  return buildZipBuffer(entries);
}

test('docx-parser: isDocxBuffer and isDocxFilename validate magic bytes and extensions', () => {
  const zipLocal = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
  const zipEmpty = new Uint8Array([0x50, 0x4b, 0x05, 0x06, 0x00, 0x00]);
  const padded = new Uint8Array([0xff, 0xff, 0x50, 0x4b, 0x03, 0x04, 0x00]);
  const slicedView = padded.subarray(2);

  assert.equal(isDocxBuffer(zipLocal), true);
  assert.equal(isDocxBuffer(zipLocal.buffer), true);
  assert.equal(isDocxBuffer(Buffer.from(zipEmpty)), true);
  assert.equal(isDocxBuffer(slicedView), true);

  assert.equal(isDocxBuffer(new Uint8Array([0x50, 0x4b, 0x03])), false);
  assert.equal(isDocxBuffer(Buffer.from('# Markdown heading', 'utf8')), false);
  assert.equal(isDocxBuffer(null), false);
  assert.equal(isDocxBuffer('post.docx'), false);

  assert.equal(isDocxFilename('weekly-update.docx'), true);
  assert.equal(isDocxFilename('  Draft.DOCX '), true);
  assert.equal(isDocxFilename('legacy.doc'), false);
  assert.equal(isDocxFilename('notes.md'), false);
  assert.equal(isDocxFilename(null), false);
});

test('docx-parser: parses samples/sample-post.docx (headings, inline styles, lists, links, table, tags, and embedded PNG)', async () => {
  const docxBuf = await fs.readFile(SAMPLE_DOCX_PATH);
  assert.equal(isDocxBuffer(docxBuf), true);

  const { markdown } = await parseDocxToMarkdown(docxBuf);

  assert.ok(markdown.includes('# Weekly Creator Update'), `Missing H1 in:\n${markdown}`);
  assert.ok(markdown.includes('## Key Highlights'), `Missing H2 in:\n${markdown}`);
  assert.ok(markdown.includes('**bold**'), `Missing bold in:\n${markdown}`);
  assert.ok(markdown.includes('*italic*'), `Missing italic in:\n${markdown}`);
  assert.ok(markdown.includes('<u>underline</u>'), `Missing underline in:\n${markdown}`);
  assert.ok(markdown.includes('~~strikethrough~~'), `Missing strikethrough in:\n${markdown}`);
  assert.ok(markdown.includes('`npm test`'), `Missing monospace inline code in:\n${markdown}`);
  assert.ok(markdown.includes('#LinkedIn'), `Missing #LinkedIn hashtag in:\n${markdown}`);
  assert.ok(markdown.includes('$NVDA'), `Missing $NVDA cashtag in:\n${markdown}`);

  // Bullet list items & clickable hyperlink
  assert.ok(/^- .+/m.test(markdown), `Missing bullet list items in:\n${markdown}`);
  assert.ok(
    markdown.includes('](https://socialpostformatter.app)'),
    `Missing hyperlink in:\n${markdown}`
  );

  // 2-column GFM table
  assert.ok(/\| .+ \| .+ \|\n\| --- \| --- \|\n\| .+ \| .+ \|/.test(markdown), `Missing GFM table in:\n${markdown}`);

  // Embedded 1x1 PNG -> base64 data URI -> detected by extractMedia
  assert.ok(
    markdown.includes(`![Word Image 1](data:image/png;base64,${TINY_PNG_BASE64})`),
    `Missing embedded PNG data URI in:\n${markdown}`
  );

  const media = extractMedia(markdown, { baseName: 'sample-post.docx' });
  assert.equal(media.images.length, 1);
  assert.equal(media.images[0].kind, 'data');
  assert.equal(media.images[0].alt, 'Word Image 1');
  assert.equal(media.images[0].filename, 'sample-post-image-1.png');
});

test('docx-parser: handles run coalescing, nested numbered lists, blockquotes, font-size headings, XML entities, and stored entries', async () => {
  const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="10">
    <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/></w:lvl>
    <w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl>
  </w:abstractNum>
  <w:num w:numId="5"><w:abstractNumId w:val="10"/></w:num>
</w:numbering>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="/word/media/vml.png"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            xmlns:v="urn:schemas-microsoft-com:vml">
  <w:body>
    <w:p>
      <w:r><w:rPr><w:sz w:val="36"/><w:b/></w:rPr><w:t>Size Heading &amp; &#x1F680;</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:rPr><w:b/></w:rPr><w:t>Split </w:t></w:r>
      <w:r><w:rPr><w:b/></w:rPr><w:t>bold </w:t></w:r>
      <w:r><w:t>normal &lt;tag&gt;</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:pStyle w:val="Quote"/></w:pPr>
      <w:r><w:t>Ship client-side tools &quot;fast&quot;.</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="5"/></w:numPr></w:pPr>
      <w:r><w:t>Step One</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="5"/></w:numPr></w:pPr>
      <w:r><w:t>Nested detail</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="5"/></w:numPr></w:pPr>
      <w:r><w:t>Step Two</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:pict><v:shape><v:imagedata r:id="rId9"/></v:shape></w:pict></w:r>
    </w:p>
  </w:body>
</w:document>`;

  const buf = buildMinimalDocxBuffer({
    documentXml,
    relsXml,
    numberingXml,
    method: 0, // Test uncompressed (stored) ZIP method 0 as well
    media: [{ name: 'word/media/vml.png', method: 0, data: Buffer.from(TINY_PNG_BASE64, 'base64') }],
  });

  // Pass ArrayBuffer directly to verify ArrayBuffer input contract
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const { markdown } = await parseDocxToMarkdown(arrayBuffer);

  assert.ok(markdown.includes('# Size Heading & 🚀'));
  assert.ok(markdown.includes('**Split bold** normal <tag>'));
  assert.ok(markdown.includes('> Ship client-side tools "fast".'));
  assert.ok(markdown.includes('1. Step One\n  - Nested detail\n2. Step Two'));
  assert.ok(markdown.includes(`![Word Image 1](data:image/png;base64,${TINY_PNG_BASE64})`));
});

test('rtf-parser: isHtmlInput and pure-JS htmlToMarkdown convert HTML documents in Node', () => {
  assert.equal(isHtmlInput('<!DOCTYPE html><html><body>Hi</body></html>'), true);
  assert.equal(isHtmlInput('  <html lang="en"><body>Hi</body></html>'), true);
  assert.equal(isHtmlInput('<body><p>Fragment</p></body>'), true);
  assert.equal(isHtmlInput('# Markdown with <img src="x.png">'), false);
  assert.equal(isRtfInput('<!DOCTYPE html>'), false);

  const html = `<!DOCTYPE html>
<html>
<head>
  <title>Ignored Head Title</title>
  <style>body { color: red; }</style>
  <script>window.evil = "1 < 2 && 3 > 1";</script>
</head>
<body>
  <h1>Launch &mdash; Update &#x1F525;</h1>
  <p>Testing <strong>bold</strong>, <em>italic</em>, <u>under</u>, <del>old</del>,
     <span style="font-weight:700;font-style:italic">styled</span>,
     and <code>npx test</code> &amp; &#39;quotes&#39;.</p>
  <blockquote>Ship zero-dependency code.</blockquote>
  <ul>
    <li>First item
      <ol>
        <li>Sub one</li>
        <li>Sub two</li>
      </ol>
    </li>
    <li>Visit <a href="https://socialpostformatter.app">Social Post Formatter</a></li>
  </ul>
  <pre><code class="language-js">function demo() {
  return true;
}</code></pre>
  <p><img src="https://example.com/banner.png" alt="Launch Banner"></p>
  <table>
    <thead>
      <tr><th>Platform</th><th>Limit</th></tr>
    </thead>
    <tbody>
      <tr><td>LinkedIn</td><td>3,000 | chars</td></tr>
      <tr><td>X</td><td>280</td></tr>
    </tbody>
  </table>
  <hr>
</body>
</html>`;

  const md = htmlToMarkdown(html);

  assert.ok(!md.includes('Ignored Head Title'));
  assert.ok(!md.includes('window.evil'));
  assert.ok(!md.includes('color: red'));

  assert.ok(md.includes('# Launch \u2014 Update 🔥'));
  assert.ok(
    md.includes(
      "Testing **bold**, *italic*, <u>under</u>, ~~old~~, ***styled***, and `npx test` & 'quotes'."
    ),
    `Unexpected inline formatting:\n${md}`
  );
  assert.ok(md.includes('> Ship zero-dependency code.'));
  assert.ok(md.includes('- First item\n  1. Sub one\n  2. Sub two'));
  assert.ok(md.includes('- Visit [Social Post Formatter](https://socialpostformatter.app)'));
  assert.ok(md.includes('```js\nfunction demo() {\n  return true;\n}\n```'));
  assert.ok(md.includes('![Launch Banner](https://example.com/banner.png)'));
  assert.ok(
    md.includes('| Platform | Limit |\n| --- | --- |\n| LinkedIn | 3,000 \\| chars |\n| X | 280 |')
  );
  assert.ok(md.includes('---'));

  // extractMedia directly on HTML input extracts images automatically
  const media = extractMedia(html, { baseName: 'export.html' });
  assert.equal(media.images.length, 1);
  assert.equal(media.images[0].src, 'https://example.com/banner.png');
  assert.equal(media.images[0].alt, 'Launch Banner');
  assert.equal(media.images[0].filename, 'export-image-1.png');
});

test('rtf-parser & media: isMermaidInput and extractMedia support standalone .mmd diagrams', () => {
  const mmd = `
%% Architecture overview
%%{init: {'theme': 'neutral'}}%%
flowchart LR
  Input[DOCX / HTML / MMD] --> Parser[Client-Side Parser]
  Parser --> Social[7 Social Platforms]
`;

  assert.equal(isMermaidInput(mmd), true);
  assert.equal(isMermaidInput('sequenceDiagram\n  Alice->>Bob: Hi'), true);
  assert.equal(isMermaidInput('stateDiagram-v2\n  [*] --> Ready'), true);
  assert.equal(isMermaidInput('xychart-beta\n  title "Sales"'), true);
  assert.equal(isMermaidInput('# Heading\nflowchart LR\n  A --> B'), false);
  assert.equal(isMermaidInput('```mermaid\nflowchart LR\n```'), false);

  const extracted = extractMedia(mmd, { baseName: 'pipeline.mmd' });
  assert.equal(extracted.mermaidBlocks.length, 1);
  assert.equal(extracted.images.length, 0);
  assert.equal(extracted.mermaidBlocks[0].filename, 'pipeline-mermaid-1.png');
  assert.ok(extracted.mermaidBlocks[0].code.includes('flowchart LR'));
});

test('media: OBSIDIAN_IMAGE_REGEX, sanitizeBaseName new extensions, and ordered Obsidian ![[...]] extraction', () => {
  assert.equal(sanitizeBaseName('draft.docx'), 'draft');
  assert.equal(sanitizeBaseName('page.html'), 'page');
  assert.equal(sanitizeBaseName('page.htm'), 'page');
  assert.equal(sanitizeBaseName('flow.mmd'), 'flow');
  assert.equal(sanitizeBaseName('flow.mermaid'), 'flow');
  assert.ok(OBSIDIAN_IMAGE_REGEX instanceof RegExp);

  const obsidianDoc = [
    '# Obsidian Vault Note',
    '',
    'Inline code `![[ignored.png]]` is skipped.',
    '',
    'First embed: ![[chart.png]]',
    '',
    'Standard Markdown: ![Hero](https://example.com/hero.webp)',
    '',
    'Aliased embed: ![[diagrams/funnel.svg|Custom Alt]]',
  ].join('\n');

  const { items, images } = extractMedia(obsidianDoc, { baseName: 'vault-note.md' });
  assert.equal(items.length, 3);
  assert.equal(images.length, 3);

  assert.deepEqual(
    images.map((img) => ({
      order: img.order,
      src: img.src,
      alt: img.alt,
      kind: img.kind,
      filename: img.filename,
    })),
    [
      {
        order: 1,
        src: 'chart.png',
        alt: 'chart.png',
        kind: 'local',
        filename: 'vault-note-image-1.png',
      },
      {
        order: 2,
        src: 'https://example.com/hero.webp',
        alt: 'Hero',
        kind: 'remote',
        filename: 'vault-note-image-2.webp',
      },
      {
        order: 3,
        src: 'diagrams/funnel.svg',
        alt: 'Custom Alt',
        kind: 'local',
        filename: 'vault-note-image-3.svg',
      },
    ]
  );
});
