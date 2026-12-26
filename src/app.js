import {
  DEFAULT_OPTIONS,
  PLATFORM_ORDER,
  PLATFORM_PROFILES,
  STRICT_OPTIONS,
  convertMarkdownToSkool,
  extractMedia,
  getPlatformDiagnostics,
  getPlatformProfile,
  getStats,
  htmlToMarkdown,
  isRtfInput,
  parseRtfToMarkdown,
  sanitizeBaseName,
  splitIntoThread,
} from './converter.js';
import {
  isDocxBuffer,
  isDocxFilename,
  parseDocxToMarkdown,
} from './docx-parser.js';
import {
  isHtmlInput,
  isMermaidInput,
} from './rtf-parser.js';
import {
  blobToBase64,
  copyPngBlobToClipboard,
  imageBlobToPng,
  renderMermaidToPng,
} from './mermaid-browser.js';
import {
  MAX_SLIDES,
  SLIDE_FORMATS,
  SLIDE_THEMES,
  buildSlidePages,
  renderSlideToDataUrl,
} from './slide-renderer.js';

const THEME_STORAGE_KEY = 'skool-formatter-theme';

const SAMPLE_MARKDOWN = `# Weekly Community Ship Log

Here is a quick recap of what we shipped this week in **Skool** using *clean formatting* and ***high-signal updates***.

## Key Highlights

- Shipped the local \`skool-formatter\` workflow for faster posts
  - Supports nested bullets, ~~manual copy-paste hacks~~, and clean links
- Read the full guide at [Community Docs](https://example.com/my_guide)

### Action Steps for Members

> Share your biggest win from this week in the comments below!

---

Keep body paragraphs plain ASCII for accessibility and search.`;

const SAMPLE_INLINE_BADGE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="80" viewBox="0 0 320 80">' +
      '<rect width="320" height="80" rx="12" fill="#4f46e5"/>' +
      '<text x="160" y="46" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-size="22" font-weight="bold">Social Media Ready</text>' +
      '</svg>'
  );

const MERMAID_SAMPLE_MARKDOWN = `# Automating Social Posts from Markdown

When a post includes **Mermaid diagrams** or **images**, \`skool-formatter\` renders them into crisp PNG files ready to upload across all 5 platforms.

## Publishing Workflow

\`\`\`mermaid
flowchart LR
  A[Markdown / DOCX] --> B[Platform Unicode Text]
  A --> C[Mermaid to 2x PNG]
  B --> D[Paste into Feed]
  C --> D
\`\`\`

## Included Visual Badge

![Social Ready Badge](${SAMPLE_INLINE_BADGE})

---

Paste the formatted text above and attach the generated PNGs directly to your post.`;

const RTF_SAMPLE = `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}{\\f1 Consolas;}}
\\pard\\fs36\\b Weekly Social Update\\b0\\fs24\\par
\\par
Here\\rquote s a quick sample written in \\b RTF\\b0  with \\i italic\\i0 , \\ul underline\\ulnone , \\strike strikethrough\\strike0 , and \\f1 inline_code\\f0 .\\par
\\par
\\pard\\fs30\\b Highlights\\b0\\fs24\\par
\\bullet  Works seamlessly across Skool, Facebook, LinkedIn, X & Threads #Community\\par
\\bullet  Check the guide at {\\field{\\*\\fldinst{HYPERLINK "https://socialpostformatter.app"}}{\\fldrslt{Skool & Social Formatter}}}\\par
\\par
---\\par
\\par
Tag @Skool, #AI, or $AAPL without breaking clickable links!\\par
}`;

const OPTION_KEYS = [
  'bullets',
  'inlineCode',
  'links',
  'strikethrough',
  'underline',
  'tables',
  'obsidianCleanup',
  'protectSocialTags',
  'protectCashtags',
  'blockquotes',
  'h4',
  'urlSafeUnderscores',
  'stripFrontMatter',
  'extractMedia',
];

