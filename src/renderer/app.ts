import WaveSurfer from 'wavesurfer.js'
import { mmss, texte, type Meta } from '../core/rendre'
import type { Turn, Projet } from '../core/types'
declare const api: any
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const sheet = $('sheet')
let meta: Meta | null = null, audioPath = '', speakers: Record<string, string> = {}, projFile: string | undefined, dirty = false
const status = (m: string) => ($('status').textContent = m)
const clean = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const err = (e: any) => status('⚠ ' + clean(e))
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const nom = (k: string) => speakers[k] || `Locuteur ${k}`
const metaPar = (): Meta => meta ?? { fichier: 'Document', duree: 0, date: new Date().toISOString().slice(0, 10), moteurs: [], cout: 0, appels: 0 }
const touch = () => { dirty = true }

// ───────── Document : chaque tour = un paragraphe « [mm:ss] Locuteur  texte », éditable librement
const htmlDeTours = (turns: Turn[]) => turns.map(t =>
  `<p data-t="${t.start}" data-end="${t.end}"><span class="ts" contenteditable="false">${mmss(t.start)}</span>${t.speaker ? ` <span class="spk" contenteditable="false" data-spk="${t.speaker}">${esc(nom(t.speaker))}</span>` : ''} ${esc(t.text)}</p>`).join('')
const rafraichirNoms = () => sheet.querySelectorAll<HTMLElement>('.spk').forEach(s => (s.textContent = nom(s.dataset.spk!)))

/** Lit le document tel qu'il est maintenant (texte libre compris). Un paragraphe est minuté seulement s'il porte encore son [mm:ss]. */
function lireTours(): Turn[] {
  const out: Turn[] = []
  sheet.querySelectorAll<HTMLElement>('p,h1,h2,h3,h4,li').forEach((el, i) => {
    const c = el.cloneNode(true) as HTMLElement; c.querySelectorAll('.ts,.spk').forEach(x => x.remove())
    const text = (c.textContent ?? '').replace(/\u00a0/g, ' ').trim(); if (!text) return
    const ts = el.querySelector('.ts') ? el : null
    out.push({ id: 'p' + i, start: ts ? +el.dataset.t! : -1, end: ts ? +(el.dataset.end ?? el.dataset.t!) : -1, speaker: el.querySelector<HTMLElement>('.spk')?.dataset.spk ?? '', text })
  })
  return out
}
function htmlExport(): string {
  const c = sheet.cloneNode(true) as HTMLElement
  c.querySelectorAll('.ts').forEach(x => x.replaceWith(`[${x.textContent}] `)); c.querySelectorAll('.spk').forEach(x => { const b = document.createElement('b'); b.textContent = (x.textContent ?? '') + ' :'; x.replaceWith(b) })
  c.querySelectorAll('[contenteditable]').forEach(x => x.removeAttribute('contenteditable')); c.querySelectorAll('mark.hit').forEach(m => m.replaceWith(m.textContent ?? ''))
  c.querySelectorAll<HTMLElement>('p').forEach(p => { if (!p.style.marginBottom) p.style.marginBottom = '8pt'; p.style.lineHeight = '1.3' })
  const m = metaPar()
  return `<h1>${esc(m.fichier)}</h1><p><i>Transcription du ${m.date}${m.duree ? ' · durée ' + mmss(m.duree) : ''}</i></p>` + c.innerHTML
}
sheet.addEventListener('input', () => { touch(); sheet.querySelectorAll<HTMLElement>('p[data-t]').forEach(p => { if (!p.querySelector('.ts')) { p.removeAttribute('data-t'); p.removeAttribute('data-end') } }) })

