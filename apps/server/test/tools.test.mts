// Uji inti agent tanpa API key & tanpa database: npm test
import { createWorkspace, removeWorkspace, listFiles, distDir } from '../src/workspace.ts'
import { initRepo, commitAll, restoreTo } from '../src/git.ts'
import { executeTool, type AgentState, type AgentEvent } from '../src/agent/tools.ts'
import { readFileSync } from 'node:fs'

const slug = 'uji-' + Math.random().toString(36).slice(2, 6)
const events: AgentEvent[] = []
const st: AgentState = { slug, changed: new Set(), dirtySinceBuild: false, lastBuildOk: null, buildAttempts: 0, finished: null, emit: (e) => events.push(e) }
const check = (name: string, cond: boolean, extra = '') => { console.log(`${cond ? 'LULUS' : 'GAGAL'}  ${name} ${extra}`); if (!cond) process.exitCode = 1 }

let t = Date.now()
await createWorkspace(slug)
const sha0 = await initRepo(slug)
check('workspace + git init', (await listFiles(slug)).includes('src/App.tsx'), `${Date.now() - t}ms`)

await executeTool('plan', { summary: 'Dashboard PAD', steps: ['Buat halaman', 'Build'] }, st)
check('plan → event', events.some((e) => e.type === 'plan'))

let r = await executeTool('write_file', { path: 'vite.config.ts', content: 'x' }, st)
check('file dilindungi ditolak', r.isError === true)
r = await executeTool('read_file', { path: '../../etc/passwd' }, st)
check('path traversal ditolak', r.isError === true)

await executeTool('write_file', { path: 'src/data/pad.ts', content: `export interface Pajak { nama: string; target: number; realisasi: number }\nexport const pad: Pajak[] = [\n  { nama: 'PBB-P2', target: 120_000_000_000, realisasi: 98_500_000_000 },\n  { nama: 'BPHTB', target: 80_000_000_000, realisasi: 84_200_000_000 },\n]\n` }, st)
// sengaja salah ketik properti agar typecheck gagal
await executeTool('write_file', { path: 'src/App.tsx', content: `import { pad } from '@/data/pad'\nexport default function App() {\n  return <ul>{pad.map((p) => <li key={p.nama}>{p.nama}: {p.realisasii}</li>)}</ul>\n}\n` }, st)
r = await executeTool('finish', { summary: 'x' }, st)
check('finish ditolak sebelum build', r.isError === true)

t = Date.now()
r = await executeTool('run_build', {}, st)
check('build gagal terdeteksi', r.isError === true && /realisasii/.test(r.content), `${Date.now() - t}ms`)
console.log('   error yang dikirim ke agent:', r.content.split('\n').slice(0, 3).join(' | '))

r = await executeTool('edit_file', { path: 'src/App.tsx', old_str: 'TEKS_YANG_TIDAK_ADA', new_str: 'x' }, st)
check('edit_file: old_str tidak ditemukan → pesan jelas', r.isError === true && /tidak ditemukan/.test(r.content))
r = await executeTool('edit_file', { path: 'src/App.tsx', old_str: '{p.realisasii}', new_str: "{p.realisasi.toLocaleString('id-ID')}" }, st)
check('edit_file perbaikan', !r.isError)
r = await executeTool('finish', { summary: 'x' }, st)
check('finish ditolak: perubahan belum di-build', r.isError === true)

r = await executeTool('run_build', {}, st)
check('build lulus setelah perbaikan', !r.isError)
const html = readFileSync(`${distDir(slug)}/index.html`, 'utf8')
check('dist memakai path relatif (siap disajikan di /preview/slug/)', html.includes('./assets/'))

r = await executeTool('search_code', { query: 'BPHTB' }, st)
check('search_code', r.content.includes('src/data/pad.ts:4'))

r = await executeTool('check_runtime', {}, st)
console.log('   runtime check:', r.content.slice(0, 120))

r = await executeTool('finish', { summary: 'Dashboard selesai' }, st)
check('finish diterima setelah build hijau', !r.isError && st.finished === 'Dashboard selesai')

const sha1 = await commitAll(slug, 'Tambah dashboard PAD')
check('commit versi', Boolean(sha1))
await restoreTo(slug, sha0)
const files = await listFiles(slug)
check('restore ke versi awal (file baru hilang)', !files.includes('src/data/pad.ts'))
await restoreTo(slug, sha1!)
check('restore maju lagi', (await listFiles(slug)).includes('src/data/pad.ts'))

await removeWorkspace(slug)
