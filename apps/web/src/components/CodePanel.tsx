import { useCallback, useEffect, useMemo, useState } from 'react'
import Editor from '@monaco-editor/react'
import { FileCode2, Hammer, Loader2, Save } from 'lucide-react'
import { api } from '../lib/api'

function lang(path: string) {
  if (/\.tsx?$/.test(path)) return 'typescript'
  if (/\.jsx?$/.test(path)) return 'javascript'
  if (path.endsWith('.css')) return 'css'
  if (path.endsWith('.json')) return 'json'
  if (path.endsWith('.html')) return 'html'
  if (path.endsWith('.md')) return 'markdown'
  return 'plaintext'
}

const PROTECTED = new Set(['vite.config.ts', 'tsconfig.json', 'src/main.tsx'])

export function CodePanel({ projectId, refreshKey, busy, onBuilt }: { projectId: string; refreshKey: number; busy: boolean; onBuilt: () => void }) {
  const [files, setFiles] = useState<string[]>([])
  const [current, setCurrent] = useState('src/App.tsx')
  const [content, setContent] = useState('')
  const [saved, setSaved] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [working, setWorking] = useState(false)

  useEffect(() => { api.files(projectId).then(setFiles).catch(() => {}) }, [projectId, refreshKey])
  useEffect(() => {
    api.file(projectId, current).then((f) => { setContent(f.content); setSaved(f.content) }).catch(() => { setContent(''); setSaved('') })
  }, [projectId, current, refreshKey])

  const dirty = content !== saved
  const readOnly = busy || PROTECTED.has(current)

  const save = useCallback(async () => {
    if (!dirty || readOnly) return
    await api.saveFile(projectId, current, content)
    setSaved(content)
    setMsg({ ok: true, text: 'Tersimpan. Klik "Build & simpan versi" untuk memperbarui preview.' })
  }, [dirty, readOnly, projectId, current, content])

  async function build() {
    setWorking(true)
    setMsg(null)
    try {
      if (dirty) await save()
      const r = await api.build(projectId)
      setMsg(r.ok ? { ok: true, text: r.versionSha ? `Build lulus, versi ${r.versionSha.slice(0, 7)} disimpan.` : 'Build lulus.' } : { ok: false, text: r.output })
      if (r.ok) onBuilt()
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setWorking(false)
    }
  }

  const tree = useMemo(() => {
    const groups = new Map<string, string[]>()
    for (const f of files) {
      const dir = f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : ''
      groups.set(dir, [...(groups.get(dir) ?? []), f])
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [files])

  return (
    <div className="flex h-full">
      <nav className="w-60 shrink-0 overflow-y-auto border-r border-line bg-panel py-2 text-[13px]" aria-label="File proyek">
        {tree.map(([dir, list]) => (
          <div key={dir} className="mb-1">
            {dir && <p className="px-3 pt-2 pb-0.5 text-[11px] font-semibold text-mute">{dir}/</p>}
            {list.map((f) => (
              <button
                key={f}
                onClick={() => setCurrent(f)}
                className={`w-full flex items-center gap-1.5 px-3 py-1 text-left font-mono truncate ${f === current ? 'bg-kunyit-soft text-ink font-medium' : 'text-ink-soft hover:bg-paper'}`}
              >
                <FileCode2 className="size-3.5 shrink-0 text-mute" />
                <span className="truncate">{f.slice(dir ? dir.length + 1 : 0)}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-center gap-2 border-b border-line bg-panel px-3 h-11">
          <span className="font-mono text-xs text-ink-soft truncate flex-1">
            {current}{dirty && ' •'}{readOnly && <span className="ml-2 text-mute">{busy ? '(terkunci selama agent bekerja)' : '(dilindungi)'}</span>}
          </span>
          <button onClick={save} disabled={!dirty || readOnly} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 h-8 text-xs font-semibold disabled:opacity-40 hover:border-ink-soft">
            <Save className="size-3.5" /> Simpan
          </button>
          <button onClick={build} disabled={working || busy} className="inline-flex items-center gap-1.5 rounded-lg bg-ink text-white px-2.5 h-8 text-xs font-semibold disabled:opacity-40">
            {working ? <Loader2 className="size-3.5 animate-spin" /> : <Hammer className="size-3.5" />} Build & simpan versi
          </button>
        </div>
        {msg && (
          <pre className={`max-h-40 overflow-auto px-3 py-2 text-xs whitespace-pre-wrap font-mono border-b border-line ${msg.ok ? 'bg-giok-soft text-giok' : 'bg-bata-soft text-bata'}`}>{msg.text}</pre>
        )}
        <div className="flex-1 min-h-0" onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); save() } }}>
          <Editor
            path={current}
            language={lang(current)}
            value={content}
            onChange={(v) => setContent(v ?? '')}
            options={{ readOnly, minimap: { enabled: false }, fontSize: 13, fontFamily: 'JetBrains Mono, monospace', scrollBeyondLastLine: false, tabSize: 2, wordWrap: 'on' }}
          />
        </div>
      </div>
    </div>
  )
}