// ───────── Barre de mise en forme
document.execCommand('styleWithCSS', false, 'true')
const exec = (c: string, v?: string) => { sheet.focus(); document.execCommand(c, false, v); touch(); etat() }
$('fmt').addEventListener('mousedown', e => { if (!(e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement)) e.preventDefault() })
document.querySelectorAll<HTMLElement>('#fmt [data-c]').forEach(b => (b.onclick = () => exec(b.dataset.c!)))
$<HTMLSelectElement>('f-style').onchange = e => { exec('formatBlock', (e.target as HTMLSelectElement).value) }
$<HTMLSelectElement>('f-font').onchange = e => exec('fontName', (e.target as HTMLSelectElement).value)
$<HTMLSelectElement>('f-size').onchange = e => {
  const pt = (e.target as HTMLSelectElement).value
  document.execCommand('styleWithCSS', false, 'false'); sheet.focus(); document.execCommand('fontSize', false, '7')
  sheet.querySelectorAll<HTMLElement>('font[size="7"]').forEach(f => { const s = document.createElement('span'); s.style.fontSize = pt + 'pt'; s.innerHTML = f.innerHTML; f.replaceWith(s) })
  document.execCommand('styleWithCSS', false, 'true'); touch()
}
$<HTMLInputElement>('f-color').oninput = e => exec('foreColor', (e.target as HTMLInputElement).value)
$<HTMLInputElement>('f-hi').oninput = e => exec('hiliteColor', (e.target as HTMLInputElement).value)
const etat = () => document.querySelectorAll<HTMLElement>('#fmt [data-c]').forEach(b => { try { b.classList.toggle('on', document.queryCommandState(b.dataset.c!)) } catch {} })
let lastRange: Range | null = null
document.addEventListener('selectionchange', () => {
  const s = getSelection(); if (s && s.rangeCount && sheet.contains(s.anchorNode)) { lastRange = s.getRangeAt(0).cloneRange(); etat() }
})
const find = $<HTMLInputElement>('find')
find.onkeydown = e => { if (e.key === 'Enter' && find.value) { (window as any).find(find.value, false, e.shiftKey, true) } }
find.oninput = () => { const n = find.value ? (sheet.textContent ?? '').toLowerCase().split(find.value.toLowerCase()).length - 1 : 0; $('count').textContent = find.value ? `${n} trouvé${n > 1 ? 's' : ''}` : '' }

// ───────── Minutages cliquables et noms des locuteurs
sheet.addEventListener('click', e => {
  const t = e.target as HTMLElement
  if (t.classList.contains('ts')) { seek(+t.closest<HTMLElement>('p')!.dataset.t!) }
  else if (t.classList.contains('spk')) menuLocuteur(t, e)
})
const menu = $('spkmenu')
function menuLocuteur(span: HTMLElement, e: MouseEvent) {
  const keys = [...new Set([...sheet.querySelectorAll<HTMLElement>('.spk')].map(s => s.dataset.spk!))].sort()
  menu.innerHTML = ''; keys.forEach(k => { const b = Object.assign(document.createElement('button'), { textContent: nom(k) }); b.onclick = () => { span.dataset.spk = k; span.textContent = nom(k); touch(); menu.hidden = true }; menu.append(b) })
  menu.style.left = e.clientX + 'px'; menu.style.top = e.clientY + 'px'; menu.hidden = false
}
document.addEventListener('mousedown', e => { if (!menu.contains(e.target as Node)) menu.hidden = true })
document.addEventListener('keydown', e => { if (e.key === 'Escape') menu.hidden = true })
const dSpk = $<HTMLDialogElement>('d-spk')
$('b-spk').onclick = () => {
  const keys = [...new Set([...sheet.querySelectorAll<HTMLElement>('.spk')].map(s => s.dataset.spk!))].sort(), box = $('spk-list'); box.innerHTML = ''
  for (const k of keys) box.insertAdjacentHTML('beforeend', `<label>Locuteur ${k}<input data-k="${k}" value="${(speakers[k] ?? '').replace(/"/g, '&quot;')}" placeholder="Nom"></label>`)
  if (!keys.length) box.textContent = 'Aucun locuteur identifié dans ce document.'
  dSpk.showModal()
}
$('spk-ok').onclick = () => { dSpk.querySelectorAll<HTMLInputElement>('input[data-k]').forEach(i => (speakers[i.dataset.k!] = i.value.trim())); rafraichirNoms(); touch(); dSpk.close() }

