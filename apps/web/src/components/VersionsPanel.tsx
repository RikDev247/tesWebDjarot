import { useState } from 'react'
import { History, Loader2 } from 'lucide-react'
import { api, timeAgo, type Version } from '../lib/api'

export function VersionsPanel({ projectId, versions, busy, onRestored }: { projectId: string; versions: Version[]; busy: boolean; onRestored: () => void }) {
  const [restoring, setRestoring] = useState<string | null>(null)

  async function restore(v: Version) {
    if (!confirm(`Kembalikan aplikasi ke versi "${v.summary}"? Versi saat ini tetap tersimpan di riwayat.`)) return
    setRestoring(v.id)
    try {
      await api.restore(projectId, v.id)
      onRestored()
    } catch (e) {
      alert((e as Error).message)
    } finally {
      setRestoring(null)
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl px-6 py-6">
        <h2 className="font-bold">Riwayat versi</h2>
        <p className="text-sm text-mute mt-1">Setiap permintaan yang selesai disimpan sebagai commit git. Memulihkan versi lama tidak menghapus riwayat.</p>
        <ol className="mt-5 relative ml-2 border-l-2 border-line pl-5 space-y-5">
          {versions.map((v, i) => (
            <li key={v.id} className="relative">
              <span className={`absolute -left-[27px] top-1 size-3 rounded-full ring-4 ring-paper ${i === 0 ? 'bg-giok' : 'bg-line'}`} />
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{v.summary}</p>
                  <p className="text-xs text-mute mt-0.5">
                    <span className="font-mono">{v.commitSha.slice(0, 7)}</span> · {timeAgo(v.createdAt)}{i === 0 && ' · versi saat ini'}
                  </p>
                </div>
                {i > 0 && (
                  <button
                    onClick={() => restore(v)}
                    disabled={busy || restoring !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 h-8 text-xs font-semibold hover:border-ink-soft disabled:opacity-40"
                  >
                    {restoring === v.id ? <Loader2 className="size-3.5 animate-spin" /> : <History className="size-3.5" />} Pulihkan
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
