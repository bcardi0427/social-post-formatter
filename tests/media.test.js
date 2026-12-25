import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  convertMarkdownToSkool,
  extractMedia,
  formatMediaPlaceholder,
  sanitizeBaseName,
} from '../src/converter.js';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLI_PATH = path.resolve(__dirname, '..', 'src', 'cli.js');

// Valid 1x1 transparent PNG (67 bytes)
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

test('sanitizeBaseName strips extensions and normalizes unsafe characters', () => {
  assert.equal(sanitizeBaseName('my post (v2).md'), 'my-post-v2');
  assert.equal(sanitizeBaseName('2026-12-04-skool-comment.markdown'), '2026-12-04-skool-comment');
  assert.equal(sanitizeBaseName('   '), 'skool-post');
  assert.equal(sanitizeBaseName(null), 'skool-post');
});

test('extractMedia respects stripFrontMatter option and classifies image sources', () => {
  const md = [
    '---',
    'title: "Diagram Test"',
    '---',
    '',
    '# Title',
    '',
    '![Local](assets/chart.JPEG)',
    '',
    '![DataSvg](data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E)',
    '',
    '<img src="https://cdn.example.com/photo.png?size=large#hero" alt="Hero">',
  ].join('\n');

  const result = extractMedia(md, { baseName: 'my-doc.md', stripFrontMatter: false });
  assert.equal(result.items.length, 3);
  assert.equal(result.images[0].kind, 'local');
  assert.equal(result.images[0].filename, 'my-doc-image-1.jpeg');
  assert.equal(result.images[1].kind, 'data');
  assert.equal(result.images[1].filename, 'my-doc-image-2.svg');
  assert.equal(result.images[2].kind, 'remote');
  assert.equal(result.images[2].filename, 'my-doc-image-3.png');
  assert.equal(result.images[2].alt, 'Hero');
});

test('extractMedia ignores non-mermaid fences and inline code while preserving document order', () => {
  const md = [
    '---',
    'title: "Order Test"',
    '---',
    '',
    'Example inline code: `![not_image](fake.png)`',
    '',
    '```js',
    'const s = "![js_fake](fake2.jpg)";',
    '```',
    '',
    '```mermaid',
    'flowchart TD',
    '  A --> B',
    '```',
    '',
    '![Remote Hero](https://example.com/hero_banner.webp "Hero")',
    '',
    '[![Linked Diagram](<./my images/step_one.png>)](https://example.com/details)',
    '',
    '<img src="data:image/jpeg;base64,/9j/4AAQ" alt="Snapshot">',
    '',
    '```MERMAID',
    'sequenceDiagram',
    '  Alice->>Bob: Hello',
    '```',
  ].join('\n');

  const { items, mermaidBlocks, images } = extractMedia(md, { baseName: 'weekly_update.md' });

  assert.equal(items.length, 5);
  assert.equal(mermaidBlocks.length, 2);
  assert.equal(images.length, 3);

  assert.deepEqual(
    items.map((item) => ({
      order: item.order,
      type: item.type,
      filename: item.filename,
      kind: item.kind,
    })),
    [
      { order: 1, type: 'mermaid', filename: 'weekly_update-mermaid-1.png', kind: undefined },
      { order: 2, type: 'image', filename: 'weekly_update-image-1.webp', kind: 'remote' },
      { order: 3, type: 'image', filename: 'weekly_update-image-2.png', kind: 'local' },
      { order: 4, type: 'image', filename: 'weekly_update-image-3.jpg', kind: 'data' },
      { order: 5, type: 'mermaid', filename: 'weekly_update-mermaid-2.png', kind: undefined },
    ]
  );

  assert.equal(images[0].alt, 'Remote Hero');
  assert.equal(images[0].src, 'https://example.com/hero_banner.webp');
  assert.equal(images[1].alt, 'Linked Diagram');
  assert.equal(images[1].src, './my images/step_one.png');
  assert.equal(images[2].alt, 'Snapshot');
});