// ───────── Lecteur audio
const audio = new Audio(); audio.preload = 'auto'
let ws: WaveSurfer | null = null, dur = 0
async function chargerAudio(file: string) {
  const { url, peaks, duration, name } = await api.prepareAudio(file)
  dur = duration; audio.src = url; $('pname').textContent = name; ws?.destroy()
  ws = WaveSurfer.create({ container: '#wave', media: audio, peaks: [Float32Array.from(peaks)], duration, height: 48,
    waveColor: '#b9bbb4', progressColor: '#ff5a1f', cursorColor: '#17191c', barWidth: 2, barGap: 1, barRadius: 0 })
  seekbar.max = String(duration); seekbar.value = '0'; audio.playbackRate = +rate.value; horloge()
}
const seek = (t: number) => { if (!dur) return status('Aucun audio chargé.'); audio.currentTime = t; audio.play() }
const horloge = () => { $('clock').innerHTML = `${mmss(audio.currentTime)} <small>/ ${mmss(dur)}</small>`; $('pp').textContent = audio.paused ? '▶ Lire' : '⏸ Pause' }
const skip = (d: number) => { audio.currentTime = Math.max(0, Math.min(dur, audio.currentTime + d)) }
const pp = () => (audio.paused ? audio.play() : audio.pause())
audio.addEventListener('pause', horloge); audio.addEventListener('play', horloge)
audio.addEventListener('timeupdate', () => {
  horloge(); const t = audio.currentTime; if (document.activeElement !== seekbar) seekbar.value = String(t); let k: HTMLElement | null = null
  sheet.querySelectorAll<HTMLElement>('p[data-t]').forEach(p => { if (p.querySelector('.ts') && +p.dataset.t! <= t) k = p })
  sheet.querySelectorAll('p.now').forEach(p => p !== k && p.classList.remove('now')); (k as HTMLElement | null)?.classList.add('now')
})
$('pp').onclick = pp; for (const d of [-10, -5, 5, 10]) $('b' + d).onclick = () => skip(d)
const rate = $<HTMLInputElement>('rate'), regler = (v: number) => { audio.playbackRate = v; rate.value = String(v); $('rateval').textContent = v.toFixed(2).replace('.', ',') + '×' }
rate.oninput = () => regler(+rate.value); $('rate1').onclick = () => regler(1)
const seekbar = $<HTMLInputElement>('seek'); seekbar.oninput = () => (audio.currentTime = +seekbar.value)
addEventListener('keydown', e => {
  if (e.ctrlKey && e.code === 'Space') { e.preventDefault(); pp() }
  else if (e.altKey && e.code === 'ArrowLeft') { e.preventDefault(); skip(-5) } else if (e.altKey && e.code === 'ArrowRight') { e.preventDefault(); skip(5) }
  else if (e.ctrlKey && e.key === 's') { e.preventDefault(); $('b-save').click() }
})

