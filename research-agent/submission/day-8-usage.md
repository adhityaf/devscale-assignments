# Day 8 — Log `usageHook`

Berikut output mentah `usageHook` dari tiga run riset yang selesai. Setiap run memakai lima paper dan menghasilkan laporan berbahasa Indonesia.

## Computer Science

```text
Usage: {"runId":"4b4128e6-5366-4013-bcd6-8070fb7fb271","status":"completed","steps":4,"toolCalls":3,"toolFailures":0,"durationMs":107755,"inputTokens":41383,"outputTokens":10529,"totalTokens":51912,"cachedInputTokens":31084,"agentTokens":5333}
Run 1: completed; 5 new, 5 analyzed, 4 relevant.
Saved: thesis/computer-science/output/research-1-1eb5e058-a5dd-4fe0-a1e8-9a13e766b0fe.md
Lens trace: 62f927e1d5dc6e35627e8138a915f76e
```

## Financial Management

```text
Usage: {"runId":"1e1fe757-4152-4325-8083-9a50be85dc3e","status":"completed","steps":4,"toolCalls":3,"toolFailures":0,"durationMs":97579,"inputTokens":40745,"outputTokens":7964,"totalTokens":48709,"cachedInputTokens":31040,"agentTokens":4999}
Run 1: completed; 5 new, 5 analyzed, 4 relevant.
Saved: thesis/financial-management/output/research-1-ac6810da-5c50-4943-93d7-3a2b13a21017.md
Lens trace: 702a39acdefb4b3465f61f4e345e3752
```

## Chemical Engineering

```text
Usage: {"runId":"56af4dec-c552-49bd-b4fc-b3b3fd711bb6","status":"completed","steps":4,"toolCalls":3,"toolFailures":0,"durationMs":94709,"inputTokens":42308,"outputTokens":8750,"totalTokens":51058,"cachedInputTokens":30123,"agentTokens":5541}
Run 1: completed; 5 new, 5 analyzed, 5 relevant.
Saved: thesis/chemical-engineering/output/research-1-d743775b-3fe3-4aea-8e01-10bc60990ca0.md
Lens trace: 7313111689edd83c99587758f0d67be7
```

## Status Lens

Lens lokal menerima trace di atas dan run evaluasi Day 8 (`7242b57e-880a-414a-a153-ee16b72c9e03`): 3/3 kasus dan 27/27 metrik lulus. Screenshot tersimpan di `submission/lens-eval-runs.png` dan `submission/lens-eval-detail.png`.
