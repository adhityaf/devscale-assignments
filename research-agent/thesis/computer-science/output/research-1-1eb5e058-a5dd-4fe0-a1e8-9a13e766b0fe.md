# Urban Traffic Flow Forecasting Using Spatio-Temporal Graph Neural Networks

Analisis terbatas pada abstrak dalam koleksi ini. Hasil bukan bukti kebaruan atau kualitas studi.

## Statistik literatur

Bukti kuat pada setiap aspek yang diminta: 2/5 (P4, P1). Paper lain memerlukan verifikasi sebelum digunakan sebagai bukti langsung.

**Relevansi topik berdasarkan skor berbobot**

Dianalisis: 5. Relevan: 4. Sebagian relevan: 1. Tidak relevan: 0. Informasi kurang: 0.

Skor kecocokan: 5. Rata-rata: 85.75%. Median: 85%. Ini bukan metrik performa eksperimen.

## Perbandingan temuan

| Paper | Objek atau variabel | Metode | Konteks studi | Temuan dan batas bukti |
|---|---|---|---|---|
| P5 | Arus lalu lintas menjadi target prediksi, dengan menggunakan data lalu lintas pemerintahan terbuka secara real-time. | Studi ini menggunakan dua model GNN: the Temporal Graph Convolutional Network dan Diffusion Convolutional Recurrent Neural Network. | Belum terverifikasi: urban areas | Studi ini memprediksi arus lalu lintas menggunakan dua model GNN dengan data lalu lintas pemerintahan terbuka secara real-time (sentence 6), sesuai dengan fokus dan metode dalam judul. Studi melaporkan bahwa kedua model mengungguli Historical Average dan ARIMA dalam kinerja prediksi, tetapi tidak mencantumkan metrik atau besar peningkatannya, sehingga besarnya peningkatan belum dapat diverifikasi (sentence 7). Bukti khusus dari studi ini tidak memastikan bahwa data atau evaluasinya berasal dari wilayah perkotaan. |
| P4 | Arus lalu lintas merupakan target prediksi yang dinyatakan, dengan menggunakan data lalu lintas Dublin City; variabel arus atau pengukurannya secara spesifik tidak disebutkan. | Kerangka kerja ini menggunakan Spatio-Temporal Graph Convolutional Network (STGCN), sebuah pendekatan jaringan saraf graf. | Konteks data yang dinyatakan dalam studi ini adalah data lalu lintas dari Dublin City, konteks perkotaan tertentu dan bukan beberapa wilayah perkotaan. | Cakupan yang dinyatakan dalam studi ini adalah prediksi arus lalu lintas multi-langkah menggunakan STGCN pada data lalu lintas Dublin City (kalimat 6 dan 8), sesuai dengan fokus dan metode dalam judul. Studi melaporkan bahwa STGCN berkinerja lebih baik daripada SVR dalam sebagian besar kasus (kalimat 7), tetapi metrik kinerja, hasil numerik, dan ukuran arus lalu lintas yang spesifik tidak dicantumkan. Karena itu, hasil prediksi secara keseluruhan dan interpretasi kausal apa pun belum dapat diverifikasi. |
| P2 | Arus lalu lintas disebut sebagai target prediksi, yang dievaluasi melalui metrik kinerja prediksi; abstrak tidak menjelaskan ukuran arus tertentu atau satuannya. | PG-STGNN yang diusulkan diidentifikasi sebagai spatio-temporal graph neural network yang mengintegrasikan fisika arus lalu lintas. | Model diterapkan pada data lalu lintas dunia nyata dari Distrik Yizhuang, Beijing, tetapi abstrak tidak secara eksplisit mencirikan data atau konteks studi sebagai perkotaan. | Fokus peramalan pada judul dan metode spatio-temporal graph neural network tercermin langsung dalam abstrak, yang menjelaskan PG-STGNN untuk prediksi arus lalu lintas. Hasil yang dilaporkan adalah MAPE 9.452%, MAE 2.485, dan RMSE 4.364, dengan penurunan MAPE dibandingkan model pembanding; ini merupakan perbandingan kinerja prediksi, bukan bukti adanya efek kausal, dan ukuran arus lalu lintas serta horizon peramalan tidak disebutkan. Studi ini menggunakan data dunia nyata dari Distrik Yizhuang, Beijing, tetapi abstrak tidak secara eksplisit menyatakan bahwa konteks sampel tersebut adalah perkotaan. |
| P1 | Arus lalu lintas di seluruh kota adalah target prediksi yang dinyatakan; abstrak melaporkan evaluasi MAE dan RMSE, tetapi tidak menjelaskan variabel target atau pengukurannya secara spesifik. | Metodenya adalah arsitektur hibrida end-to-end yang menggabungkan Graph Attention Networks dengan Temporal Convolutional Networks, serta sebuah modul interaksi tambahan. | Cakupan yang dinyatakan adalah arus lalu lintas di seluruh kota, dan eksperimen menggunakan empat dataset publik; abstrak tidak menjelaskan kondisi pengambilan sampel perkotaan pada dataset tersebut. | Cakupan yang dinyatakan dalam studi ini adalah peramalan arus lalu lintas di seluruh kota, dan studi tersebut melaporkan MAE serta RMSE yang lebih rendah daripada 11 baseline pada empat dataset. Kutipan ini memberikan peningkatan relatif, tetapi tidak mencantumkan nilai absolut atau nilai per dataset, dan perbandingan benchmark ini tidak membuktikan efek kausal; kondisi pengambilan sampel perkotaan yang spesifik pada dataset juga belum terverifikasi. |
| P3 | Sensor lalu lintas dan ruas jalan membentuk graf, sedangkan kinerja prediksi diukur dengan MAE, RMSE, dan MAPE; variabel spesifik yang diprediksi tidak disebutkan sebagai arus lalu lintas. | Pendekatan ini secara eksplisit menggunakan ST-GNN, dengan konvolusi graf untuk fitur spasial dan jaringan rekuren untuk urutan temporal. | Lingkungan perkotaan yang kompleks disebut sebagai konteks untuk ketahanan metode yang diklaim, tetapi kondisi spesifik evaluasi dataset tidak dijelaskan. | Abstrak menjelaskan prediksi lalu lintas menggunakan model graf spasi-temporal, tetapi tidak menyebutkan bahwa target prediksi yang dievaluasi adalah arus lalu lintas, sehingga kinerja khusus untuk arus belum terverifikasi. Pada METR-LA, abstrak melaporkan MAE 2.82, RMSE 4.80, dan MAPE 3.41%, serta menyatakan bahwa model mengungguli baseline sekitar 20%; satuan MAE/RMSE dan horizon prediksi tidak disebutkan, dan perbandingan benchmark ini tidak membuktikan adanya efek kausal. Abstrak menyebut lingkungan perkotaan yang kompleks sebagai konteks, tetapi tidak merinci kondisi evaluasinya. |

