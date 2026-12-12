import type Anthropic from '@anthropic-ai/sdk'
import * as ws from '../workspace.js'
import { runtimeCheck } from './runtime-check.js'

export type AgentEvent =
  | { type: 'status'; text: string }
  | { type: 'text'; text: string }
  | { type: 'plan'; summary: string; steps: string[] }
  | { type: 'file'; action: 'write' | 'edit' | 'delete'; path: string }
  | { type: 'tool'; name: string; detail: string; ok: boolean }
  | { type: 'build'; ok: boolean; output: string; durationMs: number }
  | { type: 'runtime'; ok: boolean; available: boolean; errors: string[] }
  | { type: 'done'; summary: string; versionSha: string | null; buildOk: boolean; tokensIn: number; tokensOut: number; githubRepo?: string | null }
  | { type: 'error'; message: string }

export interface AgentState {
  slug: string
  changed: Set<string>
  dirtySinceBuild: boolean
  lastBuildOk: boolean | null
  buildAttempts: number
  finished: string | null
  emit: (e: AgentEvent) => void
}

export const TOOLS: Anthropic.Tool[] = [
  {
    name: 'plan',
    description: 'Catat rencana kerja sebelum menulis kode. Ditampilkan ke pengguna. Wajib untuk permintaan baru/besar.',
    input_schema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'Satu kalimat: apa yang akan dibangun/diubah.' },
        steps: { type: 'array', items: { type: 'string' }, description: 'Langkah konkret (file/komponen yang akan dibuat atau diubah).' },
      },
      required: ['summary', 'steps'],
    },
  },
  {
    name: 'list_files',
    description: 'Daftar semua file proyek (tanpa node_modules/dist).',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'read_file',
    description: 'Baca isi file. Hasil diberi nomor baris. Opsional rentang baris untuk file panjang.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        start_line: { type: 'integer' },
        end_line: { type: 'integer' },
      },
      required: ['path'],
    },
  },
  {
    name: 'write_file',
    description: 'Buat file baru atau tulis ulang seluruh file. Untuk mengubah sebagian file yang sudah ada, pakai edit_file.',
    input_schema: {
      type: 'object',
      properties: { path: { type: 'string' }, content: { type: 'string' } },
      required: ['path', 'content'],
    },
  },
  {
    name: 'edit_file',
    description: 'Ganti potongan teks persis (old_str) dengan new_str. old_str harus unik di file kecuali replace_all=true. Sertakan beberapa baris konteks agar unik.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        old_str: { type: 'string' },
        new_str: { type: 'string' },
        replace_all: { type: 'boolean' },
      },
      required: ['path', 'old_str', 'new_str'],
    },
  },
  {
    name: 'delete_file',
    description: 'Hapus file.',
    input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
  },
  {
    name: 'search_code',
    description: 'Cari teks (tidak peka huruf besar/kecil) di semua file sumber. Mengembalikan file:baris: isi.',
    input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'add_dependency',
    description: 'Pasang paket npm yang belum ada. Gunakan hanya bila paket bawaan tidak cukup.',
    input_schema: {
      type: 'object',
      properties: { packages: { type: 'array', items: { type: 'string' } }, dev: { type: 'boolean' } },
      required: ['packages'],
    },
  },
  {
    name: 'run_build',
    description: 'Jalankan typecheck TypeScript + vite build. WAJIB setelah mengubah kode. Mengembalikan error bila gagal.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'check_runtime',
    description: 'Buka hasil build di browser headless dan laporkan error runtime / halaman kosong. Jalankan setelah build sukses.',
    input_schema: { type: 'object', properties: { route: { type: 'string', description: 'Route hash, mis. "/" atau "/laporan".' } } },
  },
  {
    name: 'finish',
    description: 'Akhiri tugas. Hanya boleh setelah run_build sukses. summary = penjelasan singkat untuk pengguna.',
    input_schema: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] },
  },
]

type ToolOut = { content: string; isError?: boolean }

function numbered(text: string, start = 1) {
  return text
    .split('\n')
    .map((l, i) => `${String(i + start).padStart(4)}| ${l}`)
    .join('\n')
}

