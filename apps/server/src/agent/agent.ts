import Anthropic from '@anthropic-ai/sdk'
import { config } from '../config.js'
import * as ws from '../workspace.js'
import { SYSTEM_PROMPT, contextBlock } from './prompt.js'
import { TOOLS, executeTool, type AgentEvent, type AgentState } from './tools.js'

export interface AgentResult {
  summary: string
  buildOk: boolean
  changed: string[]
  tokensIn: number
  tokensOut: number
}

type Msg = Anthropic.MessageParam

/**
 * Loop agent: Claude memanggil tool (plan → baca → tulis → build → perbaiki → cek runtime → finish).
 * Pagar pengaman di sisi server memastikan agent tidak bisa "selesai" dengan build merah.
 */
export async function runAgent(opts: {
  slug: string
  prompt: string
  history: { role: string; content: string }[]
  emit: (e: AgentEvent) => void
  signal?: AbortSignal
}): Promise<AgentResult> {
  if (!config.anthropicKey) throw new Error('ANTHROPIC_API_KEY belum diisi di .env')
  const client = new Anthropic({ apiKey: config.anthropicKey })
  const { slug, emit } = opts

  const st: AgentState = { slug, changed: new Set(), dirtySinceBuild: false, lastBuildOk: null, buildAttempts: 0, finished: null, emit }

  const files = await ws.listFiles(slug)
  const appTsx = await ws.readFile(slug, 'src/App.tsx').catch(() => '')
  const messages: Msg[] = [
    {
      role: 'user',
      content: [
        { type: 'text', text: contextBlock(files, appTsx, opts.history) },
        { type: 'text', text: `<permintaan>\n${opts.prompt}\n</permintaan>` },
      ],
    },
  ]

  const tools = TOOLS.map((t, i) => (i === TOOLS.length - 1 ? { ...t, cache_control: { type: 'ephemeral' as const } } : t))
  let tokensIn = 0
  let tokensOut = 0
  let nudges = 0
  let lastText = ''

  for (let step = 0; step < config.agentMaxSteps; step++) {
    if (opts.signal?.aborted) throw new Error('Dibatalkan oleh pengguna')
    markCache(messages)
    compact(messages)
    emit({ type: 'status', text: step === 0 ? 'Memahami permintaan…' : 'Berpikir…' })

    const res = await client.messages.create(
      {
        model: config.claudeModel,
        max_tokens: 32_000,
        system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        tools,
        messages,
      },
      { signal: opts.signal },
    )
    tokensIn += (res.usage.input_tokens ?? 0) + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0)
    tokensOut += res.usage.output_tokens ?? 0

    messages.push({ role: 'assistant', content: res.content })
    const toolUses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use')
    for (const b of res.content) {
      if (b.type === 'text' && b.text.trim()) {
        lastText = b.text.trim()
        emit({ type: 'text', text: lastText })
      }
    }

    if (toolUses.length === 0) {
      // Model berhenti tanpa memanggil finish. Pastikan build hijau sebelum berhenti.
      if ((st.dirtySinceBuild || st.lastBuildOk === false) && nudges < 3) {
        nudges++
        messages.push({ role: 'user', content: 'Masih ada perubahan yang belum terverifikasi. Jalankan run_build, perbaiki bila gagal, lalu panggil finish.' })
        continue
      }
      st.finished = lastText || 'Selesai.'
      break
    }

    const results: Anthropic.ToolResultBlockParam[] = []
    for (const tu of toolUses) {
      if (res.stop_reason === 'max_tokens' && tu === toolUses[toolUses.length - 1]) {
        results.push({ type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'Output Anda terpotong (batas token). Pecah menjadi beberapa file yang lebih kecil dan tulis satu per satu.' })
        continue
      }
      const out = await executeTool(tu.name, tu.input, st)
      results.push({ type: 'tool_result', tool_use_id: tu.id, content: out.content, is_error: out.isError })
      if (opts.signal?.aborted) break
    }
    messages.push({ role: 'user', content: results })
    if (st.finished) break
  }

  // Pagar terakhir: jangan pernah meninggalkan proyek dalam kondisi belum di-build.
  if (st.dirtySinceBuild || st.lastBuildOk === null) {
    const b = await ws.buildProject(slug)
    st.lastBuildOk = b.ok
    emit({ type: 'build', ok: b.ok, output: b.output, durationMs: b.durationMs })
  }

  const summary = st.finished ?? (lastText || `Batas ${config.agentMaxSteps} langkah tercapai. Kirim "lanjutkan" untuk meneruskan.`)
  return { summary, buildOk: st.lastBuildOk === true, changed: [...st.changed], tokensIn, tokensOut }
}

/** Satu breakpoint cache di blok terakhir pesan terakhir (selain system & tools) → prompt caching bertahap. */
function markCache(messages: Msg[]) {
  for (const m of messages) {
    if (Array.isArray(m.content)) for (const b of m.content as any[]) delete b.cache_control
  }
  const last = messages[messages.length - 1]
  if (typeof last.content === 'string') last.content = [{ type: 'text', text: last.content }]
  const blocks = last.content as any[]
  blocks[blocks.length - 1].cache_control = { type: 'ephemeral' }
}

/**
 * Padatkan hasil tool lama (isi file yang sudah dibaca) agar konteks tidak membengkak.
 * Dilakukan per blok 10 pesan sekaligus supaya prefix cache tidak sering rusak.
 */
function compact(messages: Msg[]) {
  const keepRecent = 10
  if (messages.length < keepRecent + 10 || messages.length % 10 !== 0) return
  for (let i = 1; i < messages.length - keepRecent; i++) {
    const m = messages[i]
    if (m.role !== 'user' || !Array.isArray(m.content)) continue
    for (const b of m.content as any[]) {
      if (b.type === 'tool_result' && typeof b.content === 'string' && b.content.length > 1500) {
        b.content = b.content.slice(0, 300) + '\n…[dipadatkan — baca ulang file bila perlu]'
      }
    }
  }
}
