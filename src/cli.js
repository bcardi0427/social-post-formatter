#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  PLATFORM_ORDER,
  getPlatformProfile,
  convertMarkdownToSkool,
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
  htmlToMarkdown,
} from './rtf-parser.js';
import { exportMediaForCli } from './cli-media.js';

const VALID_TARGETS = new Set(PLATFORM_ORDER);
const VALID_LINK_STYLES = new Set(['auto', 'parens', 'dash', 'bio', 'strip']);
const VALID_TABLE_STYLES = new Set(['cards', 'compact']);

const HELP_TEXT = `Usage: social-format [file] [options]
       skool-format [file] [options]

Convert Markdown, Word (.docx), RTF, HTML, or Mermaid (.mmd) into Unicode text
formatted for Skool, Facebook, LinkedIn, X (Twitter), TikTok, Instagram, or
Threads—and extract/render Mermaid diagrams and embedded images into an
upload-ready folder.
Reads from [file], or from stdin when [file] is omitted or "-".

Target Platforms:
  --target <platform>        skool (default), facebook, linkedin, x, tiktok,
                             instagram, or threads
  --skool                    Shortcut for --target skool
  --fb, --facebook           Shortcut for --target facebook
  --li, --linkedin           Shortcut for --target linkedin
  --x, --twitter             Shortcut for --target x
  --tt, --tiktok             Shortcut for --target tiktok
  --ig, --instagram          Shortcut for --target instagram
  --threads                  Shortcut for --target threads

Formatting & Thread Options:
  --thread                   Split output into numbered thread posts
                             (joined with "--- [Post Break] ---")
  --no-thread                Disable thread splitting (default)
  --sans                     Use Sans-Serif bold/italic emphasis
  --serif                    Use Classic Serif bold/italic emphasis
  --link-style <style>       Link formatting: auto (default), parens, dash,
                             bio ("link in bio"), or strip
  --table-style <style>      Markdown/DOCX table layout: cards (default) or compact
  --no-tables                Disable Markdown table-to-card conversion
  --no-obsidian              Disable Obsidian [[wikilink]] and ==highlight== cleanup
  --enhanced                 Use Enhanced mode (default)
  --strict                   Use Strict skoo.li parity mode (Skool only; disables media)
  --keep-front-matter        Preserve YAML front matter instead of stripping it

Media & Output Options:
  --media-dir <dir>          Folder for rendered Mermaid PNGs & extracted images
                             (default: exports/<doc-name>/ in skool-formatter)
  --no-media                 Disable Mermaid rendering and image extraction
  --diagram-theme <theme>    Mermaid PNG background: light (default) or dark
  -o, --out <file>           Write converted UTF-8 output to <file> (suppresses stdout)
  -c, --copy                 Copy converted Unicode output to system clipboard
  -h, --help                 Show this help message and exit

Streams:
  stdout  Converted Unicode text (unless --out is specified)
  stderr  Status confirmations (--copy / --out / exported media) and error messages

Examples:
  node src/cli.js post.md --copy
  node src/cli.js draft.docx --li --copy
  node src/cli.js thread.md --x --thread --copy
  node src/cli.js launch.md --ig --link-style bio --copy
  node src/cli.js post.rtf --fb --table-style compact --copy
  node src/cli.js architecture.mmd --linkedin --media-dir ./upload-assets --copy
  node src/cli.js export.html --threads --thread -o threads-posts.txt
  cat post.md | node src/cli.js --li --copy
`;

function parseOptionValue(argv, index, flagName) {
  const next = argv[index + 1];
  if (!next || (next.startsWith('-') && next !== '-')) {
    throw new Error(`Missing value after ${flagName}`);
  }
  return next;
}

function validateTarget(value, flagLabel) {
  const normalized = String(value || '').toLowerCase();
  if (!VALID_TARGETS.has(normalized)) {
    throw new Error(
      `Invalid ${flagLabel} value "${value}" (expected one of: ${PLATFORM_ORDER.join(', ')})`
    );
  }
  return normalized;
}

function validateLinkStyle(value, flagLabel) {
  const normalized = String(value || '').toLowerCase();
  if (!VALID_LINK_STYLES.has(normalized)) {
    throw new Error(
      `Invalid ${flagLabel} value "${value}" (expected one of: auto, parens, dash, bio, strip)`
    );
  }
  return normalized;
}

