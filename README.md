# Skool & Social Post Formatter

A fast, zero-dependency **Markdown, Word (`.docx`), RTF, HTML & Mermaid to Multi-Platform Social Unicode Formatter** with a 100% client-side browser Web UI, Auto-Thread Splitter, offline **Mermaid-to-PNG** rendering, Node.js CLI, and Antigravity skill.

Converts Markdown (including Obsidian notes and GFM tables), Microsoft Word (`.docx`), Rich Text Format (`.rtf`), HTML (`.html` / `.htm`), or Mermaid (`.mmd` / `.mermaid`) into Mathematical Alphanumeric Unicode symbols, mobile-safe dividers, and numbered threads tailored for **Skool**, **Facebook**, **LinkedIn**, **X (Twitter)**, **TikTok**, **Instagram**, and **Threads**.

- **Live Web App:** https://socialpostformatter.app
- **Repository:** https://github.com/bcardi0427/social-post-formatter
- **Changelog:** [CHANGELOG.md](CHANGELOG.md)

---

## Features

- **100% Client-Side & Zero-Dependency:** Zero build step, zero runtime `npm` packages, zero backend database—even binary `.docx` ZIP decompression (`DecompressionStream('deflate-raw')`) and 2× Mermaid PNG rendering run entirely in browser memory.
- **7 Target Platforms (`src/platforms.js`):**
  - **Skool:** **Enhanced Skool** *(default)* or **Strict `skoo.li`** exact parity (`30× ─` dividers, `Label (url)` links).
  - **Facebook:** **Modern Sans** *(default)* or **Classic Serif**, `63,206`-char cap, ~140-char `"See more"` fold badge, `Label — url` link preview formatting, plain `#hashtag`/`@mention` protection, `18× ━` mobile dividers.
  - **LinkedIn:** `3,000`-char cap, ~210-char / 3-line fold hint, clean professional Sans/Serif emphasis, `#hashtag`/`@mention` protection.
  - **X (Twitter):** `280`-char Free / `25,000`-char Premium cap, accurate **`t.co` 23-character URL weighting**, 2-char emoji weighting, plain-ASCII `$CASHTAG` (`$AAPL`, `$BTC`) + `#hashtag`/`@mention` protection, and **Auto-Thread Splitter**.
  - **TikTok:** `2,200`-char cap, ~100-char fold hint, `#hashtag`/`@mention` safety, and 1-click **`Link in Bio`** toggle (`Label (link in bio)`).
  - **Instagram:** `2,200`-char cap, ~125-char fold hint, `30 #hashtag` limit tracker, and **`Link in Bio`** link formatting options.
  - **Threads:** `500`-char cap, `#hashtag`/`@mention` protection, and **Auto-Thread Splitter (`1/N`)**.
- **Auto-Thread Splitter (`src/thread-splitter.js`):**
  - Automatically splits long **X** (`280`) and **Threads** (`500`) posts at paragraph, bullet/line, or sentence boundaries (never slicing mid-word, mid-URL, or mid-emoji) with `1/N` post counters and individual one-click **Copy Post** cards.
- **Multi-Format Input (Auto-Detected):**
  - **Markdown & Obsidian (`.md`, `.markdown`, `.txt`):** Cleans Obsidian `[[Page|Label]]`, `[[Page]]`, `![[image.png]]`, and `==highlights==`, plus YAML front matter.
  - **Microsoft Word (`.docx`):** Zero-dependency PKZIP + XML parser supporting headings, bold/italic/underline/strikethrough, monospace code fonts, nested lists, hyperlinks, `<w:tbl>` tables, and embedded `word/media/*` images.
  - **Rich Text Format (`.rtf`) & Rich Paste:** Supports RTF headings, inline styles, underline (`U+0332`), lists, `HYPERLINK` fields, Windows-1252 smart quotes, emojis, and embedded `\pict` PNG/JPEG images—plus optional **Rich Paste** straight from Word or Google Docs.
  - **HTML (`.html`, `.htm`):** Converts exported or pasted HTML documents (Google Docs, Word, Notion, WordPress) while preserving `<img>` tags for extraction.
  - **Mermaid Diagrams (`.mmd`, `.mermaid`):** Auto-wraps standalone Mermaid files, renders 2× PNGs immediately, and generates ready-to-paste social captions.
