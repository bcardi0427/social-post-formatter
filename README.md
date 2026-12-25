# Skool & Social Post Formatter

A fast, zero-dependency **Markdown & RTF to Skool / Facebook Unicode Formatter** with a 100% client-side browser Web UI, offline **Mermaid-to-PNG** rendering, Node.js CLI, and Antigravity skill.

Converts Markdown or Rich Text Format (`.rtf` / Word / Google Docs) into Mathematical Alphanumeric Unicode symbols and box-drawing dividers that render cleanly in **Skool.com** and **Facebook** posts and comments.

- **Live Web App:** https://socialpostformatter.app
- **Repository:** https://github.com/bcardi0427/social-post-formatter
- **Changelog:** [CHANGELOG.md](CHANGELOG.md)

---

## Features

- **100% Client-Side Web UI:** Zero build step, zero runtime npm dependencies, zero backend database—nothing pasted or dropped leaves the visitor's browser when hosted statically.
- **Target Platform Switch:**
  - **Skool Mode:** **Enhanced Skool** (default) or **Strict `skoo.li`** exact parity.
  - **Facebook Mode:** **Modern Sans** (default) or **Classic Serif**, `Label — https://url` link preview formatting, plain-ASCII `#hashtag` & `@mention` protection, shorter mobile-safe `18× ━` dividers, and a live `"See more"` fold hint.
- **Markdown + RTF Input (Auto-Detected):**
  - Drag-and-drop or load `.md`, `.markdown`, `.rtf`, or `.txt` files—or paste raw `{\rtf1...}` directly.
  - Optional **Rich Paste** toggle to convert formatted clipboard text (`text/rtf` / `text/html`) straight from Word, Google Docs, or WordPad.
  - Supports RTF headings, bold, italic, strikethrough, underline (`U+0332`), monospace fonts, lists, `HYPERLINK` fields, Windows-1252 smart quotes/dashes, surrogate-pair emojis, and embedded `\pict` PNG/JPEG images.
- **Automatic Mermaid & Image Extraction:**
  - Renders ```` ```mermaid ```` diagrams offline to crisp 2× PNGs via vendored `vendor/mermaid.min.js` (Light/Dark backgrounds).
  - Extracts Markdown images, linked images, HTML `<img>` tags, and embedded RTF `\pict` images with **Copy PNG** (direct paste into Skool/Facebook), **Download**, and **Download All**.
  - When running locally via `npm run serve` or the CLI, automatically saves upload-ready files into `exports/<doc-name>/`.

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

### Static Hosting (Caddy / Nginx / Proxmox LXC)

Copy these static files to any web root and serve `index.html`:
- `index.html`
- `src/` (`unicode-maps.js`, `rtf-parser.js`, `media.js`, `converter.js`, `mermaid-browser.js`, `app.js`, `styles.css`)
- `vendor/mermaid.min.js`

*(Note: Browsers require HTTPS or `localhost` for one-click **Copy** / **Copy PNG** clipboard access.)*

If you deploy via SSH to a static Caddy host using the included script:

```powershell
.\deploy.ps1 -RemoteHost deploy@<your-server-ip> -RemoteDir /var/www/skool-formatter
```

---

## CLI Usage

Run via `node src/cli.js`, `npm run cli --`, or link globally (`npm link`) to use `social-format` / `skool-format`:

```bash
# Convert a Markdown file, copy Unicode output, and export Mermaid PNGs + images
node src/cli.js path/to/post.md --copy

# Convert an RTF file directly for Facebook (Sans-Serif default, #hashtag safe)
node src/cli.js path/to/post.rtf --fb --copy

# Convert Markdown for Facebook using Classic Serif font
node src/cli.js path/to/post.md --facebook --serif -o fb-post.txt

# Export Mermaid PNGs and images into a specific folder
node src/cli.js path/to/post.md --media-dir ./upload-assets --copy

# Render Mermaid diagrams with a dark background
node src/cli.js path/to/post.md --diagram-theme dark --copy

