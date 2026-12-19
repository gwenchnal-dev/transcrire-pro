# Transcrire Pro

Free desktop app: **audio → French transcription → timed editor → writing assistant.**
Built for minutes of long meetings (several hours): the audio is split, cleaned with ffmpeg, transcribed through OpenRouter (free model, optional paid fallback), then reassembled into a single timestamped document synchronised with an audio player.

> **Note:** the app's interface and its transcription are **in French**. Need another language or a fix? Open an [issue](https://github.com/gwenchnal-dev/transcrire-pro/issues) and I will look into it.

© 2026 Denis Loessence — licensed under the [GNU GPL v3](LICENSE).

## Download
Latest version: **[Releases tab](https://github.com/gwenchnal-dev/transcrire-pro/releases/latest)**

| System | File |
|---|---|
| Windows 10 / 11 (64-bit) | `Transcrire-Pro-x.y.z-portable.exe` |
| macOS (Intel build; also runs on Apple Silicon through Rosetta, which macOS offers to install) | `Transcrire-Pro-x.y.z-mac-x64.dmg` |

`SHA256SUMS.txt` lets you verify the download (see [SECURITY.md](SECURITY.md)).

## Installation
The apps are not signed with a paid certificate, so your system shows a warning the first time. This is expected.

### Windows
1. Download the `.exe` and put it anywhere (Desktop, for example). Nothing to install: ffmpeg is included.
2. Double-click it. If "Windows protected your PC" appears: **More info → Run anyway**.
3. Start-up takes 10 to 30 seconds (the portable version unpacks itself at each launch).

### macOS
1. Open the `.dmg` and drag **Transcrire Pro** into **Applications**.
2. On first launch, if macOS says the app cannot be verified: **right-click the app → Open → Open**.
   If macOS says the app is "damaged", open Terminal and run: `xattr -dr com.apple.quarantine "/Applications/Transcrire Pro.app"`
3. Allow the microphone when macOS asks (only used for dictating to the assistant).

### First setup (Windows and macOS)
1. Create a key on [openrouter.ai](https://openrouter.ai) (*Keys* menu).
2. In the app: **Réglages** (Settings) → paste the key (the "Afficher" checkbox lets you check it) → **Tester la clé** (Test the key) → choose the assistant model → **Enregistrer** (Save).
3. **Transcrire un audio…** (Transcribe an audio file), then pick your file (mp3, wav, m4a, mp4…).

The key is stored encrypted on your computer and is only ever sent to OpenRouter.

## Development
```
npm install
npm start      # run the app
npm test       # tests
npm run dist:win / npm run dist:mac   # packages (a Windows .exe built from a Mac has no embedded file icon)
```
Releasing: update `package.json` and `CHANGELOG.md`, build (`npm run dist:win`, `npm run dist:mac`), compute `SHA256SUMS.txt`, then `gh release create vX.Y.Z <files>`.

## Contact
Questions, bugs or fix requests: open an [issue](https://github.com/gwenchnal-dev/transcrire-pro/issues).