- **Markdown & Word Table-to-Card Conversion:**
  - Converts GFM pipe tables and Word `<w:tbl>` tables into mobile-friendly bulleted **Cards** *(default)* or single-line **Compact** rows instead of unreadable raw pipes.
- **Automatic Mermaid & Embedded Image Extraction:**
  - Renders ```` ```mermaid ```` diagrams offline to crisp 2× PNGs via vendored `vendor/mermaid.min.js` (Light/Dark themes).
  - Extracts Markdown images, Obsidian `![[embeds]]`, HTML `<img>` tags, embedded Word `.docx` `word/media/*` images, and embedded RTF `\pict` images with **Copy PNG**, **Download**, and local `exports/<doc-name>/` saving.

---

## Quick Start

### Web UI (Local Dev Server)

Requires Node.js 18+:

```bash
npm run serve
```

Then open **http://127.0.0.1:4173** in your browser. Change the port with `--port <n>` or `PORT`:

```bash
node src/serve.js --port 8080
```

### Static Hosting (Caddy / Docker / Dokploy / Proxmox LXC)

Copy these static files to any web root and serve `index.html`:
- `index.html`, `favicon.svg`, `robots.txt`, `sitemap.xml`
- `src/` (`unicode-maps.js`, `platforms.js`, `thread-splitter.js`, `docx-parser.js`, `rtf-parser.js`, `media.js`, `converter.js`, `mermaid-browser.js`, `app.js`, `styles.css`)
- `vendor/mermaid.min.js`

*(Note: Browsers require HTTPS or `localhost` for one-click **Copy** / **Copy PNG** clipboard access.)*

To deploy via SSH to a static Caddy host using the included PowerShell script:

```powershell
.\deploy.ps1 -RemoteHost deploy@<your-server-ip> -RemoteDir /var/www/skool-formatter
```

---

## CLI Usage

Run via `node src/cli.js`, `npm run cli --`, or link globally (`npm link`) to use `social-format` / `skool-format`:

```bash
# Convert a Markdown file for Skool, copy Unicode output, and export Mermaid PNGs + images
node src/cli.js path/to/post.md --copy

# Convert a Microsoft Word (.docx) document for LinkedIn (extracts embedded Word images too!)
node src/cli.js path/to/draft.docx --li --copy

# Convert a long post into an X (Twitter) numbered thread (respects t.co 23-char URLs & $CASHTAGS)
node src/cli.js path/to/thread.md --x --thread --copy

# Convert for Instagram or TikTok using "link in bio" link formatting
node src/cli.js path/to/launch.md --ig --link-style bio --copy
node src/cli.js path/to/caption.md --tt --link-style bio --copy

# Convert an HTML export into a numbered Threads post series
node src/cli.js path/to/export.html --threads --thread -o threads-posts.txt

# Render a standalone Mermaid (.mmd) diagram to 2x PNG and copy a LinkedIn caption
node src/cli.js path/to/architecture.mmd --linkedin --media-dir ./upload-assets --copy

# Convert an RTF file for Facebook with compact single-line tables
node src/cli.js path/to/post.rtf --fb --table-style compact --copy

# Use Strict skoo.li parity mode (Skool only)
node src/cli.js path/to/post.md --strict --copy

# Pipe Markdown, HTML, RTF, or Mermaid via stdin
cat post.md | node src/cli.js --li --copy
```

### CLI Flags

| Flag | Description |
|---|---|
| `[file]` | Input `.md`, `.docx`, `.rtf`, `.html`, `.mmd`, or `.txt` path; reads `stdin` if omitted or `-` |
| `--target <platform>` | `skool` *(default)*, `facebook`, `linkedin`, `x`, `tiktok`, `instagram`, or `threads` |
| `--skool` | Shorthand for `--target skool` |
| `--fb`, `--facebook` | Shorthand for `--target facebook` |
| `--li`, `--linkedin` | Shorthand for `--target linkedin` |
| `--x`, `--twitter` | Shorthand for `--target x` |
| `--tt`, `--tiktok` | Shorthand for `--target tiktok` |
| `--ig`, `--instagram` | Shorthand for `--target instagram` |
| `--threads` | Shorthand for `--target threads` |
| `--thread` / `--no-thread` | Split output into numbered `1/N` thread posts joined by `--- [Post Break] ---` |
| `--sans` / `--serif` | Override emphasis font style (`Modern Sans` or `Classic Serif`) |
| `--link-style <style>` | `auto` *(default)*, `parens` (`Label (url)`), `dash` (`Label — url`), `bio` (`Label (link in bio)`), or `strip` |
| `--table-style <style>` | Markdown/DOCX table layout: `cards` *(default)* or `compact` |
| `--no-tables` | Disable Markdown/DOCX table conversion |
| `--no-obsidian` | Disable Obsidian `[[wikilink]]` and `==highlight==` cleanup |
| `--enhanced` / `--strict` | Enhanced mode *(default)* or Strict `skoo.li` parity mode (Skool only) |
| `--keep-front-matter` | Preserve leading YAML front matter instead of stripping it |
| `--media-dir <dir>` | Custom folder for rendered Mermaid PNGs & extracted images *(default: `exports/<doc-name>/`)* |
| `--no-media` | Disable Mermaid rendering and image extraction |
| `--diagram-theme <light\|dark>` | Mermaid PNG background theme *(default: `light`)* |
| `-o, --out <file>` | Write UTF-8 output to `<file>` (suppresses `stdout`) |
| `-c, --copy` | Copy formatted Unicode output to the system clipboard |
| `-h, --help` | Show CLI usage and examples |

### `stdout` / `stderr` Behavior & Clipboard Encoding

- **`stdout`** receives the converted Unicode text (unless `-o` / `--out` is passed).
- **`stderr`** receives confirmation messages (for `--copy`, `--out`, thread post counts, and exported media) and errors, keeping `stdout` clean when piping.
- **Windows clipboard safety:** `--copy` never uses `clip.exe` (which corrupts non-BMP Mathematical Alphanumeric Unicode symbols) and instead pipes UTF-8 directly into PowerShell `Set-Clipboard`. On macOS it uses `pbcopy`; on Linux it tries `wl-copy`, `xclip`, and `xsel`.

---

## Platform Profiles Overview

| Platform | Char Limit | `"See more"` Fold | Default Emphasis | Default Links | Tag Protection | Thread Splitter |
|---|---|---|---|---|---|---|
| **Skool** | — | — | Classic Serif | `Label (url)` | Optional | — |
| **Facebook** | `63,206` | ~`140` chars | Modern Sans | `Label — url` | `#tags` `@mentions` | — |
| **LinkedIn** | `3,000` | ~`210` chars / 3 lines | Modern Sans | `Label — url` | `#tags` `@mentions` | — |
| **X (Twitter)** | `280` *(25K Prem.)* | `280` (`t.co` = 23) | Modern Sans | `Label — url` | `#tags` `@mentions` `$CASH` | Yes (`1/N`) |
| **TikTok** | `2,200` | ~`100` chars | Modern Sans | `Label — url` *(+ Bio toggle)* | `#tags` `@mentions` | — |
| **Instagram** | `2,200` | ~`125` chars (`30` `#tags`) | Modern Sans | `Label — url` *(+ Bio toggle)* | `#tags` `@mentions` | — |
| **Threads** | `500` | `500` chars | Modern Sans | `Label — url` | `#tags` `@mentions` | Yes (`1/N`) |

---

## Running Tests

Uses Node's built-in test runner (`node:test`) with zero external packages:

```bash
npm test
```

(Runs `node --test tests/*.test.js`.)

---

## Installing the Antigravity Skill

An Antigravity skill is included in [`skill/skool-formatter/SKILL.md`](skill/skool-formatter/SKILL.md). To install it globally:

**PowerShell (Windows):**
```powershell
Copy-Item -Recurse -Force ".\skill\skool-formatter" "$HOME\.gemini\config\skills\skool-formatter"
```

**macOS / Linux:**
```bash
mkdir -p ~/.gemini/config/skills
cp -r skill/skool-formatter ~/.gemini/config/skills/skool-formatter
```

---

## Sample Files

Try the ready-to-test files in `samples/`:
- `samples/sample-plain-post.md` — Markdown without Mermaid or images
- `samples/sample-with-mermaid.md` — Multi-diagram Mermaid sample
- `samples/sample-mermaid-and-images.md` + `samples/sample-local-badge.svg` — Mermaid + local & inline images
- `samples/sample-post.rtf` — RTF sample with headings, styles, lists, hyperlinks, smart quotes, and `#hashtags`
- `samples/sample-post.docx` — Word `.docx` sample with headings, inline formatting, lists, links, and embedded media
