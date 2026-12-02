# Bonus: prompt cache hit

Perintah: `bun run agent cache`, dijalankan 2 Desember 2026 pukul 15.03 WIB.

Soal bonus meminta cache hit `promptCache` di Anthropic. Devscale gateway tidak
menyediakan model Anthropic, jadi ini bukti alternatif menggunakan model GPT dan DeepSeek.
Keduanya melakukan caching otomatis tanpa flag di request, dan Anvia mencatatnya
sebagai `usage.cachedInputTokens`.

## Cara test

Tiap model menjalani tiga skenario, masing-masing tiga attempt:

| Skenario           | Attempt 1   | Attempt 2 dan 3                                            |
| ------------------ | ----------- | ---------------------------------------------------------- |
| `same-prompt`      | prompt asli | prompt yang sama                                           |
| `question-changed` | prompt asli | pertanyaan di akhir diganti                                |
| `middle-changed`   | prompt asli | judul abstrak 3 diganti, posisinya 52% dari awal instruksi |

Baris pertama instruksi berisi tag unik per skenario. Tanpa tag itu, attempt 1 di
skenario kedua sudah langsung hit karena koleksinya baru saja dikirim skenario
pertama.

Hit dihitung dari `usage` yang dikembalikan provider:
`cacheHitPct = cachedInputTokens / inputTokens × 100`.

## Hasil

| Model                 | Skenario           | Attempt 1 | Attempt 2 | Attempt 3 |
| --------------------- | ------------------ | --------- | --------- | --------- |
| `gpt-6-luna`          | `same-prompt`      | 0%        | 100%      | 100%      |
| `gpt-6-luna`          | `question-changed` | 0%        | 99%       | 100%      |
| `gpt-6-luna`          | `middle-changed`   | 0%        | 0%        | 100%      |
| `deepseek-v4.1-flash` | `same-prompt`      | 0%        | 65%       | 0%        |
| `deepseek-v4.1-flash` | `question-changed` | 0%        | 0%        | 65%       |
| `deepseek-v4.1-flash` | `middle-changed`   | 0%        | 0%        | 48%       |

Jumlah token per attempt ada di tabel konsol di bawah.

## Yang terlihat

GPT konsisten. Prompt yang sama langsung 100% sejak attempt 2 (1.555 dari 1.558 token).
Mengganti pertanyaan di akhir hampir tidak ada pengaruhnya: 1.539 dari 1.559 token
tetap dari cache, karena yang berubah hanya kalimat pertanyaan di bagian paling akhir.

Mengganti bagian tengah membuat GPT jatuh ke 0% di attempt 2, lalu kembali 100% di
attempt 3 setelah versi hasil edit masuk cache. Angka 0% ini cocok dengan aturan yang
didokumentasikan OpenAI: cache baru dipakai kalau prefix yang sama panjangnya minimal
1.024 token. Bagian yang sama di sini kira-kira setengah dari 1.564 token, sekitar 800
token, jadi tidak memenuhi syarat.

DeepSeek tidak stabil. Di `same-prompt`, attempt 2 membaca 1.024 dari 1.586 token dari
cache (65%), tapi attempt 3 dengan prompt yang sama persis jatuh ke 0%. Di
`question-changed` cache baru terpakai di attempt 3 (65%, 1.024 token). Cache DeepSeek
bersifat best effort: prefix yang identik pun tidak dijamin hit, dan angkanya berbeda
setiap kali test diulang.

`middle-changed` justru memperlihatkan cara kerja prefix dengan jelas di DeepSeek.
Attempt 3 hanya membaca 768 dari 1.595 token (48%) dari cache, padahal prompt-nya sama
persis dengan attempt 2. Angka 768 itu sesuai dengan bagian sebelum titik edit (edit
ada di 52% instruksi, sekitar 830 token), dibulatkan ke bawah ke blok cache terdekat.
Bagian itu sama dengan prompt asli di attempt 1. Versi hasil edit dari attempt 2 tidak
terpakai, jadi cache berhenti di blok terakhir sebelum prompt mulai berbeda.

Angka cache DeepSeek selalu kelipatan 256 token (768, 1.024), karena cache-nya disimpan
dan dipakai per blok, bukan per token.

## Output konsol

