import { simpleGit } from 'simple-git'
import { Octokit } from '@octokit/rest'
import { projectDir } from './workspace.js'
import { config } from './config.js'

function git(slug: string) {
  // Hanya teruskan variabel yang aman; simple-git menolak GIT_EDITOR/GIT_SSH dll. dari environment.
  const env: Record<string, string> = { GIT_TERMINAL_PROMPT: '0' }
  for (const k of ['PATH', 'HOME', 'USERPROFILE', 'SYSTEMROOT', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'GIT_SSL_CAINFO', 'SSL_CERT_FILE']) {
    if (process.env[k]) env[k] = process.env[k]!
  }
  return simpleGit(projectDir(slug)).env(env)
}

export async function initRepo(slug: string) {
  const g = git(slug)
  await g.init(['-b', 'main'])
  await g.addConfig('user.name', 'RikBuild Agent')
  await g.addConfig('user.email', 'agent@rikbuild.local')
  await g.add('.')
  const c = await g.commit('Proyek dibuat dari template RikBuild')
  return c.commit
}

/** Commit semua perubahan. Mengembalikan sha, atau null jika tidak ada perubahan. */
export async function commitAll(slug: string, message: string): Promise<string | null> {
  const g = git(slug)
  await g.add('.')
  const status = await g.status()
  if (status.isClean()) return null
  const c = await g.commit(message)
  return c.commit || (await g.revparse(['HEAD'])).trim()
}

export async function headSha(slug: string) {
  return (await git(slug).revparse(['HEAD'])).trim()
}

/** Kembalikan seluruh file ke versi tertentu, lalu commit sebagai versi baru (riwayat tidak dihapus). */
export async function restoreTo(slug: string, sha: string) {
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) throw new Error('SHA tidak valid')
  const g = git(slug)
  await g.raw(['rm', '-r', '-q', '--cached', '.'])
  await g.raw(['checkout', sha, '--', '.'])
  // hapus file yang tidak ada di versi target
  await g.raw(['clean', '-fd', '-e', 'node_modules', '-e', 'dist'])
  return commitAll(slug, `Kembali ke versi ${sha.slice(0, 7)}`)
}

export async function diffStat(slug: string, fromSha: string) {
  return (await git(slug).raw(['diff', '--stat', fromSha, 'HEAD'])).trim()
}

// ── GitHub ────────────────────────────────────────────────────────────

export function githubEnabled() {
  return Boolean(config.githubToken && config.githubOwner)
}

/** Buat repo di GitHub (bila belum ada) lalu push. Token tidak pernah disimpan di .git/config. */
export async function pushToGithub(slug: string, repoName: string, opts: { private?: boolean; description?: string } = {}) {
  if (!githubEnabled()) throw new Error('GITHUB_TOKEN / GITHUB_OWNER belum diisi di .env')
  const octokit = new Octokit({ auth: config.githubToken })
  const owner = config.githubOwner
  let exists = true
  try {
    await octokit.repos.get({ owner, repo: repoName })
  } catch (e: any) {
    if (e.status !== 404) throw e
    exists = false
  }
  if (!exists) {
    const me = await octokit.users.getAuthenticated()
    const body = { name: repoName, private: opts.private ?? true, description: opts.description?.slice(0, 300), auto_init: false }
    if (me.data.login.toLowerCase() === owner.toLowerCase()) await octokit.repos.createForAuthenticatedUser(body)
    else await octokit.repos.createInOrg({ org: owner, ...body })
  }
  const url = `https://x-access-token:${config.githubToken}@github.com/${owner}/${repoName}.git`
  await git(slug).push(url, 'HEAD:main', ['--force-with-lease'])
  return `${owner}/${repoName}`
}