ID paper merujuk ke kutipan di bawah. Jangan membandingkan angka antarstudi tanpa memeriksa kesetaraan metrik, populasi, dan kondisi pengujian.

## Matriks literatur

| Paper | Fokus | Objek | Metode | Konteks | Bukti | Relevansi |
|---|---:|---:|---:|---:|---:|---|
| P5 | 100% | 100% | 100% | — | 85% | 100% · relevant |
| P4 | 100% | 100% | 100% | 75% | 100% | 96.25% · relevant |
| P2 | 100% | 75% | 100% | 50% | 100% | 85% · relevant |
| P1 | 100% | 75% | 75% | 75% | 100% | 83.75% · relevant |
| P3 | 50% | 50% | 100% | 75% | 100% | 63.75% · partially relevant |

Bobot fokus/objek/metode/konteks: 35/30/20/15. Skor = poin berbobot dibagi bobot yang bisa dinilai. Tanda — bukan nol. Minimal 60% dari bobot yang diminta dan bukti fokus atau objek. Relevansi ≥75% menunjukkan kecocokan topik, bukan bukti semua syarat terpenuhi atau hasil pengukuran performa.

Cakupan bukti per aspek = jumlah abstrak dengan skor numerik (termasuk nol) dibagi seluruh abstrak yang diperiksa untuk aspek itu. Abstrak tanpa bukti tetap termasuk penyebut.

