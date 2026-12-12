import Anthropic from '@anthropic-ai/sdk'
import { config } from '../config.js'

/**
 * Tugas ringan (nama proyek, pesan commit, ringkasan) diserahkan ke DJAROT (Ollama di DGX Spark)
 * agar hemat token Claude. Bila DJAROT tidak terjangkau, jatuh ke model Claude cepat, lalu ke heuristik.
 */
export async function askLight(prompt: string, opts: { maxTokens?: number } = {}): Promise<{ text: string; via: 'djarot' | 'claude' | 'none' }> {
  if (config.ollamaUrl) {
    try {
      const ctrl = new AbortController()
      const t = setTimeout(() => ctrl.abort(), 45_000)
      const res = await fetch(`${config.ollamaUrl}/api/generate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: config.ollamaModel, prompt, stream: false, options: { temperature: 0.2 } }),
        signal: ctrl.signal,
      })
      clearTimeout(t)
      if (res.ok) {
        const data = (await res.json()) as { response?: string }
        const text = stripThinking(data.response ?? '').trim()
        if (text) return { text, via: 'djarot' }
      }
    } catch {
      /* jatuh ke Claude */
    }
  }
  if (config.anthropicKey) {
    try {
      const client = new Anthropic({ apiKey: config.anthropicKey })
      const r = await client.messages.create({
        model: config.claudeFastModel,
        max_tokens: opts.maxTokens ?? 300,
        messages: [{ role: 'user', content: prompt }],
      })
      const text = r.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim()
      if (text) return { text, via: 'claude' }
    } catch {
      /* heuristik */
    }
  }
  return { text: '', via: 'none' }
}

function stripThinking(s: string) {
  return s.replace(/<think>[\s\S]*?<\/think>/g, '')
}

export async function djarotHealth() {
  if (!config.ollamaUrl) return { ok: false, reason: 'OLLAMA_URL kosong' }
  try {
    const res = await fetch(`${config.ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` }
    const data = (await res.json()) as { models?: { name: string }[] }
    return { ok: true, models: (data.models ?? []).map((m) => m.name) }
  } catch (e) {
    return { ok: false, reason: String(e) }
  }
}

/** Nama proyek singkat dari prompt pertama. */
export async function suggestProjectName(prompt: string) {
  const { text } = await askLight(
    `Beri nama singkat (2-4 kata, bahasa sesuai prompt, tanpa tanda kutip, tanpa penjelasan) untuk aplikasi web berikut:\n\n${prompt.slice(0, 1500)}\n\nNama:`,
  )
  const name = text.split('\n')[0].replace(/^["'`*\s]+|["'`*.\s]+$/g, '').slice(0, 60)
  return name || prompt.split(/\s+/).slice(0, 4).join(' ').slice(0, 60) || 'Proyek baru'
}

/** Pesan commit dari ringkasan agent. */
export async function commitMessage(summary: string) {
  const { text } = await askLight(
    `Tulis satu baris pesan git commit (maks 72 karakter, kalimat perintah, bahasa Indonesia) untuk perubahan ini:\n\n${summary.slice(0, 2000)}\n\nPesan commit:`,
  )
  const line = text.split('\n')[0].replace(/^["'`\s]+|["'`\s]+$/g, '').slice(0, 72)
  return line || summary.split('\n')[0].slice(0, 72) || 'Perbarui aplikasi'
}
