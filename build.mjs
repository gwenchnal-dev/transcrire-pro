import { build } from 'esbuild'
import { readdirSync, mkdirSync, copyFileSync } from 'node:fs'
const common = { bundle: true, sourcemap: true, logLevel: 'warning', external: ['electron', 'ffmpeg-static', 'ffprobe-static', 'html-to-docx'] }
await build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'dist/main/main.js', platform: 'node', format: 'cjs' })
await build({ ...common, entryPoints: ['src/main/preload.ts'], outfile: 'dist/main/preload.js', platform: 'node', format: 'cjs' })
await build({ ...common, entryPoints: ['src/renderer/app.ts'], outdir: 'dist/renderer', platform: 'browser', format: 'iife' })
mkdirSync('dist/renderer', { recursive: true })
for (const f of readdirSync('src/renderer').filter(f => /\.(html|css)$/.test(f))) copyFileSync('src/renderer/' + f, 'dist/renderer/' + f)
mkdirSync('dist/renderer/fonts', { recursive: true })
for (const [pkg, f] of [['barlow-condensed', 600], ['barlow-condensed', 700], ['barlow', 400], ['barlow', 500], ['barlow', 600], ['ibm-plex-mono', 400], ['ibm-plex-mono', 600]])
  copyFileSync(`node_modules/@fontsource/${pkg}/files/${pkg}-latin-${f}-normal.woff2`, `dist/renderer/fonts/${pkg}-${f}.woff2`)
copyFileSync('build/icon.png', 'dist/icon.png')
const tests = readdirSync('test').filter(f => f.endsWith('.test.ts')).map(f => 'test/' + f)
if (tests.length) await build({ ...common, entryPoints: tests, outdir: 'dist-test', platform: 'node', format: 'cjs' })
