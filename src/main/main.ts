import { app, BrowserWindow, dialog, ipcMain, protocol, safeStorage, shell } from 'electron'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { createReadStream, statSync } from 'node:fs'
import { Readable } from 'node:stream'
import path from 'node:path'
import { transcrire, crêtes, type Resultat } from '../core/pipeline'
import type { Projet, Turn } from '../core/types'
import type { Meta } from '../core/rendre'
// eslint-disable-next-line
const htmlToDocx = require('html-to-docx') as (html: string, header: null, opts: object) => Promise<Buffer>
import { sonder } from '../core/ffmpeg'
import { verifierCle, discuter, transcrireTranche, ApiError } from '../core/openrouter'
import { markdown, texte, srt, vtt } from '../core/rendre'

// Les binaires sont dépaquetés hors de l'archive asar une fois l'application empaquetée.
const unpack = (p: string) => p.replace('app.asar', 'app.asar.unpacked')
const bins = { ffmpeg: unpack(require('ffmpeg-static') as string), ffprobe: unpack(require('ffprobe-static').path as string) }

protocol.registerSchemesAsPrivileged([{ scheme: 'media', privileges: { stream: true, supportFetchAPI: true, bypassCSP: true } }])

// ---- Réglages : la clé API est chiffrée par Windows (safeStorage), jamais écrite en clair ni dans le code.
interface Settings { keyEnc?: string; chatModel?: string; chatFallback?: string; glossaire?: string; traitement?: 'auto' | 'fixe' | 'aucun'; memoire?: string[] }
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json')
let settings: Settings = {}
const load = async () => { try { settings = JSON.parse(await readFile(settingsFile(), 'utf8')) } catch { settings = {} } }
const save = () => writeFile(settingsFile(), JSON.stringify(settings))
const getKey = () => (settings.keyEnc ? safeStorage.decryptString(Buffer.from(settings.keyEnc, 'base64')) : '')

let win: BrowserWindow
let audioAutorise = '' // le protocole media:// ne sert que le fichier chargé dans le lecteur
const MIME: Record<string, string> = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.wma': 'audio/x-ms-wma' }
/** Sert le fichier avec les plages d'octets (206) : sans cela Chromium ne peut pas se déplacer dans l'audio. */
function serveAudio(file: string, range: string | null): Response {
  if (!audioAutorise || file !== audioAutorise) return new Response('interdit', { status: 403 })
  const size = statSync(file).size, m = /bytes=(\d*)-(\d*)/.exec(range ?? '')
  let start = 0, end = size - 1
  if (m) { if (m[1] !== '') { start = +m[1]; if (m[2] !== '') end = Math.min(+m[2], size - 1) } else if (m[2] !== '') start = Math.max(0, size - +m[2]) }
  if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  const headers: Record<string, string> = { 'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1) }
  if (m) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  return new Response(Readable.toWeb(createReadStream(file, { start, end })) as unknown as ReadableStream, { status: m ? 206 : 200, headers })
}
app.whenReady().then(async () => {
  await load()
  protocol.handle('media', req => serveAudio(decodeURIComponent(new URL(req.url).searchParams.get('p') ?? ''), req.headers.get('range')))
  win = new BrowserWindow({ width: 1360, height: 900, title: 'Transcrire Pro', icon: path.join(__dirname, '../icon.png'), backgroundColor: '#e9e5dc', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false } })
  win.loadFile(path.join(__dirname, '../renderer/index.html'))
})
app.on('window-all-closed', () => app.quit())

const send = (ch: string, ...a: unknown[]) => !win.isDestroyed() && win.webContents.send(ch, ...a)
const exportDir = () => path.join(app.getPath('documents'), 'Transcriptions')

