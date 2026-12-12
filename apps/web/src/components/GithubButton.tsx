import { useEffect, useRef, useState } from 'react'
import { Github, Loader2 } from 'lucide-react'
import { api, type Project } from '../lib/api'

export function GithubButton({ project, enabled, busy, onChange }: { project: Project; enabled: boolean; busy: boolean; onChange: (p: Partial<Project>) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(project.githubRepo?.split('/')[1] ?? project.slug)
  const [working, setWorking] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  async function push() {
    setWorking(true)
    setMsg(null)
    try {
      const r = await api.pushGithub(project.id, project.githubRepo ? undefined : name.trim())
      onChange({ githubRepo: r.repo })
      setMsg({ ok: true, text: `Di-push ke ${r.repo}` })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setWorking(false)
    }
  }

  async function toggleAuto() {
    const p = await api.updateProject(project.id, { autoPush: !project.autoPush })
    onChange({ autoPush: p.autoPush })
  }

  return (
    <div className="relative" ref={box}>
      <button
        onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 h-9 text-sm font-semibold hover:border-ink-soft"
        aria-expanded={open}
      >
        <Github className="size-4" />
        <span className="hidden md:inline">{project.githubRepo ?? 'Hubungkan GitHub'}</span>
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-30 w-80 rounded-xl border border-line bg-panel p-4 shadow-[0_16px_40px_-12px_rgb(31_35_80/0.3)]">
          {!enabled ? (
            <p className="text-sm text-ink-soft">Isi <code className="font-mono text-xs">GITHUB_TOKEN</code> dan <code className="font-mono text-xs">GITHUB_OWNER</code> di file .env server, lalu jalankan ulang server.</p>
          ) : project.githubRepo ? (
            <div className="space-y-3">
              <a href={`https://github.com/${project.githubRepo}`} target="_blank" rel="noreferrer" className="block text-sm font-semibold underline underline-offset-4">{project.githubRepo}</a>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={project.autoPush} onChange={toggleAuto} className="accent-[var(--color-ink)] size-4" />
                Push otomatis setiap build lulus
              </label>
              <button onClick={push} disabled={working || busy} className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-ink text-white h-9 text-sm font-semibold disabled:opacity-40">
                {working && <Loader2 className="size-4 animate-spin" />} Push sekarang
              </button>
            </div>
          ) : (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); push() }}>
              <label htmlFor="repo-name" className="block text-sm font-semibold">Nama repo baru (private)</label>
              <input id="repo-name" value={name} onChange={(e) => setName(e.target.value)} pattern="[A-Za-z0-9._-]+" className="w-full rounded-lg border border-line px-3 h-9 text-sm font-mono outline-none focus:border-ink-soft" />
              <p className="text-xs text-mute">Bila repo dengan nama ini sudah ada dan kosong, kode akan di-push ke sana.</p>
              <button type="submit" disabled={working || busy || !name.trim()} className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-ink text-white h-9 text-sm font-semibold disabled:opacity-40">
                {working && <Loader2 className="size-4 animate-spin" />} Buat repo & push
              </button>
            </form>
          )}
          {msg && <p className={`mt-3 text-xs ${msg.ok ? 'text-giok' : 'text-bata'}`}>{msg.text}</p>}
        </div>
      )}
    </div>
  )
}
