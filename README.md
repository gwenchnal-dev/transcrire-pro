# Transcrire Pro

Application de bureau gratuite : **audio → transcription en français → éditeur minuté → assistant de rédaction**.
Pensée pour les comptes rendus de réunions longues (plusieurs heures) : l'audio est découpé, nettoyé avec ffmpeg, transcrit via OpenRouter (modèle gratuit, repli payant en option), puis remis en un seul document minuté, synchronisé avec un lecteur audio.

© 2026 Denis Loessence — licence [GNU GPL v3](LICENSE).

## Téléchargement
Dernière version : **[onglet Releases](https://github.com/gwenchnal-dev/transcrire-pro/releases/latest)**

| Système | Fichier |
|---|---|
| Windows 10 / 11 (64 bits) | `Transcrire-Pro-x.y.z-portable.exe` |
| macOS (Intel ; fonctionne aussi sur Apple Silicon grâce à Rosetta, que macOS propose d'installer) | `Transcrire-Pro-x.y.z-mac-x64.dmg` |

`SHA256SUMS.txt` permet de vérifier le fichier (voir [SECURITY.md](SECURITY.md)).

## Installation
Les applications ne sont pas signées par un certificat payant : le système affiche un avertissement la première fois. C'est attendu.

### Windows
1. Télécharge le `.exe` et place-le où tu veux (Bureau, par exemple). Rien à installer : ffmpeg est inclus.
2. Double-clique dessus. Si « Windows a protégé votre ordinateur » apparaît : **Informations complémentaires → Exécuter quand même**.
3. Le démarrage prend 10 à 30 secondes (la version portable se décompresse à chaque lancement).

### macOS
1. Ouvre le `.dmg` et glisse **Transcrire Pro** dans **Applications**.
2. Au premier lancement, si macOS dit que l'app ne peut pas être vérifiée : **clic droit sur l'app → Ouvrir → Ouvrir**. 
   Si macOS annonce que l'app est « endommagée », ouvre le Terminal et lance : `xattr -dr com.apple.quarantine "/Applications/Transcrire Pro.app"`
3. Autorise le micro quand macOS le demande (uniquement pour la dictée de l'assistant).

### Première configuration (Windows et macOS)
1. Crée une clé sur [openrouter.ai](https://openrouter.ai) (menu *Keys*).
2. Dans l'app : **Réglages** → colle la clé (la case « Afficher » permet de la vérifier) → **Tester la clé** → choisis le modèle de l'assistant → **Enregistrer**.
3. **Transcrire un audio…** puis choisis ton fichier (mp3, wav, m4a, mp4…).

La clé est stockée chiffrée sur ton ordinateur. Elle n'est jamais envoyée ailleurs qu'à OpenRouter.

## Développer
```
npm install
npm start      # lance l'application
npm test       # tests
npm run dist:mac / npm run dist:win   # paquets (le .exe Windows sans icône intégrée depuis un Mac)
```
Publier une version : mettre à jour `package.json` et `CHANGELOG.md`, construire (`npm run dist:win`, `npm run dist:mac`), calculer `SHA256SUMS.txt`, puis `gh release create vX.Y.Z <fichiers>`.

## Contribuer
Les issues et pull requests sont bienvenues. Toute contribution est publiée sous la même licence GPL v3.
