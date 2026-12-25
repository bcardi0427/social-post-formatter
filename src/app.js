import {
  DEFAULT_OPTIONS,
  STRICT_OPTIONS,
  convertMarkdownToSkool,
  extractMedia,
  getFacebookFoldInfo,
  getStats,
  htmlToMarkdown,
  isRtfInput,
  parseRtfToMarkdown,
  sanitizeBaseName,
} from './converter.js';
import {
  blobToBase64,
  copyPngBlobToClipboard,
  imageBlobToPng,
  renderMermaidToPng,
} from './mermaid-browser.js';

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
      '<text x="160" y="46" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-size="22" font-weight="bold">Skool Media Ready</text>' +
      '</svg>'
  );

const MERMAID_SAMPLE_MARKDOWN = `# Automating Skool Posts from Markdown

When a post includes **Mermaid diagrams** or **images**, \`skool-formatter\` renders them into crisp PNG files ready to upload into Skool.

## Publishing Workflow

\`\`\`mermaid
flowchart LR
  A[Markdown File] --> B[Skool Unicode Text]
  A --> C[Mermaid to 2x PNG]
  B --> D[Paste into Skool Post]
  C --> D
\`\`\`

## Included Visual Badge

![Skool Ready Badge](${SAMPLE_INLINE_BADGE})

---

Paste the formatted text above and attach the generated PNGs directly inside Skool.`;

const RTF_SAMPLE = `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}{\\f1 Consolas;}}
\\pard\\fs36\\b Weekly Social Update\\b0\\fs24\\par
\\par
Here\\rquote s a quick sample written in \\b RTF\\b0  with \\i italic\\i0 , \\ul underline\\ulnone , \\strike strikethrough\\strike0 , and \\f1 inline_code\\f0 .\\par
\\par
\\pard\\fs30\\b Highlights\\b0\\fs24\\par
\\bullet  Works seamlessly in both Skool and Facebook #Community\\par
\\bullet  Check the guide at {\\field{\\*\\fldinst{HYPERLINK "https://skool.bcardi.org"}}{\\fldrslt{Skool & Social Formatter}}}\\par
\\par
---\\par
\\par
Tag @Skool or use #AI without breaking clickable links!\\par
}`;

const OPTION_KEYS = [
  'bullets',
  'inlineCode',
  'links',
  'strikethrough',
  'underline',
  'blockquotes',
  'h4',
  'urlSafeUnderscores',
  'stripFrontMatter',
  'extractMedia',
  'protectSocialTags',
];

const els = {
  targetSkool: document.getElementById('target-skool'),
  targetFacebook: document.getElementById('target-facebook'),
  skoolModeSwitch: document.getElementById('skool-mode-switch'),
  fbFontSwitch: document.getElementById('fb-font-switch'),
  fbFontSans: document.getElementById('fb-font-sans'),
  fbFontSerif: document.getElementById('fb-font-serif'),
  modeEnhanced: document.getElementById('mode-enhanced'),
  modeStrict: document.getElementById('mode-strict'),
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
  unicodeOutput: document.getElementById('unicode-output'),
  outputHeading: document.getElementById('output-heading'),
  outputHint: document.getElementById('output-hint'),
  inputStats: document.getElementById('input-stats'),
  outputStats: document.getElementById('output-stats'),
  foldIndicator: document.getElementById('fold-indicator'),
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
  fbFontStyle: 'sans',
  richPasteEnabled: false,
  enhancedOptions: { ...DEFAULT_OPTIONS, mode: 'enhanced' },
  loadedFileBaseName: '',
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
  if (state.target === 'facebook') {
    return {
      ...state.enhancedOptions,
      mode: 'enhanced',
      target: 'facebook',
      fontStyle: state.fbFontStyle,
      protectSocialTags:
        state.enhancedOptions.protectSocialTags === undefined
          ? true
          : state.enhancedOptions.protectSocialTags,
    };
  }
  if (state.mode === 'strict') {
    return { ...STRICT_OPTIONS, target: 'skool', fontStyle: 'auto' };
  }
  return { ...state.enhancedOptions, mode: 'enhanced', target: 'skool', fontStyle: 'auto' };
}

