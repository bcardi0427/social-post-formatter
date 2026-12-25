# Skool Markdown Formatter — Project Plan

## Goal
Build a fast, local (and optionally self-hostable) **Markdown-to-Skool Unicode Formatter** inspired by `https://www.skoo.li/tools/skool-formatter`, with 100% parity on its core formatting rules plus optional enhancements tailored for Skool posts, comments, and Markdown file workflows.

---

## Why This Is Possible (How Skool Formatting Works)
Skool.com does not render raw Markdown (`**bold**`, `# Heading`, `---`) inside posts or comments, but it **does** display standard Unicode characters—including Mathematical Alphanumeric Symbols and box-drawing lines. Converting Markdown syntax into the corresponding Unicode characters produces styled text that can be copied and pasted directly into Skool posts and comments on desktop and mobile.

---

## Baseline Parity with `skoo.li/tools/skool-formatter`
From inspecting `https://www.skoo.li/tools/skool-formatter`, its exact conversion rules are:

| Markdown Syntax | Output Style | Unicode Mapping | Example |
|---|---|---|---|
| `# Heading` | H1 (Sans-Serif Bold, UPPERCASE) | `A-Z`: `U+1D5D4`–`U+1D5ED`, `0-9`: `U+1D7EC`–`U+1D7F5` | `𝗛𝗘𝗔𝗗𝗜𝗡𝗚 𝟭` |
| `## Heading` | H2 (Bold Serif, case preserved) | `A-Z`: `U+1D400`–`U+1D419`, `a-z`: `U+1D41A`–`U+1D433`, `0-9`: `U+1D7CE`–`U+1D7D7` | `𝐇𝐞𝐚𝐝𝐢𝐧𝐠 𝟐` |
| `### Heading` | H3 (Sans-Serif Italic, case preserved) | `A-Z`: `U+1D608`–`U+1D621`, `a-z`: `U+1D622`–`U+1D63B` (digits plain ASCII) | `𝘏𝘦𝘢𝘥𝘪𝘯𝘨 3` |
| `**text**` / `__text__` | Bold (Serif) | Mathematical Bold Serif (`A-Z`, `a-z`, `0-9`) | `𝐛𝐨𝐥𝐝` |
| `*text*` / `_text_` | Italic (Serif) | Mathematical Italic Serif (`A-Z`: `U+1D434`–`U+1D44D`, `a-z`: `U+1D44E`–`U+1D467`, with lowercase `h` → `U+210E` `ℎ`) | `𝑖𝑡𝑎𝑙𝑖𝑐` |
| `***text***` | Bold Italic (Serif) | Mathematical Bold Italic Serif (`A-Z`: `U+1D468`–`U+1D481`, `a-z`: `U+1D482`–`U+1D49B`) | `𝒃𝒐𝒍𝒅 𝒊𝒕𝒂𝒍𝒊𝒄` |
| `---` | Horizontal Divider | 30 × `─` (`U+2500`) | `──────────────────────────────` |

Core UI features from `skoo.li`:
- Live two-column layout: editable Markdown input on the left, read-only formatted Unicode output on the right.
- Instant live conversion as you type or paste.
- **Copy** button with `"Copied!"` confirmation feedback and **Clear** button.
- Built-in **Supported Formatting** cheat-sheet table.

---

## Optional Enhancements (Beyond `skoo.li`)
`skoo.li` passes lists, inline code, links, strikethrough, blockquotes, and H4 headings through unchanged. We can support a clean **Strict Mode (`skoo.li` exact)** toggle alongside an **Enhanced Skool Mode** (enabled by default or toggled per feature):

1. **Bullet Lists (`- item` / `* item`)** → `• item` (with nested indentation using `◦`).
2. **Inline Code (`` `code` ``)** → Mathematical Monospace (`𝚌𝚘𝚍𝚎`, `U+1D670`–`U+1D6A3`, `0-9`: `U+1D7F6`–`U+1D7FF`).
3. **Markdown Links (`[Label](https://url)`)** → `Label (https://url)` so raw Markdown brackets don't show in Skool (while keeping URLs clickable in Skool).
4. **Strikethrough (`~~text~~`)** → Combining long stroke overlay (`U+0336`).
5. **Blockquotes (`> text`)** → `│ text` (Unicode vertical bar prefix).
6. **H4 Headings (`#### Heading`)** → Sans-Serif Bold (case preserved).
7. **URL-Safe Underscore Handling** → Never treat `_` inside URLs (like `https://example.com/my_page_name`) as `_italic_` delimiters.
8. **File Import & `.md` Drag-and-Drop** → Drop any `.md` file straight onto the input box (or click **Load `.md` File**).
9. **Live Character & Line Counter** → Helpful for Skool post/comment length awareness.
10. **Optional CLI + Clipboard Mode** → Run a one-line command (e.g., `node cli.js path/to/file.md --copy`) so you or an AI agent can convert any `.md` file directly to your clipboard or a `.txt` output file without even opening a browser.

