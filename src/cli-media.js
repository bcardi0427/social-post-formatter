import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractMedia, sanitizeBaseName } from './media.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const VENDOR_MERMAID_PATH = path.join(ROOT_DIR, 'vendor', 'mermaid.min.js');

async function fileExists(targetPath) {
  if (!targetPath) return false;
  try {
    const stat = await fs.stat(targetPath);
    return stat.isFile();
  } catch {
    return false;
  }
}

/**
 * Finds a local Chromium-based browser executable (Chrome or Edge) for headless Mermaid rendering.
 *
 * @returns {Promise<string | null>}
 */
export async function findChromiumExecutable() {
  const envOverride = process.env.CHROME_PATH || process.env.BROWSER_PATH;
  if (envOverride && (await fileExists(envOverride))) {
    return envOverride;
  }

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const candidates = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      path.join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ];
    for (const candidate of candidates) {
      if (await fileExists(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  if (process.platform === 'darwin') {
    const candidates = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ];
    for (const candidate of candidates) {
      if (await fileExists(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  for (const bin of ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge']) {
    try {
      const resolved = execFileSync('which', [bin], { encoding: 'utf8' }).trim();
      if (resolved && (await fileExists(resolved))) {
        return resolved;
      }
    } catch {
      // Not on PATH
    }
  }
  return null;
}

function buildRenderPageHtml(mermaidBlocks, token, { theme = 'light', scale = 2, padding = 24 }) {
  const safeJson = JSON.stringify(mermaidBlocks).replace(/</g, '\\u003c');
  const safeToken = JSON.stringify(token);
  const bg = theme === 'dark' ? '#0f172a' : '#ffffff';
  const mermaidTheme = theme === 'dark' ? 'dark' : 'default';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Mermaid Headless Renderer</title>
  <script src="/vendor/mermaid.min.js"></script>
</head>
<body>
<script>
(async function () {
  const blocks = ${safeJson};
  const token = ${safeToken};
  const SCALE = ${Number(scale)};
  const PADDING = ${Number(padding)};
  const MAX_DIM = 4096;

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function parseDimensions(svgEl) {
    const vb = svgEl.getAttribute('viewBox');
    if (vb) {
      const parts = vb.trim().split(/[\\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        return { width: parts[2], height: parts[3] };
      }
    }
    const w = parseFloat(svgEl.getAttribute('width') || '');
    const h = parseFloat(svgEl.getAttribute('height') || '');
    if (w > 0 && h > 0) return { width: w, height: h };
    return { width: 800, height: 600 };
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to load SVG into Image'));
      img.src = src;
    });
  }

  const results = [];
  try {
    window.mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: ${JSON.stringify(mermaidTheme)},
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      class: { htmlLabels: false },
      state: { htmlLabels: false },
    });

    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      try {
        const { svg } = await window.mermaid.render('mmd_' + i + '_' + Date.now(), block.code);
        const parser = new DOMParser();
        const doc = parser.parseFromString(svg, 'image/svg+xml');
        const svgEl = doc.documentElement;
        const dims = parseDimensions(svgEl);
        const intrinsicW = Math.max(1, Math.ceil(dims.width));
        const intrinsicH = Math.max(1, Math.ceil(dims.height));

        svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        svgEl.setAttribute('width', String(intrinsicW));
        svgEl.setAttribute('height', String(intrinsicH));
        svgEl.style.maxWidth = 'none';

        const serialized = new XMLSerializer().serializeToString(svgEl);
        const dataUrl = 'data:image/svg+xml;base64,' + utf8ToBase64(serialized);
        const img = await loadImage(dataUrl);

        const totalW = intrinsicW + PADDING * 2;
        const totalH = intrinsicH + PADDING * 2;
        const maxDim = Math.max(totalW, totalH);
        const effScale = maxDim * SCALE > MAX_DIM ? MAX_DIM / maxDim : SCALE;

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(totalW * effScale));
        canvas.height = Math.max(1, Math.round(totalH * effScale));

        const ctx = canvas.getContext('2d');
        ctx.fillStyle = ${JSON.stringify(bg)};
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(
          img,
          PADDING * effScale,
          PADDING * effScale,
          intrinsicW * effScale,
          intrinsicH * effScale
        );

        const pngDataUrl = canvas.toDataURL('image/png');
        const pngBase64 = pngDataUrl.slice(pngDataUrl.indexOf(',') + 1);
        results.push({
          id: block.id,
          filename: block.filename,
          pngBase64,
          width: canvas.width,
          height: canvas.height,
          error: null,
        });
      } catch (err) {
        results.push({
          id: block.id,
          filename: block.filename,
          pngBase64: null,
          width: 0,
          height: 0,
          error: err && err.message ? err.message : String(err),
        });
      }
    }
  } catch (fatalErr) {
    results.push({
      id: 'fatal',
      filename: '',
      pngBase64: null,
      width: 0,
      height: 0,
      error: fatalErr && fatalErr.message ? fatalErr.message : String(fatalErr),
    });
  }

  await fetch('/done?token=' + encodeURIComponent(token), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ results }),
  });
})();
</script>
</body>
</html>`;
}

/**
 * Renders Mermaid diagram blocks to crisp PNG base64 buffers using a headless Chromium browser
 * and the local vendored `vendor/mermaid.min.js`.
 *
 * @param {Array<{ id: string, code: string, filename: string }>} mermaidBlocks
 * @param {{ theme?: 'light' | 'dark', scale?: number, padding?: number, timeoutMs?: number }} [options]
 * @returns {Promise<Array<{ id: string, filename: string, pngBase64: string | null, width: number, height: number, error: string | null }>>}
 */
export async function renderMermaidBlocksHeadless(
  mermaidBlocks,
  { theme = 'light', scale = 2, padding = 24, timeoutMs = 25000 } = {}
) {
  if (!mermaidBlocks || mermaidBlocks.length === 0) {
    return [];
  }

  const browserPath = await findChromiumExecutable();
  if (!browserPath) {
    throw new Error(
      'No Chrome/Edge browser found for headless Mermaid PNG rendering. Set CHROME_PATH or use the Web UI.'
    );
  }

  const mermaidJs = await fs.readFile(VENDOR_MERMAID_PATH);
  const token = crypto.randomBytes(16).toString('hex');
  const html = buildRenderPageHtml(mermaidBlocks, token, { theme, scale, padding });
  const tempProfileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'skool-mmd-profile-'));

  let server = null;
  let child = null;
  let timer = null;

  try {
    const results = await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (err, data) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (err) reject(err);
        else resolve(data);
      };

      server = http.createServer((req, res) => {
        const parsed = new URL(req.url || '/', 'http://127.0.0.1');

        if (req.method === 'GET' && parsed.pathname === '/vendor/mermaid.min.js') {
          res.writeHead(200, {
            'Content-Type': 'text/javascript; charset=utf-8',
            'Content-Length': mermaidJs.length,
          });
          res.end(mermaidJs);
          return;
        }

        if (req.method === 'GET' && parsed.pathname === '/') {
          const buf = Buffer.from(html, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': buf.length,
          });
          res.end(buf);
          return;
        }

        if (req.method === 'POST' && parsed.pathname === '/done') {
          if (parsed.searchParams.get('token') !== token) {
            res.writeHead(403);
            res.end();
            return;
          }
          const chunks = [];
          req.on('data', (c) => chunks.push(c));
          req.on('end', () => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end('{"ok":true}');
            try {
              const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
              finish(null, Array.isArray(payload.results) ? payload.results : []);
            } catch (parseErr) {
              finish(parseErr);
            }
          });
          return;
        }

        res.writeHead(404);
        res.end();
      });

      server.on('error', (err) => finish(err));

      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        const targetUrl = `http://127.0.0.1:${port}/`;

        const browserArgs = [
          '--headless=new',
          '--disable-gpu',
          '--no-first-run',
          '--no-default-browser-check',
          '--disable-extensions',
          '--disable-background-networking',
          `--user-data-dir=${tempProfileDir}`,
          targetUrl,
        ];

        child = spawn(browserPath, browserArgs, {
          stdio: ['ignore', 'ignore', 'pipe'],
          windowsHide: true,
        });

        let stderr = '';
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (d) => {
          stderr += d;
        });

        child.on('error', (err) => finish(err));
        child.on('exit', (code) => {
          if (!settled) {
            finish(
              new Error(
                `Headless browser exited (code ${code}) before finishing Mermaid render${stderr ? `: ${stderr.trim()}` : ''}`
              )
            );
          }
        });

        timer = setTimeout(() => {
          finish(new Error(`Timed out waiting ${timeoutMs}ms for headless Mermaid rendering`));
        }, timeoutMs);
      });
    });

    return results;
  } finally {
    if (child && !child.killed) {
      try {
        child.kill();
      } catch {
        // Ignore
      }
    }
    if (server) {
      await new Promise((resolve) => server.close(() => resolve()));
    }
    await fs.rm(tempProfileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }).catch(() => {});
  }
}