// ───────── Fichiers
const PHASES: [string, string][] = [['lecture', 'Lecture du fichier'], ['analyse', 'Analyse de l’audio'], ['traitement', 'Traitement et découpage'], ['transcription', 'Transcription (OpenRouter)'], ['assemblage', 'Assemblage du texte'], ['lecteur', 'Chargement du lecteur']]
const job = $('job'); let jobT0 = 0, jobTimer = 0, jobPhase = -1, jobNote = '', jobPct = 0, jobFile = ''
const dureeS = () => { const s = Math.round((Date.now() - jobT0) / 1000); return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + String(s % 60).padStart(2, '0') + ' s' }
function dessinerJob(fin = '') {
  job.className = ''; job.innerHTML = `<h3>${fin ? 'Terminé' : 'Transcription en cours…'}</h3><div class="sub">${esc(jobFile)} · écoulé : ${dureeS()}</div><div class="bar"><i style="width:${fin ? 100 : jobPct}%"></i></div><ol>` +
    PHASES.map(([, l], i) => { const c = fin || i < jobPhase ? 'ok' : i === jobPhase ? 'on' : ''; return `<li class="${c}"><span class="ic">${c === 'ok' ? '✔' : c === 'on' ? '⏳' : '·'}</span><span>${l}${c === 'on' && jobNote ? ` <small>— ${esc(jobNote)}</small>` : ''}</span></li>` }).join('') + `</ol>${fin ? `<div class="note">${esc(fin)}</div>` : ''}`
}
function jobDebut(f: string) { jobFile = f.split(/[\\/]/).pop()!; jobT0 = Date.now(); jobPhase = 0; jobNote = ''; jobPct = 0; job.hidden = false; dessinerJob(); clearInterval(jobTimer); jobTimer = window.setInterval(() => dessinerJob(), 1000) }
function jobPhaseSet(k: string, note = '') { jobPhase = PHASES.findIndex(p => p[0] === k); jobNote = note; dessinerJob() }
function jobFin(msg: string) { clearInterval(jobTimer); dessinerJob(msg); setTimeout(() => { if (!job.classList.contains('fail')) job.hidden = true }, 4000) }
function jobEchec(e: unknown) {
  clearInterval(jobTimer); job.hidden = false; job.className = 'fail'
  job.innerHTML = `<button class="x" id="job-x">Fermer</button><h3>La transcription a échoué</h3><div class="sub">${esc(jobFile)} · après ${dureeS()}</div><div class="fail">${esc(clean(e))}</div>`; $('job-x').onclick = () => (job.hidden = true)
}
api.onProgress((m: string, p: number, phase?: string) => { status(m); jobPct = p; ($('progress').firstElementChild as HTMLElement).style.width = p + '%'; if (phase && !job.hidden) jobPhaseSet(phase, m) })
const busy = async (f: () => Promise<void>) => { try { await f() } catch (e) { err(e) } finally { ($('progress').firstElementChild as HTMLElement).style.width = '0' } }
const titre = () => ($('title').textContent = meta ? `${meta.fichier} · ${mmss(meta.duree)} · ${meta.cout} $` : '')
$('b-open').onclick = () => busy(async () => {
  const f = await api.pickAudio(); if (!f) return
  if (dirty && !confirm('Le document actuel a des modifications non enregistrées. Le remplacer ?')) return
  jobDebut(f); let r
  try { r = await api.transcribe(f) } catch (e) { jobEchec(e); err(e); return }
  meta = r.meta; audioPath = r.audioPath; speakers = {}; projFile = undefined; sheet.innerHTML = htmlDeTours(r.turns); dirty = true; titre()
  jobPhaseSet('lecteur', 'forme d’onde en cours de calcul'); status('Transcription terminée. Chargement du lecteur…')
  try { await chargerAudio(f) } catch (e) { jobEchec(new Error('Texte affiché, mais le lecteur n’a pas pu charger l’audio : ' + clean(e))); return }
  jobFin(`${r.turns.length} tours de parole · ${meta!.appels} appel(s) · coût ${meta!.cout} $ · moteur : ${meta!.moteurs.join(', ')}`); status('Prêt.')
})
const projet = (): Projet => ({ audioPath, meta: metaPar(), speakers, html: sheet.innerHTML })
$('b-proj').onclick = () => busy(async () => {
  const r = await api.openProject(); if (!r) return
  const d: Projet = r.doc; meta = d.meta; audioPath = d.audioPath; speakers = d.speakers; projFile = r.file; sheet.innerHTML = d.html; rafraichirNoms(); dirty = false; titre(); status('Projet ouvert.')
  if (audioPath) await chargerAudio(audioPath).catch(async () => {
    status('Audio introuvable sur ce PC (' + audioPath + ') : choisis le fichier audio d’origine.')
    const f = await api.pickAudio(); if (f) { audioPath = f; dirty = true; await chargerAudio(f).catch(e => err('Audio illisible : ' + clean(e))) }
  })
})
$('b-save').onclick = () => busy(async () => { const f = await api.saveProject(projet(), projFile); if (f) { projFile = f; dirty = false; status('Enregistré : ' + f) } })
$<HTMLSelectElement>('b-exp').onchange = e => busy(async () => {
  const s = e.target as HTMLSelectElement; const fmt = s.value; s.value = ''; if (!fmt) return
  const f = await api.exportDoc({ fmt, html: htmlExport(), turns: lireTours(), speakers, meta: metaPar() }); if (f) status('Exporté : ' + f)
})
addEventListener('beforeunload', e => { if (dirty) e.preventDefault() })

