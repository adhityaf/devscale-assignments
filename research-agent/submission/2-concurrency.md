# 2. Log timing concurrency

Perintah: `BENCH_RUNS=3 bun run agent bench`, dijalankan 2 Desember 2026 pukul 14.08
WIB.

Setiap run meminta agent mengambil tiga abstrak yang sama (ID 1, 2, 3) lewat
`get_abstract`. Lookup-nya sengaja diberi jeda 500 ms (`LOOKUP_LATENCY_MS`) supaya
mirip panggilan ke layanan remote. `toolConcurrency` tidak mengubah jumlah ID yang
diambil. Yang diatur hanya berapa panggilan boleh jalan bersamaan: dengan 1, ketiganya
antre; dengan 3, ketiganya jalan barengan.

Yang diukur adalah waktu tool (`toolWallMs`), yaitu lama waktu selama minimal satu
tool sedang berjalan. Waktu model berpikir tidak ikut dihitung.

Tiap kombinasi model dan concurrency diulang tiga kali (`BENCH_RUNS=3`), lalu diambil
mediannya. Median tidak ikut naik kalau ada satu run yang kebetulan tersendat,
sedangkan rata-rata ikut naik. Di data ini angkanya rapat (GPT dengan concurrency 1:
1.507, 1.510, 1.509 ms), jadi median dan rata-rata praktis sama.

## Hasil (median dari 3 run)

| Model                 | Concurrency | Median waktu tool (ms) | Tool paralel maksimum |
| --------------------- | ----------- | ---------------------- | --------------------- |
| `gpt-6-luna`          | 1           | 1.509                  | 1                     |
| `gpt-6-luna`          | 3           | 504                    | 3                     |
| `deepseek-v4.1-flash` | 1           | 1.505                  | 1                     |
| `deepseek-v4.1-flash` | 3           | 504                    | 3                     |

Waktu tool turun dari sekitar 1.500 ms ke 504 ms, 2,99 kali lebih cepat, dan hasilnya
sama di kedua model. Sesuai hitungan kasar: tiga panggilan 500 ms yang antre butuh 1,5
detik, dan kalau jalan barengan selesai dalam waktu satu panggilan, 1,5 / 3 = 0,5
detik. Selisih beberapa milidetik dari angka 3× adalah overhead.

Di log bawah, tiap baris `get_abstract` menunjukkan kapan panggilan mulai dan selesai,
dihitung dari awal run. Dengan concurrency 1, panggilan berikutnya baru mulai setelah
yang sebelumnya selesai. Dengan concurrency 3, ketiganya mulai bersamaan, dengan selisih
paling banyak 1 ms.

Total waktu run (`totalMs`) tidak saya pakai untuk menilai concurrency. Angka itu
didominasi latensi model dan naik-turun antar run. Di run 2 `deepseek-v4.1-flash`,
versi concurrency 3 malah lebih lambat: 9.831 ms, dibanding 6.033 ms dengan
concurrency 1.

## Output konsol

