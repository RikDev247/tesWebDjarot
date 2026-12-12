import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { config } from './config.js'

/** Folder yang tidak pernah ditampilkan / disentuh agent */
const IGNORED = new Set(['node_modules', 'dist', '.git', '.vite'])
/** File yang dilindungi agar agent tidak merusak fondasi build */
const PROTECTED = new Set(['vite.config.ts', 'tsconfig.json', 'src/main.tsx'])

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/

export function projectDir(slug: string) {
  if (!SLUG_RE.test(slug)) throw new Error(`Slug tidak valid: ${slug}`)
  return path.join(config.workspacesDir, slug)
}

/** Ubah path relatif dari agent menjadi path absolut yang aman (tidak bisa keluar dari folder proyek). */
export function safePath(slug: string, rel: string) {
  const root = projectDir(slug)
  const clean = rel.replace(/^\/+/, '').replace(/\\/g, '/')
  const abs = path.resolve(root, clean)
  if (abs !== root && !abs.startsWith(root + path.sep)) {
    throw new Error(`Path di luar proyek tidak diizinkan: ${rel}`)
  }
  const first = clean.split('/')[0]
  if (IGNORED.has(first)) throw new Error(`Path ${rel} tidak boleh diakses (folder sistem).`)
  return abs
}

export function isProtected(rel: string) {
  return PROTECTED.has(rel.replace(/^\.?\/+/, ''))
}

/** Buat proyek baru dari template. node_modules di-hardlink agar instan & hemat disk. */
export async function createWorkspace(slug: string) {
  const dir = projectDir(slug)
  await fs.mkdir(config.workspacesDir, { recursive: true })
  if (existsSync(dir)) throw new Error(`Folder proyek ${slug} sudah ada`)
  await fs.mkdir(dir)
  const entries = await fs.readdir(config.templateDir)
  for (const e of entries) {
    if (e === 'node_modules' || e === 'dist') continue
    await fs.cp(path.join(config.templateDir, e), path.join(dir, e), { recursive: true })
  }
  const tplModules = path.join(config.templateDir, 'node_modules')
  if (existsSync(tplModules)) {
    // cp -al = salinan hardlink (Linux/macOS dengan GNU coreutils). Jatuh ke npm install bila gagal.
    const r = await run('cp', ['-al', tplModules, path.join(dir, 'node_modules')], dir, 120_000)
    if (r.code !== 0) await npmInstall(slug)
  } else {
    await npmInstall(slug)
  }
}

export async function listFiles(slug: string): Promise<string[]> {
  const root = projectDir(slug)
  const out: string[] = []
  async function walk(d: string) {
    for (const e of await fs.readdir(d, { withFileTypes: true })) {
      if (IGNORED.has(e.name)) continue
      const abs = path.join(d, e.name)
      if (e.isDirectory()) await walk(abs)
      else out.push(path.relative(root, abs).replace(/\\/g, '/'))
    }
  }
  await walk(root)
  return out.sort()
}

export async function readFile(slug: string, rel: string) {
  return fs.readFile(safePath(slug, rel), 'utf8')
}

export async function writeFile(slug: string, rel: string, content: string) {
  const abs = safePath(slug, rel)
  await fs.mkdir(path.dirname(abs), { recursive: true })
  await fs.writeFile(abs, content, 'utf8')
}

export async function deleteFile(slug: string, rel: string) {
  await fs.rm(safePath(slug, rel), { force: true })
}

export async function searchCode(slug: string, query: string, maxHits = 60) {
  const files = await listFiles(slug)
  const hits: string[] = []
  const q = query.toLowerCase()
  for (const f of files) {
    if (!/\.(tsx?|jsx?|css|html|json|md)$/.test(f)) continue
    const lines = (await readFile(slug, f)).split('\n')
    lines.forEach((line, i) => {
      if (hits.length < maxHits && line.toLowerCase().includes(q)) hits.push(`${f}:${i + 1}: ${line.trim().slice(0, 200)}`)
    })
  }
  return hits
}

export interface RunResult { code: number; stdout: string; stderr: string; timedOut: boolean }

export function run(cmd: string, args: string[], cwd: string, timeoutMs = 180_000): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, CI: '1', FORCE_COLOR: '0', NO_COLOR: '1' } })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const t = setTimeout(() => { timedOut = true; child.kill('SIGKILL') }, timeoutMs)
    child.stdout.on('data', (d) => { stdout += d })
    child.stderr.on('data', (d) => { stderr += d })
    child.on('error', (err) => { clearTimeout(t); resolve({ code: 1, stdout, stderr: stderr + String(err), timedOut }) })
    child.on('close', (code) => { clearTimeout(t); resolve({ code: code ?? 1, stdout, stderr, timedOut }) })
  })
}

export async function npmInstall(slug: string) {
  return run('npm', ['install', '--no-audit', '--no-fund', '--prefer-offline'], projectDir(slug), 300_000)
}

/** Tambah dependensi npm. node_modules hasil hardlink dibuang dulu agar template tidak ikut berubah. */
export async function addDependencies(slug: string, pkgs: string[], dev = false) {
  const valid = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*(@[\w.^~<>=*-]+)?$/i
  for (const p of pkgs) if (!valid.test(p)) throw new Error(`Nama paket tidak valid: ${p}`)
  const dir = projectDir(slug)
  const marker = path.join(dir, 'node_modules', '.rikbuild-own')
  if (!existsSync(marker)) {
    await fs.rm(path.join(dir, 'node_modules'), { recursive: true, force: true })
    const r = await npmInstall(slug)
    if (r.code !== 0) return r
    await fs.writeFile(marker, '1')
  }
  return run('npm', ['install', '--no-audit', '--no-fund', ...(dev ? ['-D'] : []), ...pkgs], dir, 300_000)
}

export interface BuildResult { ok: boolean; output: string; durationMs: number }

/** Typecheck (tsc) + vite build. Output dipadatkan agar hemat token tapi tetap memuat semua error. */
export async function buildProject(slug: string): Promise<BuildResult> {
  const t0 = Date.now()
  const r = await run('npm', ['run', 'build'], projectDir(slug), 240_000)
  const raw = `${r.stdout}\n${r.stderr}`
  const ok = r.code === 0 && !r.timedOut
  return { ok, output: ok ? 'Build sukses (typecheck + vite build).' : compactBuildOutput(raw, r.timedOut), durationMs: Date.now() - t0 }
}

function compactBuildOutput(raw: string, timedOut: boolean) {
  if (timedOut) return 'Build timeout (> 4 menit). Kemungkinan ada loop impor atau dependensi berat.'
  const lines = raw.split('\n').filter((l) => l.trim() && !/^> /.test(l) && !/npm (ERR|error) (code|path|command|A complete log|errno|signal|Lifecycle)/i.test(l))
  const errs = lines.filter((l) => /error|Error|failed|Could not resolve|is not exported|Cannot find/.test(l))
  const picked = errs.length ? errs : lines
  const text = picked.join('\n')
  return text.length > 6000 ? text.slice(0, 6000) + `\n… (${picked.length} baris, dipotong)` : text
}

export function distDir(slug: string) {
  return path.join(projectDir(slug), 'dist')
}

export async function removeWorkspace(slug: string) {
  await fs.rm(projectDir(slug), { recursive: true, force: true })
}
