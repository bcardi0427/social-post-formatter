import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  FACEBOOK_HORIZONTAL_RULE,
  toSansBold,
  toSansBoldItalic,
  toSansItalic,
  toSerifBold,
  toSerifItalic,
  toUnderline,
} from '../src/unicode-maps.js';
import {
  convertMarkdownToSkool,
  convertSocialPost,
  extractMedia,
  getFacebookFoldInfo,
  isRtfInput,
  parseRtfToMarkdown,
} from '../src/converter.js';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLI_PATH = path.resolve(__dirname, '..', 'src', 'cli.js');
const SAMPLE_RTF_PATH = path.resolve(__dirname, '..', 'samples', 'sample-post.rtf');

// Valid 1x1 PNG encoded as hex for embedded RTF \pict\pngblip test
const TINY_PNG_HEX =
  '89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c020000000b4944415478da6364600000000600023081d02f0000000049454e44ae426082';

test('unicode-maps: FACEBOOK_HORIZONTAL_RULE, toSansBoldItalic, and toUnderline', () => {
  assert.equal(FACEBOOK_HORIZONTAL_RULE, '\u2501'.repeat(18));
  assert.equal(FACEBOOK_HORIZONTAL_RULE.length, 18);
  assert.equal(toSansBoldItalic('Abc 123'), '𝘼𝙗𝙘 123');
  assert.equal(toUnderline('ab\nc'), 'a\u0332b\u0332\nc\u0332');
});

test('rtf-parser: isRtfInput detects RTF accurately', () => {
  assert.equal(isRtfInput('{\\rtf1\\ansi Hello}'), true);
  assert.equal(isRtfInput('  {\\rtf1\\ansi Hello}'), true);
  assert.equal(isRtfInput('# Markdown Heading'), false);
  assert.equal(isRtfInput(''), false);
});

test('rtf-parser: parses headings, styles, mono font, lists, hyperlinks, cp1252, and Unicode surrogates', () => {
  const rtf = [
    '{\\rtf1\\ansi\\deff0',
    '{\\fonttbl{\\f0 Arial;}{\\f1 Consolas;}}',
    '{\\colortbl;\\red0\\green0\\blue0;}',
    '{\\info{\\title Secret Metadata}}',
    '\\pard\\fs36\\b Big Title\\b0\\fs24\\par',
    'Here\\\'92s \\b bold\\b0 , \\i italic\\i0 , \\ul under\\ulnone , \\strike old\\strike0 , \\f1 code_1\\f0 , and \\u-10179?\\u-8576?\\par',
    '\\bullet  First bullet\\par',
    '{\\pntext \\\'95\\tab}Second bullet\\par',
    'Visit {\\field{\\*\\fldinst{HYPERLINK "https://example.com/my_page"}}{\\fldrslt{My Guide}}}\\par',
    'En\\endash dash and em\\emdash dash\\par',
    '}',
  ].join('\n');

  const { markdown } = parseRtfToMarkdown(rtf);

  assert.ok(!markdown.includes('Secret Metadata'));
  assert.ok(markdown.includes('# Big Title'));
  assert.ok(markdown.includes('Here\u2019s **bold**, *italic*, <u>under</u>, ~~old~~, `code_1`, and 🚀'));
  assert.ok(markdown.includes('- First bullet'));
  assert.ok(markdown.includes('- Second bullet'));
  assert.ok(markdown.includes('Visit [My Guide](https://example.com/my_page)'));
  assert.ok(markdown.includes('En\u2013dash and em\u2014dash'));
});

test('rtf-parser: extracts embedded \\pict\\pngblip images into extractMedia', () => {
  const rtf = `{\\rtf1\\ansi\\deff0
{\\fonttbl{\\f0 Arial;}}
\\pard\\b Image Test\\b0\\par
{\\pict\\pngblip\\picw1\\pich1 ${TINY_PNG_HEX}}
\\par
Done!\\par
}`;

  const media = extractMedia(rtf, { baseName: 'word-doc.rtf' });
  assert.equal(media.images.length, 1);
  assert.equal(media.images[0].kind, 'data');
  assert.equal(media.images[0].filename, 'word-doc-image-1.png');
  assert.ok(media.images[0].src.startsWith('data:image/png;base64,'));

  const converted = convertMarkdownToSkool(rtf, { mediaBaseName: 'word-doc.rtf' });
  assert.ok(converted.includes('[📷 Attach Image 1 (RTF Image 1): word-doc-image-1.png]'));
});

test('facebook mode: Sans-Serif default, Classic Serif override, Label — URL, 18x divider, and #tag/@mention safety', () => {
  const md = [
    '# Launch #AI with @Skool',
    '## Section 2',
    'Check **bold**, *italic*, ***both***, and <u>under</u>!',
    'Read [Docs](https://example.com/page#section_1) or [https://bare.example.com](https://bare.example.com).',
    '---',
  ].join('\n');

  const fbSans = convertSocialPost(md, { target: 'facebook' });
  const lines = fbSans.split('\n');

  assert.equal(lines[0], '𝗟𝗔𝗨𝗡𝗖𝗛 #AI 𝗪𝗜𝗧𝗛 @Skool');
  assert.equal(lines[1], toSansBold('Section 2'));
  assert.ok(lines[2].includes(toSansBold('bold')));
  assert.ok(lines[2].includes(toSansItalic('italic')));
  assert.ok(lines[2].includes(toSansBoldItalic('both')));
  assert.ok(lines[2].includes(toUnderline('under')));
  assert.ok(lines[3].includes('Docs \u2014 https://example.com/page#section_1'));
  assert.ok(lines[3].includes('or https://bare.example.com.'));
  assert.equal(lines[4], FACEBOOK_HORIZONTAL_RULE);

  const fbSerif = convertSocialPost(md, { target: 'facebook', fontStyle: 'serif' });
  const serifLines = fbSerif.split('\n');
  assert.equal(serifLines[1], toSerifBold('Section 2'));
  assert.ok(serifLines[2].includes(toSerifBold('bold')));
  assert.ok(serifLines[2].includes(toSerifItalic('italic')));
});

test('getFacebookFoldInfo distinguishes short vs folding posts', () => {
  const short = getFacebookFoldInfo('Short hook line!');
  assert.equal(short.folds, false);

  const longLines = getFacebookFoldInfo('1\n2\n3\n4\n5');
  assert.equal(longLines.folds, true);
  assert.ok(longLines.label.includes('See more'));

  const longChars = getFacebookFoldInfo('a'.repeat(160));
  assert.equal(longChars.folds, true);
});

test('CLI end-to-end: converts sample-post.rtf to Facebook Unicode', async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    [CLI_PATH, SAMPLE_RTF_PATH, '--fb'],
    { encoding: 'utf8', timeout: 15000 }
  );

  assert.ok(stdout.includes('𝗪𝗘𝗘𝗞𝗟𝗬 𝗖𝗢𝗠𝗠𝗨𝗡𝗜𝗧𝗬 𝗨𝗣𝗗𝗔𝗧𝗘'));
  assert.ok(stdout.includes(toSansBold('bold text')));
  assert.ok(stdout.includes(toSansItalic('italic emphasis')));
  assert.ok(stdout.includes('#Skool'));
  assert.ok(stdout.includes('#Facebook'));
  assert.ok(stdout.includes('@Community'));
  assert.ok(stdout.includes('Skool & Social Post Formatter \u2014 https://skool.bcardi.org'));
  assert.ok(stdout.includes(FACEBOOK_HORIZONTAL_RULE));
});
