import test from 'node:test';
import assert from 'node:assert/strict';

import {
  toMonospace,
  toSansBold,
  toSansBoldUpper,
  toSansItalic,
  toSerifBold,
} from '../src/unicode-maps.js';

import {
  DEFAULT_OPTIONS,
  PLATFORM_ORDER,
  PLATFORM_PROFILES,
  STRICT_OPTIONS,
  convertMarkdownToSkool,
  convertSocialPost,
  countHashtags,
  countWeightedChars,
  getPlatformDiagnostics,
  getPlatformProfile,
  normalizeInputToMarkdown,
  resolveOptions,
  splitIntoThread,
} from '../src/converter.js';

test('platforms: PLATFORM_ORDER and all 7 PLATFORM_PROFILES match v2 contract', () => {
  assert.deepEqual(PLATFORM_ORDER, [
    'skool',
    'facebook',
    'linkedin',
    'x',
    'tiktok',
    'instagram',
    'threads',
  ]);

  assert.equal(Object.isFrozen(PLATFORM_ORDER), true);
  assert.equal(Object.isFrozen(PLATFORM_PROFILES), true);

  assert.equal(PLATFORM_PROFILES.skool.defaultFontStyle, 'serif');
  assert.equal(PLATFORM_PROFILES.skool.divider, '\u2500'.repeat(30));
  assert.equal(PLATFORM_PROFILES.skool.charLimit, null);
  assert.equal(PLATFORM_PROFILES.skool.defaultLinkStyle, 'parens');

  assert.equal(PLATFORM_PROFILES.facebook.charLimit, 63206);
  assert.equal(PLATFORM_PROFILES.facebook.divider, '\u2501'.repeat(18));

  assert.equal(PLATFORM_PROFILES.linkedin.charLimit, 3000);
  assert.equal(PLATFORM_PROFILES.linkedin.foldChars, 210);
  assert.equal(PLATFORM_PROFILES.linkedin.foldLines, 3);
  assert.equal(PLATFORM_PROFILES.linkedin.divider, '\u2501'.repeat(18));

  assert.equal(PLATFORM_PROFILES.x.charLimit, 280);
  assert.equal(PLATFORM_PROFILES.x.altCharLimit, 25000);
  assert.equal(PLATFORM_PROFILES.x.divider, '\u2501'.repeat(12));
  assert.equal(PLATFORM_PROFILES.x.protectCashtags, true);
  assert.equal(PLATFORM_PROFILES.x.supportsThreads, true);

  assert.equal(PLATFORM_PROFILES.tiktok.charLimit, 2200);
  assert.equal(PLATFORM_PROFILES.tiktok.altCharLimit, 4000);
  assert.equal(PLATFORM_PROFILES.tiktok.foldChars, 100);
  assert.equal(PLATFORM_PROFILES.tiktok.foldLines, 2);
  assert.equal(PLATFORM_PROFILES.tiktok.supportsLinkInBio, true);
  assert.equal(PLATFORM_PROFILES.tiktok.divider, '\u2501'.repeat(14));

  assert.equal(PLATFORM_PROFILES.instagram.charLimit, 2200);
  assert.equal(PLATFORM_PROFILES.instagram.foldChars, 125);
  assert.equal(PLATFORM_PROFILES.instagram.foldLines, 3);
  assert.equal(PLATFORM_PROFILES.instagram.hashtagLimit, 30);
  assert.equal(PLATFORM_PROFILES.instagram.supportsLinkInBio, true);
  assert.equal(PLATFORM_PROFILES.instagram.divider, '\u2501'.repeat(16));

  assert.equal(PLATFORM_PROFILES.threads.charLimit, 500);
  assert.equal(PLATFORM_PROFILES.threads.supportsThreads, true);
  assert.equal(PLATFORM_PROFILES.threads.divider, '\u2501'.repeat(14));

  assert.equal(getPlatformProfile('x'), PLATFORM_PROFILES.x);
  assert.equal(getPlatformProfile('unknown'), PLATFORM_PROFILES.skool);
  assert.equal(getPlatformProfile(), PLATFORM_PROFILES.skool);
});

test('resolveOptions: enables social & cashtag protections per target while keeping baseline defaults intact', () => {
  assert.deepEqual(resolveOptions(), DEFAULT_OPTIONS);
  assert.deepEqual(resolveOptions({ mode: 'strict' }), STRICT_OPTIONS);

  const xOpts = resolveOptions({ target: 'x' });
  assert.equal(xOpts.target, 'x');
  assert.equal(xOpts.protectSocialTags, true);
  assert.equal(xOpts.protectCashtags, true);

  const liOpts = resolveOptions({ target: 'linkedin' });
  assert.equal(liOpts.target, 'linkedin');
  assert.equal(liOpts.protectSocialTags, true);
  assert.equal(liOpts.protectCashtags, false);

  const strictX = resolveOptions({ mode: 'strict', target: 'x' });
  assert.equal(strictX.protectSocialTags, false);
  assert.equal(strictX.protectCashtags, false);
});