function validateTableStyle(value, flagLabel) {
  const normalized = String(value || '').toLowerCase();
  if (!VALID_TABLE_STYLES.has(normalized)) {
    throw new Error(
      `Invalid ${flagLabel} value "${value}" (expected "cards" or "compact")`
    );
  }
  return normalized;
}

function parseArgs(argv) {
  const opts = {
    file: null,
    target: 'skool',
    fontStyle: 'auto',
    mode: 'enhanced',
    thread: false,
    linkStyle: 'auto',
    tableStyle: 'cards',
    tables: true,
    obsidianCleanup: true,
    keepFrontMatter: false,
    mediaDir: null,
    noMedia: false,
    diagramTheme: 'light',
    outFile: null,
    copy: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--skool') {
      opts.target = 'skool';
    } else if (arg === '--fb' || arg === '--facebook') {
      opts.target = 'facebook';
    } else if (arg === '--li' || arg === '--linkedin') {
      opts.target = 'linkedin';
    } else if (arg === '--x' || arg === '--twitter') {
      opts.target = 'x';
    } else if (arg === '--tt' || arg === '--tiktok') {
      opts.target = 'tiktok';
    } else if (arg === '--ig' || arg === '--instagram') {
      opts.target = 'instagram';
    } else if (arg === '--threads') {
      opts.target = 'threads';
    } else if (arg === '--target') {
      opts.target = validateTarget(parseOptionValue(argv, i, arg), '--target');
      i++;
    } else if (arg.startsWith('--target=')) {
      opts.target = validateTarget(arg.slice('--target='.length), '--target=');
    } else if (arg === '--thread') {
      opts.thread = true;
    } else if (arg === '--no-thread') {
      opts.thread = false;
    } else if (arg === '--link-style') {
      opts.linkStyle = validateLinkStyle(parseOptionValue(argv, i, arg), '--link-style');
      i++;
    } else if (arg.startsWith('--link-style=')) {
      opts.linkStyle = validateLinkStyle(arg.slice('--link-style='.length), '--link-style=');
    } else if (arg === '--table-style') {
      opts.tableStyle = validateTableStyle(parseOptionValue(argv, i, arg), '--table-style');
      i++;
    } else if (arg.startsWith('--table-style=')) {
      opts.tableStyle = validateTableStyle(arg.slice('--table-style='.length), '--table-style=');
    } else if (arg === '--no-tables') {
      opts.tables = false;
    } else if (arg === '--no-obsidian') {
      opts.obsidianCleanup = false;
    } else if (arg === '--sans') {
      opts.fontStyle = 'sans';
    } else if (arg === '--serif') {
      opts.fontStyle = 'serif';
    } else if (arg === '--strict') {
      opts.mode = 'strict';
    } else if (arg === '--enhanced') {
      opts.mode = 'enhanced';
    } else if (arg === '--keep-front-matter') {
      opts.keepFrontMatter = true;
    } else if (arg === '--no-media') {
      opts.noMedia = true;
    } else if (arg === '--media-dir') {
      const next = argv[i + 1];
      if (!next || (next.startsWith('-') && next !== '-')) {
        throw new Error(`Missing directory path after ${arg}`);
      }
      opts.mediaDir = next;
      i++;
    } else if (arg.startsWith('--media-dir=')) {
      const value = arg.slice('--media-dir='.length);
      if (!value) {
        throw new Error('Missing directory path for --media-dir=');
      }
      opts.mediaDir = value;
    } else if (arg === '--diagram-theme') {
      const next = argv[i + 1];
      if (next !== 'light' && next !== 'dark') {
        throw new Error('Invalid --diagram-theme value (expected "light" or "dark")');
      }
      opts.diagramTheme = next;
      i++;
    } else if (arg.startsWith('--diagram-theme=')) {
      const value = arg.slice('--diagram-theme='.length);
      if (value !== 'light' && value !== 'dark') {
        throw new Error('Invalid --diagram-theme= value (expected "light" or "dark")');
      }
      opts.diagramTheme = value;
    } else if (arg === '-c' || arg === '--copy') {
      opts.copy = true;
    } else if (arg === '-o' || arg === '--out') {
      const next = argv[i + 1];
      if (!next || (next.startsWith('-') && next !== '-')) {
        throw new Error(`Missing file path after ${arg}`);
      }
      opts.outFile = next;
      i++;
    } else if (arg.startsWith('--out=')) {
      const value = arg.slice('--out='.length);
      if (!value) {
        throw new Error('Missing file path for --out=');
      }
      opts.outFile = value;
    } else if (arg === '-' || !arg.startsWith('-')) {
      if (opts.file !== null) {
        throw new Error(`Unexpected extra input argument: ${arg}`);
      }
      opts.file = arg;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return opts;
}

function readStdinBuffer() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8'));
    });
    process.stdin.on('end', () => resolve(Buffer.concat(chunks)));
    process.stdin.on('error', reject);
  });
}

