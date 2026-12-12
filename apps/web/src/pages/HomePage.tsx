import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUp, Github, Loader2, Trash2 } from 'lucide-react'
import { api, timeAgo, type Health, type Project } from '../lib/api'
import { HealthDots, Logo } from '../components/Logo'

const EXAMPLES = [
  'Dashboard realisasi PAD kabupaten: target vs realisasi per jenis pajak, tren bulanan, dan peringkat OPD',
  'Aplikasi pendaftaran wajib retribusi pasar dengan formulir, daftar pedagang, dan status pembayaran',
  'Landing page startup fintech untuk pemda, lengkap dengan fitur, harga, dan formulir kontak',
]

export default function HomePage() {
  const nav = useNavigate()
  const [prompt, setPrompt] = useState('')
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ta = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    api.projects().then(setProjects).catch((e) => { setProjects([]); setError(e.message) })
    api.health().then(setHealth).catch(() => {})
    ta.current?.focus()
  }, [])

  async function start() {
    const text = prompt.trim()
    if (!text || creating) return
    setCreating(true)
    setError(null)
    try {
      const p = await api.createProject(text)
      nav(`/p/${p.id}`, { state: { initialPrompt: text } })
    } catch (e) {
      setError((e as Error).message)
      setCreating(false)
    }
  }

  async function remove(p: Project) {
    if (!confirm(`Hapus proyek "${p.name}" beserta semua file dan riwayatnya? Repo GitHub tidak ikut terhapus.`)) return
    await api.deleteProject(p.id)
    setProjects((list) => list?.filter((x) => x.id !== p.id) ?? null)
  }

  return (
    <div className="min-h-full">
      <header className="mx-auto max-w-5xl px-6 py-5 flex items-center justify-between">
        <Logo />
        <HealthDots health={health} />
      </header>

      <main className="mx-auto max-w-5xl px-6">
        <section className="pt-14 pb-12 md:pt-24">
          <h1 className="text-5xl md:text-7xl font-extrabold tracking-[-0.04em] leading-[0.98]">Ceritakan aplikasinya.</h1>
          <p className="mt-4 max-w-xl text-lg md:text-xl text-ink-soft leading-snug">
            Agent merencanakan, menulis kode, menjalankan build dan pemeriksaan di browser, lalu memperbaiki errornya sendiri sebelum menyerahkan hasil.
          </p>

          <form
            className="mt-10 rounded-2xl bg-panel border border-line shadow-[0_1px_0_var(--color-line),0_12px_32px_-16px_rgb(31_35_80/0.25)] focus-within:border-ink-soft transition-colors"
            onSubmit={(e) => { e.preventDefault(); start() }}
          >
            <label htmlFor="prompt" className="sr-only">Deskripsi aplikasi</label>
            <textarea
              id="prompt"
              ref={ta}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) start() }}
              rows={4}
              placeholder="Mis. aplikasi monitoring piutang PBB-P2 per kecamatan, dengan filter tahun dan ekspor tabel…"
              className="w-full resize-none bg-transparent px-5 pt-5 pb-2 text-lg leading-relaxed placeholder:text-mute outline-none focus-visible:outline-none"
            />
            <div className="flex items-center justify-between px-4 pb-4">
              <span className="text-xs text-mute">Ctrl + Enter untuk mulai</span>
              <button
                type="submit"
                disabled={!prompt.trim() || creating}
                className="inline-flex items-center gap-2 rounded-xl bg-ink text-white px-4 h-10 font-semibold disabled:opacity-40 hover:bg-ink-soft transition-colors"
              >
                {creating ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
                {creating ? 'Menyiapkan proyek…' : 'Mulai bangun'}
              </button>
            </div>
          </form>

          <div className="mt-4 flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                onClick={() => { setPrompt(ex); ta.current?.focus() }}
                className="text-left text-sm text-ink-soft rounded-full border border-line bg-panel px-3.5 py-1.5 hover:border-ink-soft hover:text-ink max-w-full truncate"
                title={ex}
              >
                {ex.split(':')[0].split(' dengan')[0].split(',')[0]}
              </button>
            ))}
          </div>
          {error && <p className="mt-4 text-sm text-bata">{error}</p>}
        </section>

        <section className="pb-20">
          <h2 className="text-lg font-bold mb-3">Proyek Anda</h2>
          {projects === null ? (
            <p className="text-mute text-sm">Memuat…</p>
          ) : projects.length === 0 ? (
            <p className="text-mute text-sm">Belum ada proyek. Tulis ide pertama Anda di atas.</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {projects.map((p) => (
                <li key={p.id} className="group flex items-center gap-4 py-3.5">
                  <span
                    className={`size-2.5 rounded-full shrink-0 ${p.buildStatus === 'ok' ? 'bg-giok' : p.buildStatus === 'error' ? 'bg-bata' : 'bg-line'}`}
                    title={p.buildStatus === 'ok' ? 'Build terakhir sukses' : p.buildStatus === 'error' ? 'Build terakhir gagal' : 'Belum di-build'}
                  />
                  <Link to={`/p/${p.id}`} className="flex-1 min-w-0">
                    <span className="font-semibold group-hover:underline underline-offset-4">{p.name}</span>
                    {p.description && <span className="block text-sm text-mute truncate">{p.description}</span>}
                  </Link>
                  {p.githubRepo && (
                    <a href={`https://github.com/${p.githubRepo}`} target="_blank" rel="noreferrer" className="hidden md:flex items-center gap-1.5 text-xs text-ink-soft hover:text-ink">
                      <Github className="size-3.5" /> {p.githubRepo}
                    </a>
                  )}
                  <span className="text-xs text-mute w-28 text-right shrink-0">{timeAgo(p.updatedAt)}</span>
                  <button onClick={() => remove(p)} className="p-1.5 rounded-md text-mute opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-bata hover:bg-bata-soft" aria-label={`Hapus ${p.name}`}>
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}