```text
$ bun src/cli/agent/index.ts cache
●  Model: gpt-6-luna · Lens: enabled (safe capture, redacted) · session: cli-f7fbedc9-fd9f-4bb9-bddd-d07ee65a4114
●  Scenarios, 3 attempts each: same-prompt (the same prompt on every attempt); question-changed (attempts 2-3 ask a different question at the end of the prompt); middle-changed (attempts 2-3 change the heading of the middle abstract in the instructions).
●  Each scenario starts its instructions with a unique run tag, so attempt 1 is cold.
◇  gpt-6-luna · same-prompt: attempt 1/3...
◇  gpt-6-luna · same-prompt: attempt 2/3...
◇  gpt-6-luna · same-prompt: attempt 3/3...
◇  gpt-6-luna · question-changed: attempt 1/3...
◇  gpt-6-luna · question-changed: attempt 2/3...
◇  gpt-6-luna · question-changed: attempt 3/3...
◇  gpt-6-luna · middle-changed: attempt 1/3...
◇  gpt-6-luna · middle-changed: attempt 2/3...
◇  gpt-6-luna · middle-changed: attempt 3/3...
◇  deepseek-v4.1-flash · same-prompt: attempt 1/3...
◇  deepseek-v4.1-flash · same-prompt: attempt 2/3...
◇  deepseek-v4.1-flash · same-prompt: attempt 3/3...
◇  deepseek-v4.1-flash · question-changed: attempt 1/3...
◇  deepseek-v4.1-flash · question-changed: attempt 2/3...
◇  deepseek-v4.1-flash · question-changed: attempt 3/3...
◇  deepseek-v4.1-flash · middle-changed: attempt 1/3...
◇  deepseek-v4.1-flash · middle-changed: attempt 2/3...
◇  deepseek-v4.1-flash · middle-changed: attempt 3/3...
┌────┬─────────────────────┬──────────────────┬─────────┬──────────┬────────────┬─────────────┬───────────────────┬─────────────┬──────────────┬──────────────────────────────────┐
│    │ model               │ scenario         │ attempt │ changed  │ durationMs │ inputTokens │ cachedInputTokens │ cacheHitPct │ outputTokens │ traceId                          │
├────┼─────────────────────┼──────────────────┼─────────┼──────────┼────────────┼─────────────┼───────────────────┼─────────────┼──────────────┼──────────────────────────────────┤
│  0 │ gpt-6-luna          │ same-prompt      │ 1       │ none     │ 2191       │ 1558        │ 0                 │ 0           │ 155          │ 08d01e2ad8885a3dd9d701dd14c5a367 │
│  1 │ gpt-6-luna          │ same-prompt      │ 2       │ none     │ 2076       │ 1558        │ 1555              │ 100         │ 125          │ 5177e1085841313982561cf48cc0ffc0 │
│  2 │ gpt-6-luna          │ same-prompt      │ 3       │ none     │ 2102       │ 1558        │ 1555              │ 100         │ 155          │ b27f38af34221d9f19089c7a13770d01 │
│  3 │ gpt-6-luna          │ question-changed │ 1       │ none     │ 3067       │ 1559        │ 0                 │ 0           │ 216          │ 112b4e34cf6887cfe433bd69eb1dd25b │
│  4 │ gpt-6-luna          │ question-changed │ 2       │ question │ 2042       │ 1559        │ 1539              │ 99          │ 74           │ 6a10a89e5c33f2ebc29634b1ec8e5497 │
│  5 │ gpt-6-luna          │ question-changed │ 3       │ question │ 1401       │ 1559        │ 1556              │ 100         │ 59           │ 831c4577e8ed4e7026bb26fcf618dcbf │
│  6 │ gpt-6-luna          │ middle-changed   │ 1       │ none     │ 2221       │ 1557        │ 0                 │ 0           │ 130          │ f72227784c1f13c921881e61af48fc7c │
│  7 │ gpt-6-luna          │ middle-changed   │ 2       │ middle   │ 3063       │ 1564        │ 0                 │ 0           │ 213          │ 35ea5df5a81ebf6877907f978799c7b7 │
│  8 │ gpt-6-luna          │ middle-changed   │ 3       │ middle   │ 2253       │ 1564        │ 1561              │ 100         │ 144          │ bfb2d3320006de74a54903b65def2ff1 │
│  9 │ deepseek-v4.1-flash │ same-prompt      │ 1       │ none     │ 4423       │ 1586        │ 0                 │ 0           │ 389          │ 13d495984151cfde3a6f25ed07d34ce8 │
│ 10 │ deepseek-v4.1-flash │ same-prompt      │ 2       │ none     │ 9075       │ 1586        │ 1024              │ 65          │ 404          │ 3dace1d6fb6dc701cbe8336b506794a7 │
│ 11 │ deepseek-v4.1-flash │ same-prompt      │ 3       │ none     │ 4899       │ 1586        │ 0                 │ 0           │ 463          │ e067a488b5c37caa18b399302f9a71bd │
│ 12 │ deepseek-v4.1-flash │ question-changed │ 1       │ none     │ 7713       │ 1587        │ 0                 │ 0           │ 730          │ 559ba18bbea66acf24c653830f883779 │
│ 13 │ deepseek-v4.1-flash │ question-changed │ 2       │ question │ 2454       │ 1587        │ 0                 │ 0           │ 167          │ 038d11a59e7fdb13884bb8c653cd6efd │
│ 14 │ deepseek-v4.1-flash │ question-changed │ 3       │ question │ 7783       │ 1587        │ 1024              │ 65          │ 197          │ 3406046195e2272f50636d282118f1ab │
│ 15 │ deepseek-v4.1-flash │ middle-changed   │ 1       │ none     │ 4728       │ 1588        │ 0                 │ 0           │ 478          │ 9cba6c4964402e016ae3567c0480fe0c │
│ 16 │ deepseek-v4.1-flash │ middle-changed   │ 2       │ middle   │ 4485       │ 1595        │ 0                 │ 0           │ 442          │ c9bda5c388f4ec7bde2938ec1a880aa9 │
│ 17 │ deepseek-v4.1-flash │ middle-changed   │ 3       │ middle   │ 3790       │ 1595        │ 768               │ 48          │ 426          │ 463af8684f2e5eb8b527fd4181a77d1b │
└────┴─────────────────────┴──────────────────┴─────────┴──────────┴────────────┴─────────────┴───────────────────┴─────────────┴──────────────┴──────────────────────────────────┘
◆  gpt-6-luna · same-prompt: hit 0% → 100% → 100%
◆  gpt-6-luna · question-changed: hit 0% → 99% → 100%
◆  gpt-6-luna · middle-changed: hit 0% → 0% → 100%
◆  deepseek-v4.1-flash · same-prompt: hit 0% → 65% → 0%
◆  deepseek-v4.1-flash · question-changed: hit 0% → 0% → 65%
◆  deepseek-v4.1-flash · middle-changed: hit 0% → 0% → 48%
▲  The middle-changed edit starts 52% of the way into the instructions (by characters), so its attempt 2 can reuse about that share at most.
▲  Caching is automatic at the provider (no promptCache flag); Anvia reports it as usage.cachedInputTokens. cacheHitPct = cachedInputTokens / inputTokens.
exit code: 0
```
