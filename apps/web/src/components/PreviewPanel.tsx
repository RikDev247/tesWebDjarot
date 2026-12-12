import { useState } from 'react'
import { ExternalLink, Monitor, RotateCw, Smartphone, Tablet } from 'lucide-react'

const SIZES = [
  { id: 'desktop', label: 'Desktop', icon: Monitor, width: '100%' },
  { id: 'tablet', label: 'Tablet', icon: Tablet, width: '820px' },
  { id: 'mobile', label: 'Ponsel', icon: Smartphone, width: '390px' },
] as const

export function PreviewPanel({ slug, reloadKey, buildStatus }: { slug: string; reloadKey: number; buildStatus: string }) {
  const [size, setSize] = useState<(typeof SIZES)[number]['id']>('desktop')
  const [manual, setManual] = useState(0)
  const [route, setRoute] = useState('/')
  const [routeInput, setRouteInput] = useState('/')
  const src = `/preview/${slug}/?v=${reloadKey}-${manual}#${route}`
  const width = SIZES.find((s) => s.id === size)!.width

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-line bg-panel px-3 h-11">
        <div className="flex rounded-lg border border-line p-0.5" role="group" aria-label="Ukuran layar">
          {SIZES.map((s) => (
            <button
              key={s.id}
              onClick={() => setSize(s.id)}
              className={`p-1.5 rounded-md ${size === s.id ? 'bg-ink text-white' : 'text-ink-soft hover:text-ink'}`}
              aria-pressed={size === s.id}
              title={s.label}
            >
              <s.icon className="size-3.5" />
            </button>
          ))}
        </div>
        <form className="flex-1 flex" onSubmit={(e) => { e.preventDefault(); setRoute(routeInput.startsWith('/') ? routeInput : '/' + routeInput) }}>
          <label htmlFor="route" className="sr-only">Route</label>
          <div className="flex-1 flex items-center rounded-lg bg-paper px-2.5 h-8 text-xs font-mono text-mute">
            #
            <input id="route" value={routeInput} onChange={(e) => setRouteInput(e.target.value)} className="flex-1 bg-transparent outline-none text-ink pl-0.5" />
          </div>
        </form>
        <button onClick={() => setManual((m) => m + 1)} className="p-2 rounded-md text-ink-soft hover:bg-paper" title="Muat ulang">
          <RotateCw className="size-4" />
        </button>
        <a href={`/preview/${slug}/#${route}`} target="_blank" rel="noreferrer" className="p-2 rounded-md text-ink-soft hover:bg-paper" title="Buka di tab baru">
          <ExternalLink className="size-4" />
        </a>
      </div>
      <div className="relative flex-1 overflow-auto bg-[repeating-linear-gradient(45deg,transparent_0_10px,rgb(220_223_236/0.35)_10px_11px)] flex justify-center">
        {buildStatus === 'error' && (
          <p className="absolute top-3 left-1/2 -translate-x-1/2 z-10 rounded-full bg-bata text-white text-xs font-semibold px-3 py-1 shadow">
            Build terakhir gagal, yang tampil adalah build sukses sebelumnya
          </p>
        )}
        <iframe
          key={src}
          src={src}
          title="Preview aplikasi"
          className="h-full bg-white shadow-[0_0_0_1px_var(--color-line)] transition-[width] duration-300"
          style={{ width }}
        />
      </div>
    </div>
  )
}
