# RikBuild

AI app builder milik sendiri. Anda menulis apa yang ingin dibangun, lalu agent **merencanakan → menulis kode → menjalankan typecheck & build → membuka hasilnya di browser headless → memperbaiki error sendiri**. Hasil akhirnya disimpan sebagai versi git dan otomatis di-push ke GitHub.

Semuanya berjalan di infrastruktur Anda sendiri (web server + DB server + DJAROT di DGX Spark), dengan Claude sebagai penulis kode utama.

## Kenapa hasilnya lebih andal dari Lovable

| | Lovable | RikBuild |
|---|---|---|
| Verifikasi kode | Tergantung model | **Wajib**: typecheck TypeScript strict + `vite build` setelah setiap perubahan. Agent tidak bisa menyelesaikan tugas dengan build merah (dijaga di sisi server, bukan sekadar diminta di prompt). |
| Error runtime | Sering baru ketahuan saat Anda membuka preview | Halaman dibuka di Chromium headless; console error, exception, dan halaman kosong dikembalikan ke agent untuk diperbaiki. |
| Cara mengubah kode | Sering menulis ulang file utuh | `edit_file` berbasis potongan teks persis + wajib membaca dulu → perubahan kecil, risiko regresi rendah. |
| Perencanaan | Implisit | Rencana kerja eksplisit ditampilkan sebelum menulis kode. |
| Model | Ditentukan vendor | Anda pilih (`CLAUDE_MODEL`), tugas ringan dialihkan ke **DJAROT** (gpt-oss:120b lokal) agar hemat token. |
| Data & kode | Di cloud vendor | Di server Anda + repo GitHub Anda. Setiap versi = commit git, bisa dipulihkan kapan saja. |
| Edit manual | Terbatas | Editor Monaco penuh + tombol "Build & simpan versi". |

## Arsitektur

```
apps/web      React 19 + Vite + Tailwind v4    → UI builder (chat, preview, kode, versi)
apps/server   Fastify 5 + Prisma + PostgreSQL  → API, agent, preview, git, GitHub
  src/agent/  agent.ts (loop tool-use Claude), tools.ts, prompt.ts, runtime-check.ts
  src/llm/    local.ts (DJAROT/Ollama untuk tugas ringan, fallback Claude Haiku)
template/     Proyek dasar setiap aplikasi yang dibuat (React+TS+Vite+Tailwind+recharts+zustand…)
workspaces/   Satu folder + repo git per proyek (dibuat otomatis, tidak ikut di-commit)
```

Alur satu permintaan:

```
prompt → plan → read/search → write/edit → run_build ─┬─ gagal → perbaiki → run_build
                                                      └─ lulus → check_runtime ─┬─ error → perbaiki
                                                                                 └─ ok → finish
       → commit git (pesan commit dari DJAROT) → simpan versi → push GitHub (opsional otomatis)
```

## Instalasi (web server Ubuntu, development)

Syarat: Node.js 22+, git, akses ke PostgreSQL di DB server (via Tailscale).

```bash
git clone https://github.com/RikDev247/tesWebDjarot.git rikbuild && cd rikbuild
cp .env.example .env        # isi DATABASE_URL, ANTHROPIC_API_KEY, GITHUB_TOKEN, OLLAMA_URL
npm run setup               # install semua paket + template + buat tabel di database
```

Buat database & user di DB server (sekali saja):

```sql
CREATE USER rikbuild WITH PASSWORD 'GANTI_PASSWORD';
CREATE DATABASE rikbuild OWNER rikbuild;
```

### Menjalankan

```bash
npm run dev     # server :8787 + UI :5173 (hot reload)
```

Produksi/dev server dengan PM2:

```bash
npm run build
pm2 start ecosystem.config.cjs && pm2 save
```

UI dan API berjalan di satu port (8787). Arahkan subdomain (mis. `build.domainanda.id`) ke port ini lewat Nginx; matikan buffering untuk streaming:

```nginx
location / {
  proxy_pass http://127.0.0.1:8787;
  proxy_http_version 1.1;
  proxy_set_header Connection '';
  proxy_buffering off;          # wajib untuk Server-Sent Events agent
  proxy_read_timeout 900s;
}
```

### Pemeriksaan runtime di browser (sangat disarankan)

```bash
npx playwright install --with-deps chromium
# atau pakai Chrome yang sudah ada:  CHROMIUM_PATH=/usr/bin/google-chrome  di .env
```

Tanpa Chromium, agent tetap bekerja tetapi hanya sampai verifikasi build.

### GitHub

Buat **fine-grained personal access token** untuk akun `RikDev247` dengan izin repository *Administration: Read & write* (untuk membuat repo) dan *Contents: Read & write*. Isi `GITHUB_TOKEN` dan `GITHUB_OWNER`. Token tidak pernah disimpan di `.git/config` proyek.

Di UI: tombol **Hubungkan GitHub** → isi nama repo → RikBuild membuat repo private dan push. Setelah itu setiap build yang lulus di-push otomatis (bisa dimatikan).

### DJAROT

Isi `OLLAMA_URL` (alamat Tailscale DGX Spark) dan `OLLAMA_MODEL`. DJAROT dipakai untuk menamai proyek dan menulis pesan commit. Bila DJAROT tidak terjangkau, otomatis jatuh ke `CLAUDE_FAST_MODEL`. Status ketiga koneksi (Claude, DJAROT, GitHub) tampil di pojok kanan atas UI.

## Uji

```bash
npm test         # uji inti agent tanpa API key & tanpa database (workspace, guard, build gagal→perbaiki, git restore)
npm run typecheck
```

## Konfigurasi penting (`.env`)

| Variabel | Fungsi |
|---|---|
| `CLAUDE_MODEL` | Model penulis kode. `claude-opus-5-5` paling akurat; `claude-sonnet-5-5` lebih cepat & murah. |
| `AGENT_MAX_STEPS` | Batas putaran agent per prompt (default 40). |
| `WORKSPACES_DIR` | Lokasi semua proyek hasil generate. |

## Batasan versi ini

- Aplikasi yang dihasilkan masih frontend-only (data contoh + localStorage). Generator backend (Fastify + Prisma per proyek, terhubung ke DB server) adalah tahap berikutnya.
- Belum ada login: jalankan hanya di jaringan Tailscale Anda.
- Satu agent per proyek pada satu waktu.
