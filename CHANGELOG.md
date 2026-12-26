# Changelog

All notable changes to **Skool & Social Post Formatter** (`social-post-formatter`) are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.1.0] - 2026-12-26

### Added
- **Instagram & TikTok PNG Slide Cards (`src/slide-renderer.js`):** New zero-dependency **`Slides`** tab that turns Markdown/RTF/DOCX/HTML notes directly into high-resolution PNG carousel cards in the browser (100% client-side, zero uploads):
  - 3 formats: **IG 4:5** (`1080×1350`), **TikTok 9:16** (`1080×1920`), and **Square 1:1** (`1080×1080`).
  - 3 themes: **Dark**, **Light**, and **Gradient**.
  - Optional `@handle` footer, automatic pagination (up to `10` slides), `1 / N` page pills, `Swipe →` hint, per-slide **Copy PNG** / **Download**, and **Download All PNGs**.
- Added `src/slide-renderer.js` to `Dockerfile` and `deploy.ps1` (plus HTTP 200 smoke check) and unit tests in `tests/slide-renderer.test.js`.

## [2.0.1] - 2026-12-26

### Fixed
- **Auto-Thread Card Collapse (`src/styles.css`):** Added `flex: 0 0 auto` to `.thread-card` and `.thread-card-header` so large threads (e.g., 70+ cards) stay at full readable height inside `.thread-cards-wrap` instead of being squashed by flexbox.
- **Cache-Busting (`index.html`):** Added `?v=2.0.2` query strings to `./src/styles.css` and `./src/app.js` so browsers and CDNs fetch updated UI fixes immediately.

### Removed
- **TikTok & Instagram Targets:** Focused the platform bar on the 5 text-first social platforms (**Skool**, **Facebook**, **LinkedIn**, **X / Twitter**, and **Threads**) since TikTok and Instagram require video/image uploads rather than standalone text posts.

## [2.0.0] - 2026-12-25

### Added
- **5 New Target Platforms (`src/platforms.js`):** Expanded from Skool + Facebook to 7 platforms—**Skool**, **Facebook**, **LinkedIn** (`3,000` cap, ~210-char fold), **X / Twitter** (`280` Free / `25,000` Premium), **TikTok** (`2,200` cap, ~100-char fold), **Instagram** (`2,200` cap, ~125-char fold, `30` `#hashtag` limit tracker), and **Threads** (`500` cap)—with centralized `PLATFORM_PROFILES`, `PLATFORM_ORDER`, and `getPlatformProfile`.
- **Auto-Thread Splitter (`src/thread-splitter.js`):** Splits long **X** and **Threads** posts cleanly along paragraph, bullet/line, and sentence boundaries (never mid-word, mid-URL, or mid-surrogate-pair) with `1/N` thread counters, Web UI Thread Post Cards, and CLI `--thread` mode.
- **X (`t.co`) 23-Char URL Weighting & `$CASHTAG` Protection:** Accurately counts `http(s)://` URLs as 23 characters and emojis as 2 characters in X mode while keeping `$CASHTAGS` (`$AAPL`, `$BTC`), `#hashtags`, and `@mentions` in plain clickable ASCII.
- **TikTok & Instagram Non-Clickable Link Options:** Added configurable link handling (`--link-style <auto|parens|dash|bio|strip>`) including 1-click **`Link in Bio`** (`Label (link in bio)`) and URL stripping for platforms where caption URLs are not clickable.
- **Zero-Dependency Microsoft Word `.docx` Parser (`src/docx-parser.js`):** Unzips `.docx` archives directly in browser and Node 18+ memory using `DataView` + built-in Web Streams `DecompressionStream('deflate-raw')` with support for `Heading1`–`Heading4`/Title/Subtitle, bold, italic, underline, strikethrough, monospace code fonts, nested lists (`word/numbering.xml`), hyperlinks (`document.xml.rels`), `<w:tbl>` tables, and embedded `word/media/*` image extraction.
- **HTML (`.html` / `.htm`) & Standalone Mermaid (`.mmd` / `.mermaid`) Inputs:** Auto-detects `.html` exports (Google Docs, Word, Notion, WordPress) with a zero-dependency Node HTML-to-Markdown fallback, and auto-wraps standalone `.mmd`/`.mermaid` files for immediate 2× PNG rendering and social caption generation.
- **Obsidian Markdown Cleanup:** Automatically cleans `[[Page Name|Custom Label]]` → `Custom Label`, `[[Page Name]]` → `Page Name`, `![[diagram.png]]` → `![diagram.png](diagram.png)` (routed to image extraction), and `==highlighted text==` → `highlighted text` (toggleable in UI and via `--no-obsidian`).
- **Markdown & DOCX Table-to-Card Conversion:** Converts GitHub-Flavored Markdown tables and Word `<w:tbl>` tables into mobile-readable bulleted **Cards** (`--table-style cards`, default) or single-line **Compact** rows (`--table-style compact`), with `--no-tables` to disable.
- **CLI v2.0 Upgrade (`src/cli.js`):** Added `--target` support and shorthands (`--li`/`--linkedin`, `--x`/`--twitter`, `--tt`/`--tiktok`, `--ig`/`--instagram`, `--threads`), `--thread`, `--link-style`, `--table-style`, `--no-tables`, `--no-obsidian`, and binary `.docx`, `.html`, and `.mmd` input handling.

