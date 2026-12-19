import { readFile } from 'node:fs/promises'
import type { SliceResult, Word } from './types'

export const MODELE_GRATUIT = 'fish-audio/transcribe-2-pro:free'
export const MODELE_REPLI = 'mistralai/voxtral-mini-transcribe-3-0'
const BASE = 'https://openrouter.ai/api/v1'

export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg) } }

export interface Slice { path: string; offset: number; duration: number }
export interface CallOpts { apiKey: string; language?: string; prompt?: string; fetchImpl?: typeof fetch; onEvent?: (msg: string) => void }

async function appel(slice: Slice, model: string, o: CallOpts): Promise<SliceResult> {
  const f = o.fetchImpl ?? fetch
  const fd = new FormData()
  fd.append('model', model)
  fd.append('language', o.language ?? 'fr')
  fd.append('response_format', 'verbose_json')
  fd.append('timestamp_granularities[]', 'word')
  if (o.prompt) fd.append('prompt', o.prompt)
  fd.append('file', new Blob([await readFile(slice.path)], { type: 'audio/mpeg' }), 'tranche.mp3')
  const r = await f(`${BASE}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${o.apiKey}` }, body: fd })
  if (!r.ok) throw new ApiError(r.status, `OpenRouter ${r.status}: ${(await r.text()).slice(0, 300)}`)
  const j: any = await r.json()
  return {
    offset: slice.offset, duration: slice.duration, text: j.text ?? '',
    words: ((j.words ?? []) as Word[]).map(w => ({ word: w.word, start: w.start, end: w.end })),
    segments: j.segments ?? [], model, cost: j.usage?.cost ?? 0, fallback: model !== MODELE_GRATUIT,
  }
}

/** La réponse du moteur gratuit peut être tronquée avec un 200 : on compare la fin des mots à la durée. */
export function complete(r: SliceResult): boolean {
  const fin = r.words.length ? r.words[r.words.length - 1].end : r.segments.length ? r.segments[r.segments.length - 1].end : null
  return fin === null ? r.text.trim().length > 0 : fin >= r.duration - 8
}

const pause = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Gratuit d'abord ; 429 → 2 relances ; 402/5xx/réseau/réponse tronquée → repli payant. 400/401/403 → erreur claire. */
export async function transcrireTranche(slice: Slice, o: CallOpts, repli = MODELE_REPLI, attente = 3000): Promise<SliceResult> {
  let derniere = ''
  for (let essai = 0; essai < 3; essai++) {
    try {
      const r = await appel(slice, MODELE_GRATUIT, o)
      if (complete(r)) return r
      derniere = 'réponse tronquée'
      o.onEvent?.('Réponse gratuite incomplète, nouvel essai')
    } catch (e: any) {
      if (e instanceof ApiError && [400, 401, 403].includes(e.status)) throw e
      derniere = e.message
      if (e instanceof ApiError && e.status === 429) { await pause(attente * (essai + 1)); continue }
      break // 402, 5xx, réseau : inutile de répéter
    }
  }
  o.onEvent?.(`Bascule sur le moteur payant (${derniere})`)
  const r = await appel(slice, repli, o)
  if (!complete(r)) throw new Error('Transcription incomplète même avec le moteur payant.')
  return r
}

/** Essai à blanc : vérifie la clé et le solde sans envoyer d'audio. */
export async function verifierCle(apiKey: string, f: typeof fetch = fetch) {
  const r = await f(`${BASE}/key`, { headers: { Authorization: `Bearer ${apiKey}` } })
  if (!r.ok) throw new ApiError(r.status, `${r.status === 401 ? 'Clé API refusée' : 'Erreur ' + r.status} — réponse d’OpenRouter : ${(await r.text()).slice(0, 200)} — clé envoyée : ${apiKey.length} caractères, ${apiKey.slice(0, 9)}…${apiKey.slice(-4)}`)
  const d = ((await r.json()) as any).data ?? {}
  return { gratuitRestant: d.free_model_daily_requests?.remaining as number | undefined, limiteRestante: d.limit_remaining as number | null | undefined }
}

/** Assistant de rédaction : modèle gratuit de conversation, même clé. */
export async function discuter(apiKey: string, messages: { role: string; content: string }[], model: string, f: typeof fetch = fetch): Promise<string> {
  const r = await f(`${BASE}/chat/completions`, {
    method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages }),
  })
  if (!r.ok) throw new ApiError(r.status, `OpenRouter ${r.status}: ${(await r.text()).slice(0, 300)}`)
  return ((await r.json()) as any).choices?.[0]?.message?.content ?? ''
}