test('convertMarkdownToSkool replaces Mermaid and images with Skool placeholders in Enhanced mode only', () => {
  const md = [
    '# Post Title',
    '',
    '```mermaid',
    'flowchart LR',
    '  A --> B',
    '```',
    '',
    'See ![Bird_Chart](charts/bird_counts_v1.png) and [![Logo](logo.svg)](https://example.com) and <img src="pic.jpg" alt="Pic">.',
    '',
    'Inline `![not_extracted](x.png)` stays code.',
  ].join('\n');

  const enhanced = convertMarkdownToSkool(md, { mediaBaseName: 'bird-report.md' });
  assert.ok(enhanced.includes('[📷 Attach Diagram 1: bird-report-mermaid-1.png]'));
  assert.ok(enhanced.includes('[📷 Attach Image 1 (Bird_Chart): bird-report-image-1.png]'));
  assert.ok(enhanced.includes('[📷 Attach Image 2 (Logo): bird-report-image-2.svg] (https://example.com)'));
  assert.ok(enhanced.includes('[📷 Attach Image 3 (Pic): bird-report-image-3.jpg]'));
  assert.ok(enhanced.includes('![𝚗𝚘𝚝_𝚎𝚡𝚝𝚛𝚊𝚌𝚝𝚎𝚍](𝚡.𝚙𝚗𝚐)'));
  // Filename underscores inside placeholders must NOT be italicized
  assert.ok(!enhanced.includes('𝑐ℎ𝑎𝑟𝑡'));

  const strict = convertMarkdownToSkool(md, { mode: 'strict' });
  assert.ok(!strict.includes('Attach Diagram'));
  assert.ok(strict.includes('flowchart LR'));

  const disabled = convertMarkdownToSkool(md, { extractMedia: false });
  assert.ok(!disabled.includes('Attach Diagram'));
  assert.ok(disabled.includes('![Bird_Chart](charts/bird_counts_v1.png)'));
});

test('formatMediaPlaceholder formats diagram and image labels cleanly', () => {
  assert.equal(
    formatMediaPlaceholder({ type: 'mermaid', index: 2, filename: 'post-mermaid-2.png' }),
    '[📷 Attach Diagram 2: post-mermaid-2.png]'
  );
  assert.equal(
    formatMediaPlaceholder({ type: 'image', index: 1, alt: '', filename: 'post-image-1.png' }),
    '[📷 Attach Image 1: post-image-1.png]'
  );
});

test('CLI end-to-end: renders Mermaid diagram to PNG and exports local + data-URI images', async (t) => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'skool-cli-media-'));
  t.after(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  const tinyPngBuf = Buffer.from(TINY_PNG_BASE64, 'base64');
  const localImgPath = path.join(tempDir, 'tiny.png');
  await fs.writeFile(localImgPath, tinyPngBuf);

  const mdPath = path.join(tempDir, 'test-post.md');
  const outMediaDir = path.join(tempDir, 'exported-media');

  const mdContent = [
    '# Mermaid & Image CLI Test',
    '',
    '```mermaid',
    'flowchart TD',
    '  Start[Markdown] --> Render[Headless PNG]',
    '  Render --> Skool[Upload to Skool]',
    '```',
    '',
    '![Local Icon](./tiny.png)',
    '',
    `![Inline Badge](data:image/png;base64,${TINY_PNG_BASE64})`,
  ].join('\n');

  await fs.writeFile(mdPath, mdContent, 'utf8');

  const { stdout, stderr } = await execFileAsync(
    process.execPath,
    [CLI_PATH, mdPath, '--media-dir', outMediaDir],
    { encoding: 'utf8', timeout: 30000 }
  );

  assert.ok(stdout.includes('[📷 Attach Diagram 1: test-post-mermaid-1.png]'));
  assert.ok(stdout.includes('[📷 Attach Image 1 (Local Icon): test-post-image-1.png]'));
  assert.ok(stdout.includes('[📷 Attach Image 2 (Inline Badge): test-post-image-2.png]'));
  assert.ok(stderr.includes('Saved 3 uploadable media file(s)'));

  const mermaidPng = await fs.readFile(path.join(outMediaDir, 'test-post-mermaid-1.png'));
  // Valid PNG magic header: 89 50 4E 47 0D 0A 1A 0A
  assert.deepEqual(
    Array.from(mermaidPng.subarray(0, 8)),
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  );
  assert.ok(mermaidPng.length > 2000, `Expected Mermaid PNG > 2000 bytes, got ${mermaidPng.length}`);

  const copiedLocal = await fs.readFile(path.join(outMediaDir, 'test-post-image-1.png'));
  const copiedDataUri = await fs.readFile(path.join(outMediaDir, 'test-post-image-2.png'));
  assert.deepEqual(copiedLocal, tinyPngBuf);
  assert.deepEqual(copiedDataUri, tinyPngBuf);
});
