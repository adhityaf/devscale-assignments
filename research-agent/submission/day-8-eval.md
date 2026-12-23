# Day 8 — Submission Riset Akademis

- [Computer Science — Urban traffic flow forecasting](../output/traffic-flow-forecasting.md)
- [Financial Management — Cash conversion cycle](../output/cash-conversion-cycle.md)
- [Chemical Engineering — Methylene blue adsorption](../output/methylene-blue-adsorption.md)

Setiap laporan dibuat dalam Bahasa Indonesia (`--language id`) dari workspace tesisnya masing-masing. Setiap workspace berisi lima paper yang diimpor, database SQLite relasional, dan satu laporan Markdown.

## Bukti pemenuhan requirement

- `webSearch` dan `webFetch`: digunakan dalam alur pencarian OpenAlex.
- Sandbox Docker ephemeral: digunakan untuk menghitung statistik laporan dan dihancurkan di dalam `finally`.
- `secretLeakGuardrail`: dikonfigurasi pada input dan output agent.
- `usageHook`: dikonfigurasi untuk mencatat penggunaan token; run yang selesai menghasilkan data penggunaan di bawah.
- Output filesystem lokal: laporan disimpan sebagai Markdown di setiap workspace dan disalin ke `output/`.
- Evaluasi: `bun run eval` lulus 3/3 kasus dan 27/27 metrik, lalu dilaporkan ke Anvia Lens lokal.
- Screenshot Lens: [daftar run evaluasi](lens-eval-runs.png) dan [detail run evaluasi](lens-eval-detail.png).

## Data penggunaan `usageHook`

| Bidang               | Run ID                                 | Token input | Token output | Total token | Input cached | Token agent |
| -------------------- | -------------------------------------- | ----------: | -----------: | ----------: | -----------: | ----------: |
| Computer Science     | `4b4128e6-5366-4013-bcd6-8070fb7fb271` |      41,383 |       10,529 |      51,912 |       31,084 |       5,333 |
| Financial Management | `1e1fe757-4152-4325-8083-9a50be85dc3e` |      40,745 |        7,964 |      48,709 |       31,040 |       4,999 |
| Chemical Engineering | `56af4dec-c552-49bd-b4fc-b3b3fd711bb6` |      42,308 |        8,750 |      51,058 |       30,123 |       5,541 |

Angka ini disalin dari output terminal tiga run yang selesai. Data tersebut adalah catatan penggunaan, bukan hasil evaluasi Lens.

## Catatan run

| Bidang               | Workspace                     | Status    | Paper | Bahasa           | Laporan                               | Lens trace                         |
| -------------------- | ----------------------------- | --------- | ----: | ---------------- | ------------------------------------- | ---------------------------------- |
| Computer Science     | `thesis/computer-science`     | completed |     5 | Bahasa Indonesia | `output/traffic-flow-forecasting.md`  | `62f927e1d5dc6e35627e8138a915f76e` |
| Financial Management | `thesis/financial-management` | completed |     5 | Bahasa Indonesia | `output/cash-conversion-cycle.md`     | `702a39acdefb4b3465f61f4e345e3752` |
| Chemical Engineering | `thesis/chemical-engineering` | completed |     5 | Bahasa Indonesia | `output/methylene-blue-adsorption.md` | `7313111689edd83c99587758f0d67be7` |

## Hasil evaluasi

- Suite: `day-8-academic-research`
- Run Lens: `7242b57e-880a-414a-a153-ee16b72c9e03`
- Kasus: 3 total / 3 pass / 0 fail / 0 invalid
- Metrik: 27 total / 27 pass / 0 fail / 0 invalid
- Trace IDs: `4c67e46c973e96f7f74f06cfd2534fac` (traffic), `abb422bd1685d809bfc272e1a4e06c81` (cash), `e4f5d4924a79ecba0d74d71f7032f1c2` (methylene)