function wrapMermaidFenceIfNeeded(rawText) {
  if (/^[ \t]{0,3}```mermaid\b/im.test(rawText)) {
    return rawText;
  }
  return `\`\`\`mermaid\n${rawText.replace(/\r\n?/g, '\n').trim()}\n\`\`\`\n`;
}

async function decodeInputBuffer(rawBuf, resolvedPath = null) {
  if ((resolvedPath && isDocxFilename(resolvedPath)) || isDocxBuffer(rawBuf)) {
    const parsed = await parseDocxToMarkdown(rawBuf);
    return {
      markdown: parsed.markdown,
      markdownForMedia: parsed.markdown,
      inputFormat: undefined,
    };
  }

  const rawText = rawBuf.toString('utf8');

  if ((resolvedPath && /\.(mmd|mermaid)$/i.test(resolvedPath)) || isMermaidInput(rawText)) {
    return {
      markdown: rawText,
      markdownForMedia: wrapMermaidFenceIfNeeded(rawText),
      inputFormat: 'mermaid',
    };
  }

  if ((resolvedPath && /\.html?$/i.test(resolvedPath)) || isHtmlInput(rawText)) {
    return {
      markdown: rawText,
      markdownForMedia: htmlToMarkdown(rawText),
      inputFormat: 'html',
    };
  }

  return {
    markdown: rawText,
    markdownForMedia: rawText,
    inputFormat: undefined,
  };
}

function spawnWithInput(command, args, text) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ['pipe', 'ignore', 'pipe'],
      windowsHide: true,
    });

    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });

    child.on('error', (err) => {
      reject(err);
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        const detail = stderr.trim();
        reject(new Error(`${command} exited with code ${code}${detail ? `: ${detail}` : ''}`));
      }
    });

    child.stdin.on('error', (err) => {
      // Ignore EPIPE if process exits early; close handler will report status.
      if (err.code !== 'EPIPE') {
        reject(err);
      }
    });

    child.stdin.end(text, 'utf8');
  });
}

