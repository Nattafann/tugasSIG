# Kamus Data

| Kolom | Tipe | Wajib | Keterangan |
|---|---|---:|---|
| `id` | string | Ya | ID unik rekaman. |
| `record_status` | enum | Ya | `TERVERIFIKASI_PUBLIK`, `SIMULASI`, `IMPOR_RESMI`, atau `INPUT_PENGGUNA`. |
| `date` | `YYYY-MM-DD` | Ya | Harus 1 Januari–30 Juni 2026. |
| `time` | `HH:MM` / kosong | Tidak | Waktu lokal WIB. |
| `district` | enum | Ya | Salah satu dari delapan kecamatan Jakarta Barat. |
| `subdistrict` | string | Tidak | Kelurahan. |
| `location` | string | Ya | Nama ruas jalan/landmark. |
| `lat` | number | Ya | Latitude WGS84. |
| `lng` | number | Ya | Longitude WGS84. |
| `coordinate_quality` | string | Ya | GPS, geocoding, atau perkiraan landmark. |
| `severity` | enum | Ya | `Fatal`, `Luka Berat`, `Luka Ringan`, atau `Kerusakan Material`. |
| `accident_type` | string | Ya | Jenis kecelakaan. |
| `cause` | string | Tidak | Dugaan penyebab; jangan dinyatakan final sebelum hasil penyelidikan. |
| `vehicles` | array / teks `|` | Tidak | Kendaraan terlibat, misalnya `Sepeda Motor|Truk`. |
| `weather` | string | Tidak | Kondisi cuaca. |
| `road_condition` | string | Tidak | Kondisi/tipe jalan. |
| `fatalities` | integer ≥ 0 | Ya | Korban meninggal. |
| `serious_injuries` | integer ≥ 0 | Ya | Korban luka berat. |
| `minor_injuries` | integer ≥ 0 | Ya | Korban luka ringan. |
| `material_loss_idr` | number / kosong | Tidak | Estimasi kerugian rupiah. |
| `description` | string | Tidak | Kronologi ringkas. |
| `source_name` | string | Ya | Pemilik dokumen/publikasi. |
| `source_url` | URL / kosong | Tidak | Tautan bukti publik atau sistem sumber. |
| `verification_note` | string | Ya | Batasan dan status verifikasi. |

## Delapan kecamatan

Cengkareng, Grogol Petamburan, Kalideres, Kebon Jeruk, Kembangan, Palmerah, Taman Sari, dan Tambora.

## Aturan validasi minimum

- ID tidak boleh duplikat.
- Tanggal harus berada dalam periode aplikasi.
- Latitude/longitude harus numerik dan masuk rentang Jakarta.
- Nilai korban tidak boleh negatif.
- Data simulasi harus tetap berstatus `SIMULASI`.
- Data resmi sebaiknya memuat nomor dokumen internal di `verification_note`, tanpa mengekspos identitas pribadi.