const DOC_EXTENSION_REGEX = /\.(md|markdown|rtf|docx|html?|mmd|mermaid|txt)$/i;
const PURE_FENCED_MERMAID_REGEX = /^(`{3,}|~{3,})[ \t]*mermaid\b[^\n]*\n[\s\S]*?\n\1[ \t]*$/i;
const OBSIDIAN_EMBED_IMG_REGEX =
  /!\[\[([^\]|\n]+?\.(?:png|jpe?g|gif|webp|svg|avif))(?:\|([^\]\n]*))?\]\]/gi;

const els = {
  platformBar: document.getElementById('platform-bar'),
  skoolModeSwitch: document.getElementById('skool-mode-switch'),
  modeEnhanced: document.getElementById('mode-enhanced'),
  modeStrict: document.getElementById('mode-strict'),
  socialFontSwitch: document.getElementById('social-font-switch'),
  socialFontSans: document.getElementById('social-font-sans'),
  socialFontSerif: document.getElementById('social-font-serif'),
  threadModeSwitch: document.getElementById('thread-mode-switch'),
  threadSingle: document.getElementById('thread-single'),
  threadAuto: document.getElementById('thread-auto'),
  xTierSwitch: document.getElementById('x-tier-switch'),
  xTierFree: document.getElementById('x-tier-free'),
  xTierPremium: document.getElementById('x-tier-premium'),
  linkStyleSwitch: document.getElementById('link-style-switch'),
  linkStyleDash: document.getElementById('link-style-dash'),
  linkStyleBio: document.getElementById('link-style-bio'),
  linkStyleStrip: document.getElementById('link-style-strip'),
  slideFormatSwitch: document.getElementById('slide-format-switch'),
  slideThemeSwitch: document.getElementById('slide-theme-switch'),
  slideHandleInput: document.getElementById('slide-handle-input'),
  slidesOutputWrap: document.getElementById('slides-output-wrap'),
  slidesWarning: document.getElementById('slides-warning'),
  slidesGrid: document.getElementById('slides-grid'),
  themeToggle: document.getElementById('theme-toggle'),
  themeLabel: document.getElementById('theme-label'),
  strictNote: document.getElementById('strict-note'),
  featureToggles: document.getElementById('feature-toggles'),
  inputFormatBadge: document.getElementById('input-format-badge'),
  fileInput: document.getElementById('file-input'),
  btnLoadFile: document.getElementById('btn-load-file'),
  btnSample: document.getElementById('btn-sample'),
  btnRtfSample: document.getElementById('btn-rtf-sample'),
  btnMermaidSample: document.getElementById('btn-mermaid-sample'),
  btnRichPaste: document.getElementById('btn-rich-paste'),
  btnClear: document.getElementById('btn-clear'),
  dropZone: document.getElementById('drop-zone'),
  markdownInput: document.getElementById('markdown-input'),
  singleOutputWrap: document.getElementById('single-output-wrap'),
  unicodeOutput: document.getElementById('unicode-output'),
  threadCardsWrap: document.getElementById('thread-cards-wrap'),
  outputHeading: document.getElementById('output-heading'),
  outputHint: document.getElementById('output-hint'),
  inputStats: document.getElementById('input-stats'),
  outputStats: document.getElementById('output-stats'),
  foldIndicator: document.getElementById('fold-indicator'),
  hashtagIndicator: document.getElementById('hashtag-indicator'),
  loadedFilename: document.getElementById('loaded-filename'),
  modeIndicator: document.getElementById('mode-indicator'),
  btnCopy: document.getElementById('btn-copy'),
  copyLabel: document.getElementById('copy-label'),
  btnDownload: document.getElementById('btn-download'),
  mediaSection: document.getElementById('media-section'),
  mediaHeading: document.getElementById('media-heading'),
  mediaCount: document.getElementById('media-count'),
  diagramThemeLight: document.getElementById('diagram-theme-light'),
  diagramThemeDark: document.getElementById('diagram-theme-dark'),
  btnOpenFolder: document.getElementById('btn-open-folder'),
  btnCopyFolderPath: document.getElementById('btn-copy-folder-path'),
  btnDownloadAll: document.getElementById('btn-download-all'),
  mediaExportStatus: document.getElementById('media-export-status'),
  mediaGrid: document.getElementById('media-grid'),
};

const state = {
  target: 'skool',
  mode: 'enhanced',
  socialFontStyle: 'sans',
  threadMode: false,
  xPremium: false,
  socialLinkStyle: 'dash',
  slideFormat: 'ig',
  slideTheme: 'dark',
  slideHandle: '',
  renderedSlides: [],
  richPasteEnabled: false,
  enhancedOptions: {
    tables: true,
    obsidianCleanup: true,
    protectCashtags: false,
    ...DEFAULT_OPTIONS,
    mode: 'enhanced',
  },
  loadedFileBaseName: '',
  loadedSourceFormat: '',
  threadPosts: [],
  copyTimerId: null,
  dragDepth: 0,
  diagramTheme: 'light',
  localExportAvailable: false,
  exportsRoot: '',
  lastSavedFolderPath: '',
  attachedImages: new Map(),
  renderedMedia: [],
  mediaRenderSeq: 0,
  mediaTimerId: null,
};

function fmtNum(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function resolveProfile(target = state.target) {
  if (typeof getPlatformProfile === 'function') {
    const p = getPlatformProfile(target);
    if (p) return p;
  }
  return (
    PLATFORM_PROFILES?.[target] || {
      id: target,
      label: target.charAt(0).toUpperCase() + target.slice(1),
      defaultFontStyle: target === 'skool' ? 'serif' : 'sans',
      charLimit: null,
      altCharLimit: null,
      supportsThreads: target === 'x' || target === 'threads',
      supportsLinkInBio: false,
    }
  );
}

function isThreadViewActive(profile = resolveProfile()) {
  return Boolean(profile.supportsThreads && state.threadMode);
}

function getDefaultCopyLabel() {
  if (isThreadViewActive() && state.threadPosts.length > 0) {
    return `Copy All (${state.threadPosts.length})`;
  }
  return 'Copy';
}

function getCurrentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function applyTheme(theme, persist = false) {
  document.documentElement.setAttribute('data-theme', theme);
  const nextLabel = theme === 'dark' ? 'Light' : 'Dark';
  els.themeLabel.textContent = nextLabel;
  els.themeToggle.setAttribute(
    'aria-label',
    theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  );
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }
}

function getActiveOptions() {
  const profile = resolveProfile(state.target);
  if (state.target === 'skool') {
    if (state.mode === 'strict') {
      return { ...STRICT_OPTIONS, target: 'skool', fontStyle: 'auto', linkStyle: 'auto' };
    }
    return {
      ...state.enhancedOptions,
      mode: 'enhanced',
      target: 'skool',
      fontStyle: 'auto',
      linkStyle: 'auto',
    };
  }

  return {
    ...state.enhancedOptions,
    mode: 'enhanced',
    target: state.target,
    fontStyle: state.socialFontStyle,
    linkStyle: profile.supportsLinkInBio ? state.socialLinkStyle : 'auto',
  };
}

function getMediaBaseName() {
  return sanitizeBaseName(state.loadedFileBaseName || 'skool-post');
}

function buildModeSummary(profile, isStrict) {
  if (state.target === 'skool') {
    return isStrict ? 'Strict skoo.li' : 'Enhanced Skool';
  }
  const parts = [profile.label, state.socialFontStyle === 'serif' ? 'Serif' : 'Sans'];
  if (profile.supportsThreads && state.threadMode) {
    parts.push('Auto-Thread');
  } else if (state.target === 'x' && state.xPremium) {
    parts.push('25K');
  }
  if (profile.supportsLinkInBio) {
    if (state.socialLinkStyle === 'bio') parts.push('Link in Bio');
    else if (state.socialLinkStyle === 'strip') parts.push('Strip URL');
  }
  return parts.join(' · ');
}

function syncToggleButton(btn, active) {
  if (!btn) return;
  btn.classList.toggle('is-active', active);
  btn.setAttribute('aria-pressed', String(active));
}

function syncModeUI() {
  const isSlides = state.target === 'slides';
  const profile = resolveProfile(isSlides ? 'skool' : state.target);
  const isSkool = state.target === 'skool';
  const isStrict = isSkool && state.mode === 'strict';

  const platformButtons = els.platformBar.querySelectorAll('button[data-target]');
  for (const btn of platformButtons) {
    const active = btn.dataset.target === state.target;
    syncToggleButton(btn, active);
  }

  els.skoolModeSwitch.hidden = !isSkool;
  els.socialFontSwitch.hidden = isSkool || isSlides;
  els.threadModeSwitch.hidden = isSlides || !profile.supportsThreads;
  els.xTierSwitch.hidden = state.target !== 'x';
  els.linkStyleSwitch.hidden = isSlides || !profile.supportsLinkInBio;

  if (els.slideFormatSwitch) {
    els.slideFormatSwitch.hidden = !isSlides;
    for (const btn of els.slideFormatSwitch.querySelectorAll('button[data-slide-format]')) {
      syncToggleButton(btn, btn.dataset.slideFormat === state.slideFormat);
    }
  }
  if (els.slideThemeSwitch) {
    els.slideThemeSwitch.hidden = !isSlides;
    for (const btn of els.slideThemeSwitch.querySelectorAll('button[data-slide-theme]')) {
      syncToggleButton(btn, btn.dataset.slideTheme === state.slideTheme);
    }
  }
  if (els.slideHandleInput) {
    els.slideHandleInput.hidden = !isSlides;
  }

  syncToggleButton(els.modeEnhanced, state.mode !== 'strict');
  syncToggleButton(els.modeStrict, state.mode === 'strict');

  syncToggleButton(els.socialFontSans, state.socialFontStyle === 'sans');
  syncToggleButton(els.socialFontSerif, state.socialFontStyle === 'serif');

  syncToggleButton(els.threadSingle, !state.threadMode);
  syncToggleButton(els.threadAuto, state.threadMode);

  syncToggleButton(els.xTierFree, !state.xPremium);
  syncToggleButton(els.xTierPremium, state.xPremium);

  syncToggleButton(els.linkStyleDash, state.socialLinkStyle === 'dash');
  syncToggleButton(els.linkStyleBio, state.socialLinkStyle === 'bio');
  syncToggleButton(els.linkStyleStrip, state.socialLinkStyle === 'strip');

  els.strictNote.hidden = !isStrict;
  if (isSlides) {
    const spec = SLIDE_FORMATS[state.slideFormat] || SLIDE_FORMATS.ig;
    const theme = SLIDE_THEMES[state.slideTheme] || SLIDE_THEMES.dark;
    els.modeIndicator.textContent = `Slides · ${spec.label} · ${theme.label}`;
    els.outputHeading.textContent = 'PNG Slide Cards';
    els.outputHint.textContent = `${spec.width}×${spec.height} · Ready to upload`;
    els.mediaHeading.textContent = 'Diagrams & Images';
    els.btnCopy.hidden = true;
    els.btnDownload.textContent = 'Download All PNGs';
  } else {
    els.modeIndicator.textContent = buildModeSummary(profile, isStrict);
    els.outputHeading.textContent = `${profile.label} Unicode Output`;
    els.outputHint.textContent = `Ready to paste into ${profile.label}`;
    els.mediaHeading.textContent = `Diagrams & Images Ready for ${profile.label}`;
    els.btnCopy.hidden = false;
    els.btnDownload.innerHTML = 'Download <code>.txt</code>';
  }

  for (const key of OPTION_KEYS) {
    const checkbox = els.featureToggles.querySelector(`input[data-option="${key}"]`);
    if (!checkbox) continue;
    const chip = checkbox.closest('.toggle-chip');
    checkbox.disabled = isStrict;
    checkbox.checked = isStrict ? false : Boolean(state.enhancedOptions[key]);
    if (chip) {
      chip.classList.toggle('is-disabled', isStrict);
    }
  }
}

function syncDiagramThemeUI() {
  const isDark = state.diagramTheme === 'dark';
  syncToggleButton(els.diagramThemeLight, !isDark);
  syncToggleButton(els.diagramThemeDark, isDark);
}

function detectInputFormatInfo(rawInput) {
  let inputFormat = 'auto';
  let badgeLabel = 'MD';
  let badgeKind = 'md';

  if (isRtfInput(rawInput)) {
    inputFormat = 'rtf';
    badgeLabel = 'RTF';
    badgeKind = 'rtf';
  } else if (isHtmlInput(rawInput)) {
    inputFormat = 'html';
    badgeLabel = 'HTML';
    badgeKind = 'html';
  } else if (isMermaidInput(rawInput)) {
    inputFormat = 'mermaid';
    badgeLabel = 'MERMAID';
    badgeKind = 'mermaid';
  } else if (PURE_FENCED_MERMAID_REGEX.test(rawInput.trim())) {
    inputFormat = 'auto';
    badgeLabel = 'MERMAID';
    badgeKind = 'mermaid';
  }

  if (state.loadedSourceFormat) {
    badgeLabel = state.loadedSourceFormat;
    badgeKind = state.loadedSourceFormat.startsWith('DOCX') ? 'docx' : badgeKind;
  }

  return { inputFormat, badgeLabel, badgeKind };
}

function updateInputFormatBadge(badgeLabel, badgeKind) {
  els.inputFormatBadge.textContent = badgeLabel;
  els.inputFormatBadge.classList.toggle('is-rtf', badgeKind === 'rtf');
  els.inputFormatBadge.classList.toggle('is-docx', badgeKind === 'docx');
  els.inputFormatBadge.classList.toggle('is-html', badgeKind === 'html');
  els.inputFormatBadge.classList.toggle('is-mermaid', badgeKind === 'mermaid');
}

function renderThreadCards(posts, profile) {
  els.threadCardsWrap.replaceChildren();

  if (posts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'thread-empty';
    empty.textContent = `Formatted ${profile.label} thread cards will appear here...`;
    els.threadCardsWrap.appendChild(empty);
    return;
  }

  const useAltLimit = state.target === 'x' && state.xPremium;
  const maxChars = useAltLimit ? profile.altCharLimit || 25000 : profile.charLimit;
  const fragment = document.createDocumentFragment();

  posts.forEach((postText, idx) => {
    const card = document.createElement('article');
    card.className = 'thread-card';

    const header = document.createElement('div');
    header.className = 'thread-card-header';

    const meta = document.createElement('div');
    meta.className = 'thread-card-meta';

    const title = document.createElement('span');
    title.className = 'thread-card-title';
    title.textContent = `Post ${idx + 1} of ${posts.length}`;

    const postDiag = getPlatformDiagnostics(postText, {
      target: state.target,
      useAltLimit,
    });
    const usedChars =
      state.target === 'x' ? (postDiag.weightedChars ?? postDiag.chars) : postDiag.chars;
    const limit = postDiag.charLimit || maxChars;

    const charBadge = document.createElement('span');
    charBadge.className = 'thread-char-badge';
    charBadge.textContent = limit ? `${fmtNum(usedChars)} / ${fmtNum(limit)}` : `${fmtNum(usedChars)} chars`;
    if (postDiag.overLimit) {
      charBadge.classList.add('is-over-limit');
    } else if (limit && usedChars / limit >= 0.9) {
      charBadge.classList.add('is-near-limit');
    }

    meta.append(title, charBadge);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-secondary btn-sm thread-copy-btn';
    const defaultLabel = `Copy Post ${idx + 1}`;
    copyBtn.textContent = defaultLabel;
    copyBtn.addEventListener('click', async () => {
      const ok = await copyTextWithFallback(postText);
      if (!ok) return;
      copyBtn.textContent = 'Copied!';
      copyBtn.classList.add('is-copied');
      window.setTimeout(() => {
        copyBtn.textContent = defaultLabel;
        copyBtn.classList.remove('is-copied');
      }, 2000);
    });

    header.append(meta, copyBtn);

    const body = document.createElement('pre');
    body.className = 'thread-card-text';
    body.textContent = postText;

    card.append(header, body);
    fragment.appendChild(card);
  });

  els.threadCardsWrap.appendChild(fragment);
}

function downloadDataUrl(dataUrl, filename) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

async function copyDataUrlToClipboard(dataUrl, btn) {
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    await copyPngBlobToClipboard(blob);
    const orig = btn.textContent;
    btn.textContent = 'Copied!';
    window.setTimeout(() => {
      btn.textContent = orig;
    }, 1500);
  } catch {
    const orig = btn.textContent;
    btn.textContent = 'Copy Failed';
    window.setTimeout(() => {
      btn.textContent = orig;
    }, 1800);
  }
}

function downloadAllSlides() {
  if (!state.renderedSlides || state.renderedSlides.length === 0) return;
  state.renderedSlides.forEach((slide, idx) => {
    window.setTimeout(() => {
      downloadDataUrl(slide.dataUrl, slide.filename);
    }, idx * 140);
  });
}

function renderSlidesView(rawInput, inputFormat) {
  const inStats = getStats(rawInput);
  els.inputStats.textContent = `${fmtNum(inStats.chars)} chars · ${fmtNum(inStats.words)} words · ${fmtNum(inStats.lines)} lines`;

  els.singleOutputWrap.hidden = true;
  els.threadCardsWrap.hidden = true;
  els.threadCardsWrap.replaceChildren();
  els.slidesOutputWrap.hidden = false;
  els.foldIndicator.hidden = true;
  els.hashtagIndicator.hidden = true;
  els.outputStats.classList.remove('is-over-limit', 'is-near-limit');

  if (!rawInput.trim()) {
    state.renderedSlides = [];
    els.slidesWarning.hidden = true;
    els.slidesGrid.replaceChildren();
    const empty = document.createElement('p');
    empty.className = 'thread-empty';
    empty.textContent = 'Type, paste, or load a document on the left to generate PNG carousel slides.';
    els.slidesGrid.appendChild(empty);
    els.outputStats.textContent = '0 slides';
    return;
  }

  const slideMarkdown =
    inputFormat === 'rtf' || isRtfInput(rawInput)
      ? parseRtfToMarkdown(rawInput).markdown
      : inputFormat === 'html' || isHtmlInput(rawInput)
        ? htmlToMarkdown(rawInput)
        : rawInput;

  const { pages, truncated, totalBeforeCap } = buildSlidePages(slideMarkdown, {
    format: state.slideFormat,
    maxSlides: MAX_SLIDES,
    stripFrontMatter: Boolean(state.enhancedOptions.stripFrontMatter),
    obsidianCleanup: Boolean(state.enhancedOptions.obsidianCleanup),
  });

  if (truncated) {
    els.slidesWarning.hidden = false;
    els.slidesWarning.textContent = `Showing first ${MAX_SLIDES} of ${totalBeforeCap} slides (carousel limit). Trim the text or add --- breaks to fit more on each slide.`;
  } else {
    els.slidesWarning.hidden = true;
  }

  const baseName = getMediaBaseName();
  const slides = pages.map((page) =>
    renderSlideToDataUrl(page, {
      format: state.slideFormat,
      theme: state.slideTheme,
      handle: state.slideHandle,
      baseName,
    })
  );
  state.renderedSlides = slides;

  els.slidesGrid.replaceChildren();
  const spec = SLIDE_FORMATS[state.slideFormat] || SLIDE_FORMATS.ig;

  for (const slide of slides) {
    const card = document.createElement('article');
    card.className = 'slide-card';

    const header = document.createElement('div');
    header.className = 'slide-card-header';

    const title = document.createElement('span');
    title.className = 'slide-card-title';
    title.textContent = slides.length > 1 ? `Slide ${slide.index} of ${slide.total}` : 'Slide Card';

    const actions = document.createElement('div');
    actions.className = 'slide-card-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-secondary btn-sm';
    copyBtn.textContent = 'Copy PNG';
    copyBtn.addEventListener('click', () => copyDataUrlToClipboard(slide.dataUrl, copyBtn));

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'btn btn-primary btn-sm';
    dlBtn.textContent = 'Download';
    dlBtn.addEventListener('click', () => downloadDataUrl(slide.dataUrl, slide.filename));

    actions.append(copyBtn, dlBtn);
    header.append(title, actions);

    const img = document.createElement('img');
    img.className = 'slide-card-img';
    img.src = slide.dataUrl;
    img.alt = `Generated slide ${slide.index} (${spec.width}×${spec.height})`;
    img.loading = 'lazy';

    card.append(header, img);
    els.slidesGrid.appendChild(card);
  }

  els.outputStats.textContent = `${slides.length} slide${slides.length === 1 ? '' : 's'} · ${spec.width}×${spec.height} PNG`;
}

function renderText() {
  const rawInput = els.markdownInput.value;
  const { inputFormat, badgeLabel, badgeKind } = detectInputFormatInfo(rawInput);
  updateInputFormatBadge(badgeLabel, badgeKind);

  if (state.target === 'slides') {
    renderSlidesView(rawInput, inputFormat);
    return;
  }

  els.slidesOutputWrap.hidden = true;
  els.slidesGrid.replaceChildren();
  state.renderedSlides = [];

  const profile = resolveProfile(state.target);

  const output = convertMarkdownToSkool(rawInput, {
    ...getActiveOptions(),
    mediaBaseName: getMediaBaseName(),
    inputFormat,
  });
  els.unicodeOutput.value = output;

  const inStats = getStats(rawInput);
  els.inputStats.textContent = `${fmtNum(inStats.chars)} chars · ${fmtNum(inStats.words)} words · ${fmtNum(inStats.lines)} lines`;

  const useAltLimit = state.target === 'x' && state.xPremium;
  const diag = getPlatformDiagnostics(output, {
    target: state.target,
    useAltLimit,
  });

  const threadView = isThreadViewActive(profile);
  if (threadView) {
    const maxChars = useAltLimit ? profile.altCharLimit || 25000 : profile.charLimit;
    state.threadPosts = output.trim()
      ? splitIntoThread(output, {
          target: state.target,
          maxChars,
          addCounter: true,
        })
      : [];
    els.singleOutputWrap.hidden = true;
    els.threadCardsWrap.hidden = false;
    renderThreadCards(state.threadPosts, profile);
  } else {
    state.threadPosts = [];
    els.threadCardsWrap.hidden = true;
    els.singleOutputWrap.hidden = false;
    els.threadCardsWrap.replaceChildren();
  }

  if (state.copyTimerId === null) {
    els.copyLabel.textContent = getDefaultCopyLabel();
  }

  // Output character / limit indicator
  const usedChars = state.target === 'x' ? (diag.weightedChars ?? diag.chars) : diag.chars;
  const unitLabel = state.target === 'x' ? 'weighted chars' : 'chars';
  if (diag.charLimit) {
    els.outputStats.textContent = `${fmtNum(usedChars)} / ${fmtNum(diag.charLimit)} ${unitLabel} · ${fmtNum(diag.lines)} lines`;
  } else {
    els.outputStats.textContent = `${fmtNum(diag.chars)} chars · ${fmtNum(diag.lines)} lines`;
  }

  const isOverLimit = Boolean(diag.charLimit && diag.overLimit && !threadView);
  const isNearLimit = Boolean(
    diag.charLimit && !diag.overLimit && !threadView && usedChars / diag.charLimit >= 0.9
  );
  els.outputStats.classList.toggle('is-over-limit', isOverLimit);
  els.outputStats.classList.toggle('is-near-limit', isNearLimit);

  // "See more" fold badge
  if (output.length > 0 && diag.foldInfo) {
    els.foldIndicator.hidden = false;
    els.foldIndicator.textContent =
      diag.foldInfo.label ||
      (diag.foldInfo.folds ? 'Folds behind "see more"' : 'Fits above "see more"');
    els.foldIndicator.classList.toggle('is-warning', Boolean(diag.foldInfo.folds));
  } else {
    els.foldIndicator.hidden = true;
    els.foldIndicator.classList.remove('is-warning');
  }

  // Hashtag count / cap badge
  const showHashtags =
    output.length > 0 &&
    state.target !== 'skool' &&
    (diag.hashtagLimit !== null || diag.hashtagCount > 0);

  if (showHashtags) {
    els.hashtagIndicator.hidden = false;
    els.hashtagIndicator.textContent =
      diag.hashtagLimit !== null && diag.hashtagLimit !== undefined
        ? `${diag.hashtagCount} / ${diag.hashtagLimit} #tags`
        : `${diag.hashtagCount} #tags`;
    els.hashtagIndicator.classList.toggle('is-over-limit', Boolean(diag.overHashtagLimit));
  } else {
    els.hashtagIndicator.hidden = true;
    els.hashtagIndicator.classList.remove('is-over-limit');
  }
}

