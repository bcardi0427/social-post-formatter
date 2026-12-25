#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { convertMarkdownToSkool } from './converter.js';
import { exportMediaForCli } from './cli-media.js';

const HELP_TEXT = `Usage: skool-format [file] [options]

Convert Markdown or RTF into Skool- or Facebook-compatible Unicode text, and
extract/render Mermaid diagrams and images into an upload-ready folder.
Reads from [file], or from stdin when [file] is omitted or "-".

Options:
  --target <platform>        Target platform: skool (default) or facebook
  --skool                    Shortcut for --target skool
  --fb, --facebook           Shortcut for --target facebook
  --sans                     Use Sans-Serif bold/italic emphasis
  --serif                    Use Classic Serif bold/italic emphasis
  --enhanced                 Use Enhanced mode (default)
  --strict                   Use Strict skoo.li parity mode (disables media extraction)
  --keep-front-matter        Preserve YAML front matter instead of stripping it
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
  node src/cli.js post.rtf --fb --copy
  node src/cli.js post.md --facebook --serif -o fb-post.txt
  node src/cli.js post.md --media-dir ./skool-upload --copy
  node src/cli.js post.md --strict -o skool-post.txt
  cat post.md | node src/cli.js --copy
`;

function parseArgs(argv) {
  const opts = {
    file: null,
    target: 'skool',
    fontStyle: 'auto',
    mode: 'enhanced',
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
    } else if (arg === '--target') {
      const next = argv[i + 1];
      if (next !== 'skool' && next !== 'facebook') {
        throw new Error('Invalid --target value (expected "skool" or "facebook")');
      }
      opts.target = next;
      i++;
    } else if (arg.startsWith('--target=')) {
      const value = arg.slice('--target='.length);
      if (value !== 'skool' && value !== 'facebook') {
        throw new Error('Invalid --target= value (expected "skool" or "facebook")');
      }
      opts.target = value;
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

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => chunks.push(chunk));
    process.stdin.on('end', () => resolve(chunks.join('')));
    process.stdin.on('error', reject);
  });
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

  let markdown;
  if (opts.file && opts.file !== '-') {
    const resolved = path.resolve(opts.file);
    try {
      markdown = await fs.readFile(resolved, 'utf8');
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
    markdown = await readStdin();
  }

  const baseName = opts.file && opts.file !== '-' ? path.basename(opts.file) : 'skool-post';
  const isStrictSkool = opts.target === 'skool' && opts.mode === 'strict';
  const extractMediaEnabled = !isStrictSkool && !opts.noMedia;

  const convertOptions = {
    mode: opts.target === 'facebook' ? 'enhanced' : opts.mode,
    target: opts.target,
    fontStyle: opts.fontStyle,
    mediaBaseName: baseName,
    extractMedia: extractMediaEnabled,
  };
  if (opts.keepFrontMatter) {
    convertOptions.stripFrontMatter = false;
  }

  const output = convertMarkdownToSkool(markdown, convertOptions);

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
      const label = opts.target === 'facebook' ? 'Facebook' : 'Skool';
      process.stderr.write(`Copied formatted ${label} text to clipboard (${[...output].length} chars).\n`);
    } catch (err) {
      process.stderr.write(`Error copying to clipboard: ${err.message}\n`);
      process.exitCode = 1;
    }
  }

  if (extractMediaEnabled) {
    const mediaResult = await exportMediaForCli({
      markdown,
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
