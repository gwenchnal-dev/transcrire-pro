import { spawn } from 'node:child_process'
import type { Bins } from './ffmpeg'

/** Réglages de la chaîne voix. Chaque champ est borné par `borner` : l'IA ne peut pas sortir de ces limites. */
export interface Reglages { highpass: number; denoise: number; eqLow: number; eqHigh: number; compRatio: number; raison?: string }
export const DEFAUT: Reglages = { highpass: 80, denoise: 12, eqLow: -2, eqHigh: 2, compRatio: 3 }
export interface Mesures { rms: number; creux: number; crete: number; grave: number; aigu: number; lufs: number; lra: number }

const bornes = { highpass: [40, 150], denoise: [0, 30], eqLow: [-6, 0], eqHigh: [0, 5], compRatio: [1, 6] } as const
export function borner(r: Partial<Reglages>): Reglages {
  const o: any = { ...DEFAUT }
  for (const k of Object.keys(bornes) as (keyof typeof bornes)[]) {
    const v = Number((r as any)[k]); if (Number.isFinite(v)) o[k] = Math.min(bornes[k][1], Math.max(bornes[k][0], v))
  }
  if (r.raison) o.raison = String(r.raison).slice(0, 300)
  return o
}

/** Construit la chaîne ffmpeg : passe-haut → débruitage → creux 250 Hz → bosse 3,5 kHz → compresseur → -16 LUFS + limiteur. */
export function chaine(r: Reglages): string {
  return [`highpass=f=${r.highpass}`, r.denoise > 0 && `afftdn=nr=${r.denoise}`, r.eqLow < 0 && `equalizer=f=250:t=q:w=1:g=${r.eqLow}`,
    r.eqHigh > 0 && `equalizer=f=3500:t=q:w=1:g=${r.eqHigh}`, r.compRatio > 1 && `acompressor=threshold=-21dB:ratio=${r.compRatio}:attack=20:release=250`,
    'loudnorm=I=-16:TP=-1.5:LRA=11', 'alimiter=limit=0.89'].filter(Boolean).join(',')
}

function err(bin: string, args: string[]): Promise<string> {
  return new Promise((res, rej) => { const p = spawn(bin, args, { windowsHide: true }); let e = ''; p.stderr.on('data', d => (e += d)); p.on('error', rej); p.on('close', c => (c === 0 ? res(e) : rej(new Error('ffmpeg analyse ' + c)))) })
}
const dernier = (s: string, re: RegExp) => { const m = [...s.matchAll(re)].pop(); return m ? (m[1] === '-inf' ? -90 : parseFloat(m[1])) : NaN }
const RMS = /RMS level dB:\s*(-?[\d.]+|-inf)/g, TROUGH = /RMS trough dB:\s*(-?[\d.]+|-inf)/g, PEAK = /Peak level dB:\s*(-?[\d.]+|-inf)/g

/** Mesure les 10 premières minutes (assez pour caractériser un enregistrement, et rapide). */
export async function mesurer(bins: Bins, file: string, secondes = 600): Promise<Mesures> {
  const base = ['-v', 'info', '-t', String(secondes), '-i', file, '-vn', '-ac', '1']
  const [tot, gr, ai, eb] = await Promise.all([
    err(bins.ffmpeg, [...base, '-af', 'astats', '-f', 'null', '-']),
    err(bins.ffmpeg, [...base, '-af', 'lowpass=f=80,astats', '-f', 'null', '-']),
    err(bins.ffmpeg, [...base, '-af', 'highpass=f=6000,astats', '-f', 'null', '-']),
    err(bins.ffmpeg, [...base, '-af', 'ebur128', '-f', 'null', '-']),
  ])
  return { rms: dernier(tot, RMS), creux: dernier(tot, TROUGH), crete: dernier(tot, PEAK), grave: dernier(gr, RMS), aigu: dernier(ai, RMS),
    lufs: dernier(eb, /I:\s*(-?[\d.]+) LUFS/g), lra: dernier(eb, /LRA:\s*([\d.]+) LU/g) }
}

/** Règles de secours, déterministes : utilisées si l'assistant est absent, en erreur, ou répond n'importe quoi. */
export function regles(m: Mesures): Reglages {
  const ok = (v: number) => Number.isFinite(v), r: Partial<Reglages> = { raison: 'Réglages calculés par règles à partir des mesures.' }
  if (ok(m.grave) && ok(m.rms)) { const d = m.grave - m.rms; r.highpass = d > -12 ? 120 : d > -20 ? 100 : 80 }
  if (ok(m.creux)) r.denoise = m.creux > -45 ? 22 : m.creux > -55 ? 14 : 8
  if (ok(m.lra)) r.compRatio = m.lra > 12 ? 4 : m.lra > 7 ? 3 : 2
  if (ok(m.aigu) && ok(m.rms)) r.eqHigh = m.aigu - m.rms < -45 ? 3.5 : 2
  return borner(r)
}

/** Le Jarvis choisit à partir des mesures ; tout ce qui sort des bornes est ramené dedans. */
export async function choisir(m: Mesures, demander?: (system: string, user: string) => Promise<string>): Promise<Reglages> {
  if (!demander) return regles(m)
  try {
    const rep = await demander(
      'Tu es ingénieur du son. On te donne des mesures d’un enregistrement de réunion (parole, qualité variable). Choisis les réglages d’une chaîne de nettoyage voix. ' +
      'Réponds UNIQUEMENT par un objet JSON : {"highpass":Hz 40-150,"denoise":dB 0-30,"eqLow":dB -6..0 (creux à 250 Hz),"eqHigh":dB 0..5 (bosse à 3,5 kHz),"compRatio":1-6,"raison":"une phrase"}. ' +
      'Repères : grave proche du niveau global = grondements → highpass plus haut ; creux (RMS trough) au-dessus de -50 dB = beaucoup de bruit de fond → denoise plus fort, sans excès qui abîme la voix ; LRA élevée = volume très inégal → compRatio plus fort.',
      JSON.stringify(m))
    const j = rep.match(/\{[\s\S]*\}/); if (!j) throw new Error('pas de JSON')
    return borner(JSON.parse(j[0]))
  } catch { return regles(m) }
}
