import test from 'node:test';
import assert from 'node:assert/strict';

import {
  HORIZONTAL_RULE,
  toMonospace,
  toSansBold,
  toSansBoldUpper,
  toSansItalic,
  toSerifBold,
  toSerifBoldItalic,
  toSerifItalic,
  toStrikethrough,
} from '../src/unicode-maps.js';
import {
  DEFAULT_OPTIONS,
  STRICT_OPTIONS,
  convertMarkdownToSkool,
  getStats,
  resolveOptions,
} from '../src/converter.js';

test('unicode-maps: HORIZONTAL_RULE is 30 box-drawing horizontal characters (U+2500)', () => {
  assert.equal(HORIZONTAL_RULE.length, 30);
  assert.equal(HORIZONTAL_RULE, '\u2500'.repeat(30));
  assert.equal(HORIZONTAL_RULE, '──────────────────────────────');
});

test('unicode-maps: digit rules across all styles', () => {
  assert.equal(toSansBoldUpper('Abc 0123456789'), '𝗔𝗕𝗖 𝟬𝟭𝟮𝟯𝟰𝟱𝟲𝟳𝟴𝟵');
  assert.equal(toSansBold('Abc 0123456789'), '𝗔𝗯𝗰 𝟬𝟭𝟮𝟯𝟰𝟱𝟲𝟳𝟴𝟵');
  assert.equal(toSerifBold('Abc 0123456789'), '𝐀𝐛𝐜 𝟎𝟏𝟐𝟑𝟒𝟓𝟔𝟕𝟖𝟗');
  assert.equal(toSansItalic('Abc 0123456789'), '𝘈𝘣𝘤 0123456789');
  assert.equal(toSerifItalic('Abc 0123456789'), '𝐴𝑏𝑐 0123456789');
  assert.equal(toSerifBoldItalic('Abc 0123456789'), '𝑨𝒃𝒄 0123456789');
  assert.equal(toMonospace('Abc 0123456789'), '𝙰𝚋𝚌 𝟶𝟷𝟸𝟹𝟺𝟻𝟼𝟽𝟾𝟿');
});

test('unicode-maps: lowercase italic h maps to U+210E Planck constant', () => {
  const italic = toSerifItalic('hello H');
  assert.equal(italic, '\u210e𝑒𝑙𝑙𝑜 𝐻');
  assert.equal(Array.from(italic)[0].codePointAt(0), 0x210e);
  assert.equal(toSerifItalic('abcdefghijklmnopqrstuvwxyz'), '𝑎𝑏𝑐𝑑𝑒𝑓𝑔\u210e𝑖𝑗𝑘𝑙𝑚𝑛𝑜𝑝𝑞𝑟𝑠𝑡𝑢𝑣𝑤𝑥𝑦𝑧');
});

test('unicode-maps: toStrikethrough adds U+0336 after each codepoint and preserves newlines', () => {
  assert.equal(toStrikethrough('ab\nc'), 'a\u0336b\u0336\nc\u0336');
  // Astral characters (emojis / math bold) are treated as single codepoints via Array.from
  assert.equal(toStrikethrough('🚀a'), '🚀\u0336a\u0336');
});

test('unicode-maps: preserves emojis and non-ASCII characters untouched', () => {
  assert.equal(toSansBoldUpper('🚀 Café 日本語!'), '🚀 𝗖𝗔𝗙é 日本語!');
  assert.equal(toSerifBold('🐦 bird_1 café'), '🐦 𝐛𝐢𝐫𝐝_𝟏 𝐜𝐚𝐟é');
  assert.equal(toSerifItalic('🐦 café'), '🐦 𝑐𝑎𝑓é');
});