| Aspek | Dengan bukti / diperiksa | ID dengan bukti | Kecocokan ≥75% |
|---|---:|---|---:|
| focus | 5/5 (100%) | P1, P2, P3, P4, P5 | 4 |
| object | 5/5 (100%) | P1, P2, P3, P4, P5 | 4 |
| method | 5/5 (100%) | P1, P2, P3, P4, P5 | 5 |
| context | 4/5 (80%) | P1, P2, P3, P4 | 3 |

## Kandidat celah penelitian

Setiap aspek yang dinilai memiliki setidaknya satu kecocokan kuat. Ini tidak berarti semua aspek terpenuhi sekaligus dalam satu paper. Saran berikut adalah uji lanjutan, bukan klaim kebaruan.

**Langkah berikutnya**

Pertanyaan penelitian: Seberapa konsisten STGNN meramalkan arus lalu lintas perkotaan di berbagai lokasi dan horizon prediksi dibandingkan dengan model pembanding yang sama? Uji praktis: Evaluasi STGNN dan baseline yang sama pada beberapa dataset perkotaan, termasuk Dublin, METR-LA, dan Yizhuang, dengan pembagian waktu latih-uji dan horizon prediksi yang seragam. Laporkan MAE, RMSE, dan MAPE untuk setiap dataset dan horizon, beserta satuan target dan interval ketidakpastian. Uji ini memeriksa ketahanan hasil yang ada, karena sebagian bukti hanya melaporkan keunggulan secara umum atau tidak menyertakan metrik dan hasil untuk setiap dataset.

## Bukti dan sumber
Nilai pengukuran yang tidak dilaporkan dalam abstrak tidak diketahui. Persentase kecocokan judul bukan hasil studi.

Kriteria yang sama digunakan untuk semua paper. Kutipan di bawah mendukung penilaian topik, bukan perbandingan hasil eksperimen antarstudi.

- **focus**: traffic flow forecasting
- **object**: traffic flow
- **method**: spatio-temporal graph neural networks
- **context**: urban areas

### P5 · Graph Neural Networks and Open-Government Data to Forecast Traffic Flow (2023)

<https://openalex.org/W4362733507>

85 / 85 = 100%. Belum terverifikasi: context.

**Hasil studi dari abstrak**

> Our evaluation of the forecasting models shows that both GNN models outperform the two baseline models—Historical Average and Autoregressive Integrated Moving Average—in terms of prediction performance.

**Kutipan pendukung**

> Traffic forecasting has been an important area of research for several decades, with significant implications for urban traffic planning, management, and control. \[…\] Additionally, public authorities around the world have started providing real-time traffic data as open-government data (OGD). \[…\] This large volume of dynamic and high-value data can open new avenues for creating innovative algorithms, services, and applications. \[…\] In this paper, we investigate the use of traffic OGD with advanced deep-learning algorithms.

focus: Studi ini menggunakan model untuk memprediksi arus lalu lintas. · object: Arus lalu lintas menjadi target prediksi, dengan menggunakan data lalu lintas pemerintahan terbuka secara real-time. · method: Studi ini menggunakan dua model GNN: the Temporal Graph Convolutional Network dan Diffusion Convolutional Recurrent Neural Network.

> P5 · S6 (focus, object, method): Specifically, we deploy two GNN models—the Temporal Graph Convolutional Network and Diffusion Convolutional Recurrent Neural Network—to predict traffic flow based on real-time traffic OGD.

### P4 · Spatio-Temporal Graph Neural Network for Predicting Urban Traffic Flow (2025)

<https://openalex.org/W4416788243>

96.25 / 100 = 96.25%.

**Hasil studi dari abstrak**

> In this regard, the present study developed a traffic flow prediction framework based on Spatio-Temporal Graph Convolutional Network (STGCN) model on Dublin City traffic data collected from SCATS. \[…\] The results show that the performance of STGCN is found to be better than the SVR in the majority of the cases. \[…\] The experiments on real traffic data show the advantages of graph neural networks, demonstrating the potential and promising capability of the proposed framework for multi-step traffic flow prediction.

**Kutipan pendukung**

> Despite this, traffic is still a huge problem in most cities, wasting both time and resources, while also damaging our environment.

focus: Studi ini mengembangkan kerangka kerja untuk prediksi arus lalu lintas multi-langkah.

