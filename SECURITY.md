# Sécurité

## Données et clé API
- La clé OpenRouter est saisie dans les Réglages et stockée **chiffrée** par le système (DPAPI sous Windows, Trousseau sous macOS). Elle n'est jamais écrite en clair ni présente dans le code ou dans ce dépôt.
- Les audios et transcriptions restent sur ton ordinateur. Seuls les extraits audio à transcrire et les textes envoyés à l'assistant partent vers OpenRouter.
- Le lecteur n'a accès qu'au fichier audio chargé, pas au reste du disque.

## Signaler une faille
Ouvre une « Security advisory » privée dans l'onglet *Security* du dépôt GitHub, ou une issue sans détail exploitable. Ne publie pas de clé API.

## Vérifier un téléchargement
Chaque version publiée contient `SHA256SUMS.txt`. Compare l'empreinte du fichier téléchargé :
- Windows (PowerShell) : `Get-FileHash .\Transcrire-Pro-0.1.0-portable.exe -Algorithm SHA256`
- macOS : `shasum -a 256 Transcrire-Pro-0.1.0-mac-arm64.dmg`

Les applications ne sont pas signées par un certificat payant : Windows et macOS afficheront un avertissement au premier lancement (voir la notice d'installation du README).
