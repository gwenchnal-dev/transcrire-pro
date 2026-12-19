export interface Word { word: string; start: number; end: number }
/** Réponse normalisée d'un appel de transcription (une tranche). */
export interface SliceResult {
  offset: number            // décalage de la tranche dans l'audio total (s)
  duration: number          // durée réelle de la tranche (s)
  text: string
  words: Word[]             // vide si le moteur ne rend pas le mot à mot
  segments: { start: number; end: number; text: string }[]
  model: string
  cost: number
  fallback: boolean
}
export interface Turn { id: string; start: number; end: number; speaker: string; text: string }
export interface Probe { duration: number; bitrate: number; channels: number; format: string }

/** Fichier projet (.tpro) : le document est du HTML édité librement dans le traitement de texte. */
export interface Projet { audioPath: string; meta: import('./rendre').Meta; speakers: Record<string, string>; html: string }