> P4 · S8 (focus): The experiments on real traffic data show the advantages of graph neural networks, demonstrating the potential and promising capability of the proposed framework for multi-step traffic flow prediction.

object: Arus lalu lintas merupakan target prediksi yang dinyatakan, dengan menggunakan data lalu lintas Dublin City; variabel arus atau pengukurannya secara spesifik tidak disebutkan. · method: Kerangka kerja ini menggunakan Spatio-Temporal Graph Convolutional Network (STGCN), sebuah pendekatan jaringan saraf graf. · context: Konteks data yang dinyatakan dalam studi ini adalah data lalu lintas dari Dublin City, konteks perkotaan tertentu dan bukan beberapa wilayah perkotaan.

> P4 · S6 (object, method, context): In this regard, the present study developed a traffic flow prediction framework based on Spatio-Temporal Graph Convolutional Network (STGCN) model on Dublin City traffic data collected from SCATS.

### P2 · Urban intersection traffic flow prediction: A physics-guided stepwise framework utilizing spatio-temporal graph neural network algorithms (2025)

<https://openalex.org/W4407397950>

85 / 100 = 85%.

**Hasil studi dari abstrak**

> Compared to traditional models such as ARIMA, KNN, and Random Forest, PG-STGNN significantly improves prediction accuracy, achieving MAPE reductions of 19.9%, 18.6%, 6.1%, 20.7%, 5.0%, 1.8%, and 1.1% against KNN, ARIMA, RF, BP, T-GCN, STGCN, and ST-ED-RMGC, respectively. \[…\] With the lowest MAPE (9.452%), MAE (2.485), and RMSE (4.364), PG-STGNN demonstrates superior prediction performance.

**Kutipan pendukung**

> Accurate traffic flow forecasting at urban intersections is critical for optimizing transportation infrastructure and reducing congestion. \[…\] PG-STGNN adopts a stepwise approach, addressing key performance metrics like queue formation and signal timing complexities at intersections. \[…\] These results underscore its potential to provide reliable short-term traffic forecasts, offering essential insights for the strategic planning and management of urban intelligent transportation systems.

focus: Kerangka kerja ini secara eksplisit dirancang untuk prediksi arus lalu lintas. · object: Arus lalu lintas disebut sebagai target prediksi, yang dievaluasi melalui metrik kinerja prediksi; abstrak tidak menjelaskan ukuran arus tertentu atau satuannya.

> P2 · S2 (focus, object): This manuscript introduces a novel framework, the Physics-Guided Spatio-Temporal Graph Neural Network (PG-STGNN), specifically designed for traffic flow prediction.

method: PG-STGNN yang diusulkan diidentifikasi sebagai spatio-temporal graph neural network yang mengintegrasikan fisika arus lalu lintas.

> P2 · S3 (method): By integrating the principles of traffic flow physics with advanced spatio-temporal graph neural network algorithms, the framework captures complex spatio-temporal dependencies in traffic networks.

context: Model diterapkan pada data lalu lintas dunia nyata dari Distrik Yizhuang, Beijing, tetapi abstrak tidak secara eksplisit mencirikan data atau konteks studi sebagai perkotaan.

> P2 · S5 (context): To validate its effectiveness, the model was applied to real-world traffic data from the Yizhuang District of Beijing.

### P1 · Spatio-Temporal Urban Traffic Flow Forecasting via Attention-Enhanced Graph Neural Networks and Temporal Convolutional Networks (2025)

<https://openalex.org/W7117450420>

83.75 / 100 = 83.75%.

**Hasil studi dari abstrak**

> Extensive experiments on four public datasets (METR-LA, PEMS-BAY, PEMS-D4 and PEMS-D8) demonstrate that our model surpasses 11 state-of-the-art baselines by 4.3 %–9.7 % in MAE and 6.2 %–12.4 % in RMSE while training 2.1× faster and consuming 37 % fewer parameters than the best competitor. \[…\] Ablation studies, transferability tests and visual analytics confirm the contribution of each component and the interpretability of learned attention weights.

**Kutipan pendukung**