function getMediaBaseName() {
  return sanitizeBaseName(state.loadedFileBaseName || 'skool-post');
}

function syncModeUI() {
  const isFacebook = state.target === 'facebook';
  const isStrict = !isFacebook && state.mode === 'strict';

  els.targetSkool.classList.toggle('is-active', !isFacebook);
  els.targetSkool.setAttribute('aria-pressed', String(!isFacebook));
  els.targetFacebook.classList.toggle('is-active', isFacebook);
  els.targetFacebook.setAttribute('aria-pressed', String(isFacebook));

  els.skoolModeSwitch.hidden = isFacebook;
  els.fbFontSwitch.hidden = !isFacebook;

  els.modeEnhanced.classList.toggle('is-active', state.mode !== 'strict');
  els.modeEnhanced.setAttribute('aria-pressed', String(state.mode !== 'strict'));
  els.modeStrict.classList.toggle('is-active', state.mode === 'strict');
  els.modeStrict.setAttribute('aria-pressed', String(state.mode === 'strict'));

  els.fbFontSans.classList.toggle('is-active', state.fbFontStyle === 'sans');
  els.fbFontSans.setAttribute('aria-pressed', String(state.fbFontStyle === 'sans'));
  els.fbFontSerif.classList.toggle('is-active', state.fbFontStyle === 'serif');
  els.fbFontSerif.setAttribute('aria-pressed', String(state.fbFontStyle === 'serif'));

  els.strictNote.hidden = !isStrict;
  if (isFacebook) {
    els.modeIndicator.textContent =
      state.fbFontStyle === 'serif' ? 'Facebook · Serif' : 'Facebook · Sans';
    els.outputHeading.textContent = 'Facebook Unicode Output';
    els.outputHint.textContent = 'Ready to paste into Facebook';
    els.mediaHeading.textContent = 'Diagrams & Images Ready for Facebook';
  } else {
    els.modeIndicator.textContent = isStrict ? 'Strict skoo.li' : 'Enhanced Skool';
    els.outputHeading.textContent = 'Skool Unicode Output';
    els.outputHint.textContent = 'Ready to paste into Skool';
    els.mediaHeading.textContent = 'Diagrams & Images Ready for Skool';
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
  els.diagramThemeLight.classList.toggle('is-active', !isDark);
  els.diagramThemeLight.setAttribute('aria-pressed', String(!isDark));
  els.diagramThemeDark.classList.toggle('is-active', isDark);
  els.diagramThemeDark.setAttribute('aria-pressed', String(isDark));
}

function renderText() {
  const rawInput = els.markdownInput.value;
  const detectedRtf = isRtfInput(rawInput);
  els.inputFormatBadge.textContent = detectedRtf ? 'RTF' : 'MD';
  els.inputFormatBadge.classList.toggle('is-rtf', detectedRtf);

  const output = convertMarkdownToSkool(rawInput, {
    ...getActiveOptions(),
    mediaBaseName: getMediaBaseName(),
  });
  els.unicodeOutput.value = output;

  const inStats = getStats(rawInput);
  const outStats = getStats(output);

  els.inputStats.textContent = `${inStats.chars} chars · ${inStats.words} words · ${inStats.lines} lines`;
  els.outputStats.textContent = `${outStats.chars} chars · ${outStats.lines} lines`;

  if (state.target === 'facebook' && output.length > 0) {
    const fold = getFacebookFoldInfo(output);
    els.foldIndicator.hidden = false;
    els.foldIndicator.textContent = fold.label;
    els.foldIndicator.classList.toggle('is-warning', fold.folds);
  } else {
    els.foldIndicator.hidden = true;
  }
}

function setLoadedFilename(filename) {
  if (!filename) {
    state.loadedFileBaseName = '';
    els.loadedFilename.textContent = '';
    els.loadedFilename.hidden = true;
    return;
  }
  state.loadedFileBaseName = filename.replace(/\.(md|markdown|rtf|txt)$/i, '');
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

  const docFile = files.find((f) => /\.(md|markdown|rtf|txt)$/i.test(f.name) || !isImageFile(f));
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
    const text = await docFile.text();
    els.markdownInput.value = text;
    setLoadedFilename(docFile.name);
    renderText();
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

async function copyOutputToClipboard() {
  const text = els.unicodeOutput.value;

  let copied = await copyTextToClipboard(text);
  if (!copied) {
    const prevStart = els.unicodeOutput.selectionStart;
    const prevEnd = els.unicodeOutput.selectionEnd;
    els.unicodeOutput.focus();
    els.unicodeOutput.select();
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    els.unicodeOutput.setSelectionRange(prevStart, prevEnd);
  }

  if (copied) {
    if (state.copyTimerId !== null) {
      clearTimeout(state.copyTimerId);
    }
    els.copyLabel.textContent = 'Copied!';
    els.btnCopy.classList.add('is-copied');
    state.copyTimerId = window.setTimeout(() => {
      els.copyLabel.textContent = 'Copy';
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
  const text = els.unicodeOutput.value;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const baseName = state.loadedFileBaseName || 'skool-post';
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

  if (!opts.extractMedia) {
    els.mediaSection.hidden = true;
    els.mediaGrid.replaceChildren();
    state.renderedMedia = [];
    return;
  }

  const baseName = getMediaBaseName();
  const { items } = extractMedia(els.markdownInput.value, {
    baseName,
    stripFrontMatter: opts.stripFrontMatter,
  });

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

    // Markdown or HTML image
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

        // Upgrade remote cards so Download uses the saved local export copy cleanly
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
          `<span><strong>Saved ${savedCount} image${savedCount === 1 ? '' : 's'}</strong> for Skool upload in <code></code>` +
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
      'Local image references need Locate Image (or drop the image files alongside your .md file) to save into exports/.';
  } else {
    els.mediaExportStatus.textContent =
      'Static mode: use Copy PNG (paste straight into Skool) or Download, or run "npm run serve" to auto-save files into exports/.';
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

function bindEvents() {
  els.targetSkool.addEventListener('click', () => {
    if (state.target === 'skool') return;
    state.target = 'skool';
    syncModeUI();
    renderText();
    scheduleMediaRender(true);
  });

  els.targetFacebook.addEventListener('click', () => {
    if (state.target === 'facebook') return;
    state.target = 'facebook';
    // Automatically enable #hashtag / @mention protection when switching to Facebook.
    state.enhancedOptions.protectSocialTags = true;
    syncModeUI();
    renderText();
    scheduleMediaRender(true);
  });

  els.fbFontSans.addEventListener('click', () => {
    if (state.fbFontStyle === 'sans') return;
    state.fbFontStyle = 'sans';
    syncModeUI();
    renderText();
  });

  els.fbFontSerif.addEventListener('click', () => {
    if (state.fbFontStyle === 'serif') return;
    state.fbFontStyle = 'serif';
    syncModeUI();
    renderText();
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
    if (!key || state.mode === 'strict') return;
    state.enhancedOptions[key] = target.checked;
    renderText();
    if (key === 'extractMedia' || key === 'stripFrontMatter') {
      scheduleMediaRender(true);
    }
  });

  els.markdownInput.addEventListener('input', () => {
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
    els.markdownInput.value = SAMPLE_MARKDOWN;
    setLoadedFilename('');
    renderText();
    scheduleMediaRender(true);
  });

  els.btnRtfSample.addEventListener('click', () => {
    els.markdownInput.value = RTF_SAMPLE;
    setLoadedFilename('sample-post.rtf');
    renderText();
    scheduleMediaRender(true);
  });

  els.btnMermaidSample.addEventListener('click', () => {
    els.markdownInput.value = MERMAID_SAMPLE_MARKDOWN;
    setLoadedFilename('mermaid-workflow-sample.md');
    renderText();
    scheduleMediaRender(true);
  });

  els.btnClear.addEventListener('click', () => {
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

  // Drag-and-drop .md / .txt / image files onto input editor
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