test('X platform: t.co 23-char URL weighting, twitter-text v3 emoji/math weights, $CASHTAG protection, and 12x divider', () => {
  assert.equal(countWeightedChars('', 'x'), 0);
  assert.equal(countWeightedChars(null, 'x'), 0);

  const longUrl = 'https://socialpostformatter.app/some/very/long/path/with?query=1&utm_source=x_thread';
  assert.equal(countWeightedChars(longUrl, 'x'), 23);
  assert.equal(countWeightedChars(`Check ${longUrl} 🚀`, 'x'), 6 + 23 + 1 + 2);

  // Non-BMP Mathematical Alphanumeric Symbols count as weight 2 on X, 1 on other platforms
  const boldHi = toSansBold('Hi');
  assert.equal(countWeightedChars(boldHi, 'x'), 4);
  assert.equal(countWeightedChars(boldHi, 'linkedin'), 2);

  const md = [
    '# Trading $NVDA and $BTC for $500 with #Stocks @trader',
    'Buy **$AAPL** and *($TSLA)* at $120!',
    '---',
  ].join('\n');

  const out = convertSocialPost(md, { target: 'x' });
  const lines = out.split('\n');

  assert.equal(lines[0], '𝗧𝗥𝗔𝗗𝗜𝗡𝗚 $NVDA 𝗔𝗡𝗗 $BTC 𝗙𝗢𝗥 $𝟱𝟬𝟬 𝗪𝗜𝗧𝗛 #Stocks @trader');
  assert.equal(lines[1], 'Buy $AAPL and ($TSLA) at $120!');
  assert.equal(lines[2], '\u2501'.repeat(12));

  // Premium 25,000 limit toggle via useAltLimit
  const over280 = 'a'.repeat(300);
  const freeDiag = getPlatformDiagnostics(over280, { target: 'x', useAltLimit: false });
  assert.equal(freeDiag.charLimit, 280);
  assert.equal(freeDiag.overLimit, true);
  assert.equal(freeDiag.remaining, -20);

  const premiumDiag = getPlatformDiagnostics(over280, { target: 'x', useAltLimit: true });
  assert.equal(premiumDiag.charLimit, 25000);
  assert.equal(premiumDiag.overLimit, false);
  assert.equal(premiumDiag.remaining, 24700);
});

test('TikTok & Instagram: linkStyle (dash default, bio, strip, parens) and Instagram 30-hashtag diagnostics', () => {
  const md = 'Grab [My Free Template](https://socialpostformatter.app/template) today!';

  // Default on TikTok and Instagram is 'dash'
  assert.equal(
    convertSocialPost(md, { target: 'instagram' }),
    'Grab My Free Template \u2014 https://socialpostformatter.app/template today!'
  );
  assert.equal(
    convertSocialPost(md, { target: 'tiktok', linkStyle: 'bio' }),
    'Grab My Free Template (link in bio) today!'
  );
  assert.equal(
    convertSocialPost(md, { target: 'instagram', linkStyle: 'strip' }),
    'Grab My Free Template today!'
  );
  assert.equal(
    convertSocialPost(md, { target: 'instagram', linkStyle: 'parens' }),
    'Grab My Free Template (https://socialpostformatter.app/template) today!'
  );

  // Hashtag counting ignores URL fragments and flags > 30 tags on Instagram
  const thirtyTags = Array.from({ length: 30 }, (_, i) => `#tag${i + 1}`).join(' ');
  const withAnchorUrl = `https://example.com/page#not_a_tag ${thirtyTags}`;
  assert.equal(countHashtags(withAnchorUrl), 30);

  const igOk = getPlatformDiagnostics(withAnchorUrl, { target: 'instagram' });
  assert.equal(igOk.hashtagCount, 30);
  assert.equal(igOk.hashtagLimit, 30);
  assert.equal(igOk.overHashtagLimit, false);

  const igOver = getPlatformDiagnostics(`${withAnchorUrl} #tag31`, { target: 'instagram' });
  assert.equal(igOver.hashtagCount, 31);
  assert.equal(igOver.overHashtagLimit, true);

  // TikTok altCharLimit (4000) and fold diagnostics (~100 chars)
  const ttDiag = getPlatformDiagnostics('a'.repeat(120), { target: 'tiktok', useAltLimit: true });
  assert.equal(ttDiag.charLimit, 4000);
  assert.equal(ttDiag.foldInfo?.folds, true);
});

