import type { Turn } from './types'

export const mmss = (s: number) => { const t = Math.floor(s), h = Math.floor(t / 3600); const b = `${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; return h ? `${h}:${b}` : b }
const hms = (s: number, sep: string) => { const ms = Math.round(s * 1000), z = (n: number, w = 2) => String(n).padStart(w, '0'); return `${z(Math.floor(ms / 3600000))}:${z(Math.floor(ms / 60000) % 60)}:${z(Math.floor(ms / 1000) % 60)}${sep}${z(ms % 1000, 3)}` }
const nom = (t: Turn, noms: Record<string, string>) => t.speaker ? (noms[t.speaker] || `Locuteur ${t.speaker}`) : ''

export interface Meta { fichier: string; duree: number; date: string; moteurs: string[]; cout: number; appels: number }

export function markdown(turns: Turn[], noms: Record<string, string>, meta: Meta): string {
  const tete = `---\nsource: ${meta.fichier}\ndate: ${meta.date}\nduree: ${mmss(meta.duree)}\nmoteur: ${meta.moteurs.join(', ')}\ncout: ${meta.cout} $\nappels: ${meta.appels}\n---\n\n# Transcription — ${meta.fichier}\n\n`
  const corps = turns.map(t => t.start < 0 ? t.text : `**[${mmss(t.start)}]${nom(t, noms) ? ' ' + nom(t, noms) : ''}** — ${t.text}`).join('\n\n')
  const avert = `\n\n---\n\n⚠️ Les locuteurs sont identifiés tranche par tranche : une même lettre peut désigner deux personnes différentes d'une tranche à l'autre. Les noms propres sont à vérifier.\n`
  return tete + corps + avert
}
export const texte = (turns: Turn[], noms: Record<string, string>) => turns.map(t => t.start < 0 ? t.text : `[${mmss(t.start)}] ${nom(t, noms) ? nom(t, noms) + ' : ' : ''}${t.text}`).join('\n\n')

function cues(turns: Turn[], noms: Record<string, string>) {
  return turns.filter(t => t.start >= 0).map((t, i) => ({ start: t.start, end: Math.max(t.end, t.start + 0.5), text: (nom(t, noms) ? nom(t, noms) + ' : ' : '') + t.text }))
}
export const srt = (turns: Turn[], noms: Record<string, string>) => cues(turns, noms).map((c, i) => `${i + 1}\n${hms(c.start, ',')} --> ${hms(c.end, ',')}\n${c.text}\n`).join('\n')
export const vtt = (turns: Turn[], noms: Record<string, string>) => 'WEBVTT\n\n' + cues(turns, noms).map(c => `${hms(c.start, '.')} --> ${hms(c.end, '.')}\n${c.text}\n`).join('\n')
