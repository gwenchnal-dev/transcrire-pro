# Credits and third-party licenses

Transcrire Pro — Copyright © 2026 Denis Loessence — licensed under the GNU GPL v3 (see `LICENSE`).

This application bundles or uses the following components, under their own licenses:

| Component | License | Role |
|---|---|---|
| [Electron](https://www.electronjs.org) | MIT | application window and runtime |
| [FFmpeg](https://ffmpeg.org) (via `ffmpeg-static`) | GPL-3.0-or-later | audio splitting and cleaning |
| `ffprobe-static` | MIT | reading audio properties |
| [wavesurfer.js](https://wavesurfer.xyz) | BSD-3-Clause | player waveform |
| `html-to-docx` | MIT | Word export |
| Fonts Barlow, Barlow Condensed, IBM Plex Mono (via `@fontsource`) | SIL Open Font License 1.1 | user interface |

The full license texts are in the corresponding packages (`node_modules`) and with their authors.
Transcription and the assistant go through the [OpenRouter](https://openrouter.ai) service with **your own API key**; that service has its own terms of use.
