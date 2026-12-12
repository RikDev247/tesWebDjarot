import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Square } from 'lucide-react'
import type { AgentEvent, Message } from '../lib/api'
import { Timeline } from './Timeline'

interface Props {
  messages: Message[]
  liveEvents: AgentEvent[] | null
  liveStatus: string | null
  livePrompt: string | null
  busy: boolean
  onSend: (prompt: string) => void
  onStop: () => void
}

export function ChatPanel({ messages, liveEvents, liveStatus, livePrompt, busy, onSend, onStop }: Props) {
  const [text, setText] = useState('')
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, liveEvents?.length, liveStatus])

  function send() {
    const t = text.trim()
    if (!t || busy) return
    onSend(t)
    setText('')
  }

  const empty = messages.length === 0 && !liveEvents

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
        {empty && (
          <div className="text-sm text-ink-soft space-y-2 pt-6">
            <p className="font-semibold text-ink">Proyek siap.</p>
            <p>Jelaskan aplikasi yang Anda inginkan: siapa penggunanya, halaman apa saja, dan data apa yang ditampilkan. Makin spesifik, makin tepat hasilnya.</p>
          </div>
        )}
        {messages.map((m) =>
          m.role === 'user' ? (
            <UserBubble key={m.id} text={m.content} />
          ) : (
            <div key={m.id}>
              <Timeline events={m.events?.length ? m.events : [{ type: 'done', summary: m.content, versionSha: null, buildOk: true, tokensIn: m.tokensIn, tokensOut: m.tokensOut }]} />
            </div>
          ),
        )}
        {livePrompt && <UserBubble text={livePrompt} />}
        {liveEvents && <Timeline events={liveEvents} live={busy} status={liveStatus} />}
        <div ref={bottom} />
      </div>

      <form
        className="border-t border-line p-3 bg-panel"
        onSubmit={(e) => { e.preventDefault(); send() }}
      >
        <div className="rounded-xl border border-line focus-within:border-ink-soft bg-paper/50">
          <label htmlFor="chat-input" className="sr-only">Pesan untuk agent</label>
          <textarea
            id="chat-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
            rows={3}
            placeholder={busy ? 'Agent sedang bekerja…' : 'Minta perubahan, mis. "tambahkan filter kecamatan di tabel"'}
            className="w-full resize-none bg-transparent px-3.5 pt-3 text-sm leading-relaxed outline-none focus-visible:outline-none placeholder:text-mute"
          />
          <div className="flex items-center justify-between px-2.5 pb-2.5">
            <span className="text-[11px] text-mute">Enter kirim · Shift+Enter baris baru</span>
            {busy ? (
              <button type="button" onClick={onStop} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 h-8 text-sm font-semibold hover:border-bata hover:text-bata">
                <Square className="size-3.5 fill-current" /> Hentikan
              </button>
            ) : (
              <button type="submit" disabled={!text.trim()} className="inline-flex items-center justify-center rounded-lg bg-ink text-white size-8 disabled:opacity-30" aria-label="Kirim">
                <ArrowUp className="size-4" />
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  )
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-ink text-white px-4 py-2.5 text-sm leading-relaxed">{text}</p>
    </div>
  )
}