test('resolveOptions: defaults, strict mode, and explicit overrides', () => {
  assert.deepEqual(resolveOptions(), DEFAULT_OPTIONS);
  assert.deepEqual(resolveOptions(undefined), DEFAULT_OPTIONS);
  assert.deepEqual(resolveOptions(null), DEFAULT_OPTIONS);
  assert.deepEqual(resolveOptions({ mode: 'strict' }), STRICT_OPTIONS);
  assert.deepEqual(resolveOptions({ mode: 'strict', bullets: true }), {
    ...STRICT_OPTIONS,
    bullets: true,
  });
  assert.deepEqual(resolveOptions({ bullets: false, stripFrontMatter: false }), {
    ...DEFAULT_OPTIONS,
    bullets: false,
    stripFrontMatter: false,
  });
});

test('parity: skoo.li baseline headings, emphasis, and horizontal divider', () => {
  const md = [
    '# Heading 1',
    '## Heading 2',
    '### Heading 3',
    '***bold italic 7*** and ___also 8___',
    '**bold 2** and __underbold 3__',
    '*italic h 4* and _underitalic h 5_',
    '---',
  ].join('\n');

  const expected = [
    '𝗛𝗘𝗔𝗗𝗜𝗡𝗚 𝟭',
    '𝐇𝐞𝐚𝐝𝐢𝐧𝐠 𝟐',
    '𝘏𝘦𝘢𝘥𝘪𝘯𝘨 3',
    '𝒃𝒐𝒍𝒅 𝒊𝒕𝒂𝒍𝒊𝒄 7 and 𝒂𝒍𝒔𝒐 8',
    '𝐛𝐨𝐥𝐝 𝟐 and 𝐮𝐧𝐝𝐞𝐫𝐛𝐨𝐥𝐝 𝟑',
    '𝑖𝑡𝑎𝑙𝑖𝑐 \u210e 4 and 𝑢𝑛𝑑𝑒𝑟𝑖𝑡𝑎𝑙𝑖𝑐 \u210e 5',
    '─'.repeat(30),
  ].join('\n');

  assert.equal(convertMarkdownToSkool(md, { mode: 'strict' }), expected);
  assert.equal(convertMarkdownToSkool(md), expected);
});

test('strict mode: disables enhanced syntax while keeping baseline parity', () => {
  const md = [
    '---',
    'title: Test',
    '---',
    '',
    '#### Heading 4',
    '- bullet item',
    '> quoted text',
    'Use `code` and ~~old~~ with [Link](https://example.com)',
  ].join('\n');

  const out = convertMarkdownToSkool(md, { mode: 'strict' });
  const lines = out.split('\n');
  assert.equal(lines[0], '─'.repeat(30));
  assert.equal(lines[1], 'title: Test');
  assert.equal(lines[2], '─'.repeat(30));
  assert.equal(lines[4], '#### Heading 4');
  assert.equal(lines[5], '- bullet item');
  assert.equal(lines[6], '> quoted text');
  assert.equal(lines[7], 'Use `code` and ~~old~~ with [Link](https://example.com)');
});

test('enhanced: YAML front-matter stripping toggle', () => {
  const md = [
    '---',
    'title: "My Hugo Post"',
    'date: 2026-12-04',
    'tags: [skool, birds]',
    '---',
    '',
    '# Hello World',
  ].join('\n');

  assert.equal(convertMarkdownToSkool(md), '𝗛𝗘𝗟𝗟𝗢 𝗪𝗢𝗥𝗟𝗗');

  const kept = convertMarkdownToSkool(md, { stripFrontMatter: false });
  assert.ok(kept.startsWith(`${HORIZONTAL_RULE}\ntitle: "My Hugo Post"`));

  // Two dividers separated by blank lines must NOT be mistaken for front matter
  const twoDividers = '---\n\nSection 1\n\n---';
  assert.equal(
    convertMarkdownToSkool(twoDividers),
    `${HORIZONTAL_RULE}\n\nSection 1\n\n${HORIZONTAL_RULE}`
  );
});

test('enhanced: H4 headings preserve case and support digits', () => {
  assert.equal(convertMarkdownToSkool('#### Step 4: Deploy'), '𝗦𝘁𝗲𝗽 𝟰: 𝗗𝗲𝗽𝗹𝗼𝘆');
  assert.equal(convertMarkdownToSkool('#### Step 4', { h4: false }), '#### Step 4');
});

