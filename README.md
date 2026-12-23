# Devscale Assignments

Kumpulan tugas dan latihan selama mengikuti bootcamp Devscale. Setiap assignment
berada di folder terpisah, dengan kode dan petunjuk penggunaan masing-masing.
Repo ini akan bertambah seiring materi dan tugas yang dikerjakan.

## Daftar assignment

| Folder                                                               | Deskripsi                                                                                                                                                                                                   | Dokumentasi                                               |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| [`pipeline/`](./pipeline/)                                           | Tiga pipeline AI untuk mengekstrak abstrak ilmiah, mencocokkan judul penelitian, dan menjelaskan isi abstrak. Menggunakan TypeScript, Bun, Anvia, dan SQLite.                                               | [README pipeline](./pipeline/README.md)                   |
| [`research-agent/`](./research-agent/)                               | Day 8: pencarian paper akademis, matriks literatur, dan analisis celah penelitian dalam workspace SQLite.                                                                                                   | [README research agent](./research-agent/README.md)       |
| [`observed-multi-tool-cli-agent/`](./observed-multi-tool-cli-agent/) | Tugas Day 6: CLI agent dengan tool lookup, tool hapus yang butuh approval, perbandingan `reasoningEffort` dan `toolConcurrency`, serta tracing di Anvia Lens. Bukti submission ada di folder `submission/`. | [README agent](./observed-multi-tool-cli-agent/README.md) |

## Mulai menggunakan

Clone repo ini:

```bash
git clone https://github.com/adhityaf/devscale-assignments.git
cd devscale-assignments
```

Pilih folder assignment, lalu ikuti README di dalamnya untuk instalasi,
konfigurasi, cara menjalankan, dan pengujian. Tidak ada perintah instalasi atau
menjalankan aplikasi bersama di root repo.

Untuk assignment pipeline:

```bash
cd pipeline
bun install
```

Lanjutkan dengan [konfigurasi dan petunjuk menjalankan pipeline](./pipeline/README.md#menjalankan).

Untuk Research Agent (Day 8):

```bash
cd research-agent
bun install --frozen-lockfile
cp .env.example .env
```

Isi `BASE_URL` dan `API_KEY` untuk provider model OpenAI-compatible di `.env`, lalu jalankan:

```bash
bun run research --workspace ./thesis
```

Research Agent dapat berjalan tanpa Lens. Untuk menjalankan evaluasi Day 8 dengan tracing, nyalakan Anvia Lens lokal terlebih dahulu, isi `ANVIA_LENS_BASE_URL`, `ANVIA_LENS_PUBLIC_KEY`, dan `ANVIA_LENS_SECRET_KEY` di `.env`, lalu jalankan `bun run eval`. Detail setup tersedia di [README Research Agent](./research-agent/README.md#producing-the-submission).

Untuk observed multi-tool CLI agent:

```bash
cd observed-multi-tool-cli-agent
bun install
cp .env.example .env
bun run agent
```

Isi API key di `.env` sebelum menjalankan. Tracing butuh Anvia Lens lokal; cara
menyiapkannya ada di [README agent](./observed-multi-tool-cli-agent/README.md#producing-the-submission).

## Struktur repo

```text
devscale-assignments/
├── README.md
├── pipeline/
│   ├── README.md
│   ├── package.json
│   └── src/
├── research-agent/
│   ├── README.md
│   ├── package.json
│   ├── src/
│   ├── output/        # Laporan Markdown hasil riset
│   ├── submission/    # Bukti submission Day 8
│   └── lens/          # Docker Compose untuk Anvia Lens lokal
└── observed-multi-tool-cli-agent/
   ├── README.md
   ├── package.json
   ├── lens/          # Docker Compose untuk Anvia Lens lokal
   ├── src/
   ├── submission/    # Bukti submission Day 6, satu halaman per item
   └── tooling/       # Custom lint rules
```

Assignment berikutnya ditambahkan sebagai folder baru di root, disertai README
untuk menjelaskan tujuan, kebutuhan, dan cara penggunaannya.

## Konfigurasi lokal

Kebutuhan runtime dan environment variable dapat berbeda untuk setiap assignment.
Simpan kredensial di `.env` lokal dan jangan commit API key, file database lokal,
atau dependencies seperti `node_modules/`. Assignment yang memakai layanan AI
memerlukan akses provider; pemakaian API dapat dikenai biaya.
