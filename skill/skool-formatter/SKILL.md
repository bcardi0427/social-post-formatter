---
name: skool-formatter
description: Convert Markdown, Word (.docx), RTF, HTML, or Mermaid (.mmd) files and snippets into Unicode posts/threads for Skool, Facebook, LinkedIn, X (Twitter), TikTok, Instagram, and Threads—with Auto-Thread splitting, Table-to-Card conversion, Obsidian wikilink cleanup, and 2x Mermaid PNG + embedded image extraction via the local skool-formatter CLI.
---

# Skool & Social Post Formatter Skill (v2.0)

Social platforms (**Skool**, **Facebook**, **LinkedIn**, **X / Twitter**, **TikTok**, **Instagram**, and **Threads**) do not render raw Markdown (`**bold**`, `# Heading`, pipe tables, or Mermaid code), Word `.docx`, raw HTML, or RTF in posts and comments—but they render Mathematical Alphanumeric Unicode characters, box-drawing dividers, and uploaded PNG/image attachments. Use the local `skool-formatter` CLI to convert documents or snippets into platform-tailored Unicode posts (or numbered threads) and extract upload-ready images.

## Supported Targets & Shorthands

| Platform | `--target` | Shorthand Flags | Highlights |
|---|---|---|---|
| **Skool** *(default)* | `--target skool` | `--skool` | Classic Serif emphasis, `30× ─` dividers, `Label (url)` links, or `--strict` `skoo.li` parity |
| **Facebook** | `--target facebook` | `--fb`, `--facebook` | Modern Sans, `Label — url` preview links, plain `#hashtags`/`@mentions`, `18× ━` dividers |
| **LinkedIn** | `--target linkedin` | `--li`, `--linkedin` | Modern Sans (`3,000` cap, ~210 fold), `Label — url`, plain `#hashtags`/`@mentions` |
| **X (Twitter)** | `--target x` | `--x`, `--twitter` | `280` weighted cap (`t.co` URL = 23 chars), plain `$CASHTAGS`/`#tags`/`@mentions`, `--thread` |
| **TikTok** | `--target tiktok` | `--tt`, `--tiktok` | `2,200` cap, `#tag`/`@mention` safety, pairs well with `--link-style bio` |
| **Instagram** | `--target instagram` | `--ig`, `--instagram` | `2,200` cap (`30` `#tags`), `#tag`/`@mention` safety, pairs well with `--link-style bio` |
| **Threads** | `--target threads` | `--threads` | `500` cap, `#tag`/`@mention` safety, `--thread` Auto-Thread Splitter (`1/N`) |

## Quick Commands

### Convert Markdown, Word `.docx`, RTF, HTML, or Mermaid `.mmd`

```bash
# Default Skool Enhanced mode (copies Unicode to clipboard + saves Mermaid/images to exports/<doc-name>/)
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md|.docx|.rtf|.html|.mmd>" --copy

# Word (.docx) document -> LinkedIn post (also extracts embedded word/media/* images!)
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-draft.docx>" --li --copy

# Facebook post (Modern Sans default, or add --serif for Classic Serif)
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.rtf>" --fb --copy
```

### Split Long Posts into X or Threads Numbered Threads (`--thread`)

```bash
# Splits along paragraph/line/sentence boundaries with 1/N counters, joined by "--- [Post Break] ---"
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-post.md>" --x --thread --copy
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-post.html>" --threads --thread --copy
```

### Control Links, Tables, and Obsidian Syntax

```bash
# Replace non-clickable URLs on Instagram / TikTok with "Label (link in bio)" (auto|parens|dash|bio|strip)
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-post.md>" --ig --link-style bio --copy
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-post.md>" --tt --link-style strip --copy

# Format Markdown or DOCX tables as bulleted cards (default) or compact one-line rows (or --no-tables)
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-post.md>" --li --table-style compact --copy

# Disable Obsidian [[wikilink]] and ==highlight== cleanup if literal brackets are desired
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-note.md>" --no-obsidian --copy
```

### Export Mermaid PNGs and Embedded Images to a Custom Folder

```bash
# Works for ```mermaid blocks inside .md/.html, standalone .mmd/.mermaid files, .docx media, and RTF \pict
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-diagram.mmd>" --li --media-dir "<output-folder>" --copy
```

### Convert a Snippet via `stdin` or Write to a File

```powershell
@'
# Launch Update
Tracking $NVDA and [[Product Roadmap|our v2 roadmap]] at [Demo](https://socialpostformatter.app):
| Platform | Limit |
| --- | --- |
| X | 280 |
| Threads | 500 |
'@ | node "F:\AntiGravity Sources\skool-formatter\src\cli.js" --x --thread --copy
```

```bash
# Save UTF-8 output to a file (suppresses stdout)
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.docx>" --li --out "<output.txt>"
```

### Additional Flags

```bash
# Strict skoo.li parity rules (Skool only; disables bullets, links, tables, front-matter stripping, and media)
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md>" --strict --copy

# Keep leading YAML front matter, disable media extraction, or render dark-theme Mermaid PNGs
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md>" --keep-front-matter --copy
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md>" --no-media --copy
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md>" --diagram-theme dark --copy
```

## Notes on Output Streams & Clipboard Safety

- `stdout`: receives the converted Unicode text (omitted when `--out` is used).
- `stderr`: receives status confirmations (`Copied formatted <Platform> text...` / `Copied <N>-post <Platform> thread...` / `Wrote ...` / `Saved N uploadable media file(s) ...`) and warnings/errors, keeping `stdout` clean for piping.
- Windows `--copy` pipes UTF-8 through PowerShell `Set-Clipboard` (never `clip.exe`, which corrupts non-BMP Unicode symbols).
