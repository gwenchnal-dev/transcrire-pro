# Security policy

## Data and API key
- The OpenRouter key is entered in the app's settings and stored **encrypted** by the operating system (DPAPI on Windows, Keychain on macOS). It is never written in clear text and is not in the code or in this repository.
- Audio files and transcripts stay on your computer. Only the audio excerpts to transcribe and the texts sent to the assistant go to OpenRouter.
- The player can only read the audio file you loaded, not the rest of your disk.

## Reporting a vulnerability
Open a private *Security advisory* from the repository's *Security* tab, or an issue without exploitable details. Never post an API key.

## Verifying a download
Each release includes `SHA256SUMS.txt`. Compare the hash of the file you downloaded:
- Windows (PowerShell): `Get-FileHash .\Transcrire-Pro-0.1.0-portable.exe -Algorithm SHA256`
- macOS: `shasum -a 256 Transcrire-Pro-0.1.0-mac-x64.dmg`

The apps are not signed with a paid certificate: Windows and macOS show a warning on first launch (see the installation notes in the README).