test('enhanced: bullet lists (-, *, +) and nested indentation after divider check', () => {
  const md = [
    '---',
    '- Top dash',
    '* Top star',
    '+ Top plus',
    '  - Nested two spaces',
    '    * Deep four spaces',
    '\t- Nested tab with **bold**',
  ].join('\n');

  const expected = [
    HORIZONTAL_RULE,
    '• Top dash',
    '• Top star',
    '• Top plus',
    '  ◦ Nested two spaces',
    '    ◦ Deep four spaces',
    '  ◦ Nested tab with 𝐛𝐨𝐥𝐝',
  ].join('\n');

  assert.equal(convertMarkdownToSkool(md), expected);
});

test('enhanced: inline code and fenced code blocks protect inner Markdown', () => {
  assert.equal(
    convertMarkdownToSkool('Run `npm test` and `snake_case_1` and ``a ` b``'),
    'Run 𝚗𝚙𝚖 𝚝𝚎𝚜𝚝 and 𝚜𝚗𝚊𝚔𝚎_𝚌𝚊𝚜𝚎_𝟷 and 𝚊 ` 𝚋'
  );

  // 3- and 4-backtick inline code spans (e.g., showing ```mermaid inline)
  assert.equal(
    convertMarkdownToSkool('Use ```` ```mermaid ```` for diagrams and ```a `` b``` inline'),
    'Use ```𝚖𝚎𝚛𝚖𝚊𝚒𝚍 for diagrams and 𝚊 `` 𝚋 inline'
  );

  const fenced = [
    'Before',
    '```js',
    '# Not an H1',
    'const x = "**not bold**";',
    '---',
    '```',
    'After',
  ].join('\n');

  assert.equal(
    convertMarkdownToSkool(fenced),
    [
      'Before',
      toMonospace('# Not an H1\nconst x = "**not bold**";\n---'),
      'After',
    ].join('\n')
  );

  // When inlineCode is disabled, fenced blocks remain protected and plain
  assert.equal(convertMarkdownToSkool(fenced, { inlineCode: false }), fenced);
});

test('enhanced: links format label and keep URL plain ASCII (including in headings and bold)', () => {
  assert.equal(
    convertMarkdownToSkool('Visit [A Feather Together](https://afeathertogether.com/my_shop_page) now'),
    'Visit A Feather Together (https://afeathertogether.com/my_shop_page) now'
  );

  assert.equal(
    convertMarkdownToSkool('See [**Bold** *Link*](https://example.com/a_b) and [Wiki](https://en.wikipedia.org/wiki/Bird_(song))'),
    'See 𝐁𝐨𝐥𝐝 𝐿𝑖𝑛𝑘 (https://example.com/a_b) and Wiki (https://en.wikipedia.org/wiki/Bird_(song))'
  );

  assert.equal(
    convertMarkdownToSkool('**[Click Here](https://example.com/my_page)**'),
    '𝐂𝐥𝐢𝐜𝐤 𝐇𝐞𝐫𝐞 (https://example.com/my_page)'
  );

  assert.equal(
    convertMarkdownToSkool('# Read [My Guide](https://example.com/guide_v1) Today'),
    '𝗥𝗘𝗔𝗗 𝗠𝗬 𝗚𝗨𝗜𝗗𝗘 (https://example.com/guide_v1) 𝗧𝗢𝗗𝗔𝗬'
  );

  assert.equal(
    convertMarkdownToSkool('## Using `cli.js` on [GitHub](https://github.com/org/my_repo)'),
    '𝐔𝐬𝐢𝐧𝐠 𝚌𝚕𝚒.𝚓𝚜 𝐨𝐧 𝐆𝐢𝐭𝐇𝐮𝐛 (https://github.com/org/my_repo)'
  );
});

test('enhanced: strikethrough and blockquotes (including nested >>)', () => {
  assert.equal(convertMarkdownToSkool('~~old price~~ new'), 'o\u0336l\u0336d\u0336 \u0336p\u0336r\u0336i\u0336c\u0336e\u0336 new');
  assert.equal(
    convertMarkdownToSkool('> Quote **one**\n>> Nested quote\n> > Spaced nested\n> - Bullet inside'),
    '│ Quote 𝐨𝐧𝐞\n│ │ Nested quote\n│ │ Spaced nested\n│ • Bullet inside'
  );
});