test('LinkedIn: 3,000-char limit and ~210-char / 3-line fold diagnostics', () => {
  const shortHook = 'Short two-line hook\nSecond line.';
  const shortDiag = getPlatformDiagnostics(shortHook, { target: 'linkedin' });
  assert.equal(shortDiag.charLimit, 3000);
  assert.equal(shortDiag.overLimit, false);
  assert.equal(shortDiag.foldInfo?.folds, false);
  assert.equal(shortDiag.foldInfo?.label, 'Fits above "see more"');

  const foldsByChars = getPlatformDiagnostics('a'.repeat(215), { target: 'linkedin' });
  assert.equal(foldsByChars.foldInfo?.folds, true);
  assert.ok(foldsByChars.foldInfo?.label.includes('210'));

  const foldsByLines = getPlatformDiagnostics('Line 1\nLine 2\nLine 3\nLine 4', { target: 'linkedin' });
  assert.equal(foldsByLines.foldInfo?.folds, true);

  const over3000 = getPlatformDiagnostics('a'.repeat(3005), { target: 'linkedin' });
  assert.equal(over3000.overLimit, true);
  assert.equal(over3000.remaining, -5);
});

test('splitIntoThread: X (280) and Threads (500) single post, multi-paragraph counters, sentence/word fallback, and URL integrity', () => {
  assert.deepEqual(splitIntoThread('   '), []);
  assert.deepEqual(splitIntoThread(null), []);

  // Single post fitting within limit does NOT get a 1/1 suffix
  const single = 'Short post with https://socialpostformatter.app/very/long/url/that/counts/as/23/chars!';
  assert.deepEqual(splitIntoThread(single, { target: 'x' }), [single]);

  // Multi-paragraph split on X with 1/N .. N/N counters
  const p1 = 'First paragraph: ' + 'alpha '.repeat(30).trim();
  const p2 = 'Second paragraph: ' + 'bravo '.repeat(30).trim();
  const p3 = 'Third paragraph: ' + 'charlie '.repeat(25).trim();
  const xThread = splitIntoThread(`${p1}\n\n${p2}\n\n${p3}`, { target: 'x' });

  assert.equal(xThread.length, 3);
  assert.ok(xThread[0].endsWith('\n\n1/3'));
  assert.ok(xThread[1].endsWith('\n\n2/3'));
  assert.ok(xThread[2].endsWith('\n\n3/3'));
  for (const post of xThread) {
    assert.ok(countWeightedChars(post, 'x') <= 280);
  }

  // Threads (500 chars) multi-paragraph split and addCounter: false option
  const th1 = 'Threads part one. ' + 'word '.repeat(85).trim();
  const th2 = 'Threads part two. ' + 'word '.repeat(85).trim();
  const thPosts = splitIntoThread(`${th1}\n\n${th2}`, { target: 'threads' });
  assert.equal(thPosts.length, 2);
  assert.ok(thPosts[0].endsWith('\n\n1/2'));
  assert.ok(thPosts[1].endsWith('\n\n2/2'));
  for (const post of thPosts) {
    assert.ok(countWeightedChars(post, 'threads') <= 500);
  }

  const noCounter = splitIntoThread(`${th1}\n\n${th2}`, { target: 'threads', addCounter: false });
  assert.equal(noCounter.length, 2);
  assert.ok(!noCounter[0].includes('1/2'));

  // Long single paragraph falls back cleanly to sentences and words while keeping URLs intact
  const longUrl = 'https://socialpostformatter.app/guides/multi-platform-thread-splitting-reference-2026';
  const sentenceParagraph = [
    'Sentence one introduces our release and sets context for creators building across social platforms today.',
    `Sentence two shares the full documentation link ${longUrl} so readers can explore every option.`,
    'Sentence three wraps up with practical tips on engagement, readability, hooks, and audience retention across feeds!',
  ].join(' ');

  const sentenceSplit = splitIntoThread(sentenceParagraph, { target: 'x' });
  assert.ok(sentenceSplit.length >= 2);
  assert.ok(sentenceSplit.some((chunk) => chunk.includes(longUrl)));
  for (const post of sentenceSplit) {
    assert.ok(countWeightedChars(post, 'x') <= 280);
  }

  // Gigantic unbroken token fallback slices by codepoints without splitting surrogate pairs or embedded URLs
  const gluedUrlToken = `${'🚀'.repeat(135)}(${longUrl})`;
  const gluedSplit = splitIntoThread(gluedUrlToken, { target: 'x' });
  assert.ok(gluedSplit.length >= 2);
  assert.ok(gluedSplit.some((chunk) => chunk.includes(longUrl)));
  for (const post of gluedSplit) {
    assert.ok(!post.includes('\uFFFD'));
    assert.ok(countWeightedChars(post, 'x') <= 280);
  }
});