### Changed
- Updated `Dockerfile` and `deploy.ps1` to bundle and smoke-check `src/platforms.js`, `src/thread-splitter.js`, and `src/docx-parser.js`.
- Bumped `package.json` to `2.0.0` and updated `README.md` and the Antigravity skill (`skill/skool-formatter/SKILL.md`).

## [1.2.3] - 2026-12-25

### Fixed
- **Multi-Backtick Inline Code Spans:** Updated `INLINE_CODE_REGEX` in `src/media.js` and CommonMark space-stripping in `src/converter.js` so inline code wrapped in 3+ backticks (e.g., ````` ```` ```mermaid ```` `````) matches its exact closing delimiter instead of leaking extra backticks.

## [1.2.2] - 2026-12-25

### Added
- **SEO & Favicon Assets:** Added `favicon.svg` (matching the purple-to-amber **S** brand mark), `robots.txt`, `sitemap.xml`, and canonical URL tag in `index.html` for Google Search Console indexing.
- Updated `Dockerfile` and `deploy.ps1` to include `favicon.svg`, `robots.txt`, and `sitemap.xml`.

## [1.2.1] - 2026-12-25

### Added
- **Dokploy Deployment Support:** Added `Dockerfile` (`caddy:2-alpine` static image), `docker-compose.yml`, `Caddyfile`, `DOKPLOY.md`, and `.env.example` (no environment variables required for static hosting).
- Updated `.gitignore` to ignore local `.env` / `.env.*` files while keeping `.env.example` tracked.

## [1.2.0] - 2026-12-25

### Added
- **RTF Input Support (`src/rtf-parser.js`):** Auto-detects raw `{\rtf1...}` pasted text and `.rtf` files with support for headings (`\s1`–`\s4` / font-size inference), bold, italic, bold+italic, strikethrough, combining underline (`\ul` → `U+0332`), monospace code fonts, bullet/numbered lists, `HYPERLINK` fields, Windows-1252 smart quotes/dashes, UTF-16 surrogate-pair emojis, and embedded `\pict` PNG/JPEG image extraction.
- **Optional Rich Paste Mode:** Toggle **Rich Paste** On in the Web UI to convert formatted clipboard content (`text/rtf` / `text/html`) directly from Word, Google Docs, or WordPad.
- **Facebook Target Mode:** Added **Skool | Facebook** platform switch with:
  - **Modern Sans** (default) and **Classic Serif** emphasis font styles (`toSansBoldItalic`).
  - `Label — https://url` link formatting for clean Link Preview Cards.
  - Automatic plain-ASCII protection for `#hashtags` and `@mentions` (toggleable via **Keep `#Tags` Plain**).
  - Mobile-safe 18-character heavy divider (`━━━━━━━━━━━━━━━━━━`).
  - Live `"See more"` fold hint badge (`getFacebookFoldInfo`).
- **Underline Support:** Added `toUnderline` (`U+0332`) for HTML `<u>text</u>` and RTF `\ul` with an **Underline** toggle chip.
- **CLI Flags:** Added `--target <skool|facebook>`, `--skool`, `--fb` / `--facebook`, `--sans`, and `--serif`.
- **Samples & Tests:** Added `samples/sample-post.rtf` and `tests/rtf-and-facebook.test.js` (31/31 tests passing).
- **Repository Setup:** Added `.gitignore`, `CHANGELOG.md`, and updated `README.md` and `package.json` for GitHub (`social-post-formatter`).

### Changed
- Renamed UI header from **Skool Markdown Formatter** to **Skool & Social Post Formatter**.
- Updated `sanitizeBaseName` in `src/media.js` to strip `.rtf` extensions cleanly.
- Updated `deploy.ps1` to deploy and smoke-check `src/rtf-parser.js`.
- Updated the Antigravity skill (`skill/skool-formatter/SKILL.md`) with RTF and Facebook CLI examples.

### Fixed
- Fixed `[hidden]` CSS override on `.mode-switch` and `.fold-badge` so only the active platform's sub-switch is displayed.
- Fixed `isRtfInput` regex word-boundary handling for `\rtf1`.

## [1.1.0] - 2026-12-04

### Added
- **Mermaid-to-2×-PNG Rendering:** Offline vendored `vendor/mermaid.min.js` (v11) with `src/mermaid-browser.js` for client-side rendering (Light/Dark backgrounds, **Copy PNG**, **Download**, **Download All**, **Locate Image**).
- **Media Extraction (`src/media.js`):** Extracts ```` ```mermaid ```` blocks, Markdown images, linked images, and HTML `<img>` tags in document order with `[📷 Attach ...]` placeholders.
- **Local Export Server Endpoints (`src/serve.js`):** Added path-jailed `GET /api/capabilities`, `POST /api/export-media`, and `POST /api/open-folder` for saving upload-ready images to `exports/<doc-name>/`.
- **CLI Headless Mermaid Export (`src/cli-media.js`):** Added `--media-dir`, `--no-media`, and `--diagram-theme <light|dark>` using local headless Chrome/Edge.
- **Sample Files & Tests:** Added `samples/` (`sample-plain-post.md`, `sample-with-mermaid.md`, `sample-mermaid-and-images.md`, `sample-local-badge.svg`) and `tests/media.test.js`.
- **Static Deployment:** Added `deploy.ps1` for static Caddy deployment behind Cloudflare Tunnel (`https://skool.bcardi.org`).

## [1.0.0] - 2026-12-04

### Added
- Zero-dependency Markdown-to-Skool Unicode converter (`src/unicode-maps.js`, `src/converter.js`) with **Strict `skoo.li`** parity (H1–H3, bold, italic with `h` → `U+210E`, bold-italic, 30× `─` divider) and **Enhanced Skool** mode (H4, bullets, monospace inline/fenced code, links, strikethrough, blockquotes, URL/`snake_case`-safe underscores, YAML front-matter stripping).
- Responsive Light/Dark Web UI (`index.html`, `src/styles.css`, `src/app.js`) with live conversion, drag-and-drop file loading, Copy/Clear/Download, live stats, and formatting cheat sheet.
- Node.js CLI (`src/cli.js`) with UTF-8 Windows clipboard support via PowerShell `Set-Clipboard`.
- Local static dev server (`src/serve.js`), unit/parity test suite (`tests/converter.test.js`), `README.md`, and Antigravity skill (`skill/skool-formatter/SKILL.md`).
