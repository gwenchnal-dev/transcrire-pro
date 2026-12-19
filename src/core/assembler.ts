import type { SliceResult, Turn, Word } from './types'

const TAG = /<\|speaker:(\d+)\|>/g
export const lettre = (n: number) => String.fromCharCode(65 + (n % 26))

/** Découpe le texte d'une tranche en tours (balises <|speaker:N|>) et date chaque tour avec ses mots (temps global). */
export function toursDeTranche(r: SliceResult): Turn[] {
  const parts: { spk: string; text: string }[] = []
  let spk = 'A', last = 0, m: RegExpExecArray | null
  const push = (t: string) => { if (t.trim()) parts.push({ spk, text: t.trim() }) }
  TAG.lastIndex = 0
  while ((m = TAG.exec(r.text))) { push(r.text.slice(last, m.index)); spk = lettre(+m[1]); last = m.index + m[0].length }
  push(r.text.slice(last))

  // Moteur sans mot à mot (repli) : un tour par segment, daté au début du segment.
  if (!r.words.length) {
    const segs = r.segments.length ? r.segments : [{ start: 0, end: r.duration, text: r.text.replace(TAG, '').trim() }]
    return segs.filter(s => s.text.trim()).map(s => ({ id: '', start: r.offset + s.start, end: r.offset + s.end, speaker: '', text: s.text.trim() }))
  }
  // Un token (séparé par espaces) = un mot horodaté. Début d'un tour = premier mot prononcé, pas la balise.
  let wi = 0
  return parts.map(p => {
    const n = p.text.split(/\s+/).length
    const ws: Word[] = r.words.slice(wi, wi + n); wi += n
    const w0 = ws[0] ?? r.words[Math.min(wi, r.words.length - 1)], w1 = ws[ws.length - 1] ?? w0
    return { id: '', start: r.offset + w0.start, end: r.offset + w1.end, speaker: p.spk, text: p.text }
  })
}

/** Remet toutes les tranches dans le temps global et recolle un tour coupé par une frontière de tranche. */
export function assembler(results: SliceResult[], ecartMax = 2): Turn[] {
  const out: Turn[] = []
  for (const r of [...results].sort((a, b) => a.offset - b.offset)) {
    const ts = toursDeTranche(r)
    const prev = out[out.length - 1], first = ts[0]
    if (prev && first && prev.speaker === first.speaker && prev.speaker !== '' && first.start - prev.end <= ecartMax) {
      prev.text += ' ' + first.text; prev.end = first.end; ts.shift()
    }
    out.push(...ts)
  }
  out.forEach((t, i) => (t.id = 't' + (i + 1)))
  return out
}