test('Obsidian cleanup: [[Page|Label]], [[Page]], ![[chart.png]], ==highlight==, and `[[ignored_in_code]]`', () => {
  const md = [
    '# Study [[Obsidian Vault|My Second Brain]]',
    'Link to [[Daily Notes]] and **[[Project Plan|Q4 Roadmap]]** with ==key takeaway==.',
    'Embed: ![[chart.png]] and ![[revenue.jpg|Monthly Revenue]]',
    'Code: `[[ignored_in_code]]` and `==keep_equals==` and `![[keep_embed.png]]`',
  ].join('\n');

  const out = convertMarkdownToSkool(md, { mediaBaseName: 'note' });
  const lines = out.split('\n');

  assert.equal(lines[0], toSansBoldUpper('Study My Second Brain'));
  assert.equal(
    lines[1],
    `Link to Daily Notes and ${toSerifBold('Q4 Roadmap')} with key takeaway.`
  );
  assert.equal(
    lines[2],
    'Embed: [📷 Attach Image 1 (chart.png): note-image-1.png] and [📷 Attach Image 2 (Monthly Revenue): note-image-2.jpg]'
  );
  assert.equal(
    lines[3],
    `Code: ${toMonospace('[[ignored_in_code]]')} and ${toMonospace('==keep_equals==')} and ${toMonospace('![[keep_embed.png]]')}`
  );

  // Disabled when obsidianCleanup: false or mode: 'strict'
  const rawObsidian = convertMarkdownToSkool('See [[Page|Label]] and ==mark==', {
    obsidianCleanup: false,
  });
  assert.equal(rawObsidian, 'See [[Page|Label]] and ==mark==');
});

test('Markdown table conversion: cards default, compact mode, escaped \\| & inline `a|b`, and strict/off bypass', () => {
  const tableMd = [
    '| Platform | Limit | Pipe & Code |',
    '| :--- | :---: | ---: |',
    '| Skool (`skool`) | Unlimited | Uses `a|b` \\| fast |',
    '| **X** | 280 | |',
  ].join('\n');

  const cardsOut = convertMarkdownToSkool(tableMd);
  assert.equal(
    cardsOut,
    [
      `• ${toSerifBold('Skool (')}${toMonospace('skool')}${toSerifBold(')')}`,
      '  ◦ Limit: Unlimited',
      `  ◦ Pipe & Code: Uses ${toMonospace('a|b')} | fast`,
      `• ${toSerifBold('X')}`,
      '  ◦ Limit: 280',
    ].join('\n')
  );

  const compactOut = convertMarkdownToSkool(tableMd, { tableStyle: 'compact' });
  assert.equal(
    compactOut,
    [
      `• Skool (${toMonospace('skool')}) \u2014 Unlimited \u00B7 Uses ${toMonospace('a|b')} | fast`,
      `• ${toSerifBold('X')} \u2014 280`,
    ].join('\n')
  );

  // Untouched in mode: 'strict' or tables: false
  const plainTable = [
    '| Name | Role |',
    '| --- | --- |',
    '| Alice | Admin |',
  ].join('\n');

  assert.equal(convertMarkdownToSkool(plainTable, { mode: 'strict' }), plainTable);
  assert.equal(convertMarkdownToSkool(plainTable, { tables: false }), plainTable);
});

test('normalizeInputToMarkdown: auto-detects HTML docs and wraps standalone Mermaid inputFormat', () => {
  const wrappedMermaid = normalizeInputToMarkdown('flowchart LR\n  A --> B', {
    inputFormat: 'mermaid',
  });
  assert.equal(wrappedMermaid, '```mermaid\nflowchart LR\n  A --> B\n```');

  // Already-fenced Mermaid is not double-wrapped
  assert.equal(
    normalizeInputToMarkdown('```mermaid\nflowchart LR\n  A --> B\n```', { inputFormat: 'mermaid' }),
    '```mermaid\nflowchart LR\n  A --> B\n```'
  );

  const convertedMermaid = convertMarkdownToSkool('flowchart TD\n  Start --> End', {
    inputFormat: 'mermaid',
    mediaBaseName: 'flow',
  });
  assert.equal(convertedMermaid, '[📷 Attach Diagram 1: flow-mermaid-1.png]');

  const htmlDoc = '<!DOCTYPE html><html><body><p>Hello HTML</p></body></html>';
  assert.ok(normalizeInputToMarkdown(htmlDoc).includes('Hello HTML'));
});
