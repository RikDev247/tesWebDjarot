import { config } from '../config.js'

/**
 * Buka preview di Chromium headless dan kumpulkan error runtime (console error, exception, request gagal).
 * Ini yang membuat hasil lebih andal: build hijau belum tentu halaman tidak blank.
 * Opsional: butuh paket playwright-core + Chromium (npx playwright install chromium).
 */
export async function runtimeCheck(slug: string, route = '/'): Promise<{ available: boolean; ok: boolean; errors: string[]; textSample?: string }> {
  let chromium: any
  try {
    const mod: any = await import('playwright-core')
    chromium = mod.chromium
  } catch {
    return { available: false, ok: true, errors: [] }
  }
  let browser: any
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined })
  } catch {
    return { available: false, ok: true, errors: [] }
  }
  const errors: string[] = []
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    page.on('console', (m: any) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
    page.on('pageerror', (e: any) => errors.push(`exception: ${e.message}`))
    page.on('requestfailed', (r: any) => errors.push(`request gagal: ${r.url()} (${r.failure()?.errorText})`))
    const hash = route && route !== '/' ? `#${route.startsWith('/') ? route : '/' + route}` : ''
    await page.goto(`http://127.0.0.1:${config.port}/preview/${slug}/${hash}`, { waitUntil: 'networkidle', timeout: 20_000 })
    await page.waitForTimeout(800)
    const text: string = await page.evaluate(() => document.body.innerText || '')
    if (!text.trim()) errors.push('Halaman kosong (tidak ada teks yang dirender) — kemungkinan komponen crash atau route salah.')
    return { available: true, ok: errors.length === 0, errors: errors.slice(0, 20), textSample: text.slice(0, 600) }
  } catch (e) {
    errors.push(`Gagal membuka preview: ${String(e)}`)
    return { available: true, ok: false, errors }
  } finally {
    await browser.close().catch(() => {})
  }
}