# Write formatted output to a UTF-8 file
node src/cli.js path/to/post.md --out post.txt

# Use Strict skoo.li parity mode
node src/cli.js path/to/post.md --strict --copy

# Keep YAML front matter (--- ... ---) instead of stripping it
node src/cli.js path/to/post.md --keep-front-matter

# Pipe Markdown or RTF via stdin
cat post.md | node src/cli.js --copy
```

### CLI Flags

| Flag | Description |
|---|---|
| `[file]` | Input Markdown or RTF file path; reads from `stdin` if omitted or `-` |
| `--target <skool\|facebook>` | Target platform (`skool` default or `facebook`) |
| `--skool` / `--fb` / `--facebook` | Shorthand flags for `--target` |
| `--sans` / `--serif` | Override emphasis font style |
| `--enhanced` | Use Enhanced Skool mode *(default)* |
| `--strict` | Use Strict `skoo.li` parity mode |
| `--keep-front-matter` | Preserve leading YAML front matter instead of stripping it |
| `--media-dir <dir>` | Custom folder for rendered Mermaid PNGs & extracted images *(default: `exports/<doc-name>/`)* |
| `--no-media` | Disable Mermaid rendering and image extraction |
| `--diagram-theme <light\|dark>` | Mermaid PNG background theme *(default: `light`)* |
| `-o, --out <file>` | Write UTF-8 output to `<file>` (suppresses `stdout`) |
| `-c, --copy` | Copy formatted Unicode output to the system clipboard |
| `-h, --help` | Show CLI usage and examples |

### `stdout` / `stderr` Behavior & Clipboard Encoding

- **`stdout`** receives the converted Unicode text (unless `-o` / `--out` is passed).
- **`stderr`** receives confirmation messages (for `--copy`, `--out`, and exported media) and errors, keeping `stdout` clean when piping.
- **Windows clipboard safety:** `--copy` avoids `clip.exe` (which corrupts non-BMP Mathematical Alphanumeric Unicode symbols) and pipes UTF-8 directly into PowerShell `Set-Clipboard`. On macOS it uses `pbcopy`; on Linux it tries `wl-copy`, `xclip`, and `xsel`.

---

## Mode Comparison

| Feature | Strict (`skoo.li`) | Enhanced Skool *(default)* | Facebook Mode |
|---|---|---|---|
| `# Heading` (H1) | Sans Bold UPPERCASE | Sans Bold UPPERCASE | Sans Bold UPPERCASE |
| `## Heading` (H2) | Bold Serif | Bold Serif | Sans Bold *(or Serif)* |
| `### Heading` (H3) | Sans Italic (ASCII digits) | Sans Italic (ASCII digits) | Sans Italic (ASCII digits) |
| `#### Heading` (H4) | Unchanged | Sans Bold | Sans Bold |
| `**bold**` / `*italic*` | Serif (`h` → `ℎ`) | Serif (`h` → `ℎ`) | Sans *(or Serif)* |
| `---` divider | 30 × `─` | 30 × `─` | 18 × `━` (mobile-safe) |
| Bullet lists | Unchanged | `• item` (`◦` nested) | `• item` (`◦` nested) |
| Inline / fenced code | Unchanged | Mathematical Monospace | Mathematical Monospace |
| Links `[Label](url)` | Unchanged | `Label (url)` | `Label — url` (preview-safe) |
| `#Hashtags` & `@Mentions` | Styled if in heading/bold | Styled if in heading/bold | Kept plain ASCII (clickable) |
| Strikethrough / Underline | Unchanged | `U+0336` / `U+0332` | `U+0336` / `U+0332` |
| Blockquotes (`> text`) | Unchanged | `│ text` | `│ text` |
| URL / `snake_case` `_` | Italic delimiter | Preserved intact | Preserved intact |
| YAML front matter | Divider + YAML | Stripped cleanly | Stripped cleanly |
| Mermaid & Images | Unchanged | 2× PNG + placeholder | 2× PNG + placeholder |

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