ipcMain.handle('settings:get', () => ({ hasKey: !!settings.keyEnc, keyInfo: settings.keyEnc ? (k => `${k.length} caractères : ${k.slice(0, 9)}…${k.slice(-4)}`)(getKey()) : '', chatModel: settings.chatModel ?? '', chatFallback: settings.chatFallback ?? '', glossaire: settings.glossaire ?? '', memoire: settings.memoire ?? [], traitement: settings.traitement ?? 'auto' }))
ipcMain.handle('settings:set', async (_e, s: { key?: string } & Settings) => {
  if (s.key) { if (!safeStorage.isEncryptionAvailable()) throw new Error('Le chiffrement Windows est indisponible.'); settings.keyEnc = safeStorage.encryptString(s.key.replace(/[^\x21-\x7e]/g, '')).toString('base64') }
  for (const k of ['chatModel', 'chatFallback', 'glossaire', 'traitement'] as const) if (k in s) (settings as any)[k] = s[k]
  await save()
})
ipcMain.handle('key:verify', () => verifierCle(getKey()))
ipcMain.handle('models:free', async () => {
  const j: any = await (await fetch('https://openrouter.ai/api/v1/models', { headers: { Authorization: `Bearer ${getKey()}` } })).json()
  return (j.data as any[]).map(m => ({ id: m.id as string, gratuit: m.id.endsWith(':free') })).sort((a, b) => +b.gratuit - +a.gratuit || a.id.localeCompare(b.id))
})

ipcMain.handle('audio:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choisir un fichier audio', properties: ['openFile'], filters: [{ name: 'Audio / vidéo', extensions: ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac', 'wma', 'mp4', 'mov', 'mkv', 'webm'] }] })
  return r.canceled ? null : r.filePaths[0]
})
ipcMain.handle('transcribe', async (_e, file: string): Promise<Resultat> => {
  const apiKey = getKey(); if (!apiKey) throw new Error('Aucune clé API : ouvre les Réglages.')
  return transcrire(bins, file, path.join(app.getPath('userData'), 'work'), {
    apiKey, prompt: settings.glossaire, mode: settings.traitement ?? 'auto',
    demander: settings.chatModel ? (system, user) => discuter(apiKey, [{ role: 'system', content: system }, { role: 'user', content: user }], settings.chatModel!) : undefined,
    onProgress: (m, p, ph) => send('progress', m, p, ph) })
})
/** Prépare le lecteur : adresse du fichier, durée, forme d'onde. */
ipcMain.handle('audio:prepare', async (_e, file: string) => {
  audioAutorise = file
  const [duration, peaks] = await Promise.all([sonder(bins, file).then(p => p.duration), crêtes(bins, file)])
  return { url: 'media://a/?p=' + encodeURIComponent(file), peaks, duration, name: path.basename(file) }
})

// Projet et exports
ipcMain.handle('project:save', async (_e, doc: Projet, existing?: string) => {
  let f = existing
  if (!f) { const r = await dialog.showSaveDialog(win, { defaultPath: path.join(exportDir(), path.parse(doc.meta.fichier).name + '.tpro'), filters: [{ name: 'Projet Transcrire Pro', extensions: ['tpro'] }] }); if (r.canceled) return null; f = r.filePath }
  await writeFile(f, JSON.stringify(doc)); return f
})
ipcMain.handle('project:open', async () => {
  const r = await dialog.showOpenDialog(win, { defaultPath: exportDir(), properties: ['openFile'], filters: [{ name: 'Projet Transcrire Pro', extensions: ['tpro'] }] })
  return r.canceled ? null : { doc: JSON.parse(await readFile(r.filePaths[0], 'utf8')) as Projet, file: r.filePaths[0] }
})
interface ExportIn { fmt: 'docx' | 'md' | 'txt' | 'srt' | 'vtt'; html: string; turns: Turn[]; speakers: Record<string, string>; meta: Meta }
ipcMain.handle('export', async (_e, x: ExportIn) => {
  const body = {
    md: () => markdown(x.turns, x.speakers, x.meta), txt: () => texte(x.turns, x.speakers), srt: () => srt(x.turns, x.speakers), vtt: () => vtt(x.turns, x.speakers),
    docx: () => htmlToDocx(`<html><body>${x.html}</body></html>`, null, { font: 'Cambria', fontSize: 24, title: x.meta.fichier, lang: 'fr-FR', orientation: 'portrait', pageSize: { width: 11906, height: 16838 },
      margins: { top: 1417, right: 1417, bottom: 1417, left: 1417, header: 708, footer: 708, gutter: 0 }, footer: true, pageNumber: true, footerHTMLString: '<p></p>' }),
  }[x.fmt]
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(exportDir(), path.parse(x.meta.fichier).name + '.' + x.fmt) })
  if (r.canceled) return null; await writeFile(r.filePath, await body()); return r.filePath
})