test('enhanced: URL-safe underscores, snake_case identifiers, and spaced asterisks', () => {
  const md = [
    'URL: https://example.com/my_page_name?ref=a_b',
    'Var: birdnet_weekly_analysis and foo_bar_123',
    'Math: 3 * 4 * 5 = 60',
    'Valid: _italic_ and *also italic*',
  ].join('\n');

  const expected = [
    'URL: https://example.com/my_page_name?ref=a_b',
    'Var: birdnet_weekly_analysis and foo_bar_123',
    'Math: 3 * 4 * 5 = 60',
    'Valid: 𝑖𝑡𝑎𝑙𝑖𝑐 and 𝑎𝑙𝑠𝑜 𝑖𝑡𝑎𝑙𝑖𝑐',
  ].join('\n');

  assert.equal(convertMarkdownToSkool(md), expected);

  // Strict mode (urlSafeUnderscores: false) italicizes _page_ inside URL
  const strictUrl = convertMarkdownToSkool('https://example.com/my_page_name', { mode: 'strict' });
  assert.notEqual(strictUrl, 'https://example.com/my_page_name');
});

test('mixed bold + italic combinations', () => {
  assert.equal(
    convertMarkdownToSkool('**bold**, *italic*, and ***bold italic***'),
    '𝐛𝐨𝐥𝐝, 𝑖𝑡𝑎𝑙𝑖𝑐, and 𝒃𝒐𝒍𝒅 𝒊𝒕𝒂𝒍𝒊𝒄'
  );
  assert.equal(
    convertMarkdownToSkool('**bold *and italic* end**'),
    '𝐛𝐨𝐥𝐝 𝒂𝒏𝒅 𝒊𝒕𝒂𝒍𝒊𝒄 𝐞𝐧𝐝'
  );
  assert.equal(
    convertMarkdownToSkool('**bold *trailing***'),
    '𝐛𝐨𝐥𝐝 𝒕𝒓𝒂𝒊𝒍𝒊𝒏𝒈'
  );
  assert.equal(
    convertMarkdownToSkool('*italic **and bold** end*'),
    '𝑖𝑡𝑎𝑙𝑖𝑐 𝒂𝒏𝒅 𝒃𝒐𝒍𝒅 𝑒𝑛𝑑'
  );
  assert.equal(
    convertMarkdownToSkool('*italic **[Site](https://example.com/a_b)** end*'),
    '𝑖𝑡𝑎𝑙𝑖𝑐 𝑺𝒊𝒕𝒆 (https://example.com/a_b) 𝑒𝑛𝑑'
  );
});

test('line endings normalization, empty inputs, and emojis', () => {
  assert.equal(convertMarkdownToSkool(''), '');
  assert.equal(convertMarkdownToSkool(null), '');
  assert.equal(convertMarkdownToSkool(undefined), '');
  assert.equal(convertMarkdownToSkool('# Title\r\n**Bold** 🚀\rNext line'), '𝗧𝗜𝗧𝗟𝗘\n𝐁𝐨𝐥𝐝 🚀\nNext line');
});

test('getStats: handles empty string, astral Unicode symbols, emojis, and multiline text', () => {
  assert.deepEqual(getStats(''), { chars: 0, lines: 0, words: 0 });
  assert.deepEqual(getStats('   \n  '), { chars: 6, lines: 2, words: 0 });

  const styled = convertMarkdownToSkool('# Hi\n**156** 🚀');
  // Line 1: 𝗛𝗜 (2 chars)
  // Line 2: 𝟏𝟓𝟔 (3) + ' ' (1) + 🚀 (1) = 5 chars
  // Plus '\n' (1) = 8 codepoints (UTF-16 .length would be 14)
  assert.deepEqual(getStats(styled), { chars: 8, lines: 2, words: 3 });
});