```text
$ bun src/cli/agent/index.ts bench
●  Model: gpt-6-luna · Lens: enabled (safe capture, redacted) · session: cli-361bbd49-df28-47c2-865b-e0732b814862
●  Lookup tools use a simulated latency of 500 ms per call (LOOKUP_LATENCY_MS) to mimic remote I/O.
●  Models: gpt-6-luna, deepseek-v4.1-flash. Each configuration runs 3× (BENCH_RUNS); the summary uses the median.
◇  gpt-6-luna run 1/3: toolConcurrency=1...
│  get_abstract {"id":1}  +1779ms → +2282ms
│  get_abstract {"id":2}  +2286ms → +2788ms
│  get_abstract {"id":3}  +2792ms → +3294ms
◇  gpt-6-luna run 1/3: toolConcurrency=3...
│  get_abstract {"id":1}  +1728ms → +2230ms
│  get_abstract {"id":2}  +1728ms → +2231ms
│  get_abstract {"id":3}  +1728ms → +2232ms
◇  gpt-6-luna run 2/3: toolConcurrency=1...
│  get_abstract {"id":1}  +1365ms → +1871ms
│  get_abstract {"id":2}  +1874ms → +2375ms
│  get_abstract {"id":3}  +2377ms → +2881ms
◇  gpt-6-luna run 2/3: toolConcurrency=3...
│  get_abstract {"id":1}  +1496ms → +1997ms
│  get_abstract {"id":2}  +1496ms → +1999ms
│  get_abstract {"id":3}  +1496ms → +2000ms
◇  gpt-6-luna run 3/3: toolConcurrency=1...
│  get_abstract {"id":1}  +2177ms → +2681ms
│  get_abstract {"id":2}  +2684ms → +3185ms
│  get_abstract {"id":3}  +3188ms → +3692ms
◇  gpt-6-luna run 3/3: toolConcurrency=3...
│  get_abstract {"id":1}  +2125ms → +2627ms
│  get_abstract {"id":2}  +2125ms → +2628ms
│  get_abstract {"id":3}  +2125ms → +2629ms
◇  deepseek-v4.1-flash run 1/3: toolConcurrency=1...
│  get_abstract {"id":1}  +1742ms → +2244ms
│  get_abstract {"id":2}  +2248ms → +2750ms
│  get_abstract {"id":3}  +2752ms → +3252ms
◇  deepseek-v4.1-flash run 1/3: toolConcurrency=3...
│  get_abstract {"id":1}  +1963ms → +2465ms
│  get_abstract {"id":2}  +1964ms → +2467ms
│  get_abstract {"id":3}  +1964ms → +2467ms
◇  deepseek-v4.1-flash run 2/3: toolConcurrency=1...
│  get_abstract {"id":1}  +1891ms → +2394ms
│  get_abstract {"id":2}  +2396ms → +2897ms
│  get_abstract {"id":3}  +2899ms → +3402ms
◇  deepseek-v4.1-flash run 2/3: toolConcurrency=3...
│  get_abstract {"id":1}  +5324ms → +5826ms
│  get_abstract {"id":2}  +5324ms → +5828ms
│  get_abstract {"id":3}  +5324ms → +5829ms
◇  deepseek-v4.1-flash run 3/3: toolConcurrency=1...
│  get_abstract {"id":1}  +1941ms → +2442ms
│  get_abstract {"id":2}  +2444ms → +2944ms
│  get_abstract {"id":3}  +2947ms → +3448ms
◇  deepseek-v4.1-flash run 3/3: toolConcurrency=3...
│  get_abstract {"id":1}  +1862ms → +2365ms
│  get_abstract {"id":2}  +1863ms → +2366ms
│  get_abstract {"id":3}  +1863ms → +2367ms
┌────┬─────────────────────┬─────┬─────────────────┬─────────┬───────────┬───────────┬────────────┬──────────────┬─────────────┬──────────────────────────────────┐
│    │ model               │ run │ toolConcurrency │ totalMs │ toolCalls │ toolSumMs │ toolWallMs │ peakParallel │ totalTokens │ traceId                          │
├────┼─────────────────────┼─────┼─────────────────┼─────────┼───────────┼───────────┼────────────┼──────────────┼─────────────┼──────────────────────────────────┤
│  0 │ gpt-6-luna          │ 1   │ 1               │ 5264    │ 3         │ 1507      │ 1507       │ 1            │ 1873        │ ea511c2c3be5f82e6a3591a7660d568a │
│  1 │ gpt-6-luna          │ 1   │ 3               │ 5573    │ 3         │ 1509      │ 504        │ 3            │ 1858        │ 89dde3c1166fbb4e6e562e1cb320b198 │
│  2 │ gpt-6-luna          │ 2   │ 1               │ 4481    │ 3         │ 1510      │ 1510       │ 1            │ 1865        │ de4379ef004e39932b54692a67bc6ebb │
│  3 │ gpt-6-luna          │ 2   │ 3               │ 3845    │ 3         │ 1509      │ 504        │ 3            │ 1862        │ 3a5e0117c5063e4e18b75c003160ffcb │
│  4 │ gpt-6-luna          │ 3   │ 1               │ 5455    │ 3         │ 1509      │ 1509       │ 1            │ 1880        │ 95f64951bb27bfdffceaf061541ea197 │
│  5 │ gpt-6-luna          │ 3   │ 3               │ 4441    │ 3         │ 1508      │ 503        │ 3            │ 1859        │ 8f5f6999c7a408b10b9d9279db689720 │
│  6 │ deepseek-v4.1-flash │ 1   │ 1               │ 6484    │ 3         │ 1505      │ 1505       │ 1            │ 2752        │ 240c7d6a7ddaa85f9fe50e757261982d │
│  7 │ deepseek-v4.1-flash │ 1   │ 3               │ 5536    │ 3         │ 1509      │ 504        │ 3            │ 2714        │ 7939246932f58cf26ac01d47b0bd33b9 │
│  8 │ deepseek-v4.1-flash │ 2   │ 1               │ 6033    │ 3         │ 1507      │ 1507       │ 1            │ 2697        │ e8661346347d6abbabf485a5d116eb0d │
│  9 │ deepseek-v4.1-flash │ 2   │ 3               │ 9831    │ 3         │ 1511      │ 505        │ 3            │ 2733        │ 2c748f85a121b0d931b20c42078414ca │
│ 10 │ deepseek-v4.1-flash │ 3   │ 1               │ 6626    │ 3         │ 1503      │ 1503       │ 1            │ 2786        │ 570ec12be3e49ffa315f8d735330d373 │
│ 11 │ deepseek-v4.1-flash │ 3   │ 3               │ 4982    │ 3         │ 1510      │ 504        │ 3            │ 2709        │ 021489ccd09aa56caaf0b71b643fc18c │
└────┴─────────────────────┴─────┴─────────────────┴─────────┴───────────┴───────────┴────────────┴──────────────┴─────────────┴──────────────────────────────────┘
┌───┬─────────────────────┬─────────────────┬──────┬──────────────────┬───────────────┬─────────────────┐
│   │ model               │ toolConcurrency │ runs │ medianToolWallMs │ medianTotalMs │ minPeakParallel │
├───┼─────────────────────┼─────────────────┼──────┼──────────────────┼───────────────┼─────────────────┤
│ 0 │ gpt-6-luna          │ 1               │ 3    │ 1509             │ 5264          │ 1               │
│ 1 │ gpt-6-luna          │ 3               │ 3    │ 504              │ 4441          │ 3               │
│ 2 │ deepseek-v4.1-flash │ 1               │ 3    │ 1505             │ 6484          │ 1               │
│ 3 │ deepseek-v4.1-flash │ 3               │ 3    │ 504              │ 5536          │ 3               │
└───┴─────────────────────┴─────────────────┴──────┴──────────────────┴───────────────┴─────────────────┘
◆  gpt-6-luna: median tool time 1509 ms → 504 ms (2.99× faster).
◆  deepseek-v4.1-flash: median tool time 1505 ms → 504 ms (2.99× faster).
●  toolWallMs measures the effect of toolConcurrency. totalMs is dominated by model latency (several LLM turns), which varies between runs, so it is not used to judge concurrency.
exit code: 0
```
