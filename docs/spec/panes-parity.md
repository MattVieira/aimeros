# Pane parity · MNC-376

Baseline is aimeros b0cb3ed and Bridge Commander bc/ipad-topbar a817dda. The artifact overlay lives in ui/js/detail.js. pane.js streams terminal output. filepane.js hosts fileedit.js and draw.js, and filectx.js supplies filename and selection context. The comparison covers viewing. Editing, saving, chat quotes and attachment promotion belong to the board.

| Kind | Board behaviour, including phone | Aimeros before | Gap addressed |
| --- | --- | --- | --- |
| Text, logs, unknown text | Plain preview with copy, editor available | Live preformatted text | Copy, wrap control, loading and read errors |
| Markdown | Sanitized GFM tables, copyable highlighted fences, expandable Mermaid, sibling images and audio/video. md.js rewrites media sources only | GFM and sibling images and links | Highlight, copy, expandable diagrams and players. Keep sibling links |
| HTML | Expanded live iframe with directory URL | Live sandboxed iframe with siblings | Keep the sandbox and sibling base |
| PDF | Expanded browser frame, PDF.js scrolling canvases on iOS | PDF bytes read as text | PDF.js on both sizes because native plugins cannot run under sandbox CSP |
| MP4, M4V, MOV, WebM | Native controls, no autoplay, byte seeking | Text, partial MIME map | Inline player and byte ranges |
| MP3, M4A, AAC, WAV, OGG, OGA, Opus, FLAC | Native audio with seeking | Text, partial MIME map | Same controls and byte ranges |
| PNG, JPEG, GIF, WebP, BMP, SVG, AVIF | Fitted image, modal expansion, download | Width fit except BMP | Fit both axes, tap to zoom, BMP and ICO |
| CSV, TSV | Plain text | Plain text | Quoted fields in a scrollable table, sticky header |
| JSON, JSONL | Plain text | Plain text | Highlight with original values and line breaks |
| Code | Plain overlay, highlighted editor preview by extension | Plain text | Highlight directly and copy source |
| Diff, patch | Text, diff grammar in highlighted preview | Plain text | Additions and deletions in theme colours |
| Excalidraw | Dedicated editable canvas | JSON text | Read-only scene rendered with Excalidraw, zoom like an image |
| Other binaries | Download for known extensions, NUL or excessive size | Decoded as text | Download and bounded text preview |
| URL | External link | Frame or blocked-site card | Retain existing behaviour |

## Live comparison

At 127.0.0.1 port 4780, called the board's openArtifact handler with listed card URIs in Chrome at 1440 and touch 390 (iPhone user agent for the iOS path). SLM-180 TXT, LEN-29 CSV and MNC-95 shell opened in the plain body. MNC-349 Markdown used the Markdown body, its PNG fitted to 734 and 336 px and its HTML expanded to 1352 and 365 px. LEN-126 WebM reached readyState 4 on both. SLM-198 PDF used a desktop frame and painted two phone canvases. SLM-44 ZIP offered download. No listed local audio, log, TSV, JSON(L), diff or drawing was available in that board snapshot. Those rows use dispatch code and fixtures. Phone checks are emulation, not physical Safari.

The board caps raw artifacts at 25 MiB by default and buffers them. Aimeros streams files and siblings from disk, including single byte ranges. Playback still depends on browser codecs.

## Aimeros proof

[Open the 32 live screenshots](panes-proof/index.html). On port 7330, the throwaway Bash terminal `am-panes` ran `aimeros pane open test/fixtures/panes/<filename>` for each file. The desktop window maximized the right pane. The touch window selected Panes and used Catppuccin Latte colours locally. Both windows visited PDF page two and returned to page one, and sought to 1.5 seconds in the audio and video. The browser tests also switch away and back to check position retention.