---

## Recommended Tech Stack & Architecture
Keep it **zero-dependency, fast, offline-first, and easy to host anywhere**:

- **Core Conversion Engine (`src/converter.js`)**: Pure ES module JavaScript with zero external dependencies, shared by both the Web UI and the CLI.
- **Web App (`index.html`, `src/styles.css`, `src/app.js`)**:
  - Opens directly in any browser (or via a lightweight local dev server / Proxmox LXC static site).
  - Clean, modern light/dark responsive UI with side-by-side editor/output, mode toggles, drag-and-drop `.md` upload, Copy/Clear buttons, and formatting cheat sheet.
- **CLI Tool (`src/cli.js`)**: Node.js CLI (Node is already installed on this machine) supporting file input, stdin, output file, `--strict` (`skoo.li` exact) vs. `--enhanced`, and `--copy` to clipboard.
- **Automated Test Suite (`tests/converter.test.js`)**: Uses Node's built-in `node:test` runner (zero npm packages required) to verify:
  - Exact `skoo.li` parity fixtures (including italic lowercase `h` = `U+210E` Planck constant, digits in H1/H2/Bold vs. plain digits in H3/Italic/Bold-Italic, and 30-char `─` dividers).
  - Edge cases: underscores inside URLs, mixed bold+italic lines, fenced code blocks, nested lists, emojis, and non-ASCII characters (preserved untouched).

---

## Planned Workspace Structure
```text
f:\AntiGravity Sources\skool-formatter\
├── PLAN.md                  # This plan (created now)
├── README.md                # Usage docs for Web UI & CLI (after approval)
├── package.json             # Scripts (`test`, `cli`, `serve`) — zero runtime deps
├── index.html               # Standalone Web UI
├── src/
│   ├── unicode-maps.js      # Verified Unicode codepoint lookup tables
│   ├── converter.js         # Markdown-to-Skool parser/converter (Strict + Enhanced)
│   ├── app.js               # Web UI controller (live convert, toggles, drag-drop, copy)
│   ├── styles.css           # Clean responsive light/dark styling
│   └── cli.js               # CLI wrapper for `.md` files & clipboard
└── tests/
    └── converter.test.js    # Unit & parity tests using `node:test`
```

---

## Known Unicode & Markdown Pitfalls to Handle Carefully
1. **Italic lowercase `h` gap in Unicode:** `U+1D455` is unassigned; italic `h` must explicitly map to `U+210E` (`ℎ`).
2. **Underscores in URLs and identifiers:** `_italic_` matching must ignore underscores inside `http(s)://...` links or mid-word snake_case identifiers (`birdnet_weekly_analysis`).
3. **Order of inline replacements:** Parse fenced/inline code and links first (or protect them with placeholders), then `***bold italic***`, then `**bold**` / `__bold__`, then `*italic*` / `_italic_`, then `~~strike~~`, so markers don't collide.
4. **Horizontal rules vs. YAML front matter:** If someone drops a Hugo Markdown file with `---` front matter at the top, offer an optional toggle to **Strip YAML front matter** rather than turning it into two divider lines and raw YAML.
5. **Skool accessibility & search note:** Unicode mathematical symbols render visually in Skool, though screen readers and Skool's internal search treat them differently from plain ASCII—so keeping body paragraphs plain ASCII and styling only headings/emphasis is best practice.

---

## Verification Plan (Once Built)
1. Run `node --test tests/converter.test.js` — verify 100% pass across `skoo.li` parity cases, enhanced mode cases, and edge cases.
2. Convert `f:\AntiGravity Sources\hugo\logs\2026-12-04-skool-comment.md` through both the CLI and Web UI and inspect the rendered Unicode output.
3. Open `index.html` in the browser to verify live typing, Strict vs. Enhanced toggles, `.md` file drop, Copy button, and Clear button.

---

## Confirmed Decisions (Ready to Build)
1. **Hosting / Access:** Build as a **local Web UI + CLI** in `f:\AntiGravity Sources\skool-formatter` that is also a zero-dependency **static web tool** ready to deploy (e.g., on Proxmox LXC).
2. **Default Mode:** Default to **Enhanced Skool Mode** (bullets, inline code, links, strikethrough, blockquotes, H4, URL-safe underscores, YAML front-matter stripping) with a 1-click toggle to **Strict `skoo.li` Mode**.
3. **Bonus Integration:** Include a lightweight **Antigravity skill** (plus the CLI `--copy` command) so any agent can convert a `.md` file for Skool in one step.
