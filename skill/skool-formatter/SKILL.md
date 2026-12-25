---
name: skool-formatter
description: Convert Markdown or RTF files and snippets into Skool.com- or Facebook-compatible Unicode text (headings, bold, italic, underline, bullets, inline code, links, dividers, #hashtag safety) and export Mermaid diagrams to 2x PNG plus Markdown/HTML/RTF images via the local skool-formatter CLI.
---

# Skool & Social Post Formatter Skill

Skool.com and Facebook do not render raw Markdown (`**bold**`, `# Heading`, `---`, or Mermaid diagrams) or raw RTF in posts and comments, but they render Mathematical Alphanumeric Unicode characters, box-drawing dividers, and uploaded PNG/image attachments. Use the local `skool-formatter` CLI to convert `.md` or `.rtf` content to Skool- or Facebook-ready Unicode and extract uploadable images.

## Quick Commands

### Convert a Markdown or RTF file for Skool (Recommended)

```bash
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md|.rtf>" --copy
```

- Auto-detects **Markdown** vs. **RTF (`{\rtf1...}`)** input.
- Uses **Enhanced Skool** mode by default (H1–H4, bold/italic/bold-italic, underline, `•` / `◦` bullets, monospace `` `code` ``, `Label (url)` links, `│` blockquotes, strikethrough, URL/snake_case-safe underscores, YAML front-matter stripping, and Mermaid/image/RTF `\pict` extraction).
- Any ```` ```mermaid ```` diagrams are rendered to crisp 2× PNGs via headless Chrome/Edge, and any local, `data:`, `http(s):`, or embedded RTF `\pict` images are copied into `F:\AntiGravity Sources\skool-formatter\exports\<doc-name>\`.
- On Windows, `--copy` pipes UTF-8 through PowerShell `Set-Clipboard` (never `clip.exe`, which corrupts non-BMP Unicode symbols).

### Convert for Facebook (`--fb` / `--facebook`)

```bash
# Modern Sans-Serif default, Label — URL preview links, plain #hashtags/@mentions, 18× ━ mobile divider
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md|.rtf>" --fb --copy

# Override with Classic Serif emphasis
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md|.rtf>" --facebook --serif --copy
```

### Export Mermaid PNGs and images to a custom folder

```bash
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md|.rtf>" --media-dir "<output-folder>" --copy
```

### Convert a snippet via stdin

```powershell
@'
# Weekly Update
Check out **3 highlights** at `example.com`:
- First item
- Second item
'@ | node "F:\AntiGravity Sources\skool-formatter\src\cli.js" --copy
```

### Save output to a file instead of stdout

```bash
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md|.rtf>" --out "<output.txt>"
```

### Additional Flags

```bash
# Strict skoo.li rules only (no bullets, inline code, links, strikethrough, underline, blockquotes, H4, front-matter stripping, or media extraction)
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md>" --strict --copy

# Enhanced mode while keeping leading YAML front matter
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md>" --keep-front-matter --copy

# Disable Mermaid/image extraction or render Mermaid on a dark background
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md>" --no-media --copy
node "F:\AntiGravity Sources\skool-formatter\src\cli.js" "<path-to-file.md>" --diagram-theme dark --copy
```

## Notes on Output Streams

- `stdout`: receives the converted Unicode text (omitted when `--out` is used).
- `stderr`: receives status confirmations (`Copied ...` / `Wrote ...` / `Saved N uploadable media file(s) ...`) and warnings/errors, so piping `stdout` stays clean.