// ───────── Réglages
const dSet = $<HTMLDialogElement>('d-set')
const fill = (sel: HTMLSelectElement, models: { id: string; gratuit: boolean }[], cur: string, vide = false) => {
  sel.innerHTML = ''; if (vide) sel.add(new Option('— aucun —', ''))
  for (const m of models) sel.add(new Option(m.id + (m.gratuit ? '' : '  (payant)'), m.id, false, m.id === cur))
  if (cur && ![...sel.options].some(o => o.value === cur)) sel.add(new Option(cur, cur, true, true))
}
$('b-set').onclick = async () => {
  const s = await api.getSettings(); $<HTMLTextAreaElement>('s-gloss').value = s.glossaire; $<HTMLSelectElement>('s-trait').value = s.traitement; $<HTMLInputElement>('s-key').value = ''
  $('s-mem').textContent = `Mémoire : ${s.memoire.length} correction(s) retenue(s).`; $('s-msg').textContent = s.hasKey ? 'Clé enregistrée (' + s.keyInfo + ').' : 'Aucune clé enregistrée.'; dSet.showModal()
  if (s.hasKey) try {
    const m = await api.models(); fill($('s-model') as HTMLSelectElement, m, s.chatModel); fill($('s-fb') as HTMLSelectElement, m, s.chatFallback, true)
    if (!s.chatModel) { const q = m.find((x: any) => x.gratuit && /qwen/i.test(x.id)) ?? m[0]; if (q) ($('s-model') as HTMLSelectElement).value = q.id }
  } catch (e) { err(e) }
}
$<HTMLInputElement>('s-eye').onchange = e => { $<HTMLInputElement>('s-key').type = (e.target as HTMLInputElement).checked ? 'text' : 'password' }
$('s-forget').onclick = async () => { await api.oublier(); memoire = []; $('s-mem').textContent = 'Mémoire effacée.' }
$('s-cancel').onclick = () => dSet.close()
$('s-test').onclick = async () => { try { const k = $<HTMLInputElement>('s-key').value.trim(); if (k) await api.setSettings({ key: k }); const r = await api.verifyKey(); $('s-msg').textContent = `✔ Clé valide. Appels gratuits restants aujourd'hui : ${r.gratuitRestant ?? 'inconnu'}.` } catch (e: any) { $('s-msg').textContent = '✖ ' + clean(e) } }
$('s-ok').onclick = async () => {
  const k = $<HTMLInputElement>('s-key').value.trim()
  await api.setSettings({ ...(k ? { key: k } : {}), glossaire: $<HTMLTextAreaElement>('s-gloss').value, traitement: $<HTMLSelectElement>('s-trait').value,
    chatModel: $<HTMLSelectElement>('s-model').value, chatFallback: $<HTMLSelectElement>('s-fb').value }); dSet.close()
}

// ───────── Assistant : propose du texte ; tu l'insères ou tu remplaces la sélection, dans le document
const chat: { role: string; content: string }[] = []
let memoire: string[] = []; api.getSettings().then((s: any) => { memoire = s.memoire })
function inserer(text: string, remplacer: boolean) {
  sheet.focus(); const s = getSelection()!
  if (lastRange) { s.removeAllRanges(); s.addRange(lastRange) } else { const r = document.createRange(); r.selectNodeContents(sheet); r.collapse(false); s.removeAllRanges(); s.addRange(r) }
  if (!remplacer && !s.isCollapsed) s.collapseToEnd()
  const lignes = text.split(/\n+/).filter(Boolean)
  if (lignes.length > 1) document.execCommand('insertHTML', false, lignes.map(l => `<p>${esc(l)}</p>`).join('')); else document.execCommand('insertText', false, text)
  touch()
}
function bulle(cls: string, text: string, acts = false) {
  const d = Object.assign(document.createElement('div'), { className: 'msg ' + cls, textContent: text })
  if (acts) {
    const a = document.createElement('div'); a.className = 'acts'
    const rep = Object.assign(document.createElement('button'), { textContent: 'Remplacer la sélection' }), ins = Object.assign(document.createElement('button'), { textContent: 'Insérer au curseur' })
    for (const b of [rep, ins]) b.onmousedown = e => e.preventDefault()
    rep.onclick = () => (lastRange && !lastRange.collapsed ? (api.retenir(lastRange.toString(), text).then((m: string[]) => memoire = m), inserer(text, true)) : status('Sélectionne d’abord du texte dans le document.')); ins.onclick = () => inserer(text, false)
    a.append(rep, ins); d.append(a)
  }
  $('chat').append(d); d.scrollIntoView()
}
const demander = async () => {
  const q = $<HTMLTextAreaElement>('q'), v = q.value.trim(); if (!v) return; q.value = ''; bulle('user', v)
  const sel = lastRange && !lastRange.collapsed ? lastRange.toString() : ''
  const ctx = `Document (transcription minutée) :\n${texte(lireTours(), speakers).slice(0, 24000)}${sel ? `\n\nPassage sélectionné par l'utilisateur : « ${sel} »` : ''}`
  chat.push({ role: 'user', content: v })
  try {
    const out: string = await api.chat([{ role: 'system', content: 'Tu es un assistant de rédaction administrative, en français. Tu aides à corriger, reformuler, résumer et rédiger à partir d’une transcription. N’invente aucun fait absent du texte.' + (memoire.length ? ' Corrections que l’utilisateur a déjà acceptées (avant → après) : apprends-en son style, ses tournures et son vocabulaire, et applique-les :\n' + memoire.join('\n') + '\n\n' : ' ') + ' Réponds de façon concise, sans préambule, pour que ta réponse puisse être collée telle quelle dans le document.\n\n' + ctx }, ...chat.slice(-8)])
    chat.push({ role: 'assistant', content: out }); bulle('ai', out, true)
  } catch (e) { bulle('ai err', clean(e)) }
}
$('send').onclick = demander
$('q').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); demander() } })
// Micro : un clic démarre, un second clic arrête et transcrit dans la zone de saisie
let rec: MediaRecorder | null = null
$('mic').onclick = async () => {
  const b = $('mic')
  if (rec) { rec.stop(); return }
  try {
    const flux = await navigator.mediaDevices.getUserMedia({ audio: true }), morceaux: Blob[] = []; rec = new MediaRecorder(flux)
    rec.ondataavailable = e => morceaux.push(e.data)
    rec.onstop = async () => {
      flux.getTracks().forEach(t => t.stop()); rec = null; b.classList.remove('rec'); b.textContent = '⏳'
      try { const t: string = await api.dicter(await new Blob(morceaux).arrayBuffer()); const q = $<HTMLTextAreaElement>('q'); q.value = (q.value ? q.value + ' ' : '') + t; q.focus() }
      catch (e) { bulle('ai err', clean(e)) } finally { b.textContent = '🎤' }
    }
    rec.start(); b.classList.add('rec'); b.textContent = '⏹'
  } catch { bulle('ai err', 'Micro inaccessible : autorise-le dans Windows (Paramètres → Confidentialité → Microphone).') }
}

