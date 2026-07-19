# JakBar RoadSafe GIS 2026

Aplikasi Web GIS keselamatan jalan untuk **Kota Administrasi Jakarta Barat**, dengan periode analisis yang dikunci pada **1 Januari–30 Juni 2026**. Proyek dibuat mengikuti konsep umum aplikasi Web GIS operasional—peta, data insiden, statistik, dan laporan—namun dikembangkan menjadi dashboard satu halaman yang lebih lengkap dan transparan terhadap kualitas data.

## Catatan penting mengenai data

Tidak ditemukan dataset terbuka pemerintah yang dapat diunduh publik dan berisi **seluruh titik kecelakaan Jakarta Barat per bulan, Januari–Juni 2026**, lengkap dengan koordinat, jenis, dan korban. Karena itu aplikasi sengaja memisahkan:

1. `TERVERIFIKASI_PUBLIK` — kejadian yang dapat dilacak ke publikasi Polri/ANTARA yang mengutip kepolisian. Ini **bukan sensus lengkap**.
2. `SIMULASI` — data sintetis untuk memperlihatkan semua kelas frekuensi dan menguji filter, heatmap, grafik, serta ekspor. Data ini tidak boleh dikutip sebagai statistik resmi.
3. `IMPOR_RESMI` / `INPUT_PENGGUNA` — data CSV resmi atau input lokal pengguna. Untuk penggunaan lembaga, gantikan data simulasi dengan ekspor berizin dari Satlantas/IRSMS.

Dashboard selalu menampilkan label status pada setiap rekaman dan peringatan bahwa angka yang muncul adalah hasil dataset/filter aktif.

## Fitur

- Fokus wilayah Jakarta Barat dan delapan kecamatan.
- Periode input/filter dibatasi Januari–Juni 2026.
- Peta Leaflet dengan OpenStreetMap, Carto Light/Dark, dan Esri Imagery.
- Batas kecamatan resmi dari DPMPTSP DKI Jakarta melalui ArcGIS FeatureServer saat jaringan tersedia.
- Fallback GeoJSON sederhana jika layanan resmi tidak dapat diakses; status sumber batas tampil di sidebar.
- Marker berwarna menurut dampak, klaster marker, heatmap, dan choropleth kecamatan.
- Kelas frekuensi/dampak: rendah, sedang, tinggi, sangat tinggi.
- Filter tanggal, kecamatan, dampak, jenis, kelompok waktu, dan pencarian teks.
- KPI korban dan hotspot sampel.
- Grafik tren bulanan, kecamatan, dampak, jenis, jam kejadian, serta matriks bulan × kecamatan.
- Tabel dengan sortir, pagination, dan drawer detail sumber/verifikasi.
- Fasilitas tanggap darurat dan perhitungan fasilitas terdekat dengan jarak garis lurus.
- Impor CSV dengan validasi tanggal, kecamatan, dan koordinat.
- Ekspor CSV, JSON, serta mode cetak.
- Form tambah data yang disimpan pada `localStorage`.
- Mode gelap dan desain responsif.
- Skrip validasi dataset bawaan.

## Menjalankan di Visual Studio Code

Pastikan Node.js versi 18 atau lebih baru terpasang.

```bash
# 1. Buka folder proyek di VS Code
cd jakbar-road-safety-gis

# 2. Instal dependensi
npm install

# 3. Validasi data bawaan
npm run validate

# 4. Jalankan mode pengembangan
npm run dev
```

Buka alamat yang tampil di terminal, biasanya `http://localhost:5173`.

Jangan membuka `index.html` langsung melalui `file://`, karena browser akan memblokir pemuatan JSON lokal. Gunakan Vite melalui `npm run dev` atau ekstensi server lokal.

## Build produksi

```bash
npm run build
npm run preview
```

Hasil build berada di folder `dist/`. Folder tersebut dapat dipasang ke Vercel, Netlify, Cloudflare Pages, atau server statis lain.

## Struktur proyek

```text
jakbar-road-safety-gis/
├─ index.html
├─ package.json
├─ vite.config.js
├─ src/
│  ├─ main.js
│  └─ styles.css
├─ public/data/
│  ├─ accidents-verified.json
│  ├─ accidents-demo.json
│  ├─ districts-fallback.geojson
│  └─ import-template.csv
├─ scripts/
│  └─ validate-data.mjs
├─ DATA_DICTIONARY.md
└─ README.md
```

## Cara menggunakan data resmi

1. Dapatkan ekspor berizin dari instansi pemilik data.
2. Hapus nama, nomor polisi, nomor telepon, NIK, atau data pribadi lain yang tidak diperlukan.
3. Samakan kolom dengan `public/data/import-template.csv`.
4. Gunakan `record_status=IMPOR_RESMI`.
5. Pastikan koordinat berada di Jakarta Barat dan tanggal berada dalam periode aplikasi.
6. Impor melalui menu **Data Kecelakaan → Impor CSV**.
7. Pilih mode **Impor resmi/pengguna saja** agar data simulasi dan publik tidak ikut dihitung.

Data impor browser tersimpan di `localStorage`. Untuk sistem multi-pengguna, pindahkan penyimpanan ke backend/database dengan autentikasi dan audit log.

## Metode klasifikasi kerawanan

Untuk setiap kecamatan:

```text
skor = jumlah kejadian
       + (5 × korban meninggal)
       + (3 × korban luka berat)
       + (1 × korban luka ringan)
```

Skor dari delapan kecamatan kemudian dibagi dengan kuartil Q1, median, dan Q3 menjadi rendah, sedang, tinggi, dan sangat tinggi. Ini adalah **kelas relatif untuk visualisasi**, bukan ambang baku dari Polri atau pemerintah.

## Sumber yang ditanamkan dalam aplikasi

- BPS Kota Jakarta Barat, *Kota Jakarta Barat Dalam Angka 2026*: https://jakbarkota.bps.go.id/id/publication/2026/02/27/63838c833cc89e066a933024/kota-jakarta-barat-dalam-angka-2026.html
- DPMPTSP DKI Jakarta, FeatureServer batas kecamatan: https://gis-dpmptsp.jakarta.go.id/arcgis/rest/services/Hosted/Batas_Administrasi_Kecamatan_Jakarta/FeatureServer/0
- Korlantas Polri, konteks kecelakaan akibat jalan berlubang Januari 2026: https://korlantas.polri.go.id/jalan-berlubang-di-musim-hujan-januari-2026-ditlantas-polda-metro-jaya-catat-27-kecelakaan/
- ANTARA dan MediaHub Polri, sumber kejadian per rekaman; URL lengkap tersedia pada `accidents-verified.json` dan drawer detail aplikasi.

## Batasan teknis

- Koordinat beberapa kejadian publik adalah pendekatan landmark/ruas jalan karena sumber tidak memuat koordinat olah TKP. Kualitas koordinat dijelaskan per rekaman.
- Jarak fasilitas tanggap darurat memakai rumus Haversine, bukan waktu tempuh jalan.
- Basemap, batas resmi, dan tautan sumber memerlukan internet.
- Dataset simulasi dibuat untuk demonstrasi UI, bukan pemodelan risiko atau pengambilan keputusan kebijakan.

## Keamanan dan privasi

Jangan memasukkan data pribadi korban/pelaku ke aplikasi publik. Untuk implementasi produksi, tambahkan backend, autentikasi berbasis peran, validasi server, enkripsi, pencatatan audit, backup, dan kebijakan retensi data.
