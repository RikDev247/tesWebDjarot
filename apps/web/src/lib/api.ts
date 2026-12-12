export interface Project {
  id: string
  name: string
  slug: string
  description: string | null
  githubRepo: string | null
  autoPush: boolean
  buildStatus: 'ok' | 'error' | 'none'
  createdAt: string
  updatedAt: string
}

export type AgentEvent =
  | { type: 'status'; text: string }
  | { type: 'text'; text: string }
  | { type: 'plan'; summary: string; steps: string[] }
  | { type: 'file'; action: 'write' | 'edit' | 'delete'; path: string }
  | { type: 'tool'; name: string; detail: string; ok: boolean }
  | { type: 'build'; ok: boolean; output: string; durationMs: number }
  | { type: 'runtime'; ok: boolean; available: boolean; errors: string[] }
  | { type: 'done'; summary: string; versionSha: string | null; buildOk: boolean; tokensIn: number; tokensOut: number }
  | { type: 'error'; message: string }

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  events: AgentEvent[] | null
  tokensIn: number
  tokensOut: number
  createdAt: string
}

export interface Version {
  id: string
  commitSha: string
  summary: string
  createdAt: string
}

export interface Health {
  ok: boolean
  model: string
  anthropic: boolean
  github: string | null
  djarot: { ok: boolean; models?: string[]; reason?: string }
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { 'content-type': 'application/json', ...init?.headers } : init?.headers,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`)
  return data as T
}

export const api = {
  health: () => req<Health>('/api/health'),
  projects: () => req<Project[]>('/api/projects'),
  createProject: (prompt: string) => req<Project>('/api/projects', { method: 'POST', body: JSON.stringify({ prompt }) }),
  project: (id: string) => req<{ project: Project; messages: Message[]; versions: Version[]; running: boolean }>(`/api/projects/${id}`),
  updateProject: (id: string, data: Partial<Pick<Project, 'name' | 'autoPush'>>) =>
    req<Project>(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteProject: (id: string) => req<{ ok: true }>(`/api/projects/${id}`, { method: 'DELETE' }),
  files: (id: string) => req<string[]>(`/api/projects/${id}/files`),
  file: (id: string, path: string) => req<{ path: string; content: string }>(`/api/projects/${id}/file?path=${encodeURIComponent(path)}`),
  saveFile: (id: string, path: string, content: string) =>
    req<{ ok: true }>(`/api/projects/${id}/file`, { method: 'PUT', body: JSON.stringify({ path, content }) }),
  build: (id: string) => req<{ ok: boolean; output: string; versionSha: string | null }>(`/api/projects/${id}/build`, { method: 'POST', body: '{}' }),
  stop: (id: string) => req<{ ok: true }>(`/api/projects/${id}/stop`, { method: 'POST', body: '{}' }),
  restore: (id: string, versionId: string) =>
    req<{ ok: true; buildOk: boolean }>(`/api/projects/${id}/restore`, { method: 'POST', body: JSON.stringify({ versionId }) }),
  pushGithub: (id: string, repoName?: string) =>
    req<{ ok: true; repo: string; url: string }>(`/api/projects/${id}/github`, { method: 'POST', body: JSON.stringify(repoName ? { repoName } : {}) }),
}

/** Kirim prompt dan baca aliran Server-Sent Events dari agent. */
export async function streamChat(id: string, prompt: string, onEvent: (e: AgentEvent) => void) {
  const res = await fetch(`/api/projects/${id}/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt }),
  })
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}))
    throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let idx
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, idx)
      buf = buf.slice(idx + 2)
      for (const line of chunk.split('\n')) {
        if (line.startsWith('data: ')) {
          try { onEvent(JSON.parse(line.slice(6)) as AgentEvent) } catch { /* abaikan baris rusak */ }
        }
      }
    }
  }
}

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'baru saja'
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}