async function copyToClipboard(text) {
  if (process.platform === 'win32') {
    // Never use clip.exe: it corrupts non-BMP Mathematical Alphanumeric Unicode characters.
    const psScript = text.length === 0
      ? 'Add-Type -AssemblyName PresentationCore; [System.Windows.Clipboard]::Clear()'
      : '[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false); Set-Clipboard -Value ([Console]::In.ReadToEnd())';
    const psArgs = text.length === 0
      ? ['-NoProfile', '-NonInteractive', '-STA', '-Command', psScript]
      : ['-NoProfile', '-NonInteractive', '-Command', psScript];
    try {
      await spawnWithInput('powershell.exe', psArgs, text);
      return;
    } catch (err) {
      if (err.code === 'ENOENT') {
        await spawnWithInput('pwsh', psArgs, text);
        return;
      }
      throw err;
    }
  }

  if (process.platform === 'darwin') {
    await spawnWithInput('pbcopy', [], text);
    return;
  }

  const linuxCandidates = [
    ['wl-copy', []],
    ['xclip', ['-selection', 'clipboard']],
    ['xsel', ['--clipboard', '--input']],
  ];

  let lastError = null;
  for (const [cmd, cmdArgs] of linuxCandidates) {
    try {
      await spawnWithInput(cmd, cmdArgs, text);
      return;
    } catch (err) {
      lastError = err;
      if (err.code !== 'ENOENT') {
        // Tool existed but failed (e.g., no display server); still try remaining fallbacks.
        continue;
      }
    }
  }

  throw new Error(
    `Failed to copy to clipboard (tried wl-copy, xclip, xsel)${lastError ? `: ${lastError.message}` : ''}`,
  );
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\nRun with --help for usage.\n`);
    process.exitCode = 1;
    return;
  }

  if (opts.help) {
    process.stdout.write(HELP_TEXT);
    return;
  }

  let rawBuf;
  let resolved = null;
  if (opts.file && opts.file !== '-') {
    resolved = path.resolve(opts.file);
    try {
      rawBuf = await fs.readFile(resolved);
    } catch (err) {
      process.stderr.write(`Error reading "${opts.file}": ${err.message}\n`);
      process.exitCode = 1;
      return;
    }
  } else {
    if (opts.file !== '-' && process.stdin.isTTY) {
      process.stderr.write('Error: No input file specified and stdin is a terminal.\n\n');
      process.stderr.write(HELP_TEXT);
      process.exitCode = 1;
      return;
    }
    rawBuf = await readStdinBuffer();
  }

  let decoded;
  try {
    decoded = await decodeInputBuffer(rawBuf, resolved);
  } catch (err) {
    const sourceLabel = opts.file && opts.file !== '-' ? `"${opts.file}"` : 'stdin';
    process.stderr.write(`Error parsing ${sourceLabel}: ${err.message}\n`);
    process.exitCode = 1;
    return;
  }

  const { markdown, markdownForMedia, inputFormat } = decoded;

  const baseName = opts.file && opts.file !== '-' ? path.basename(opts.file) : 'skool-post';
  const isStrictSkool = opts.target === 'skool' && opts.mode === 'strict';
  const extractMediaEnabled = !isStrictSkool && !opts.noMedia;

  const convertOptions = {
    mode: opts.target === 'skool' ? opts.mode : 'enhanced',
    target: opts.target,
    fontStyle: opts.fontStyle,
    linkStyle: opts.linkStyle,
    tableStyle: opts.tableStyle,
    tables: opts.tables,
    obsidianCleanup: opts.obsidianCleanup,
    mediaBaseName: baseName,
    extractMedia: extractMediaEnabled,
  };
  if (opts.keepFrontMatter) {
    convertOptions.stripFrontMatter = false;
  }
  if (inputFormat) {
    convertOptions.inputFormat = inputFormat;
  }

  const converted = convertMarkdownToSkool(markdown, convertOptions);
  let posts = null;
  let output = converted;
  if (opts.thread) {
    posts = splitIntoThread(converted, { target: opts.target, addCounter: true });
    output = posts.join('\n\n--- [Post Break] ---\n\n');
  }

  const profile = getPlatformProfile(opts.target);
  const platformLabel = (profile && profile.label) || opts.target;

  if (opts.outFile) {
    const outPath = path.resolve(opts.outFile);
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, output, 'utf8');
    process.stderr.write(`Wrote ${opts.outFile} (${output.length} UTF-16 code units).\n`);
  } else {
    process.stdout.write(output);
  }

  if (opts.copy) {
    try {
      await copyToClipboard(output);
      if (opts.thread && posts) {
        process.stderr.write(
          `Copied ${posts.length}-post ${platformLabel} thread to clipboard (${[...output].length} chars).\n`
        );
      } else {
        process.stderr.write(
          `Copied formatted ${platformLabel} text to clipboard (${[...output].length} chars).\n`
        );
      }
    } catch (err) {
      process.stderr.write(`Error copying to clipboard: ${err.message}\n`);
      process.exitCode = 1;
    }
  }

  if (extractMediaEnabled) {
    const mediaResult = await exportMediaForCli({
      markdown: markdownForMedia,
      sourceFile: opts.file,
      baseName,
      mediaDir: opts.mediaDir,
      diagramTheme: opts.diagramTheme,
      stripFrontMatter: !opts.keepFrontMatter,
    });

    if (mediaResult.outputDir) {
      if (mediaResult.saved.length > 0) {
        process.stderr.write(
          `Saved ${mediaResult.saved.length} uploadable media file(s) to ${mediaResult.outputDir}:\n`
        );
        for (const item of mediaResult.saved) {
          process.stderr.write(`  - ${item.name}\n`);
        }
      }
      for (const warning of mediaResult.warnings) {
        process.stderr.write(`Warning: ${warning}\n`);
      }
    }
  }
}

main().catch((err) => {
  process.stderr.write(`Unexpected error: ${err.message}\n`);
  process.exitCode = 1;
});
