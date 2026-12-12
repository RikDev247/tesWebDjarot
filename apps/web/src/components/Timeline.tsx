import { useState } from 'react'
import Markdown from 'react-markdown'
import { AlertTriangle, Check, ChevronRight, FilePen, FilePlus2, FileX2, Package, X } from 'lucide-react'
import type { AgentEvent } from '../lib/api'

/**
 * Jejak kerja agent sebagai satu benang vertikal: setiap langkah adalah simpul.
 * Kunyit = sedang bekerja, giok = build lulus, bata = gagal.
 */
export function Timeline({ events, live = false, status }: { events: AgentEvent[]; live?: boolean; status?: string | null }) {
  const groups = groupFiles(events)
  return (
    <ol className="relative ml-2 border-l-2 border-line pl-5 space-y-3">
      {groups.map((g, i) => (
        <li key={i} className="relative">
          <Knot kind={knotKind(g)} />
          <Step item={g} />
        </li>
      ))}
      {live && (
        <li className="relative">
          <span className="knot-live absolute -left-[27px] top-1 size-3 rounded-full bg-kunyit ring-4 ring-paper" />
          <span className="text-sm text-ink-soft">{status ?? 'Bekerja…'}</span>
        </li>
      )}
    </ol>
  )
}

type FileGroup = { type: 'files'; items: { action: 'write' | 'edit' | 'delete'; path: string }[] }
type Item = AgentEvent | FileGroup

function groupFiles(events: AgentEvent[]): Item[] {
  const out: Item[] = []
  for (const e of events) {
    if (e.type === 'status') continue
    if (e.type === 'file') {
      const last = out[out.length - 1]
      if (last && last.type === 'files') last.items.push({ action: e.action, path: e.path })
      else out.push({ type: 'files', items: [{ action: e.action, path: e.path }] })
    } else out.push(e)
  }
  return out
}

function knotKind(item: Item): 'neutral' | 'ok' | 'bad' | 'accent' {
  switch (item.type) {
    case 'build': return item.ok ? 'ok' : 'bad'
    case 'runtime': return item.ok ? 'ok' : 'bad'
    case 'tool': return item.ok ? 'neutral' : 'bad'
    case 'error': return 'bad'
    case 'plan': return 'accent'
    case 'done': return item.buildOk ? 'ok' : 'bad'
    default: return 'neutral'
  }
}

function Knot({ kind }: { kind: 'neutral' | 'ok' | 'bad' | 'accent' }) {
  const color = { neutral: 'bg-line', ok: 'bg-giok', bad: 'bg-bata', accent: 'bg-kunyit' }[kind]
  return <span className={`absolute -left-[27px] top-1 size-3 rounded-full ring-4 ring-paper ${color}`} aria-hidden />
}

function Step({ item }: { item: Item }) {
  switch (item.type) {
    case 'text':
      return <div className="prose-chat text-sm text-ink-soft"><Markdown>{item.text}</Markdown></div>
    case 'plan':
      return (
        <div className="rounded-xl bg-kunyit-soft/60 border border-kunyit/30 p-3">
          <p className="text-sm font-semibold">Rencana: {item.summary}</p>
          <ol className="mt-1.5 space-y-0.5 text-sm text-ink-soft list-decimal pl-5">
            {item.steps.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
        </div>
      )
    case 'files':
      return <FileList items={item.items} />
    case 'build':
      return <BuildStamp ok={item.ok} output={item.output} ms={item.durationMs} />
    case 'runtime':
      if (!item.available) return <p className="text-xs text-mute">Pemeriksaan browser dilewati (Chromium belum terpasang di server).</p>
      return item.ok ? (
        <p className="text-sm text-giok font-medium">Halaman tampil tanpa error di browser</p>
      ) : (
        <div className="text-sm">
          <p className="text-bata font-medium">Ada error saat halaman dibuka</p>
          <ul className="mt-1 text-xs font-mono text-ink-soft space-y-0.5">{item.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )
    case 'tool':
      return (
        <p className={`text-sm flex items-center gap-1.5 ${item.ok ? 'text-ink-soft' : 'text-bata'}`}>
          <Package className="size-3.5" />
          {item.name === 'github_push' ? (item.ok ? `Di-push ke GitHub ${item.detail}` : `Push GitHub gagal: ${item.detail}`) : `${item.name}: ${item.detail}`}
        </p>
      )
    case 'error':
      return <p className="text-sm text-bata flex gap-1.5"><AlertTriangle className="size-4 shrink-0 mt-0.5" />{item.message}</p>
    case 'done':
      return (
        <div>
          <div className="prose-chat text-[15px] text-ink"><Markdown>{item.summary}</Markdown></div>
          <p className="mt-2 text-xs text-mute">
            {item.versionSha ? `Disimpan sebagai versi ${item.versionSha.slice(0, 7)}` : 'Tidak ada perubahan file'}
            {item.tokensIn + item.tokensOut > 0 && ` · ${fmtK(item.tokensIn)} token masuk, ${fmtK(item.tokensOut)} keluar`}
          </p>
        </div>
      )
    default:
      return null
  }
}

function FileList({ items }: { items: FileGroup['items'] }) {
  const [open, setOpen] = useState(items.length <= 4)
  const unique = Array.from(new Map(items.map((i) => [i.path, i])).values())
  return (
    <div className="text-sm">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1 text-ink-soft hover:text-ink">
        <ChevronRight className={`size-3.5 transition-transform ${open ? 'rotate-90' : ''}`} />
        Mengubah {unique.length} file
      </button>
      {open && (
        <ul className="mt-1 space-y-0.5">
          {unique.map((f) => {
            const Icon = f.action === 'write' ? FilePlus2 : f.action === 'edit' ? FilePen : FileX2
            return (
              <li key={f.path} className="flex items-center gap-1.5 font-mono text-xs text-ink-soft">
                <Icon className="size-3.5 text-mute" /> {f.path}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function BuildStamp({ ok, output, ms }: { ok: boolean; output: string; ms: number }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button
        onClick={() => !ok && setOpen(!open)}
        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold ${ok ? 'bg-giok-soft text-giok cursor-default' : 'bg-bata-soft text-bata'}`}
      >
        {ok ? <Check className="size-3.5" /> : <X className="size-3.5" />}
        {ok ? 'Build lulus' : 'Build gagal, klik untuk lihat error'} · {(ms / 1000).toFixed(1).replace('.', ',')} dtk
      </button>
      {open && <pre className="mt-1.5 max-h-48 overflow-auto rounded-lg bg-ink text-[11px] leading-relaxed text-white/85 p-3 font-mono whitespace-pre-wrap">{output}</pre>}
    </div>
  )
}

function fmtK(n: number) {
  return (n / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' rb'
}
