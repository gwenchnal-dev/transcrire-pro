import { spawn } from 'node:child_process'
import path from 'node:path'
import type { Probe } from './types'

export interface Bins { ffmpeg: string; ffprobe: string }

function run(bin: string, args: string[], onStderr?: (s: string) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true })
    let out = '', err = ''
    p.stdout.on('data', d => (out += d))
    p.stderr.on('data', d => { err += d; onStderr?.(String(d)) })
    p.on('error', reject)
    p.on('close', code => code === 0 ? resolve(out) : reject(new Error(`ffmpeg code ${code}: ${err.slice(-400)}`)))
  })
}

/** Durée et format réels, jamais déduits de l'extension. */
export async function sonder(bins: Bins, file: string): Promise<Probe> {
  const j = JSON.parse(await run(bins.ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]))
  const a = (j.streams ?? []).find((s: any) => s.codec_type === 'audio')
  if (!a) throw new Error('Aucune piste audio dans ce fichier.')
  return {
    duration: parseFloat(j.format.duration ?? a.duration),
    bitrate: parseInt(j.format.bit_rate ?? '0'),
    channels: a.channels, format: j.format.format_name,
  }
}

/** Chaîne de traitement de la voix (cahier des charges §3 bis). Les gains d'EQ sont des valeurs de départ. */
export const CHAINE_VOIX = [
  'highpass=f=80',
  'afftdn=nr=12',
  'equalizer=f=250:t=q:w=1:g=-2',
  'equalizer=f=3500:t=q:w=1:g=2',
  'acompressor=threshold=-21dB:ratio=3:attack=20:release=250',
  'loudnorm=I=-16:TP=-1.5:LRA=11',
  'alimiter=limit=0.89',
].join(',')

export function nomTranche(offset: number) { return `tranche_${String(Math.round(offset)).padStart(6, '0')}.mp3` }

/** Découpe en tranches ré-encodées MP3 128 kbps mono ; le nom porte le décalage en secondes. */
export async function decouper(bins: Bins, file: string, outDir: string, duration: number,
  opts: { tranche?: number; chaine?: string; onProgress?: (i: number, n: number) => void } = {}) {
  const T = opts.tranche ?? 1200 // 20 min = 19 Mo en 128 kbps mono : sous les 25 Mo du multipart
  const n = Math.max(1, Math.ceil(duration / T))
  const res: { path: string; offset: number; duration: number }[] = []
  for (let i = 0; i < n; i++) {
    const offset = i * T
    const d = Math.min(T, duration - offset)
    if (d < 1) break // évite la tranche finale quasi vide (illisible pour l'API)
    const out = path.join(outDir, nomTranche(offset))
    const args = ['-y', '-v', 'error', '-ss', String(offset), '-t', String(d), '-i', file, '-vn']
    if (opts.chaine) args.push('-af', opts.chaine)
    args.push('-c:a', 'libmp3lame', '-b:a', '128k', '-ac', '1', out)
    await run(bins.ffmpeg, args)
    res.push({ path: out, offset, duration: d })
    opts.onProgress?.(i + 1, n)
  }
  return res
}
