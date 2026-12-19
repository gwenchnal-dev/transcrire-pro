import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { assembler } from '../src/core/assembler'
import { transcrireTranche, complete, MODELE_GRATUIT, MODELE_REPLI } from '../src/core/openrouter'
import { sonder, decouper } from '../src/core/ffmpeg'
import { srt, markdown } from '../src/core/rendre'
import type { SliceResult } from '../src/core/types'

const mots = (txt: string, t0: number) => txt.split(' ').map((w, i) => ({ word: w, start: t0 + i * 0.5, end: t0 + i * 0.5 + 0.4 }))
const tranche = (offset: number, text: string, t0 = 0.2): SliceResult => {
  const words = mots(text.replace(/<\|speaker:\d+\|> ?/g, ''), t0)
  return { offset, duration: words[words.length - 1].end + 1, text, words, segments: [], model: MODELE_GRATUIT, cost: 0, fallback: false }
}

test('tours : début = premier mot, temps global = décalage + mot', () => {
  const t = assembler([tranche(1200, '<|speaker:0|> bonjour à tous <|speaker:1|> merci beaucoup')])
  assert.equal(t.length, 2)
  assert.equal(t[0].speaker, 'A'); assert.equal(t[0].start, 1200.2)
  assert.equal(t[1].speaker, 'B'); assert.equal(t[1].start, 1200.2 + 1.5)
})

test('un tour coupé par la frontière de tranche est recollé', () => {
  const a = tranche(0, '<|speaker:0|> la phrase continue'), b = tranche(a.duration, '<|speaker:0|> après la coupure', 0.1)
  const t = assembler([a, b])
  assert.equal(t.length, 1); assert.match(t[0].text, /continue après/)
})

test('repli : 429 répété puis moteur payant', async () => {
  const modeles: string[] = []
  const f = (async (_u: any, init: any) => {
    const m = String(init.body.get('model')); modeles.push(m)
    if (m === MODELE_GRATUIT) return new Response('busy', { status: 429 })
    return new Response(JSON.stringify({ text: 'ok', segments: [{ start: 0, end: 10, text: 'ok' }], usage: { cost: 0.01 } }))
  }) as any
  const d = mkdtempSync(path.join(tmpdir(), 'tp-')); const p = path.join(d, 'a.mp3'); writeFileSync(p, 'x')
  const r = await transcrireTranche({ path: p, offset: 0, duration: 10 }, { apiKey: 'k', fetchImpl: f }, MODELE_REPLI, 1)
  assert.equal(r.fallback, true); assert.deepEqual(modeles, [MODELE_GRATUIT, MODELE_GRATUIT, MODELE_GRATUIT, MODELE_REPLI])
})

test('réponse tronquée détectée ; 401 remonte sans repli', async () => {
  assert.equal(complete({ ...tranche(0, 'a b c'), duration: 100 }), false)
  const f = (async () => new Response('no', { status: 401 })) as any
  const d = mkdtempSync(path.join(tmpdir(), 'tp-')); const p = path.join(d, 'a.mp3'); writeFileSync(p, 'x')
  await assert.rejects(transcrireTranche({ path: p, offset: 0, duration: 10 }, { apiKey: 'k', fetchImpl: f }, MODELE_REPLI, 1), /401/)
})

test('exports', () => {
  const t = assembler([tranche(0, '<|speaker:0|> bonjour')])
  assert.match(srt(t, { A: 'Marie' }), /00:00:00,200 --> .*\nMarie : bonjour/)
  assert.match(markdown(t, {}, { fichier: 'x.mp3', duree: 5, date: 'd', moteurs: ['m'], cout: 0, appels: 1 }), /\*\*\[00:00\] Locuteur A\*\* — bonjour/)
})

test('ffmpeg réel : sonde, découpe avec chaîne de filtres, décalages dans les noms', async () => {
  const ff = require('ffmpeg-static') as string, fp = require('ffprobe-static').path as string
  const bins = { ffmpeg: ff, ffprobe: fp }
  const d = mkdtempSync(path.join(tmpdir(), 'tp-')), src = path.join(d, 'src.wav')
  const { execFileSync } = require('node:child_process')
  execFileSync(ff, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=f=440:d=7', '-ac', '2', src])
  const pr = await sonder(bins, src); assert.ok(Math.abs(pr.duration - 7) < 0.1)
  const tr = await decouper(bins, src, d, pr.duration, { tranche: 3 })
  assert.deepEqual(tr.map(t => path.basename(t.path)), ['tranche_000000.mp3', 'tranche_000003.mp3', 'tranche_000006.mp3'])
  for (const t of tr) assert.equal((await sonder(bins, t.path)).channels, 1)
})

import { borner, regles, choisir, chaine, mesurer, DEFAUT } from '../src/core/analyse'
test('analyse : bornes, règles, repli si l’IA répond n’importe quoi', async () => {
  assert.equal(borner({ highpass: 9999, denoise: -5, compRatio: 'x' as any }).highpass, 150)
  assert.equal(borner({ denoise: -5 }).denoise, 0); assert.equal(borner({ compRatio: 'x' as any }).compRatio, DEFAUT.compRatio)
  const bruyant = { rms: -25, creux: -40, crete: -3, grave: -30, aigu: -60, lufs: -30, lra: 14 }
  const r = regles(bruyant); assert.equal(r.highpass, 120); assert.equal(r.denoise, 22); assert.equal(r.compRatio, 4)
  assert.deepEqual(await choisir(bruyant, async () => 'blabla'), r)
  const ia = await choisir(bruyant, async () => 'voici {"highpass": 100, "denoise": 99, "eqLow": -3, "eqHigh": 2, "compRatio": 2, "raison": "ok"}')
  assert.equal(ia.denoise, 30); assert.equal(ia.highpass, 100); assert.match(chaine(ia), /highpass=f=100,afftdn=nr=30/)
})
test('mesures ffmpeg réelles sur un signal', async () => {
  const ff = require('ffmpeg-static') as string, d = mkdtempSync(path.join(tmpdir(), 'tp-')), src = path.join(d, 's.wav')
  require('node:child_process').execFileSync(ff, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=f=440:d=5', src])
  const m = await mesurer({ ffmpeg: ff, ffprobe: '' }, src)
  for (const v of Object.values(m)) assert.ok(Number.isFinite(v), JSON.stringify(m))
  assert.ok(m.grave < m.rms - 20)
})
