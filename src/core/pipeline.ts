import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { sonder, decouper, type Bins } from './ffmpeg'
import { transcrireTranche, type CallOpts } from './openrouter'
import { assembler } from './assembler'
import { mesurer, choisir, chaine, DEFAUT, type Reglages } from './analyse'
import type { SliceResult, Turn } from './types'
import type { Meta } from './rendre'

export type Phase = 'lecture' | 'analyse' | 'traitement' | 'transcription' | 'assemblage'
export type Mode = 'auto' | 'fixe' | 'aucun'
export interface Resultat { audioPath: string; meta: Meta; turns: Turn[] }

/** Pool simple : n tâches en parallèle. */
async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<void>) {
  let k = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (k < items.length) { const i = k++; await fn(items[i], i) } }))
}

/** Transcrit un fichier. Les tranches déjà faites sont relues depuis le disque : on peut reprendre après une coupure. */
export async function transcrire(bins: Bins, file: string, workRoot: string, o: CallOpts & { mode: Mode; demander?: (system: string, user: string) => Promise<string>; onProgress: (msg: string, pct: number, phase?: Phase) => void }): Promise<Resultat> {
  o.onProgress('Lecture du fichier audio…', 1, 'lecture')
  const probe = await sonder(bins, file)
  let reglages: Reglages | undefined
  if (o.mode === 'auto') { o.onProgress('Analyse du bruit, des graves et de la dynamique…', 3, 'analyse'); reglages = await choisir(await mesurer(bins, file), o.demander) }
  else if (o.mode === 'fixe') reglages = DEFAUT
  const filtre = reglages ? chaine(reglages) : undefined
  if (reglages) o.onProgress('Réglages : ' + (reglages.raison ?? 'par défaut') + ` (passe-haut ${reglages.highpass} Hz, bruit ${reglages.denoise}, compresseur ${reglages.compRatio}:1)`, 5, 'traitement')
  const key = createHash('sha1').update(file + probe.duration + (filtre ?? 'N')).digest('hex').slice(0, 12)
  const dir = path.join(workRoot, key); await mkdir(dir, { recursive: true })
  const slices = await decouper(bins, file, dir, probe.duration, { chaine: filtre, onProgress: (i, n) => o.onProgress(`Traitement et découpage ${i}/${n}`, 5 + (7 * i) / n, 'traitement') })
  const results: SliceResult[] = []; let done = 0
  o.onProgress(`Envoi à OpenRouter : ${slices.length} tranche(s)…`, 12, 'transcription')
  await pool(slices, 4, async s => {
    const cache = s.path + '.json'
    try { results.push(JSON.parse(await readFile(cache, 'utf8'))) }
    catch {
      const r = await transcrireTranche(s, { ...o, onEvent: m => o.onProgress(m, 12 + (80 * done) / slices.length, 'transcription') })
      await writeFile(cache, JSON.stringify(r)); results.push(r)
    }
    o.onProgress(`Transcription : tranche ${++done}/${slices.length} terminée`, 12 + (80 * done) / slices.length, 'transcription')
  })
  o.onProgress('Assemblage du texte et du minutage…', 94, 'assemblage')
  const turns = assembler(results)
  const meta: Meta = { fichier: path.basename(file), duree: probe.duration, date: new Date().toISOString().slice(0, 10), moteurs: [...new Set(results.map(r => r.model))], cout: +results.reduce((a, r) => a + r.cost, 0).toFixed(5), appels: slices.length }
  return { audioPath: file, meta, turns }
}

/** Crêtes pour la forme d'onde : ffmpeg décode en 2 kHz mono, on garde le maximum de chaque paquet. */
export async function crêtes(bins: Bins, file: string, n = 4000): Promise<number[]> {
  const { spawn } = await import('node:child_process')
  const chunks: Buffer[] = []
  await new Promise<void>((res, rej) => {
    const p = spawn(bins.ffmpeg, ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '2000', '-f', 's16le', '-'], { windowsHide: true })
    p.stdout.on('data', d => chunks.push(d)); p.on('error', rej); p.on('close', c => (c === 0 ? res() : rej(new Error('ffmpeg peaks'))))
  })
  const b = Buffer.concat(chunks), total = Math.floor(b.length / 2), size = Math.max(1, Math.floor(total / n)), out: number[] = []
  for (let i = 0; i < total; i += size) { let m = 0; for (let j = i; j < Math.min(total, i + size); j++) m = Math.max(m, Math.abs(b.readInt16LE(j * 2))); out.push(m / 32768) }
  return out
}
