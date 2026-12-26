import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SLIDES,
  SLIDE_FORMATS,
  SLIDE_THEMES,
  buildSlidePages,
  parseInlineRuns,
  parseMarkdownForSlides,
  wrapTextByChars,
} from '../src/slide-renderer.js';

test('slide-renderer: exposes IG 4:5, TikTok 9:16, and Square 1:1 formats + 3 themes', () => {
  assert.equal(SLIDE_FORMATS.ig.width, 1080);
  assert.equal(SLIDE_FORMATS.ig.height, 1350);
  assert.equal(SLIDE_FORMATS.tt.width, 1080);
  assert.equal(SLIDE_FORMATS.tt.height, 1920);
  assert.equal(SLIDE_FORMATS.sq.width, 1080);
  assert.equal(SLIDE_FORMATS.sq.height, 1080);

  assert.ok(SLIDE_THEMES.dark);
  assert.ok(SLIDE_THEMES.light);
  assert.ok(SLIDE_THEMES.gradient);
});

test('slide-renderer: strips YAML front matter, cleans Obsidian & Markdown inline syntax', () => {
  const md = [
    '---',
    'title: Ignore Me',
    '---',
    '',
    '# **Big** Launch',
    'Check [[My Page|Custom Label]] and ==highlight== plus [Guide](https://example.com).',
    '- Item with `code` and *italic*',
    '> A short quote',
    '```mermaid',
    'graph TD; A-->B;',
    '```',
  ].join('\n');

  const blocks = parseMarkdownForSlides(md);
  assert.equal(blocks[0].type, 'h1');
  assert.equal(blocks[0].text, 'Big Launch');
  assert.equal(blocks[1].type, 'p');
  assert.equal(blocks[1].text, 'Check Custom Label and highlight plus Guide.');
  assert.equal(blocks[2].type, 'bullet');
  assert.equal(blocks[2].text, 'Item with code and italic');
  assert.equal(blocks[3].type, 'quote');
  assert.equal(blocks[3].text, 'A short quote');
  // Mermaid source should not appear on text slide cards
  assert.ok(!blocks.some((b) => b.text.includes('graph TD')));
});

test('slide-renderer: paginates long posts and caps at MAX_SLIDES with truncated flag', () => {
  const longDoc = Array.from(
    { length: 25 },
    (_, i) => `## Slide Section ${i + 1}\n\nThis is a clear creator tip number ${i + 1} written with enough words to fill out a slide card cleanly.\n\n---`
  ).join('\n\n');

  const result = buildSlidePages(longDoc, { format: 'ig', maxSlides: MAX_SLIDES });
  assert.equal(result.pages.length, MAX_SLIDES);
  assert.equal(result.truncated, true);
  assert.ok(result.totalBeforeCap > MAX_SLIDES);
  assert.equal(result.pages[0].index, 1);
  assert.equal(result.pages[0].total, MAX_SLIDES);
  assert.equal(result.pages[9].index, MAX_SLIDES);
});

test('slide-renderer: wrapTextByChars breaks at word boundaries', () => {
  const lines = wrapTextByChars('one two three four five six', 10);
  assert.deepEqual(lines, ['one two', 'three four', 'five six']);
});

test('slide-renderer: parseInlineRuns preserves bold, italic, bold+italic, code, underline, and strike', () => {
  const runs = parseInlineRuns(
    'Plain **Tiktok** and **Instagram** for ***Facebook*** with *tip*, `cli`, <u>note</u>, and ~~old~~.'
  );
  const byText = (t) => runs.find((r) => r.text === t);
  assert.equal(byText('Tiktok')?.bold, true);
  assert.equal(byText('Tiktok')?.italic, false);
  assert.equal(byText('Instagram')?.bold, true);
  assert.equal(byText('Facebook')?.bold, true);
  assert.equal(byText('Facebook')?.italic, true);
  assert.equal(byText('tip')?.italic, true);
  assert.equal(byText('cli')?.code, true);
  assert.equal(byText('note')?.underline, true);
  assert.equal(byText('old')?.strike, true);
});
