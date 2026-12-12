import { Link } from 'react-router-dom'

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5 shrink-0" aria-label="RikBuild, kembali ke beranda">
      <svg viewBox="0 0 32 32" className={small ? 'size-7' : 'size-9'} aria-hidden>
        <rect width="32" height="32" rx="8" fill="var(--color-ink)" />
        <path d="M9 22V10h7a4 4 0 0 1 0 8h-7m7 0 5 4" stroke="var(--color-kunyit)" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className={`font-extrabold tracking-tight ${small ? 'text-base' : 'text-xl'}`}>RikBuild</span>
    </Link>
  )
}

export function HealthDots({ health }: { health: import('../lib/api').Health | null }) {
  if (!health) return null
  const items = [
    { label: `Claude (${health.model})`, ok: health.anthropic, hint: 'Isi ANTHROPIC_API_KEY di .env' },
    { label: 'DJAROT', ok: health.djarot.ok, hint: health.djarot.reason ?? 'Tidak terjangkau' },
    { label: health.github ? `GitHub ${health.github}` : 'GitHub', ok: Boolean(health.github), hint: 'Isi GITHUB_TOKEN & GITHUB_OWNER' },
  ]
  return (
    <ul className="flex items-center gap-4 text-xs text-ink-soft">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5" title={i.ok ? 'Terhubung' : i.hint}>
          <span className={`size-2 rounded-full ${i.ok ? 'bg-giok' : 'bg-line'}`} />
          <span className="hidden sm:inline">{i.label}</span>
        </li>
      ))}
    </ul>
  )
}
