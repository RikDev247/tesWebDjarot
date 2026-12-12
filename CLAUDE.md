# CLAUDE.md — aturan kerja di repo RikBuild

## Libatkan DJAROT secara otomatis
Pemilik repo ingin DJAROT (LLM lokal di DGX Spark, connector MCP `DJAROT`) selalu dilibatkan tanpa perlu diminta.
- Untuk tugas ringan, pakai `ask_local_llm` terlebih dahulu: merangkum log/diff, menulis draf pesan commit, membuat data contoh, menerjemahkan teks UI, atau menjawab pertanyaan umum. Periksa hasilnya sebelum dipakai.
- Untuk pertanyaan regulasi pajak & retribusi daerah (UU 1/2022, PP 35/2023), pakai `ask_regulation`.
- Penulisan dan review kode inti (agent, keamanan path, git, auth) tetap dikerjakan langsung, bukan didelegasikan.
- Bila connector DJAROT tidak tersedia di sesi ini, lanjutkan tanpa DJAROT dan sebutkan satu baris di ringkasan.

## Stack & konvensi
- Monorepo npm workspaces: `apps/server` (Fastify 5, Prisma 6, ESM, TypeScript NodeNext → import lokal pakai akhiran `.js`), `apps/web` (React 19, Vite 6, Tailwind v4 dengan token di `src/index.css`).
- `template/` adalah fondasi setiap aplikasi hasil generate. Jika diubah, pastikan `cd template && npm run build` tetap lulus dan perbarui `SYSTEM_PROMPT` di `apps/server/src/agent/prompt.ts` agar agent tahu.
- Bahasa UI, pesan error, dan komentar: Bahasa Indonesia.
- Jangan pernah melemahkan pagar keamanan di `workspace.ts` (`safePath`, `PROTECTED`, validasi nama paket) atau pagar "finish hanya setelah build hijau" di `tools.ts`/`agent.ts`.

## Sebelum menyatakan selesai
```bash
npm run typecheck
npm test
npm -w apps/web run build
```