function setLoadedFilename(filename) {
  if (!filename) {
    state.loadedFileBaseName = '';
    els.loadedFilename.textContent = '';
    els.loadedFilename.hidden = true;
    return;
  }
  state.loadedFileBaseName = filename.replace(DOC_EXTENSION_REGEX, '');
  els.loadedFilename.textContent = filename;
  els.loadedFilename.hidden = false;
}

function isImageFile(file) {
  return file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(file.name);
}

function registerAttachedImage(file, explicitKeys = []) {
  const baseKey = file.name.toLowerCase();
  const existing = state.attachedImages.get(baseKey);
  if (existing?.objectUrl) {
    URL.revokeObjectURL(existing.objectUrl);
  }
  const entry = {
    file,
    objectUrl: URL.createObjectURL(file),
  };
  state.attachedImages.set(baseKey, entry);
  for (const key of explicitKeys) {
    if (key) {
      state.attachedImages.set(String(key).toLowerCase(), entry);
    }
  }
}

function normalizeImageLookupKey(src) {
  return String(src || '')
    .split(/[?#]/)[0]
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .trim()
    .toLowerCase();
}

function findAttachedImage(src) {
  const normalized = normalizeImageLookupKey(src);
  if (!normalized) return null;
  if (state.attachedImages.has(normalized)) {
    return state.attachedImages.get(normalized);
  }
  const basename = normalized.split('/').pop();
  if (basename && state.attachedImages.has(basename)) {
    return state.attachedImages.get(basename);
  }
  return null;
}

async function handleSelectedFiles(fileList) {
  const files = Array.from(fileList || []);
  if (files.length === 0) return;

  const docFile = files.find(
    (f) => DOC_EXTENSION_REGEX.test(f.name) || isDocxFilename(f.name) || !isImageFile(f)
  );
  const imageFiles = files.filter((f) => isImageFile(f));

  if (docFile) {
    for (const entry of state.attachedImages.values()) {
      if (entry?.objectUrl) URL.revokeObjectURL(entry.objectUrl);
    }
    state.attachedImages.clear();
  }

  for (const img of imageFiles) {
    registerAttachedImage(img);
  }

  if (docFile) {
    try {
      const magicBuf = await docFile.slice(0, 4).arrayBuffer();
      const isDocx = isDocxFilename(docFile.name) || isDocxBuffer(magicBuf);

      if (isDocx) {
        const buf = await docFile.arrayBuffer();
        const { markdown } = await parseDocxToMarkdown(buf);
        els.markdownInput.value = markdown || '';
        state.loadedSourceFormat = 'DOCX → MD';
      } else {
        let text = await docFile.text();
        if (/\.(mmd|mermaid)$/i.test(docFile.name)) {
          const trimmed = text.trim();
          if (trimmed && !/^(`{3,}|~{3,})[ \t]*mermaid\b/i.test(trimmed)) {
            text = `\`\`\`mermaid\n${trimmed}\n\`\`\`\n`;
          }
        }
        els.markdownInput.value = text;
        state.loadedSourceFormat = '';
      }

      setLoadedFilename(docFile.name);
      renderText();
    } catch (err) {
      console.error('Failed to load document:', err);
      window.alert(`Could not load "${docFile.name}": ${err.message || err}`);
    }
  }

  scheduleMediaRender(true);
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function copyTextWithFallback(text) {
  if (await copyTextToClipboard(text)) {
    return true;
  }
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.top = '-9999px';
  helper.style.opacity = '0';
  document.body.appendChild(helper);
  helper.focus();
  helper.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  document.body.removeChild(helper);
  return copied;
}

function getExportableOutputText() {
  if (isThreadViewActive() && state.threadPosts.length > 0) {
    return state.threadPosts.join('\n\n---\n\n');
  }
  return els.unicodeOutput.value;
}

async function copyOutputToClipboard() {
  const text = getExportableOutputText();
  const copied = await copyTextWithFallback(text);

  if (copied) {
    if (state.copyTimerId !== null) {
      clearTimeout(state.copyTimerId);
    }
    els.copyLabel.textContent = 'Copied!';
    els.btnCopy.classList.add('is-copied');
    state.copyTimerId = window.setTimeout(() => {
      els.copyLabel.textContent = getDefaultCopyLabel();
      els.btnCopy.classList.remove('is-copied');
      state.copyTimerId = null;
    }, 2000);
  }
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function triggerUrlDownload(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function downloadOutputAsTxt() {
  const text = getExportableOutputText();
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const baseName = state.loadedFileBaseName || `${state.target}-post`;
  triggerBlobDownload(blob, `${baseName}.txt`);
}

function flashButtonLabel(button, labelText, durationMs = 2000) {
  const original = button.textContent;
  button.textContent = labelText;
  button.classList.add('is-copied');
  window.setTimeout(() => {
    button.textContent = original;
    button.classList.remove('is-copied');
  }, durationMs);
}

async function detectLocalServerCapabilities() {
  const host = (window.location.hostname || '').toLowerCase();
  const isLocalHost =
    window.location.protocol !== 'file:' &&
    (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]' || host.endsWith('.local'));
  if (!isLocalHost) {
    state.localExportAvailable = false;
    return;
  }
  try {
    const res = await fetch('/api/capabilities', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.localExport) {
      state.localExportAvailable = true;
      state.exportsRoot = data.exportsRoot || '';
    }
  } catch {
    state.localExportAvailable = false;
  }
}

async function exportMediaToLocalServer(folder, filesPayload) {
  if (!state.localExportAvailable || filesPayload.length === 0) {
    return null;
  }
  const res = await fetch('/api/export-media', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folder, files: filesPayload }),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Export failed (HTTP ${res.status})`);
  }
  return res.json();
}

async function dataUriToBase64AndBlob(dataUri) {
  const res = await fetch(dataUri);
  const blob = await res.blob();
  const base64 = await blobToBase64(blob);
  return { blob, base64 };
}

function createMediaCardElement(entry, seq) {
  const card = document.createElement('article');
  card.className = 'media-card';

  const header = document.createElement('div');
  header.className = 'media-card-header';

  const titleWrap = document.createElement('div');
  const titleEl = document.createElement('div');
  titleEl.className = 'media-card-title';
  titleEl.textContent =
    entry.item.type === 'mermaid'
      ? `Diagram ${entry.item.index}: ${entry.item.filename}`
      : `Image ${entry.item.index}${entry.item.alt ? ` (${entry.item.alt})` : ''}: ${entry.item.filename}`;

  const metaEl = document.createElement('div');
  metaEl.className = 'media-card-meta';
  if (entry.width && entry.height) {
    metaEl.textContent = `${entry.width}×${entry.height} px · PNG`;
  } else if (entry.item.type === 'image') {
    metaEl.textContent = `${entry.item.kind.toUpperCase()} · ${entry.item.filename}`;
  } else {
    metaEl.textContent = entry.item.filename;
  }

  titleWrap.append(titleEl, metaEl);
  header.appendChild(titleWrap);
  card.appendChild(header);

  if (entry.error) {
    const errEl = document.createElement('div');
    errEl.className = 'media-error';
    errEl.textContent = entry.error;
    card.appendChild(errEl);
  }

  if (entry.previewUrl || entry.svgMarkup) {
    const preview = document.createElement('div');
    preview.className = 'media-preview';
    if (entry.item.type === 'mermaid' && state.diagramTheme === 'dark') {
      preview.classList.add('is-dark');
    }
    if (entry.previewUrl) {
      const img = document.createElement('img');
      img.src = entry.previewUrl;
      img.alt = entry.item.type === 'mermaid' ? entry.item.label : entry.item.alt || entry.item.filename;
      preview.appendChild(img);
    } else if (entry.svgMarkup) {
      preview.innerHTML = entry.svgMarkup;
    }
    card.appendChild(preview);
  }

  if (entry.unresolvedLocal) {
    const hint = document.createElement('div');
    hint.className = 'media-local-hint';
    const msg = document.createElement('div');
    msg.innerHTML = `Local image path <code></code> cannot be read automatically by browser security.`;
    msg.querySelector('code').textContent = entry.item.src;

    const cliHint = document.createElement('div');
    cliHint.innerHTML = `Drop the image file above, click <strong>Locate Image</strong>, or run <code>node src/cli.js "&lt;file.md&gt;"</code>.`;

    hint.append(msg, cliHint);
    card.appendChild(hint);
  }

  const actions = document.createElement('div');
  actions.className = 'media-actions';

  if (entry.unresolvedLocal) {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'image/*';
    picker.hidden = true;
    picker.addEventListener('change', () => {
      const file = picker.files?.[0];
      picker.value = '';
      if (!file || seq !== state.mediaRenderSeq) return;
      registerAttachedImage(file, [normalizeImageLookupKey(entry.item.src)]);
      scheduleMediaRender(true);
    });

    const btnLocate = document.createElement('button');
    btnLocate.type = 'button';
    btnLocate.className = 'btn btn-primary';
    btnLocate.textContent = 'Locate Image';
    btnLocate.addEventListener('click', () => picker.click());
    actions.append(picker, btnLocate);
  }

  if (entry.canCopyPng) {
    const btnCopyPng = document.createElement('button');
    btnCopyPng.type = 'button';
    btnCopyPng.className = 'btn btn-primary';
    btnCopyPng.textContent = 'Copy PNG';
    btnCopyPng.addEventListener('click', async () => {
      try {
        const blob = await entry.getPngBlob();
        await copyPngBlobToClipboard(blob);
        flashButtonLabel(btnCopyPng, 'Copied PNG!');
      } catch (err) {
        flashButtonLabel(btnCopyPng, 'Copy failed');
        console.warn('Copy PNG failed:', err);
      }
    });
    actions.appendChild(btnCopyPng);
  }

  if (entry.downloadBlob || entry.downloadUrl) {
    const btnDl = document.createElement('button');
    btnDl.type = 'button';
    btnDl.className = 'btn btn-secondary';
    btnDl.textContent = entry.svgFallback ? 'Download SVG' : 'Download';
    btnDl.addEventListener('click', () => {
      if (entry.downloadBlob) {
        const name = entry.svgFallback
          ? entry.item.filename.replace(/\.png$/i, '.svg')
          : entry.item.filename;
        triggerBlobDownload(entry.downloadBlob, name);
      } else if (entry.downloadUrl) {
        triggerUrlDownload(entry.downloadUrl, entry.item.filename);
      }
    });
    actions.appendChild(btnDl);
  }

  if (actions.childElementCount > 0) {
    card.appendChild(actions);
  }

  return card;
}

async function processMedia() {
  const seq = ++state.mediaRenderSeq;
  const opts = getActiveOptions();
  const profile = resolveProfile(state.target);

  if (!opts.extractMedia) {
    els.mediaSection.hidden = true;
    els.mediaGrid.replaceChildren();
    state.renderedMedia = [];
    return;
  }

  const baseName = getMediaBaseName();
  let mediaSource = els.markdownInput.value;
  if (opts.obsidianCleanup && mediaSource.includes('![[')) {
    mediaSource = mediaSource.replace(
      OBSIDIAN_EMBED_IMG_REGEX,
      (_, fileTarget, customAlt) => `![${(customAlt || fileTarget).trim()}](${fileTarget.trim()})`
    );
  }

  let { items } = extractMedia(mediaSource, {
    baseName,
    stripFrontMatter: opts.stripFrontMatter,
  });

  if (items.length === 0 && isMermaidInput(mediaSource)) {
    items = extractMedia(`\`\`\`mermaid\n${mediaSource.trim()}\n\`\`\``, {
      baseName,
      stripFrontMatter: false,
    }).items;
  }

  if (items.length === 0) {
    els.mediaSection.hidden = true;
    els.mediaGrid.replaceChildren();
    state.renderedMedia = [];
    return;
  }

  els.mediaSection.hidden = false;
  els.mediaCount.textContent = `${items.length} ${items.length === 1 ? 'item' : 'items'}`;
  els.mediaExportStatus.className = 'media-export-bar';
  els.mediaExportStatus.textContent = 'Rendering diagrams and preparing uploadable images...';

  const renderedEntries = [];
  const exportFiles = [];

  for (const item of items) {
    if (seq !== state.mediaRenderSeq) return;

    if (item.type === 'mermaid') {
      const res = await renderMermaidToPng(item.code, {
        id: item.id,
        theme: state.diagramTheme,
        scale: 2,
        padding: 24,
      });
      if (seq !== state.mediaRenderSeq) return;

      if (res.error) {
        renderedEntries.push({ item, error: `Mermaid syntax error: ${res.error}` });
      } else if (res.svgFallback) {
        const svgBlob = new Blob([res.svg], { type: 'image/svg+xml;charset=utf-8' });
        renderedEntries.push({
          item,
          svgMarkup: res.svg,
          svgFallback: true,
          downloadBlob: svgBlob,
          width: res.width,
          height: res.height,
          error: 'Browser blocked PNG canvas export for this SVG; SVG download is available.',
        });
      } else {
        exportFiles.push({ name: item.filename, dataBase64: res.pngBase64 });
        renderedEntries.push({
          item,
          previewUrl: res.pngDataUrl,
          downloadBlob: res.pngBlob,
          width: res.width,
          height: res.height,
          canCopyPng: true,
          getPngBlob: async () => res.pngBlob,
        });
      }
      continue;
    }

    // Markdown, HTML, RTF, or DOCX embedded image
    if (item.kind === 'data') {
      try {
        const { blob, base64 } = await dataUriToBase64AndBlob(item.src);
        exportFiles.push({ name: item.filename, dataBase64: base64 });
        renderedEntries.push({
          item,
          previewUrl: item.src,
          downloadBlob: blob,
          canCopyPng: true,
          getPngBlob: async () => imageBlobToPng(blob),
        });
      } catch (err) {
        renderedEntries.push({ item, error: `Could not decode data URI image: ${err.message}` });
      }
    } else if (item.kind === 'remote') {
      exportFiles.push({ name: item.filename, remoteUrl: item.src });
      renderedEntries.push({
        item,
        previewUrl: item.src,
        downloadUrl: item.src,
        canCopyPng: true,
        getPngBlob: async () => {
          const response = await fetch(item.src);
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const blob = await response.blob();
          return imageBlobToPng(blob);
        },
      });
    } else {
      const attached = findAttachedImage(item.src);
      if (attached) {
        const base64 = await blobToBase64(attached.file);
        exportFiles.push({ name: item.filename, dataBase64: base64 });
        renderedEntries.push({
          item,
          previewUrl: attached.objectUrl,
          downloadBlob: attached.file,
          canCopyPng: true,
          getPngBlob: async () => imageBlobToPng(attached.file),
        });
      } else {
        renderedEntries.push({
          item,
          unresolvedLocal: true,
        });
      }
    }
  }

  if (seq !== state.mediaRenderSeq) return;

  state.renderedMedia = renderedEntries;
  const fragment = document.createDocumentFragment();
  for (const entry of renderedEntries) {
    fragment.appendChild(createMediaCardElement(entry, seq));
  }
  els.mediaGrid.replaceChildren(fragment);

  const downloadableCount = renderedEntries.filter((e) => e.downloadBlob || e.downloadUrl).length;
  els.btnDownloadAll.disabled = downloadableCount === 0;

  if (state.localExportAvailable && exportFiles.length > 0) {
    try {
      const result = await exportMediaToLocalServer(baseName, exportFiles);
      if (seq !== state.mediaRenderSeq) return;
      if (result) {
        state.lastSavedFolderPath = result.folderPath;
        els.btnOpenFolder.hidden = false;
        els.btnCopyFolderPath.hidden = false;

        for (const savedItem of result.saved || []) {
          const match = renderedEntries.find((e) => e.item.filename === savedItem.name);
          if (match && match.item.kind === 'remote') {
            match.downloadUrl = savedItem.url;
          }
        }

        const savedCount = result.saved?.length || 0;
        const errCount = result.errors?.length || 0;
        els.mediaExportStatus.className = 'media-export-bar is-saved';
        els.mediaExportStatus.innerHTML =
          `<span><strong>Saved ${savedCount} image${savedCount === 1 ? '' : 's'}</strong> for ${profile.label} upload in <code></code>` +
          `${errCount > 0 ? ` (${errCount} skipped/failed)` : ''}</span>`;
        els.mediaExportStatus.querySelector('code').textContent = result.folderPath;
        return;
      }
    } catch (err) {
      els.mediaExportStatus.className = 'media-export-bar';
      els.mediaExportStatus.textContent = `Auto-save warning: ${err.message}. You can still use Copy PNG or Download below.`;
      return;
    }
  }

  els.btnOpenFolder.hidden = true;
  els.btnCopyFolderPath.hidden = true;
  if (state.localExportAvailable) {
    els.mediaExportStatus.textContent =
      'Local image references need Locate Image (or drop the image files alongside your document) to save into exports/.';
  } else {
    els.mediaExportStatus.textContent = `Static mode: use Copy PNG (paste straight into ${profile.label}) or Download, or run "npm run serve" to auto-save files into exports/.`;
  }
}

function scheduleMediaRender(immediate = false) {
  if (state.mediaTimerId !== null) {
    clearTimeout(state.mediaTimerId);
    state.mediaTimerId = null;
  }
  if (immediate) {
    processMedia();
    return;
  }
  state.mediaTimerId = window.setTimeout(() => {
    state.mediaTimerId = null;
    processMedia();
  }, 250);
}

function insertTextAtCursor(textarea, text) {
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  textarea.value = textarea.value.slice(0, start) + text + textarea.value.slice(end);
  const nextPos = start + text.length;
  textarea.setSelectionRange(nextPos, nextPos);
}

function selectPlatform(nextTarget) {
  if (!nextTarget || nextTarget === state.target) return;
  if (
    nextTarget !== 'slides' &&
    Array.isArray(PLATFORM_ORDER) &&
    !PLATFORM_ORDER.includes(nextTarget)
  ) {
    return;
  }

  state.target = nextTarget;
  if (nextTarget !== 'skool' && nextTarget !== 'slides') {
    state.enhancedOptions.protectSocialTags = true;
  }
  if (nextTarget === 'x') {
    state.enhancedOptions.protectCashtags = true;
  }

  syncModeUI();
  renderText();
  scheduleMediaRender(true);
}

function bindEvents() {
  els.platformBar.addEventListener('click', (event) => {
    const btn = event.target instanceof Element ? event.target.closest('button[data-target]') : null;
    if (!btn) return;
    selectPlatform(btn.dataset.target);
  });

  els.modeEnhanced.addEventListener('click', () => {
    if (state.mode === 'enhanced') return;
    state.mode = 'enhanced';
    syncModeUI();
    renderText();
    scheduleMediaRender(true);
  });

  els.modeStrict.addEventListener('click', () => {
    if (state.mode === 'strict') return;
    state.mode = 'strict';
    syncModeUI();
    renderText();
    scheduleMediaRender(true);
  });

  els.socialFontSans.addEventListener('click', () => {
    if (state.socialFontStyle === 'sans') return;
    state.socialFontStyle = 'sans';
    syncModeUI();
    renderText();
  });

  els.socialFontSerif.addEventListener('click', () => {
    if (state.socialFontStyle === 'serif') return;
    state.socialFontStyle = 'serif';
    syncModeUI();
    renderText();
  });

  els.threadSingle.addEventListener('click', () => {
    if (!state.threadMode) return;
    state.threadMode = false;
    syncModeUI();
    renderText();
  });

  els.threadAuto.addEventListener('click', () => {
    if (state.threadMode) return;
    state.threadMode = true;
    syncModeUI();
    renderText();
  });

  els.xTierFree.addEventListener('click', () => {
    if (!state.xPremium) return;
    state.xPremium = false;
    syncModeUI();
    renderText();
  });

  els.xTierPremium.addEventListener('click', () => {
    if (state.xPremium) return;
    state.xPremium = true;
    syncModeUI();
    renderText();
  });

  els.linkStyleSwitch.addEventListener('click', (event) => {
    const btn =
      event.target instanceof Element ? event.target.closest('button[data-link-style]') : null;
    if (!btn) return;
    const style = btn.dataset.linkStyle;
    if (!style || style === state.socialLinkStyle) return;
    state.socialLinkStyle = style;
    syncModeUI();
    renderText();
  });

  if (els.slideFormatSwitch) {
    els.slideFormatSwitch.addEventListener('click', (event) => {
      const btn =
        event.target instanceof Element ? event.target.closest('button[data-slide-format]') : null;
      if (!btn) return;
      const fmt = btn.dataset.slideFormat;
      if (!fmt || fmt === state.slideFormat) return;
      state.slideFormat = fmt;
      syncModeUI();
      renderText();
    });
  }

  if (els.slideThemeSwitch) {
    els.slideThemeSwitch.addEventListener('click', (event) => {
      const btn =
        event.target instanceof Element ? event.target.closest('button[data-slide-theme]') : null;
      if (!btn) return;
      const theme = btn.dataset.slideTheme;
      if (!theme || theme === state.slideTheme) return;
      state.slideTheme = theme;
      syncModeUI();
      renderText();
    });
  }

  if (els.slideHandleInput) {
    els.slideHandleInput.addEventListener('input', () => {
      state.slideHandle = els.slideHandleInput.value;
      renderText();
    });
  }

  els.themeToggle.addEventListener('click', () => {
    const nextTheme = getCurrentTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme, true);
  });

  els.diagramThemeLight.addEventListener('click', () => {
    if (state.diagramTheme === 'light') return;
    state.diagramTheme = 'light';
    syncDiagramThemeUI();
    scheduleMediaRender(true);
  });

  els.diagramThemeDark.addEventListener('click', () => {
    if (state.diagramTheme === 'dark') return;
    state.diagramTheme = 'dark';
    syncDiagramThemeUI();
    scheduleMediaRender(true);
  });

  els.featureToggles.addEventListener('change', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const key = target.dataset.option;
    if (!key || (state.target === 'skool' && state.mode === 'strict')) return;
    state.enhancedOptions[key] = target.checked;
    renderText();
    if (key === 'extractMedia' || key === 'stripFrontMatter' || key === 'obsidianCleanup') {
      scheduleMediaRender(true);
    }
  });

  els.markdownInput.addEventListener('input', () => {
    if (!els.markdownInput.value.trim()) {
      state.loadedSourceFormat = '';
    }
    renderText();
    scheduleMediaRender(false);
  });

  els.btnLoadFile.addEventListener('click', () => {
    els.fileInput.click();
  });

  els.fileInput.addEventListener('change', async () => {
    const files = els.fileInput.files ? Array.from(els.fileInput.files) : [];
    els.fileInput.value = '';
    if (files.length > 0) {
      await handleSelectedFiles(files);
    }
  });

  els.markdownInput.addEventListener('paste', (event) => {
    if (!state.richPasteEnabled) return;
    const cb = event.clipboardData;
    if (!cb) return;

    const rtfData = cb.getData('text/rtf');
    const htmlData = cb.getData('text/html');
    const plainData = cb.getData('text/plain');

    if (rtfData && isRtfInput(rtfData)) {
      event.preventDefault();
      insertTextAtCursor(els.markdownInput, parseRtfToMarkdown(rtfData).markdown);
      renderText();
      scheduleMediaRender(true);
      return;
    }

    if (htmlData && !isRtfInput(plainData)) {
      const md = htmlToMarkdown(htmlData);
      if (md) {
        event.preventDefault();
        insertTextAtCursor(els.markdownInput, md);
        renderText();
        scheduleMediaRender(true);
      }
    }
  });

  els.btnRichPaste.addEventListener('click', () => {
    state.richPasteEnabled = !state.richPasteEnabled;
    els.btnRichPaste.classList.toggle('is-active', state.richPasteEnabled);
    els.btnRichPaste.setAttribute('aria-pressed', String(state.richPasteEnabled));
    els.btnRichPaste.textContent = state.richPasteEnabled ? 'Rich Paste: On' : 'Rich Paste: Off';
  });

  els.btnSample.addEventListener('click', () => {
    state.loadedSourceFormat = '';
    els.markdownInput.value = SAMPLE_MARKDOWN;
    setLoadedFilename('');
    renderText();
    scheduleMediaRender(true);
  });

  els.btnRtfSample.addEventListener('click', () => {
    state.loadedSourceFormat = '';
    els.markdownInput.value = RTF_SAMPLE;
    setLoadedFilename('sample-post.rtf');
    renderText();
    scheduleMediaRender(true);
  });

  els.btnMermaidSample.addEventListener('click', () => {
    state.loadedSourceFormat = '';
    els.markdownInput.value = MERMAID_SAMPLE_MARKDOWN;
    setLoadedFilename('mermaid-workflow-sample.md');
    renderText();
    scheduleMediaRender(true);
  });

  els.btnClear.addEventListener('click', () => {
    state.loadedSourceFormat = '';
    els.markdownInput.value = '';
    setLoadedFilename('');
    renderText();
    scheduleMediaRender(true);
    els.markdownInput.focus();
  });

  els.btnCopy.addEventListener('click', () => {
    copyOutputToClipboard();
  });

  els.btnDownload.addEventListener('click', () => {
    if (state.target === 'slides') {
      downloadAllSlides();
      return;
    }
    downloadOutputAsTxt();
  });

  els.btnOpenFolder.addEventListener('click', async () => {
    try {
      await fetch('/api/open-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder: getMediaBaseName() }),
      });
    } catch (err) {
      console.warn('Could not open folder:', err);
    }
  });

  els.btnCopyFolderPath.addEventListener('click', async () => {
    if (!state.lastSavedFolderPath) return;
    const ok = await copyTextToClipboard(state.lastSavedFolderPath);
    if (ok) {
      flashButtonLabel(els.btnCopyFolderPath, 'Path Copied!');
    }
  });

  els.btnDownloadAll.addEventListener('click', () => {
    for (const entry of state.renderedMedia) {
      if (entry.downloadBlob) {
        const name = entry.svgFallback
          ? entry.item.filename.replace(/\.png$/i, '.svg')
          : entry.item.filename;
        triggerBlobDownload(entry.downloadBlob, name);
      } else if (entry.downloadUrl) {
        triggerUrlDownload(entry.downloadUrl, entry.item.filename);
      }
    }
  });

  // Drag-and-drop .md / .rtf / .docx / .html / .mmd / .txt / image files onto input editor
  els.dropZone.addEventListener('dragenter', (event) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    state.dragDepth += 1;
    els.dropZone.classList.add('is-dragover');
  });

  els.dropZone.addEventListener('dragover', (event) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  });

  els.dropZone.addEventListener('dragleave', (event) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    state.dragDepth = Math.max(0, state.dragDepth - 1);
    if (state.dragDepth === 0) {
      els.dropZone.classList.remove('is-dragover');
    }
  });

  els.dropZone.addEventListener('drop', async (event) => {
    event.preventDefault();
    state.dragDepth = 0;
    els.dropZone.classList.remove('is-dragover');
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0) {
      await handleSelectedFiles(files);
    }
  });
}

async function init() {
  applyTheme(getCurrentTheme(), false);
  syncModeUI();
  syncDiagramThemeUI();
  els.markdownInput.value = SAMPLE_MARKDOWN;
  bindEvents();
  renderText();
  await detectLocalServerCapabilities();
  scheduleMediaRender(true);
}

init();