export async function executeTool(name: string, input: any, st: AgentState): Promise<ToolOut> {
  const { slug, emit } = st
  try {
    switch (name) {
      case 'plan': {
        const steps: string[] = Array.isArray(input.steps) ? input.steps.map(String) : []
        emit({ type: 'plan', summary: String(input.summary ?? ''), steps })
        return { content: 'Rencana dicatat. Lanjutkan eksekusi.' }
      }
      case 'list_files': {
        return { content: (await ws.listFiles(slug)).join('\n') }
      }
      case 'read_file': {
        const text = await ws.readFile(slug, input.path)
        const lines = text.split('\n')
        const s = Math.max(1, Number(input.start_line) || 1)
        const e = Math.min(lines.length, Number(input.end_line) || lines.length)
        const slice = lines.slice(s - 1, e).join('\n')
        const body = numbered(slice.length > 60_000 ? slice.slice(0, 60_000) + '\n…(dipotong)' : slice, s)
        return { content: `${input.path} (${lines.length} baris)\n${body}` }
      }
      case 'write_file': {
        if (ws.isProtected(input.path)) return { content: `${input.path} dilindungi dan tidak boleh diubah.`, isError: true }
        await ws.writeFile(slug, input.path, String(input.content ?? ''))
        st.changed.add(input.path)
        st.dirtySinceBuild = true
        emit({ type: 'file', action: 'write', path: input.path })
        return { content: `OK: ${input.path} ditulis (${String(input.content ?? '').split('\n').length} baris).` }
      }
      case 'edit_file': {
        if (ws.isProtected(input.path)) return { content: `${input.path} dilindungi dan tidak boleh diubah.`, isError: true }
        const text = await ws.readFile(slug, input.path)
        const oldStr = String(input.old_str ?? '')
        if (!oldStr) return { content: 'old_str kosong.', isError: true }
        const count = text.split(oldStr).length - 1
        if (count === 0) return { content: `old_str tidak ditemukan di ${input.path}. Baca ulang file (read_file) dan salin teks persis termasuk spasi.`, isError: true }
        if (count > 1 && !input.replace_all) return { content: `old_str muncul ${count} kali di ${input.path}. Tambah konteks agar unik, atau set replace_all=true.`, isError: true }
        const next = input.replace_all ? text.split(oldStr).join(String(input.new_str)) : text.replace(oldStr, () => String(input.new_str))
        await ws.writeFile(slug, input.path, next)
        st.changed.add(input.path)
        st.dirtySinceBuild = true
        emit({ type: 'file', action: 'edit', path: input.path })
        return { content: `OK: ${input.path} diubah (${input.replace_all ? count : 1} penggantian).` }
      }
      case 'delete_file': {
        if (ws.isProtected(input.path)) return { content: `${input.path} dilindungi.`, isError: true }
        await ws.deleteFile(slug, input.path)
        st.changed.add(input.path)
        st.dirtySinceBuild = true
        emit({ type: 'file', action: 'delete', path: input.path })
        return { content: `OK: ${input.path} dihapus.` }
      }
      case 'search_code': {
        const hits = await ws.searchCode(slug, String(input.query ?? ''))
        return { content: hits.length ? hits.join('\n') : 'Tidak ada hasil.' }
      }
      case 'add_dependency': {
        const pkgs: string[] = (input.packages ?? []).map(String)
        emit({ type: 'status', text: `Memasang ${pkgs.join(', ')}…` })
        const r = await ws.addDependencies(slug, pkgs, Boolean(input.dev))
        const ok = r.code === 0
        emit({ type: 'tool', name: 'add_dependency', detail: pkgs.join(', '), ok })
        if (ok) { st.changed.add('package.json'); st.dirtySinceBuild = true }
        return ok ? { content: `Terpasang: ${pkgs.join(', ')}` } : { content: `Gagal memasang:\n${(r.stderr || r.stdout).slice(-3000)}`, isError: true }
      }
      case 'run_build': {
        emit({ type: 'status', text: 'Typecheck & build…' })
        st.buildAttempts++
        const b = await ws.buildProject(slug)
        st.lastBuildOk = b.ok
        st.dirtySinceBuild = false
        emit({ type: 'build', ok: b.ok, output: b.output, durationMs: b.durationMs })
        return { content: b.ok ? b.output : `BUILD GAGAL. Perbaiki semua error berikut lalu jalankan run_build lagi:\n${b.output}`, isError: !b.ok }
      }
      case 'check_runtime': {
        if (st.lastBuildOk !== true || st.dirtySinceBuild) return { content: 'Jalankan run_build sampai sukses terlebih dahulu.', isError: true }
        emit({ type: 'status', text: 'Memeriksa halaman di browser…' })
        const r = await runtimeCheck(slug, input.route)
        emit({ type: 'runtime', ok: r.ok, available: r.available, errors: r.errors })
        if (!r.available) return { content: 'Pemeriksaan runtime tidak tersedia di server ini (playwright-core/Chromium belum terpasang). Lanjutkan.' }
        return r.ok
          ? { content: `Halaman tampil tanpa error. Cuplikan teks: ${r.textSample}` }
          : { content: `Ditemukan masalah runtime:\n${r.errors.join('\n')}`, isError: true }
      }
      case 'finish': {
        if (st.dirtySinceBuild || st.lastBuildOk === false) {
          return { content: 'Belum bisa selesai: ada perubahan yang belum di-build atau build terakhir gagal. Jalankan run_build dan pastikan sukses.', isError: true }
        }
        if (st.changed.size > 0 && st.lastBuildOk !== true) {
          return { content: 'Belum bisa selesai: jalankan run_build dulu.', isError: true }
        }
        st.finished = String(input.summary ?? 'Selesai.')
        return { content: 'Selesai.' }
      }
      default:
        return { content: `Tool tidak dikenal: ${name}`, isError: true }
    }
  } catch (e: any) {
    return { content: `Error: ${e?.message ?? String(e)}`, isError: true }
  }
}
