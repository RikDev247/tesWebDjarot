import 'dotenv/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
// apps/server/src  ->  root repo
export const REPO_ROOT = path.resolve(here, '../../..')

function resolveFromRoot(p: string) {
  return path.isAbsolute(p) ? p : path.resolve(REPO_ROOT, p)
}

export const config = {
  port: Number(process.env.PORT ?? 8787),
  host: process.env.HOST ?? '0.0.0.0',
  workspacesDir: resolveFromRoot(process.env.WORKSPACES_DIR ?? './workspaces'),
  templateDir: path.resolve(REPO_ROOT, 'template'),
  webDist: path.resolve(REPO_ROOT, 'apps/web/dist'),

  anthropicKey: process.env.ANTHROPIC_API_KEY ?? '',
  claudeModel: process.env.CLAUDE_MODEL ?? 'claude-opus-5-5',
  claudeFastModel: process.env.CLAUDE_FAST_MODEL ?? 'claude-haiku-5-5',

  ollamaUrl: (process.env.OLLAMA_URL ?? '').replace(/\/$/, ''),
  ollamaModel: process.env.OLLAMA_MODEL ?? 'gpt-oss:120b',

  githubToken: process.env.GITHUB_TOKEN ?? '',
  githubOwner: process.env.GITHUB_OWNER ?? '',

  agentMaxSteps: Number(process.env.AGENT_MAX_STEPS ?? 40),
}