> GAT adaptively learns time-varying node-pair importance, releasing the model from fixed spatial priors; meanwhile, stacked dilated TCNs capture multi-horizon temporal patterns with exponentially growing receptive fields and fully parallel training. \[…\] A lightweight yet effective Spatio-Temporal Interaction Module (STIM) further fuses spatial and temporal representations through a gating mechanism. \[…\] The proposed paradigm offers a new, efficient and accurate solution for large-scale traffic prediction and generic spatio-temporal mining.

focus: Tujuan yang dinyatakan adalah meramalkan arus lalu lintas di seluruh kota secara akurat, dengan hasil perbandingan peramalan yang dilaporkan pada empat dataset. · object: Arus lalu lintas di seluruh kota adalah target prediksi yang dinyatakan; abstrak melaporkan evaluasi MAE dan RMSE, tetapi tidak menjelaskan variabel target atau pengukurannya secara spesifik. · context: Cakupan yang dinyatakan adalah arus lalu lintas di seluruh kota, dan eksperimen menggunakan empat dataset publik; abstrak tidak menjelaskan kondisi pengambilan sampel perkotaan pada dataset tersebut.

> P1 · S1 (focus, object, context): Accurate forecasting of city-wide traffic flow is pivotal for intelligent transportation systems, yet it remains nontrivial due to highly non-linear spatio-temporal couplings.

method: Metodenya adalah arsitektur hibrida end-to-end yang menggabungkan Graph Attention Networks dengan Temporal Convolutional Networks, serta sebuah modul interaksi tambahan.

> P1 · S3 (method): To bridge these gaps, we propose an end-to-end hybrid architecture that synergizes Graph Attention Networks (GAT) with Temporal Convolutional Networks (TCN).

### P3 · Urban Traffic Flow Prediction: A Method Based on Spatio-Temporal Graph Neural Networks (2026)

<https://openalex.org/W7151558573>

63.75 / 100 = 63.75%.

**Hasil studi dari abstrak**

> By modeling traffic sensors as graph nodes and road segments as edges, the proposed model integrates graph convolutional operations for spatial feature extraction and recurrent neural networks, such as LSTM, for temporal sequence handling. \[…\] The model is evaluated on the METR-LA dataset, demonstrating superior performance with Mean Absolute Error (MAE) of 2.82, Root Mean Squared Error (RMSE) of 4.80, and Mean Absolute Percentage Error (MAPE) of 3.41%, outperforming baseline methods like LSTM and ARIMA by approximately 20%. \[…\] Ablation studies confirm the efficacy of key components, including the graph module and temporal attention. \[…\] This framework not only achieves high prediction accuracy but also scales efficiently for real-time applications.

**Kutipan pendukung**

> Urban traffic flow prediction is a critical component of intelligent transportation systems, enabling efficient traffic management, congestion mitigation, and enhanced urban planning.

focus: Abstrak menjelaskan prediksi lalu lintas dan melaporkan kinerja prediksi, tetapi tidak memastikan bahwa target yang dievaluasi adalah arus lalu lintas. · object: Sensor lalu lintas dan ruas jalan membentuk graf, sedangkan kinerja prediksi diukur dengan MAE, RMSE, dan MAPE; variabel spesifik yang diprediksi tidak disebutkan sebagai arus lalu lintas.

> P3 · S5 (focus, object): The model is evaluated on the METR-LA dataset, demonstrating superior performance with Mean Absolute Error (MAE) of 2.82, Root Mean Squared Error (RMSE) of 4.80, and Mean Absolute Percentage Error (MAPE) of 3.41%, outperforming baseline methods like LSTM and ARIMA by approximately 20%.

method: Pendekatan ini secara eksplisit menggunakan ST-GNN, dengan konvolusi graf untuk fitur spasial dan jaringan rekuren untuk urutan temporal.

> P3 · S2 (method): This paper presents a novel approach utilizing Spatio-Temporal Graph Neural Networks (ST-GNN) to capture both spatial dependencies and temporal dynamics in traffic networks.

context: Lingkungan perkotaan yang kompleks disebut sebagai konteks untuk ketahanan metode yang diklaim, tetapi kondisi spesifik evaluasi dataset tidak dijelaskan.

> P3 · S4 (context): An attention mechanism is incorporated to prioritize relevant features, improving robustness against noisy data in complex urban environments.