ipcMain.handle('app:version', () => app.getVersion())
ipcMain.handle('app:web', () => shell.openExternal('https://github.com/gwenchnal-dev/transcrire-pro/releases/latest')) // adresse fixe : jamais une URL venue de la page
// Assistant de rédaction
/** Mémoire de l'assistant : corrections que l'utilisateur a acceptées, réinjectées dans ses consignes (40 dernières). */
ipcMain.handle('ai:retenir', async (_e, avant: string, apres: string) => {
  settings.memoire = [...(settings.memoire ?? []), `« ${avant.slice(0, 300)} » → « ${apres.slice(0, 300)} »`].slice(-40); await save(); return settings.memoire
})
ipcMain.handle('ai:oublier', async () => { settings.memoire = []; await save() })
/** Dictée : l'audio du micro (webm) est converti en mp3 puis transcrit par le même moteur que les fichiers. */
ipcMain.handle('ai:dicter', async (_e, octets: ArrayBuffer): Promise<string> => {
  const apiKey = getKey(); if (!apiKey) throw new Error('Aucune clé API : ouvre les Réglages.')
  const dir = path.join(app.getPath('userData'), 'work'); await mkdir(dir, { recursive: true })
  const src = path.join(dir, 'dictee.webm'), mp3 = path.join(dir, 'dictee.mp3'); await writeFile(src, Buffer.from(octets))
  await new Promise<void>((ok, ko) => execFile(bins.ffmpeg, ['-y', '-i', src, '-ac', '1', '-ar', '16000', mp3], { windowsHide: true }, e => e ? ko(new Error('Conversion de la dictée impossible : ' + e.message)) : ok()))
  const dur = (await sonder(bins, mp3)).duration
  return (await transcrireTranche({ path: mp3, offset: 0, duration: dur }, { apiKey, prompt: settings.glossaire })).text.trim()
})
ipcMain.handle('ai:chat', async (_e, messages: { role: string; content: string }[]) => {
  const apiKey = getKey(); if (!apiKey) throw new Error('Aucune clé API : ouvre les Réglages.')
  if (!settings.chatModel) throw new Error('Choisis un modèle pour l’assistant dans les Réglages.')
  try {
    // Les modèles gratuits répondent souvent 429 (saturés) : 2 relances espacées avant de basculer ou d'échouer.
    for (let essai = 0; ; essai++) {
      try { return await discuter(apiKey, messages, settings.chatModel) }
      catch (e: any) { if (!(e instanceof ApiError && e.status === 429 && essai < 2)) throw e; await new Promise(r => setTimeout(r, 4000 * (essai + 1))) }
    }
  } catch (e: any) {
    const bascule = e instanceof ApiError && [402, 429, 500, 502, 503].includes(e.status) && settings.chatFallback
    if (!bascule) throw e.status === 429 ? new Error('Le modèle gratuit est saturé (429), même après 2 relances. Réessaie dans une minute, choisis un autre modèle gratuit dans Réglages, ou règle un modèle de repli payant.\n' + e.message) : e
    return `(modèle de repli) ` + await discuter(apiKey, messages, settings.chatFallback!)
  }
})
