# 3. Selisih pemakaian reasoning

Perintah: `bun run agent reasoning`, dijalankan 2 Desember 2026 pukul 14.06 WIB.

Promptnya sama untuk semua sel: merancang eksperimen lanjutan untuk perbandingan
latensi gRPC dan ZeroMQ. Tiap model menjawab dua kali, dengan `reasoningEffort` `low`
lalu `high`.

## Hasil (1 run per sel)

| Model                 | Effort | Durasi (ms) | Token output | Token reasoning |
| --------------------- | ------ | ----------- | ------------ | --------------- |
| `gpt-6-luna`          | low    | 5.508       | 535          | 139             |
| `gpt-6-luna`          | high   | 11.675      | 1.387        | 971             |
| `deepseek-v4.1-flash` | low    | 19.986      | 2.363        | 1.655           |
| `deepseek-v4.1-flash` | high   | 32.986      | 4.318        | 3.570           |

Dengan `high`, `gpt-6-luna` memakai 832 token reasoning lebih banyak (139 jadi 971),
hampir tujuh kali lipat. `deepseek-v4.1-flash` naik 1.915 token (1.655 jadi 3.570),
lebih dari dua kali lipat. DeepSeek memang sudah berpikir panjang di `low`: 1.655
token, sekitar 1,7 kali pemakaian `gpt-6-luna` di `high`. Durasinya ikut naik, 6,2 detik
untuk GPT dan 13 detik untuk DeepSeek.

Selisih itu juga ada di tabel konsol sebagai baris `high - low`. Baris itu bukan
effort ketiga, melainkan angka `high` dikurangi angka `low` di tiap kolom, misalnya
971 − 139 = 832 token reasoning untuk GPT. Yang menarik ada di kolom `answerChars`:
jawaban GPT hanya bertambah 3 karakter dan DeepSeek 73 karakter. Effort yang lebih
tinggi menambah token berpikir yang tidak terlihat, bukan panjang jawaban.

Tiap sel hanya dijalankan sekali dan `low` selalu jalan duluan, jadi besar selisihnya
belum bisa dijadikan patokan. Arahnya sama di kedua model.

## Output konsol

```text
$ bun src/cli/agent/index.ts reasoning
●  Model: gpt-6-luna · Lens: enabled (safe capture, redacted) · session: cli-1cca395c-64b3-4a98-be93-2826242715c8
◇  Running gpt-6-luna with reasoningEffort=low...
◇  Running gpt-6-luna with reasoningEffort=high...
◇  Running deepseek-v4.1-flash with reasoningEffort=low...
◇  Running deepseek-v4.1-flash with reasoningEffort=high...
┌───┬─────────────────────┬────────────┬────────────┬─────────────┬──────────────┬─────────────────┬───────────────────┬─────────────┬─────────────┬──────────────────────────────────┐
│   │ model               │ effort     │ durationMs │ inputTokens │ outputTokens │ reasoningTokens │ cachedInputTokens │ totalTokens │ answerChars │ traceId                          │
├───┼─────────────────────┼────────────┼────────────┼─────────────┼──────────────┼─────────────────┼───────────────────┼─────────────┼─────────────┼──────────────────────────────────┤
│ 0 │ gpt-6-luna          │ low        │ 5508       │ 74          │ 535          │ 139             │ 0                 │ 609         │ 2043        │ 37c08c05c39cc4298edb47add847446a │
│ 1 │ gpt-6-luna          │ high       │ 11675      │ 74          │ 1387         │ 971             │ 0                 │ 1461        │ 2046        │ 123d6afc01dc51366e91e4bcb13e4341 │
│ 2 │ deepseek-v4.1-flash │ low        │ 19986      │ 95          │ 2363         │ 1655            │ 0                 │ 2458        │ 3308        │ ab855e445294c3760d4da743f3c258be │
│ 3 │ deepseek-v4.1-flash │ high       │ 32986      │ 95          │ 4318         │ 3570            │ 0                 │ 4413        │ 3381        │ efa7d4bab38fb9507f1e4a4224463290 │
│ 4 │ gpt-6-luna          │ high - low │ 6167       │ 0           │ 852          │ 832             │ 0                 │ 852         │ 3           │ -                                │
│ 5 │ deepseek-v4.1-flash │ high - low │ 13000      │ 0           │ 1955         │ 1915            │ 0                 │ 1955        │ 73          │ -                                │
└───┴─────────────────────┴────────────┴────────────┴─────────────┴──────────────┴─────────────────┴───────────────────┴─────────────┴─────────────┴──────────────────────────────────┘
▲  One run per model and effort (n=1), and low always runs first; rerun to see the variance.
exit code: 0
```
