import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { api, streamChat, type AgentEvent, type Health, type Message, type Project, type Version } from '../lib/api'
import { HealthDots, Logo } from '../components/Logo'
import { ChatPanel } from '../components/ChatPanel'
import { PreviewPanel } from '../components/PreviewPanel'
import { CodePanel } from '../components/CodePanel'
import { VersionsPanel } from '../components/VersionsPanel'
import { GithubButton } from '../components/GithubButton'

type Tab = 'preview' | 'code' | 'versions'

export default function WorkspacePage() {
  const { id = '' } = useParams()
  const loc = useLocation()
  const nav = useNavigate()
  const [project, setProject] = useState<Project | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [versions, setVersions] = useState<Version[]>([])
  const [health, setHealth] = useState<Health | null>(null)
  const [tab, setTab] = useState<Tab>('preview')
  const [mobilePane, setMobilePane] = useState<'chat' | 'app'>('chat')
  const [busy, setBusy] = useState(false)
  const [liveEvents, setLiveEvents] = useState<AgentEvent[] | null>(null)
  const [liveStatus, setLiveStatus] = useState<string | null>(null)
  const [livePrompt, setLivePrompt] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [loadError, setLoadError] = useState<string | null>(null)
  const startedInitial = useRef(false)

  const load = useCallback(async () => {
    const d = await api.project(id)
    setProject(d.project)
    setMessages(d.messages)
    setVersions(d.versions)
    return d
  }, [id])

  const send = useCallback(async (prompt: string) => {
    setBusy(true)
    setLivePrompt(prompt)
    setLiveEvents([])
    setLiveStatus('Memahami permintaan…')
    try {
      await streamChat(id, prompt, (e) => {
        if (e.type === 'status') setLiveStatus(e.text)
        else setLiveEvents((list) => [...(list ?? []), e])
        if (e.type === 'build' && e.ok) setReloadKey((k) => k + 1)
      })
    } catch (e) {
      setLiveEvents((list) => [...(list ?? []), { type: 'error', message: (e as Error).message }])
    } finally {
      await load().catch(() => {})
      setBusy(false)
      setLiveEvents(null)
      setLivePrompt(null)
      setLiveStatus(null)
      setReloadKey((k) => k + 1)
    }
  }, [id, load])

  useEffect(() => {
    api.health().then(setHealth).catch(() => {})
    load()
      .then((d) => {
        const initial = (loc.state as { initialPrompt?: string } | null)?.initialPrompt
        if (initial && d.messages.length === 0 && !d.running && !startedInitial.current) {
          startedInitial.current = true
          nav(loc.pathname, { replace: true, state: null })
          send(initial)
        } else if (d.running) {
          setBusy(true)
          // agent berjalan dari tab lain: pantau sampai selesai
          const t = setInterval(async () => {
            const n = await api.project(id).catch(() => null)
            if (n && !n.running) { clearInterval(t); setBusy(false); load(); setReloadKey((k) => k + 1) }
          }, 3000)
        }
      })
      .catch((e) => setLoadError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  if (loadError) {
    return <div className="h-full grid place-items-center text-ink-soft">{loadError}</div>
  }
  if (!project) {
    return <div className="h-full grid place-items-center text-mute">Memuat proyek…</div>
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'preview', label: 'Preview' },
    { id: 'code', label: 'Kode' },
    { id: 'versions', label: `Versi (${versions.length})` },
  ]

  return (
    <div className="h-full flex flex-col">
      <header className="flex items-center gap-4 border-b border-line bg-panel px-4 h-14 shrink-0">
        <Logo small />
        <span className="text-line">/</span>
        <h1 className="font-bold truncate min-w-0">{project.name}</h1>
        <div className="flex-1" />
        <div className="hidden lg:block"><HealthDots health={health} /></div>
        <GithubButton project={project} enabled={Boolean(health?.github)} busy={busy} onChange={(p) => setProject({ ...project, ...p })} />
      </header>

      <div className="md:hidden flex border-b border-line bg-panel">
        {(['chat', 'app'] as const).map((p) => (
          <button key={p} onClick={() => setMobilePane(p)} className={`flex-1 h-10 text-sm font-semibold ${mobilePane === p ? 'border-b-2 border-ink' : 'text-mute'}`}>
            {p === 'chat' ? 'Chat' : 'Aplikasi'}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 flex">
        <aside className={`${mobilePane === 'chat' ? 'flex' : 'hidden'} md:flex w-full md:w-[420px] shrink-0 flex-col border-r border-line bg-paper`}>
          <ChatPanel
            messages={messages}
            liveEvents={liveEvents}
            liveStatus={liveStatus}
            livePrompt={livePrompt}
            busy={busy}
            onSend={send}
            onStop={() => api.stop(id)}
          />
        </aside>

        <section className={`${mobilePane === 'app' ? 'flex' : 'hidden'} md:flex flex-1 min-w-0 flex-col`}>
          <div className="flex items-center gap-1 border-b border-line bg-panel px-3 h-11 shrink-0" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`px-3 h-8 rounded-lg text-sm font-semibold ${tab === t.id ? 'bg-paper text-ink' : 'text-mute hover:text-ink'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex-1 min-h-0">
            {tab === 'preview' && <PreviewPanel slug={project.slug} reloadKey={reloadKey} buildStatus={project.buildStatus} />}
            {tab === 'code' && <CodePanel projectId={id} refreshKey={reloadKey} busy={busy} onBuilt={() => { load(); setReloadKey((k) => k + 1) }} />}
            {tab === 'versions' && <VersionsPanel projectId={id} versions={versions} busy={busy} onRestored={() => { load(); setReloadKey((k) => k + 1) }} />}
          </div>
        </section>
      </div>
    </div>
  )
}
