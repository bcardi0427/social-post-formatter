import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const EXPORTS_DIR = path.join(ROOT_DIR, 'exports');
const MAX_JSON_BYTES = 25 * 1024 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function parsePort(argv) {
  let port = Number(process.env.PORT || 4173);

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      process.stdout.write(
        'Usage: node src/serve.js [--port <n>]\n\nServes the Skool Formatter static site on 127.0.0.1 (default port: 4173 or $PORT).\n',
      );
      process.exit(0);
    } else if (arg === '--port' || arg === '-p') {
      const next = argv[i + 1];
      if (!next) {
        throw new Error(`Missing port number after ${arg}`);
      }
      port = Number(next);
      i++;
    } else if (arg.startsWith('--port=')) {
      port = Number(arg.slice('--port='.length));
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid port: ${port}`);
  }

  return port;
}

function isInsideRoot(targetPath) {
  const rel = path.relative(ROOT_DIR, targetPath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

async function resolveSafePath(requestUrl) {
  let parsed;
  try {
    parsed = new URL(requestUrl, 'http://127.0.0.1');
  } catch {
    return { status: 400 };
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return { status: 400 };
  }

  if (decodedPath.includes('\0')) {
    return { status: 400 };
  }

  const relativePath = decodedPath.replace(/^\/+/, '');
  const candidate = path.resolve(ROOT_DIR, relativePath || 'index.html');

  if (!isInsideRoot(candidate)) {
    return { status: 403 };
  }

  let stat;
  try {
    stat = await fs.stat(candidate);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') {
      return { status: 404 };
    }
    return { status: 500 };
  }

  let filePath = candidate;
  if (stat.isDirectory()) {
    filePath = path.join(candidate, 'index.html');
    try {
      const indexStat = await fs.stat(filePath);
      if (!indexStat.isFile()) {
        return { status: 404 };
      }
    } catch {
      return { status: 404 };
    }
  } else if (!stat.isFile()) {
    return { status: 403 };
  }

  try {
    const realTarget = await fs.realpath(filePath);
    const realRoot = await fs.realpath(ROOT_DIR);
    const rel = path.relative(realRoot, realTarget);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      return { status: 403 };
    }
    return { status: 200, filePath: realTarget };
  } catch {
    return { status: 404 };
  }
}

function sendError(res, status, message) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(message);
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-cache',
  });
  res.end(body);
}

function sanitizeSingleSegment(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed || trimmed === '.' || trimmed === '..' || trimmed.includes('/') || trimmed.includes('\\')) {
    return '';
  }
  const safe = trimmed
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  if (!safe || safe === '.' || safe === '..') return '';
  return safe;
}

function resolveInsideExports(folderName, fileName = null) {
  const safeFolder = sanitizeSingleSegment(folderName);
  if (!safeFolder) return null;
  const folderPath = path.resolve(EXPORTS_DIR, safeFolder);
  const relFolder = path.relative(EXPORTS_DIR, folderPath);
  if (!relFolder || relFolder.startsWith('..') || path.isAbsolute(relFolder)) {
    return null;
  }

  if (fileName === null) {
    return { safeFolder, folderPath };
  }

  const safeFile = sanitizeSingleSegment(fileName);
  if (!safeFile) return null;
  const filePath = path.resolve(folderPath, safeFile);
  const relFile = path.relative(folderPath, filePath);
  if (!relFile || relFile.startsWith('..') || path.isAbsolute(relFile)) {
    return null;
  }
  return { safeFolder, folderPath, safeFile, filePath };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_JSON_BYTES) {
        settled = true;
        reject(Object.assign(new Error('Request body exceeds 25 MB limit'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON request body'), { status: 400 }));
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(Object.assign(err, { status: 400 }));
    });
  });
}

async function handleExportMedia(req, res) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, err.status || 400, { error: err.message });
    return;
  }

  const folderTarget = resolveInsideExports(body.folder || 'skool-post');
  if (!folderTarget) {
    sendJson(res, 400, { error: 'Invalid export folder name' });
    return;
  }

  const files = Array.isArray(body.files) ? body.files : [];
  await fs.mkdir(folderTarget.folderPath, { recursive: true });

  const saved = [];
  const errors = [];

  for (const item of files) {
    const fileTarget = resolveInsideExports(folderTarget.safeFolder, item?.name);
    if (!fileTarget) {
      errors.push({ name: String(item?.name || ''), error: 'Invalid file name' });
      continue;
    }

    try {
      let buffer = null;
      if (typeof item.dataBase64 === 'string' && item.dataBase64.length > 0) {
        const cleanBase64 = item.dataBase64.replace(/^data:[^;]+;base64,/i, '');
        buffer = Buffer.from(cleanBase64, 'base64');
      } else if (typeof item.remoteUrl === 'string' && /^https?:\/\//i.test(item.remoteUrl)) {
        const response = await fetch(item.remoteUrl, { signal: AbortSignal.timeout(15000) });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} fetching remote image`);
        }
        const arrayBuf = await response.arrayBuffer();
        if (arrayBuf.byteLength > MAX_JSON_BYTES) {
          throw new Error('Remote image exceeds 25 MB limit');
        }
        buffer = Buffer.from(arrayBuf);
      } else {
        errors.push({ name: fileTarget.safeFile, error: 'Missing dataBase64 or valid http(s) remoteUrl' });
        continue;
      }

      await fs.writeFile(fileTarget.filePath, buffer);
      saved.push({
        name: fileTarget.safeFile,
        path: fileTarget.filePath,
        size: buffer.length,
        url: `/exports/${encodeURIComponent(fileTarget.safeFolder)}/${encodeURIComponent(fileTarget.safeFile)}`,
      });
    } catch (err) {
      errors.push({ name: fileTarget.safeFile, error: err.message });
    }
  }

  sendJson(res, 200, {
    folder: folderTarget.safeFolder,
    folderPath: folderTarget.folderPath,
    saved,
    errors,
  });
}

