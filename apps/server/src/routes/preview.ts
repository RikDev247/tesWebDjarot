import type { FastifyInstance } from 'fastify'
import fastifyStatic from '@fastify/static'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { config } from '../config.js'
import { SLUG_RE, distDir } from '../workspace.js'

/** Sajikan hasil build tiap proyek di /preview/<slug>/... */
export async function previewRoutes(app: FastifyInstance) {
  await app.register(fastifyStatic, { root: config.workspacesDir, serve: false, decorateReply: true })

  app.get<{ Params: { slug: string; '*': string } }>('/preview/:slug/*', async (req, reply) => {
    const { slug } = req.params
    if (!SLUG_RE.test(slug)) return reply.code(400).send('slug tidak valid')
    const dist = distDir(slug)
    let rel = (req.params['*'] || 'index.html').replace(/\\/g, '/')
    const abs = path.resolve(dist, rel)
    if (!abs.startsWith(dist + path.sep)) return reply.code(400).send('path tidak valid')
    if (!existsSync(abs)) rel = 'index.html'
    if (!existsSync(path.join(dist, rel))) {
      return reply
        .type('text/html')
        .send('<body style="font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0;color:#7A7F9E">Belum ada hasil build. Kirim permintaan pertama di panel chat.</body>')
    }
    reply.header('cache-control', 'no-store')
    return reply.sendFile(rel, dist)
  })
  app.get<{ Params: { slug: string } }>('/preview/:slug', async (req, reply) => reply.redirect(`/preview/${req.params.slug}/`))
}
