import Fastify from 'fastify'
import cors from '@fastify/cors'
import fastifyStatic from '@fastify/static'
import { existsSync } from 'node:fs'
import { config } from './config.js'
import { db } from './db.js'
import { projectRoutes } from './routes/projects.js'
import { previewRoutes } from './routes/preview.js'
import { djarotHealth } from './llm/local.js'
import { githubEnabled } from './git.js'

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' }, bodyLimit: 5 * 1024 * 1024 })

await app.register(cors, { origin: true })

app.setErrorHandler((err: any, _req, reply) => {
  const status = err.statusCode ?? (err.name === 'ZodError' ? 400 : 500)
  if (status >= 500) app.log.error(err)
  reply.code(status).send({ error: err.name === 'ZodError' ? 'Input tidak valid' : err.message })
})

app.get('/api/health', async () => ({
  ok: true,
  model: config.claudeModel,
  anthropic: Boolean(config.anthropicKey),
  github: githubEnabled() ? config.githubOwner : null,
  djarot: await djarotHealth(),
}))

await app.register(projectRoutes)

// ── Preview hasil build tiap proyek ──────────────────────────────────
await app.register(previewRoutes)

// ── UI builder (hasil build apps/web) ────────────────────────────────
if (existsSync(config.webDist)) {
  await app.register(fastifyStatic, { root: config.webDist, prefix: '/', decorateReply: true })
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/') || req.url.startsWith('/preview/')) return reply.code(404).send({ error: 'Tidak ditemukan' })
    return reply.type('text/html').sendFile('index.html', config.webDist)
  })
}

const close = async () => {
  await app.close()
  await db.$disconnect()
  process.exit(0)
}
process.on('SIGINT', close)
process.on('SIGTERM', close)

await app.listen({ port: config.port, host: config.host })
app.log.info(`RikBuild siap di http://localhost:${config.port}  (model: ${config.claudeModel})`)