function openDirectoryInExplorer(folderPath) {
  if (process.platform === 'win32') {
    const child = spawn('explorer.exe', [folderPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.unref();
    return;
  }
  const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(cmd, [folderPath], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
}

async function handleOpenFolder(req, res) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, err.status || 400, { error: err.message });
    return;
  }

  const folderTarget = resolveInsideExports(body.folder || '');
  if (!folderTarget) {
    sendJson(res, 400, { error: 'Invalid export folder name' });
    return;
  }

  try {
    const stat = await fs.stat(folderTarget.folderPath);
    if (!stat.isDirectory()) {
      sendJson(res, 404, { error: 'Export folder does not exist' });
      return;
    }
    openDirectoryInExplorer(folderTarget.folderPath);
    sendJson(res, 200, { opened: true, folderPath: folderTarget.folderPath });
  } catch (err) {
    if (err.code === 'ENOENT') {
      sendJson(res, 404, { error: 'Export folder does not exist' });
      return;
    }
    sendJson(res, 500, { error: err.message });
  }
}

const port = (() => {
  try {
    return parsePort(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  }
})();

const server = http.createServer(async (req, res) => {
  const pathname = (() => {
    try {
      return new URL(req.url || '/', 'http://127.0.0.1').pathname;
    } catch {
      return '';
    }
  })();

  if (req.method === 'GET' && pathname === '/api/capabilities') {
    sendJson(res, 200, {
      localExport: true,
      exportsRoot: EXPORTS_DIR,
    });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/export-media') {
    await handleExportMedia(req, res);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/open-folder') {
    await handleOpenFolder(req, res);
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    sendError(res, 405, 'Method Not Allowed');
    return;
  }

  const result = await resolveSafePath(req.url || '/');
  if (result.status !== 200) {
    const messages = {
      400: 'Bad Request',
      403: 'Forbidden',
      404: 'Not Found',
      500: 'Internal Server Error',
    };
    sendError(res, result.status, messages[result.status] || 'Error');
    return;
  }

  try {
    const data = await fs.readFile(result.filePath);
    const ext = path.extname(result.filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(data);
    }
  } catch {
    sendError(res, 500, 'Internal Server Error');
  }
});

server.listen(port, '127.0.0.1', () => {
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  process.stdout.write(`Skool Formatter server listening at http://127.0.0.1:${actualPort}\n`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
