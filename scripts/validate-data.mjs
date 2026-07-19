import { readFile } from 'node:fs/promises';

const files = [
  ['public/data/accidents-verified.json', false],
  ['public/data/accidents-demo.json', true],
];
const districts = new Set(['Cengkareng','Grogol Petamburan','Kalideres','Kebon Jeruk','Kembangan','Palmerah','Taman Sari','Tambora']);
const severities = new Set(['Fatal','Luka Berat','Luka Ringan','Kerusakan Material']);
let errors = 0;

for (const [path, isDemo] of files) {
  const rows = JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'));
  const ids = new Set();
  for (const [index, row] of rows.entries()) {
    const ref = `${path} baris ${index + 1}`;
    const fail = (message) => { console.error(`✗ ${ref}: ${message}`); errors += 1; };
    if (!row.id || ids.has(row.id)) fail('ID kosong atau duplikat.');
    ids.add(row.id);
    if (!/^2026-(0[1-6])-\d{2}$/.test(row.date || '')) fail('Tanggal harus Januari–Juni 2026.');
    if (!districts.has(row.district)) fail(`Kecamatan tidak valid: ${row.district}`);
    if (!severities.has(row.severity)) fail(`Dampak tidak valid: ${row.severity}`);
    if (!Number.isFinite(Number(row.lat)) || !Number.isFinite(Number(row.lng))) fail('Koordinat tidak valid.');
    if (Number(row.lat) < -6.35 || Number(row.lat) > -6.0 || Number(row.lng) < 106.55 || Number(row.lng) > 106.95) fail('Koordinat di luar rentang pemeriksaan Jakarta.');
    for (const key of ['fatalities','serious_injuries','minor_injuries']) if (Number(row[key]) < 0) fail(`${key} tidak boleh negatif.`);
    if (isDemo && row.record_status !== 'SIMULASI') fail('Dataset demo harus berstatus SIMULASI.');
    if (!isDemo && row.record_status !== 'TERVERIFIKASI_PUBLIK') fail('Dataset publik harus berstatus TERVERIFIKASI_PUBLIK.');
  }
  console.log(`✓ ${path}: ${rows.length} rekaman diperiksa.`);
}

if (errors) {
  console.error(`\nValidasi gagal dengan ${errors} kesalahan.`);
  process.exit(1);
}
console.log('\nSemua dataset valid.');
