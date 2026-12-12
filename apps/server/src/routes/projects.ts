import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { db } from '../db.js'
import * as ws from '../workspace.js'
import * as git from '../git.js'
import { runAgent } from '../agent/agent.js'
import type { AgentEvent } from '../agent/tools.js'
import { suggestProjectName, commitMessage } from '../llm/local.js'

/** Satu agent per proyek pada satu waktu. */
const running = new Map<string, AbortController>()

function slugify(name: string) {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'proyek'
  return `${base}-${Math.random().toString(36).slice(2, 6)}`
}

async function getProject(id: string) {
  const p = await db.project.findUnique({ where: { id } })
  if (!p) throw Object.assign(new Error('Proyek tidak ditemukan'), { statusCode: 404 })
  return p
}

async function saveVersion(projectId: string, slug: string, summary: string) {
  const msg = await commitMessage(summary)
  const sha = await git.commitAll(slug, msg)
  if (!sha) return null
  await db.version.create({ data: { projectId, commitSha: sha, summary: msg } })
  return sha
}

export async function projectRoutes(app: FastifyInstance) {
  app.get('/api/projects', async () => {
    return db.project.findMany({ orderBy: { updatedAt: 'desc' } })
  })

  app.post('/api/projects', async (req) => {
    const body = z.object({ prompt: z.string().max(20_000).optional(), name: z.string().max(80).optional() }).parse(req.body ?? {})
    const name = body.name?.trim() || (body.prompt ? await suggestProjectName(body.prompt) : 'Proyek baru')
    const slug = slugify(name)
    await ws.createWorkspace(slug)
    const sha = await git.initRepo(slug)
    const project = await db.project.create({ data: { name, slug, description: body.prompt?.slice(0, 500) } })
    await db.version.create({ data: { projectId: project.id, commitSha: sha, summary: 'Proyek dibuat dari template' } })
    return project
  })

  app.get<{ Params: { id: string } }>('/api/projects/:id', async (req) => {
    const project = await getProject(req.params.id)
    const [messages, versions] = await Promise.all([
      db.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } }),
      db.version.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } }),
    ])
    return { project, messages, versions, running: running.has(project.id) }
  })

  app.patch<{ Params: { id: string } }>('/api/projects/:id', async (req) => {
    const body = z.object({ name: z.string().min(1).max(80).optional(), autoPush: z.boolean().optional() }).parse(req.body ?? {})
    return db.project.update({ where: { id: req.params.id }, data: body })
  })

  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (req) => {
    const p = await getProject(req.params.id)
    running.get(p.id)?.abort()
    await db.project.delete({ where: { id: p.id } })
    await ws.removeWorkspace(p.slug)
    return { ok: true }
  })

  app.get<{ Params: { id: string } }>('/api/projects/:id/files', async (req) => {
    const p = await getProject(req.params.id)
    return ws.listFiles(p.slug)
  })

  app.get<{ Params: { id: string }; Querystring: { path: string } }>('/api/projects/:id/file', async (req) => {
    const p = await getProject(req.params.id)
    return { path: req.query.path, content: await ws.readFile(p.slug, req.query.path) }
  })

  /** Edit manual dari editor kode di UI. */
  app.put<{ Params: { id: string } }>('/api/projects/:id/file', async (req) => {
    const p = await getProject(req.params.id)
    const body = z.object({ path: z.string().min(1), content: z.string() }).parse(req.body)
    if (ws.isProtected(body.path)) throw Object.assign(new Error('File dilindungi'), { statusCode: 400 })
    await ws.writeFile(p.slug, body.path, body.content)
    return { ok: true }
  })

  /** Build ulang (mis. setelah edit manual) dan simpan sebagai versi bila sukses. */
  app.post<{ Params: { id: string } }>('/api/projects/:id/build', async (req) => {
    const p = await getProject(req.params.id)
    if (running.has(p.id)) throw Object.assign(new Error('Agent sedang berjalan'), { statusCode: 409 })
    const b = await ws.buildProject(p.slug)
    await db.project.update({ where: { id: p.id }, data: { buildStatus: b.ok ? 'ok' : 'error' } })
    let sha: string | null = null
    if (b.ok) sha = await saveVersion(p.id, p.slug, 'Edit manual oleh pengguna')
    return { ...b, versionSha: sha }
  })

  app.post<{ Params: { id: string } }>('/api/projects/:id/stop', async (req) => {
    running.get(req.params.id)?.abort()
    return { ok: true }
  })

  app.post<{ Params: { id: string } }>('/api/projects/:id/restore', async (req) => {
    const p = await getProject(req.params.id)
    if (running.has(p.id)) throw Object.assign(new Error('Agent sedang berjalan'), { statusCode: 409 })
    const { versionId } = z.object({ versionId: z.string() }).parse(req.body)
    const v = await db.version.findFirst({ where: { id: versionId, projectId: p.id } })
    if (!v) throw Object.assign(new Error('Versi tidak ditemukan'), { statusCode: 404 })
    const sha = await git.restoreTo(p.slug, v.commitSha)
    const b = await ws.buildProject(p.slug)
    if (sha) await db.version.create({ data: { projectId: p.id, commitSha: sha, summary: `Kembali ke: ${v.summary}` } })
    await db.project.update({ where: { id: p.id }, data: { buildStatus: b.ok ? 'ok' : 'error' } })
    return { ok: true, buildOk: b.ok }
  })

  app.post<{ Params: { id: string } }>('/api/projects/:id/github', async (req) => {
    const p = await getProject(req.params.id)
    const body = z.object({ repoName: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/).optional(), private: z.boolean().optional() }).parse(req.body ?? {})
    const repoName = body.repoName ?? p.githubRepo?.split('/')[1] ?? p.slug
    const full = await git.pushToGithub(p.slug, repoName, { private: body.private ?? true, description: p.description ?? p.name })
    await db.project.update({ where: { id: p.id }, data: { githubRepo: full } })
    return { ok: true, repo: full, url: `https://github.com/${full}` }
  })

  /** Kirim prompt ke agent. Respons berupa Server-Sent Events. */
  app.post<{ Params: { id: string } }>('/api/projects/:id/chat', async (req, reply) => {
    const p = await getProject(req.params.id)
    const { prompt } = z.object({ prompt: z.string().min(1).max(20_000) }).parse(req.body)
    if (running.has(p.id)) return reply.code(409).send({ error: 'Agent masih mengerjakan permintaan sebelumnya' })

    const ctrl = new AbortController()
    running.set(p.id, ctrl)
    reply.hijack()
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    })
    const events: AgentEvent[] = []
    const send = (e: AgentEvent) => {
      if (e.type !== 'status') events.push(e)
      reply.raw.write(`data: ${JSON.stringify(e)}\n\n`)
    }
    const ping = setInterval(() => reply.raw.write(': ping\n\n'), 15_000)

    try {
      const prev = await db.message.findMany({ where: { projectId: p.id }, orderBy: { createdAt: 'desc' }, take: 10 })
      await db.message.create({ data: { projectId: p.id, role: 'user', content: prompt } })
      const history = prev.reverse().map((m: { role: string; content: string }) =>({ role: m.role, content: m.content }))

      const result = await runAgent({ slug: p.slug, prompt, history, emit: send, signal: ctrl.signal })

      const summaryForCommit = result.buildOk ? result.summary : `[build gagal] ${result.summary}`
      const sha = result.changed.length ? await saveVersion(p.id, p.slug, summaryForCommit) : null
      await db.project.update({ where: { id: p.id }, data: { buildStatus: result.buildOk ? 'ok' : 'error' } })

      let githubRepo = p.githubRepo
      if (sha && result.buildOk && p.githubRepo && p.autoPush && git.githubEnabled()) {
        send({ type: 'status', text: `Push ke GitHub ${p.githubRepo}…` })
        try {
          await git.pushToGithub(p.slug, p.githubRepo.split('/')[1])
          send({ type: 'tool', name: 'github_push', detail: p.githubRepo, ok: true })
        } catch (e: any) {
          send({ type: 'tool', name: 'github_push', detail: e?.message ?? String(e), ok: false })
        }
      }

      const done: AgentEvent = { type: 'done', summary: result.summary, versionSha: sha, buildOk: result.buildOk, tokensIn: result.tokensIn, tokensOut: result.tokensOut, githubRepo }
      send(done)
      await db.message.create({
        data: { projectId: p.id, role: 'assistant', content: result.summary, events: events as any, tokensIn: result.tokensIn, tokensOut: result.tokensOut },
      })
    } catch (e: any) {
      const message = e?.message ?? String(e)
      send({ type: 'error', message })
      // simpan pekerjaan yang sudah terjadi agar tidak hilang
      await git.commitAll(p.slug, `Pekerjaan agent terhenti: ${message.slice(0, 50)}`).catch(() => null)
      await db.message.create({ data: { projectId: p.id, role: 'assistant', content: `⚠️ ${message}`, events: events as any } }).catch(() => null)
    } finally {
      clearInterval(ping)
      running.delete(p.id)
      reply.raw.end()
    }
  })
}