function decodeDataUri(dataUri) {
  const commaIdx = dataUri.indexOf(',');
  if (commaIdx < 0) {
    throw new Error('Malformed data URI');
  }
  const meta = dataUri.slice(5, commaIdx);
  const body = dataUri.slice(commaIdx + 1);
  if (/;base64/i.test(meta)) {
    return Buffer.from(body, 'base64');
  }
  return Buffer.from(decodeURIComponent(body), 'utf8');
}

/**
 * Extracts and saves Mermaid diagram PNGs and referenced Markdown/HTML images for CLI runs.
 *
 * @param {{
 *   markdown: string,
 *   sourceFile?: string | null,
 *   baseName?: string,
 *   mediaDir?: string | null,
 *   diagramTheme?: 'light' | 'dark',
 *   stripFrontMatter?: boolean,
 * }} options
 * @returns {Promise<{ outputDir: string | null, saved: Array<{ name: string, path: string, type: string }>, warnings: string[] }>}
 */
export async function exportMediaForCli({
  markdown,
  sourceFile = null,
  baseName = 'skool-post',
  mediaDir = null,
  diagramTheme = 'light',
  stripFrontMatter = true,
}) {
  const { items, mermaidBlocks, images } = extractMedia(markdown, {
    baseName,
    stripFrontMatter,
  });

  if (items.length === 0) {
    return { outputDir: null, saved: [], warnings: [] };
  }

  const safeFolder = sanitizeBaseName(baseName);
  const outputDir = mediaDir
    ? path.resolve(mediaDir)
    : path.resolve(ROOT_DIR, 'exports', safeFolder);

  await fs.mkdir(outputDir, { recursive: true });

  const saved = [];
  const warnings = [];

  if (mermaidBlocks.length > 0) {
    try {
      const rendered = await renderMermaidBlocksHeadless(mermaidBlocks, { theme: diagramTheme });
      for (const res of rendered) {
        if (res.error || !res.pngBase64) {
          warnings.push(`Mermaid diagram "${res.filename || res.id}" failed: ${res.error || 'empty output'}`);
          continue;
        }
        const destPath = path.join(outputDir, res.filename);
        await fs.writeFile(destPath, Buffer.from(res.pngBase64, 'base64'));
        saved.push({ name: res.filename, path: destPath, type: 'mermaid' });
      }
    } catch (err) {
      warnings.push(`Mermaid rendering failed: ${err.message}`);
    }
  }

  const baseDir = sourceFile && sourceFile !== '-' ? path.dirname(path.resolve(sourceFile)) : process.cwd();

  for (const img of images) {
    const destPath = path.join(outputDir, img.filename);
    try {
      if (img.kind === 'data') {
        const buf = decodeDataUri(img.src);
        await fs.writeFile(destPath, buf);
        saved.push({ name: img.filename, path: destPath, type: 'image' });
      } else if (img.kind === 'remote') {
        const response = await fetch(img.src, { signal: AbortSignal.timeout(15000) });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} fetching ${img.src}`);
        }
        const buf = Buffer.from(await response.arrayBuffer());
        await fs.writeFile(destPath, buf);
        saved.push({ name: img.filename, path: destPath, type: 'image' });
      } else {
        let localPath;
        if (/^file:\/\//i.test(img.src)) {
          localPath = fileURLToPath(img.src);
        } else {
          const cleaned = img.src.split(/[?#]/)[0];
          localPath = path.isAbsolute(cleaned) ? cleaned : path.resolve(baseDir, cleaned);
        }
        await fs.copyFile(localPath, destPath);
        saved.push({ name: img.filename, path: destPath, type: 'image' });
      }
    } catch (err) {
      warnings.push(`Image "${img.src}" (${img.filename}) could not be exported: ${err.message}`);
    }
  }

  return { outputDir, saved, warnings };
}