// ───────── À propos : versions, licence, crédits
const VERSIONS: [string, string, string[]][] = [
  ['0.1.0', '19 décembre 2026', ['Première version publique.', 'Transcription en français de longs audios (découpe, nettoyage ffmpeg, OpenRouter), texte minuté d’un seul tenant.', 'Éditeur, locuteurs renommables, projets enregistrables, lecteur synchronisé (forme d’onde, vitesse, sauts).', 'Assistant de rédaction : Entrée pour envoyer, dictée au micro, mémoire des corrections acceptées.', 'Exports Word, Markdown, texte, SRT, VTT. Windows et macOS.']],
]
const apropos = $<HTMLDialogElement>('d-about'), onglet = (v: boolean) => { $('p-ver').hidden = !v; $('p-lic').hidden = v; $('t-ver').classList.toggle('on', v); $('t-lic').classList.toggle('on', !v) }
$('b-about').onclick = async () => {
  const v: string = await api.version()
  $('p-ver').innerHTML = `<p>Version installée : <b>${v}</b></p>` + VERSIONS.map(([n, d, l]) => `<h4>${n} — ${d}</h4><ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')
  $('p-lic').innerHTML = '<p><b>© 2026 Denis Loessence.</b> Logiciel libre, distribué sous licence <b>GNU GPL v3</b> : tu peux l’utiliser, l’étudier, le modifier et le partager, à condition que toute version modifiée reste sous la même licence, avec mention de l’auteur. Aucune garantie.</p><h4>Crédits</h4><ul><li>Electron — MIT</li><li>FFmpeg — GPL-3.0 ou ultérieure</li><li>ffprobe-static — MIT</li><li>wavesurfer.js — BSD-3-Clause</li><li>html-to-docx — MIT</li><li>Polices Barlow et IBM Plex Mono — SIL OFL 1.1</li></ul><p>La transcription utilise le service OpenRouter avec ta propre clé API.</p><p>Textes complets : fichiers LICENSE et NOTICE.md du dépôt GitHub.</p>'
  $('a-copy').textContent = `Transcrire Pro ${v} · © 2026 Denis Loessence · GPL-3.0`; onglet(true); apropos.showModal()
}
$('t-ver').onclick = () => onglet(true); $('t-lic').onclick = () => onglet(false)
$('a-ok').onclick = () => apropos.close(); $('a-web').onclick = () => api.web()
