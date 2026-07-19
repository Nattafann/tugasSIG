import './styles.css';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import 'leaflet.heat';
import Chart from 'chart.js/auto';
import Papa from 'papaparse';

const PERIOD_START = '2026-01-01';
const PERIOD_END = '2026-06-30';
const DISTRICTS = ['Cengkareng','Grogol Petamburan','Kalideres','Kebon Jeruk','Kembangan','Palmerah','Taman Sari','Tambora'];
const MONTHS = [
  ['2026-01','Jan'],['2026-02','Feb'],['2026-03','Mar'],['2026-04','Apr'],['2026-05','Mei'],['2026-06','Jun'],
];
const SEVERITIES = ['Fatal','Luka Berat','Luka Ringan','Kerusakan Material'];
const STATUS = {
  TERVERIFIKASI_PUBLIK: { label: 'Publik terverifikasi', className: 'status-verified' },
  SIMULASI: { label: 'Simulasi', className: 'status-demo' },
  IMPOR_RESMI: { label: 'Impor resmi', className: 'status-official' },
  INPUT_PENGGUNA: { label: 'Input pengguna', className: 'status-official' },
};
const SEVERITY_META = {
  'Fatal': { color: '#dc2626', className: 'severity-fatal' },
  'Luka Berat': { color: '#f97316', className: 'severity-serious' },
  'Luka Ringan': { color: '#eab308', className: 'severity-minor' },
  'Kerusakan Material': { color: '#64748b', className: 'severity-material' },
};
const RISK_COLORS = { low:'#22c55e', medium:'#eab308', high:'#f97316', 'very-high':'#dc2626', none:'#94a3b8' };
const RISK_LABELS = { low:'Rendah', medium:'Sedang', high:'Tinggi', 'very-high':'Sangat tinggi', none:'Tidak ada data' };
const OFFICIAL_BOUNDARY_URL = "https://gis-dpmptsp.jakarta.go.id/arcgis/rest/services/Hosted/Batas_Administrasi_Kecamatan_Jakarta/FeatureServer/0/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&f=geojson";

const FACILITIES = [
  { name:'RSUD Cengkareng', type:'Rumah sakit', lat:-6.1427, lng:106.7348, note:'Bumi Cengkareng Indah' },
  { name:'RSUD Kalideres', type:'Rumah sakit', lat:-6.1378, lng:106.7018, note:'Kecamatan Kalideres' },
  { name:'RSUD Kembangan', type:'Rumah sakit', lat:-6.1958, lng:106.7390, note:'Jl. Topas Raya' },
  { name:'RS Sumber Waras', type:'Rumah sakit', lat:-6.1665, lng:106.7970, note:'Grogol Petamburan' },
  { name:'Polres Metro Jakarta Barat', type:'Kepolisian', lat:-6.1647, lng:106.7659, note:'Kawasan Daan Mogot' },
];

const state = {
  verified: [],
  demo: [],
  local: [],
  filtered: [],
  boundaries: null,
  boundarySource: 'fallback',
  maps: {},
  charts: {},
  page: 1,
  perPage: 12,
  sort: { key:'date', direction:'desc' },
};

const $ = (id) => document.getElementById(id);
const els = {};

function cacheElements() {
  [
    'filter-mode','filter-start','filter-end','filter-district','filter-severity','filter-type','filter-timeband','filter-search',
    'dataset-badge','boundary-status','kpi-records','kpi-records-note','kpi-fatalities','kpi-serious','kpi-minor','kpi-hotspot','kpi-hotspot-note',
    'district-ranking','recent-records','table-summary','page-info','page-prev','page-next','map-summary','matrix-table','vehicle-list','quality-metrics',
    'detail-drawer','drawer-backdrop','drawer-title','drawer-content','record-dialog','record-form','toast','import-result','global-alert','sidebar','page-title'
  ].forEach((id) => { els[id.replaceAll('-','_')] = $(id); });
}

function esc(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));
}
function toNumber(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
function normalizeRecord(record, index = 0) {
  const vehicles = Array.isArray(record.vehicles)
    ? record.vehicles
    : String(record.vehicles || '').split('|').map((v) => v.trim()).filter(Boolean);
  return {
    id: record.id || `LOCAL-${Date.now()}-${index}`,
    record_status: record.record_status || 'INPUT_PENGGUNA',
    date: record.date || '',
    time: record.time || null,
    district: record.district || 'Tidak diketahui',
    subdistrict: record.subdistrict || null,
    location: record.location || 'Lokasi tidak tersedia',
    lat: toNumber(record.lat, NaN),
    lng: toNumber(record.lng, NaN),
    coordinate_quality: record.coordinate_quality || 'Tidak dijelaskan',
    severity: SEVERITIES.includes(record.severity) ? record.severity : 'Kerusakan Material',
    accident_type: record.accident_type || 'Tidak diklasifikasikan',
    cause: record.cause || 'Tidak diketahui',
    vehicles,
    weather: record.weather || 'Tidak diketahui',
    road_condition: record.road_condition || 'Tidak diketahui',
    fatalities: Math.max(0, toNumber(record.fatalities)),
    serious_injuries: Math.max(0, toNumber(record.serious_injuries)),
    minor_injuries: Math.max(0, toNumber(record.minor_injuries)),
    material_loss_idr: record.material_loss_idr === null || record.material_loss_idr === '' ? null : Math.max(0, toNumber(record.material_loss_idr)),
    description: record.description || '',
    source_name: record.source_name || 'Tidak dicantumkan',
    source_url: record.source_url || null,
    verification_note: record.verification_note || '',
  };
}
function inPeriod(dateString) { return dateString >= PERIOD_START && dateString <= PERIOD_END; }
function formatDate(dateString) {
  if (!dateString) return 'Tidak tersedia';
  return new Intl.DateTimeFormat('id-ID', { day:'2-digit', month:'short', year:'numeric' }).format(new Date(`${dateString}T00:00:00`));
}
function formatRupiah(value) {
  if (value === null || value === undefined) return 'Tidak tersedia';
  return new Intl.NumberFormat('id-ID', { style:'currency', currency:'IDR', maximumFractionDigits:0 }).format(value);
}
function getStatusMeta(status) { return STATUS[status] || STATUS.INPUT_PENGGUNA; }
function getSeverityMeta(severity) { return SEVERITY_META[severity] || SEVERITY_META['Kerusakan Material']; }
function impactScore(record) { return 1 + record.fatalities * 5 + record.serious_injuries * 3 + record.minor_injuries; }
function timeBand(time) {
  if (!time || !/^\d{2}:\d{2}/.test(time)) return 'unknown';
  const hour = Number(time.slice(0,2));
  if (hour <= 5) return 'dawn';
  if (hour <= 10) return 'morning';
  if (hour <= 15) return 'day';
  if (hour <= 18) return 'evening';
  return 'night';
}
function quantile(sorted, q) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  return sorted[base + 1] !== undefined ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base];
}
function districtMetrics(records) {
  const metrics = Object.fromEntries(DISTRICTS.map((name) => [name, { name, count:0, score:0, fatalities:0, serious:0, minor:0 }]));
  records.forEach((r) => {
    if (!metrics[r.district]) metrics[r.district] = { name:r.district, count:0, score:0, fatalities:0, serious:0, minor:0 };
    const m = metrics[r.district];
    m.count += 1; m.score += impactScore(r); m.fatalities += r.fatalities; m.serious += r.serious_injuries; m.minor += r.minor_injuries;
  });
  const scores = Object.values(metrics).map((m) => m.score).sort((a,b) => a-b);
  const q1 = quantile(scores,.25), q2 = quantile(scores,.5), q3 = quantile(scores,.75);
  Object.values(metrics).forEach((m) => {
    if (m.score === 0) m.risk = 'none';
    else if (m.score <= q1) m.risk = 'low';
    else if (m.score <= q2) m.risk = 'medium';
    else if (m.score <= q3) m.risk = 'high';
    else m.risk = 'very-high';
  });
  return metrics;
}
function allRecordsForMode(mode) {
  if (mode === 'verified') return [...state.verified];
  if (mode === 'demo') return [...state.demo];
  if (mode === 'official') return [...state.local];
  return [...state.verified, ...state.demo, ...state.local];
}
function applyFilters() {
  let start = els.filter_start.value || PERIOD_START;
  let end = els.filter_end.value || PERIOD_END;
  if (start < PERIOD_START) start = PERIOD_START;
  if (end > PERIOD_END) end = PERIOD_END;
  if (start > end) { [start,end] = [end,start]; els.filter_start.value = start; els.filter_end.value = end; }
  const district = els.filter_district.value;
  const severity = els.filter_severity.value;
  const type = els.filter_type.value;
  const band = els.filter_timeband.value;
  const query = els.filter_search.value.trim().toLowerCase();
  state.filtered = allRecordsForMode(els.filter_mode.value).filter((r) => {
    if (!inPeriod(r.date) || r.date < start || r.date > end) return false;
    if (district !== 'all' && r.district !== district) return false;
    if (severity !== 'all' && r.severity !== severity) return false;
    if (type !== 'all' && r.accident_type !== type) return false;
    if (band !== 'all' && timeBand(r.time) !== band) return false;
    if (query) {
      const haystack = [r.location,r.district,r.subdistrict,r.accident_type,r.cause,...r.vehicles,r.description].join(' ').toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
  state.page = 1;
  updateDatasetBadge();
  renderAll();
}
function updateDatasetBadge() {
  const mode = els.filter_mode.value;
  const meta = {
    combined: ['Eksplorasi: publik + simulasi','mixed'],
    verified: ['Terverifikasi publik','verified'],
    demo: ['Simulasi eksplorasi','demo'],
    official: ['Impor resmi/pengguna','official'],
  }[mode];
  els.dataset_badge.textContent = meta[0];
  els.dataset_badge.className = `dataset-badge ${meta[1]}`;
}
function resetFilters() {
  els.filter_mode.value = 'combined';
  els.filter_start.value = PERIOD_START;
  els.filter_end.value = PERIOD_END;
  els.filter_district.value = 'all';
  els.filter_severity.value = 'all';
  els.filter_type.value = 'all';
  els.filter_timeband.value = 'all';
  els.filter_search.value = '';
  applyFilters();
}

function renderAll() {
  renderKPIs();
  renderRanking();
  renderRecent();
  renderTable();
  renderMaps();
  renderCharts();
  renderMatrix();
  renderVehicles();
  renderQuality();
}
function renderKPIs() {
  const records = state.filtered;
  const totals = records.reduce((a,r) => {
    a.fatalities += r.fatalities; a.serious += r.serious_injuries; a.minor += r.minor_injuries; return a;
  }, { fatalities:0, serious:0, minor:0 });
  const metrics = Object.values(districtMetrics(records)).sort((a,b) => b.score-a.score || b.count-a.count);
  const hotspot = metrics.find((m) => m.score > 0);
  els.kpi_records.textContent = records.length.toLocaleString('id-ID');
  els.kpi_fatalities.textContent = totals.fatalities.toLocaleString('id-ID');
  els.kpi_serious.textContent = totals.serious.toLocaleString('id-ID');
  els.kpi_minor.textContent = totals.minor.toLocaleString('id-ID');
  els.kpi_hotspot.textContent = hotspot?.name || '–';
  els.kpi_hotspot_note.textContent = hotspot ? `${hotspot.count} rekaman • skor ${hotspot.score}` : 'tidak ada data';
  els.kpi_records_note.textContent = els.filter_mode.value === 'verified' ? 'kasus yang ditemukan publik' : 'sesuai filter, termasuk data contoh bila aktif';
  els.map_summary.innerHTML = `
    <div><strong>${records.length}</strong><span>rekaman</span></div>
    <div><strong>${totals.fatalities}</strong><span>meninggal</span></div>
    <div><strong>${hotspot ? esc(hotspot.name) : '–'}</strong><span>hotspot sampel</span></div>`;
}
function renderRanking() {
  const metrics = Object.values(districtMetrics(state.filtered)).sort((a,b) => b.score-a.score || b.count-a.count);
  const max = Math.max(1, ...metrics.map((m) => m.score));
  els.district_ranking.innerHTML = metrics.map((m) => `
    <div class="ranking-row">
      <span title="${esc(m.name)}">${esc(m.name)}</span>
      <div class="ranking-bar"><span style="width:${Math.round(m.score/max*100)}%"></span></div>
      <span class="risk-pill risk-${m.risk}">${RISK_LABELS[m.risk]}</span>
    </div>`).join('');
}
function renderRecent() {
  const recent = [...state.filtered].sort((a,b) => `${b.date}${b.time||''}`.localeCompare(`${a.date}${a.time||''}`)).slice(0,5);
  els.recent_records.innerHTML = recent.length ? recent.map((r) => `
    <article class="record-card" data-record-id="${esc(r.id)}">
      <time>${formatDate(r.date)} • ${esc(r.time || 'waktu tidak tersedia')}</time>
      <h3>${esc(r.location)}</h3>
      <p>${esc(r.district)} • ${esc(r.severity)}</p>
    </article>`).join('') : '<div class="empty-state">Tidak ada rekaman sesuai filter.</div>';
  els.recent_records.querySelectorAll('[data-record-id]').forEach((el) => el.addEventListener('click', () => showRecord(el.dataset.recordId)));
}

function sortedRecords() {
  const { key, direction } = state.sort;
  return [...state.filtered].sort((a,b) => {
    const av = String(a[key] ?? '').toLowerCase();
    const bv = String(b[key] ?? '').toLowerCase();
    const cmp = av.localeCompare(bv, 'id');
    return direction === 'asc' ? cmp : -cmp;
  });
}
function renderTable() {
  const records = sortedRecords();
  const pages = Math.max(1, Math.ceil(records.length/state.perPage));
  state.page = Math.min(state.page,pages);
  const start = (state.page-1)*state.perPage;
  const rows = records.slice(start,start+state.perPage);
  const tbody = document.querySelector('#accident-table tbody');
  tbody.innerHTML = rows.length ? rows.map((r) => {
    const s = getStatusMeta(r.record_status), sev = getSeverityMeta(r.severity);
    return `<tr>
      <td><strong>${formatDate(r.date)}</strong><small>${esc(r.time || 'Waktu tidak tersedia')}</small></td>
      <td><span class="status-pill ${s.className}">${esc(s.label)}</span></td>
      <td><strong>${esc(r.district)}</strong><small>${esc(r.subdistrict || '')}</small></td>
      <td><strong>${esc(r.location)}</strong><small>${esc(r.coordinate_quality)}</small></td>
      <td><span class="severity-pill ${sev.className}">${esc(r.severity)}</span></td>
      <td><strong>${esc(r.accident_type)}</strong><small>${esc(r.vehicles.join(', ') || 'Tidak diketahui')}</small></td>
      <td><strong>M ${r.fatalities} • LB ${r.serious_injuries} • LR ${r.minor_injuries}</strong><small>${formatRupiah(r.material_loss_idr)}</small></td>
      <td><strong>${esc(r.source_name)}</strong><small>${esc(r.verification_note).slice(0,70)}${r.verification_note.length>70?'…':''}</small></td>
      <td><button class="table-action" data-record-id="${esc(r.id)}">Detail</button></td>
    </tr>`;
  }).join('') : '<tr><td colspan="9"><div class="empty-state">Tidak ada data yang cocok.</div></td></tr>';
  tbody.querySelectorAll('[data-record-id]').forEach((el) => el.addEventListener('click', () => showRecord(el.dataset.recordId)));
  els.table_summary.textContent = `${records.length.toLocaleString('id-ID')} rekaman • halaman ${state.page} dari ${pages}`;
  els.page_info.textContent = `Halaman ${state.page} / ${pages}`;
  els.page_prev.disabled = state.page <= 1;
  els.page_next.disabled = state.page >= pages;
}

function getAllCurrentRecords() { return [...state.verified,...state.demo,...state.local]; }
function showRecord(id) {
  const r = getAllCurrentRecords().find((x) => x.id === id);
  if (!r) return;
  const s = getStatusMeta(r.record_status), sev = getSeverityMeta(r.severity);
  const nearest = nearestFacility(r.lat,r.lng);
  els.drawer_title.textContent = r.location;
  els.drawer_content.innerHTML = `
    <div class="detail-status"><span class="status-pill ${s.className}">${esc(s.label)}</span><span class="severity-pill ${sev.className}">${esc(r.severity)}</span></div>
    <div class="detail-block"><h3>Waktu & lokasi</h3><div class="detail-grid">
      <div><span>Tanggal</span><strong>${formatDate(r.date)}</strong></div><div><span>Waktu</span><strong>${esc(r.time || 'Tidak tersedia')}</strong></div>
      <div><span>Kecamatan</span><strong>${esc(r.district)}</strong></div><div><span>Kelurahan</span><strong>${esc(r.subdistrict || 'Tidak tersedia')}</strong></div>
      <div><span>Latitude</span><strong>${Number.isFinite(r.lat)?r.lat.toFixed(6):'–'}</strong></div><div><span>Longitude</span><strong>${Number.isFinite(r.lng)?r.lng.toFixed(6):'–'}</strong></div>
    </div><p>${esc(r.coordinate_quality)}</p></div>
    <div class="detail-block"><h3>Kronologi ringkas</h3><p>${esc(r.description || 'Tidak tersedia')}</p><div class="detail-grid">
      <div><span>Jenis</span><strong>${esc(r.accident_type)}</strong></div><div><span>Penyebab</span><strong>${esc(r.cause)}</strong></div>
      <div><span>Kendaraan</span><strong>${esc(r.vehicles.join(', ') || 'Tidak diketahui')}</strong></div><div><span>Kondisi jalan</span><strong>${esc(r.road_condition)}</strong></div>
    </div></div>
    <div class="detail-block"><h3>Dampak</h3><div class="detail-grid">
      <div><span>Meninggal</span><strong>${r.fatalities}</strong></div><div><span>Luka berat</span><strong>${r.serious_injuries}</strong></div>
      <div><span>Luka ringan</span><strong>${r.minor_injuries}</strong></div><div><span>Kerugian material</span><strong>${formatRupiah(r.material_loss_idr)}</strong></div>
    </div></div>
    ${nearest ? `<div class="nearest-facility"><strong>Fasilitas terdekat (garis lurus)</strong><br>${esc(nearest.name)} • sekitar ${nearest.distance.toFixed(1)} km. Jarak ini bukan estimasi waktu tempuh.</div>` : ''}
    <div class="detail-block"><h3>Sumber & verifikasi</h3><p><strong>${esc(r.source_name)}</strong><br>${esc(r.verification_note || 'Tidak ada catatan tambahan.')}</p>${r.source_url ? `<a class="detail-source" href="${esc(r.source_url)}" target="_blank" rel="noreferrer">Buka sumber ↗</a>`:''}</div>`;
  els.detail_drawer.classList.add('open');
  els.drawer_backdrop.classList.add('open');
  els.detail_drawer.setAttribute('aria-hidden','false');
}
function closeDrawer() {
  els.detail_drawer.classList.remove('open');
  els.drawer_backdrop.classList.remove('open');
  els.detail_drawer.setAttribute('aria-hidden','true');
}
window.showRecord = showRecord;

function haversine(lat1,lng1,lat2,lng2) {
  const R=6371, toRad=(x)=>x*Math.PI/180;
  const dLat=toRad(lat2-lat1), dLng=toRad(lng2-lng1);
  const a=Math.sin(dLat/2)**2+Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLng/2)**2;
  return 2*R*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}
function nearestFacility(lat,lng) {
  if (!Number.isFinite(lat)||!Number.isFinite(lng)) return null;
  return FACILITIES.map((f)=>({...f,distance:haversine(lat,lng,f.lat,f.lng)})).sort((a,b)=>a.distance-b.distance)[0];
}

function baseLayers() {
  return {
    osm: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom:19, attribution:'&copy; OpenStreetMap contributors' }),
    light: L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', { maxZoom:20, attribution:'&copy; OpenStreetMap &copy; CARTO' }),
    dark: L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { maxZoom:20, attribution:'&copy; OpenStreetMap &copy; CARTO' }),
    satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom:19, attribution:'Tiles &copy; Esri' }),
  };
}
function createMap(id, compact=false) {
  const map = L.map(id, { zoomControl:!compact, preferCanvas:true }).setView([-6.168,106.759], 12);
  const bases=baseLayers(); bases.osm.addTo(map);
  const context = {
    map, bases, activeBase:'osm', compact,
    markers:L.markerClusterGroup({ maxClusterRadius:48, showCoverageOnHover:false }),
    heat:null, districts:null, facilities:L.layerGroup(), userLayer:L.layerGroup(),
  };
  context.markers.addTo(map); context.facilities.addTo(map); context.userLayer.addTo(map);
  FACILITIES.forEach((f) => {
    const icon=L.divIcon({className:'facility-marker',html:f.type==='Kepolisian'?'P':'H',iconSize:[24,24]});
    L.marker([f.lat,f.lng],{icon}).bindPopup(`<strong>${esc(f.name)}</strong><br><span class="popup-meta">${esc(f.type)} • ${esc(f.note)}</span>`).addTo(context.facilities);
  });
  return context;
}
function renderMaps() {
  Object.values(state.maps).forEach((ctx) => renderMapContext(ctx));
  renderLegend('map-legend');
  renderLegend('full-map-legend');
}
function renderMapContext(ctx) {
  const container = ctx.map.getContainer();
  const rect = container?.getBoundingClientRect?.() || { width:0, height:0 };
  if (!rect.width || !rect.height) {
    return;
  }
  const records = state.filtered.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
  ctx.markers.clearLayers();
  records.forEach((r) => {
    const meta=getSeverityMeta(r.severity);
    const marker=L.circleMarker([r.lat,r.lng], { radius: r.severity==='Fatal'?8:6, color:'#fff', weight:1.5, fillColor:meta.color, fillOpacity:.9 });
    marker.bindPopup(`<h3 class="popup-title">${esc(r.location)}</h3><div class="popup-meta">${formatDate(r.date)} • ${esc(r.severity)}<br>${esc(r.district)} • ${esc(getStatusMeta(r.record_status).label)}</div><button class="popup-button" onclick="window.showRecord('${esc(r.id)}')">Lihat detail</button>`);
    ctx.markers.addLayer(marker);
  });
  if (ctx.heat) { ctx.map.removeLayer(ctx.heat); ctx.heat=null; }
  const heatWeight = $('heat-weight')?.value || 'records';
  const heatPoints=records.map((r)=>[r.lat,r.lng,heatWeight==='impact'?Math.min(1,impactScore(r)/10):.55]);
  ctx.heat=L.heatLayer(heatPoints,{radius:Number($('heat-radius')?.value||28),blur:22,maxZoom:15,gradient:{.2:'#22c55e',.45:'#eab308',.7:'#f97316',1:'#dc2626'}});
  if (ctx.compact || $('layer-heat')?.checked) ctx.heat.addTo(ctx.map);
  if (ctx.districts) { ctx.map.removeLayer(ctx.districts); ctx.districts=null; }
  if (state.boundaries) {
    const metrics=districtMetrics(state.filtered);
    ctx.districts=L.geoJSON(state.boundaries,{
      style:(feature)=>{
        const name=normalizeDistrictName(feature.properties?.wadmkc || feature.properties?.WADMKC || '');
        const risk=metrics[name]?.risk || 'none';
        return { color:RISK_COLORS[risk], weight:1.5, fillColor:RISK_COLORS[risk], fillOpacity:.16 };
      },
      onEachFeature:(feature,layer)=>{
        const name=normalizeDistrictName(feature.properties?.wadmkc || feature.properties?.WADMKC || '');
        const m=metrics[name]||{count:0,score:0,risk:'none'};
        layer.bindTooltip(`<strong>${esc(name)}</strong><br>${m.count} rekaman • skor ${m.score}<br>${RISK_LABELS[m.risk]}`,{sticky:true});
      }
    });
    if (ctx.compact || $('layer-district')?.checked) ctx.districts.addTo(ctx.map);
  }
  toggleLayer(ctx,ctx.markers,ctx.compact || $('layer-markers')?.checked);
  toggleLayer(ctx,ctx.facilities,ctx.compact || $('layer-facilities')?.checked);
}
function toggleLayer(ctx, layer, enabled) {
  if (!layer) return;
  if (enabled && !ctx.map.hasLayer(layer)) layer.addTo(ctx.map);
  if (!enabled && ctx.map.hasLayer(layer)) ctx.map.removeLayer(layer);
}
function renderLegend(id) {
  const el=$(id); if(!el)return;
  el.innerHTML=`<strong>Kerawanan relatif kecamatan</strong>${['low','medium','high','very-high'].map((r)=>`<div class="legend-row"><span class="legend-swatch" style="background:${RISK_COLORS[r]}"></span>${RISK_LABELS[r]}</div>`).join('')}<div class="legend-row"><span class="legend-swatch" style="border-radius:50%;background:${SEVERITY_META.Fatal.color}"></span>Marker fatal</div>`;
}
function normalizeDistrictName(value) {
  const raw=String(value||'').trim().toLowerCase();
  return DISTRICTS.find((d)=>d.toLowerCase()===raw || raw.includes(d.toLowerCase())) || String(value||'').replace(/\b\w/g,(m)=>m.toUpperCase());
}
async function loadBoundaries() {
  try {
    const controller=new AbortController(); const timeout=setTimeout(()=>controller.abort(),9000);
    const response=await fetch(OFFICIAL_BOUNDARY_URL,{signal:controller.signal}); clearTimeout(timeout);
    if(!response.ok) throw new Error(`HTTP ${response.status}`);
    const geo=await response.json();
    const features=(geo.features||[]).filter((f)=>DISTRICTS.includes(normalizeDistrictName(f.properties?.wadmkc||f.properties?.WADMKC)));
    if(features.length<8) throw new Error(`Hanya ${features.length} kecamatan ditemukan`);
    state.boundaries={type:'FeatureCollection',features}; state.boundarySource='official';
    els.boundary_status.textContent='Batas resmi DPMPTSP DKI aktif';
  } catch(error) {
    const response=await fetch('/data/districts-fallback.geojson');
    state.boundaries=await response.json(); state.boundarySource='fallback';
    els.boundary_status.textContent='Batas fallback sederhana aktif';
    console.warn('Batas resmi tidak dapat dimuat:',error);
  }
  renderMaps();
}

function chartOptions(extra={}) {
  const color=getComputedStyle(document.documentElement).getPropertyValue('--muted').trim()||'#64748b';
  const line=getComputedStyle(document.documentElement).getPropertyValue('--line').trim()||'#e2e8f0';
  return {
    responsive:true, maintainAspectRatio:false,
    plugins:{legend:{labels:{color,font:{size:9},boxWidth:10}},tooltip:{titleFont:{size:10},bodyFont:{size:9}}},
    scales:{x:{ticks:{color,font:{size:8}},grid:{color:line}},y:{beginAtZero:true,ticks:{color,font:{size:8},precision:0},grid:{color:line}}},
    ...extra
  };
}
function replaceChart(name,canvasId,config) {
  state.charts[name]?.destroy();
  const canvas=$(canvasId); if(!canvas)return;
  const rect=canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) {
    state.charts[name]=null;
    return;
  }
  canvas.width = Math.max(1, Math.round(rect.width * (window.devicePixelRatio || 1)));
  canvas.height = Math.max(1, Math.round(rect.height * (window.devicePixelRatio || 1)));
  state.charts[name]=new Chart(canvas,config);
}
function renderCharts() {
  const records=state.filtered;
  const monthCounts=MONTHS.map(([key])=>records.filter((r)=>r.date.startsWith(key)).length);
  replaceChart('monthly','chart-monthly',{type:'line',data:{labels:MONTHS.map(([,label])=>label),datasets:[{label:'Rekaman',data:monthCounts,borderColor:'#0f766e',backgroundColor:'rgba(20,184,166,.16)',fill:true,tension:.32,pointRadius:3}]},options:chartOptions()});
  const severityData=SEVERITIES.map((s)=>records.filter((r)=>r.severity===s).length);
  replaceChart('severity','chart-severity',{type:'doughnut',data:{labels:SEVERITIES,datasets:[{data:severityData,backgroundColor:SEVERITIES.map((s)=>SEVERITY_META[s].color),borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,cutout:'66%',plugins:{legend:{position:'bottom',labels:{font:{size:8},boxWidth:10}}}}});
  const metrics=Object.values(districtMetrics(records));
  replaceChart('district','chart-district',{type:'bar',data:{labels:metrics.map((m)=>m.name),datasets:[{label:'Jumlah rekaman',data:metrics.map((m)=>m.count),backgroundColor:'#14b8a6'},{label:'Skor dampak',data:metrics.map((m)=>m.score),backgroundColor:'#f97316'}]},options:chartOptions({indexAxis:'y'})});
  const typeCounts={}; records.forEach((r)=>typeCounts[r.accident_type]=(typeCounts[r.accident_type]||0)+1);
  const typeEntries=Object.entries(typeCounts).sort((a,b)=>b[1]-a[1]).slice(0,8);
  replaceChart('type','chart-type',{type:'bar',data:{labels:typeEntries.map(([k])=>k),datasets:[{label:'Rekaman',data:typeEntries.map(([,v])=>v),backgroundColor:'#2563eb'}]},options:chartOptions({indexAxis:'y',plugins:{legend:{display:false}}})});
  const bands=[['dawn','Dini hari'],['morning','Pagi'],['day','Siang'],['evening','Sore'],['night','Malam'],['unknown','Tidak diketahui']];
  replaceChart('time','chart-time',{type:'bar',data:{labels:bands.map(([,l])=>l),datasets:[{label:'Rekaman',data:bands.map(([b])=>records.filter((r)=>timeBand(r.time)===b).length),backgroundColor:'#7c3aed'}]},options:chartOptions({plugins:{legend:{display:false}}})});
}
function renderMatrix() {
  const counts={}; DISTRICTS.forEach((d)=>{counts[d]={};MONTHS.forEach(([m])=>counts[d][m]=0);});
  state.filtered.forEach((r)=>{ if(counts[r.district]) counts[r.district][r.date.slice(0,7)]++; });
  const max=Math.max(1,...DISTRICTS.flatMap((d)=>MONTHS.map(([m])=>counts[d][m])));
  els.matrix_table.innerHTML=`<table class="matrix-table"><thead><tr><th>Kecamatan</th>${MONTHS.map(([,l])=>`<th>${l}</th>`).join('')}<th>Total</th></tr></thead><tbody>${DISTRICTS.map((d)=>{
    const total=MONTHS.reduce((sum,[m])=>sum+counts[d][m],0);
    return `<tr><th>${esc(d)}</th>${MONTHS.map(([m])=>{const v=counts[d][m],alpha=.08+(v/max)*.72;return `<td><span class="matrix-cell" style="display:block;padding:7px;background:rgba(20,184,166,${alpha.toFixed(2)})">${v}</span></td>`}).join('')}<td><strong>${total}</strong></td></tr>`;
  }).join('')}</tbody></table>`;
}
function renderVehicles() {
  const counts={}; state.filtered.forEach((r)=>r.vehicles.forEach((v)=>counts[v]=(counts[v]||0)+1));
  const entries=Object.entries(counts).sort((a,b)=>b[1]-a[1]); const max=Math.max(1,...entries.map(([,v])=>v));
  els.vehicle_list.innerHTML=entries.length?entries.slice(0,10).map(([name,count])=>`<div class="bar-item"><span>${esc(name)}</span><div class="bar-track"><span style="width:${count/max*100}%"></span></div><strong>${count}</strong></div>`).join(''):'<div class="empty-state">Tidak ada data kendaraan.</div>';
}
function renderQuality() {
  const records=state.filtered, n=records.length;
  const pct=(fn)=>n?Math.round(records.filter(fn).length/n*100):0;
  const metrics=[
    ['Koordinat tersedia',pct((r)=>Number.isFinite(r.lat)&&Number.isFinite(r.lng))],
    ['Waktu tersedia',pct((r)=>Boolean(r.time))],
    ['Sumber URL tersedia',pct((r)=>Boolean(r.source_url))],
    ['Jenis terklasifikasi',pct((r)=>r.accident_type&&r.accident_type!=='Tidak diklasifikasikan')],
    ['Cuaca terisi',pct((r)=>r.weather&&r.weather!=='Tidak diketahui')],
    ['Kerugian terisi',pct((r)=>r.material_loss_idr!==null)],
  ];
  els.quality_metrics.innerHTML=metrics.map(([label,value])=>`<div class="quality-card"><strong>${value}%</strong><span>${label}</span></div>`).join('');
}

function exportRows() {
  return sortedRecords().map((r)=>({
    id:r.id,status:r.record_status,tanggal:r.date,waktu:r.time||'',kecamatan:r.district,kelurahan:r.subdistrict||'',lokasi:r.location,
    latitude:r.lat,longitude:r.lng,kualitas_koordinat:r.coordinate_quality,dampak:r.severity,jenis:r.accident_type,penyebab:r.cause,
    kendaraan:r.vehicles.join('|'),cuaca:r.weather,kondisi_jalan:r.road_condition,meninggal:r.fatalities,luka_berat:r.serious_injuries,luka_ringan:r.minor_injuries,
    kerugian_material:r.material_loss_idr??'',deskripsi:r.description,sumber:r.source_name,url_sumber:r.source_url||'',catatan_verifikasi:r.verification_note
  }));
}
function downloadBlob(content,filename,type) {
  const blob=new Blob([content],{type}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);
}
function exportCSV() { downloadBlob('\ufeff'+Papa.unparse(exportRows()),`kecelakaan-jakbar-${els.filter_start.value}-${els.filter_end.value}.csv`,'text/csv;charset=utf-8'); }
function exportJSON() { downloadBlob(JSON.stringify(exportRows(),null,2),`kecelakaan-jakbar-${els.filter_start.value}-${els.filter_end.value}.json`,'application/json'); }
async function importCSV(file) {
  const text=await file.text();
  Papa.parse(text,{header:true,skipEmptyLines:true,complete:(result)=>{
    const accepted=[],errors=[];
    result.data.forEach((row,index)=>{
      const line=index+2;
      if(!row.date||!inPeriod(row.date)){errors.push(`Baris ${line}: tanggal harus 2026-01-01 s.d. 2026-06-30.`);return;}
      if(!DISTRICTS.includes(row.district)){errors.push(`Baris ${line}: kecamatan tidak valid.`);return;}
      const lat=Number(row.lat),lng=Number(row.lng);
      if(!Number.isFinite(lat)||!Number.isFinite(lng)){errors.push(`Baris ${line}: koordinat tidak valid.`);return;}
      accepted.push(normalizeRecord({...row,id:row.id||`IMPORT-${Date.now()}-${index}`,record_status:row.record_status||'IMPOR_RESMI',lat,lng},index));
    });
    state.local=[...state.local,...accepted]; saveLocal(); populateDynamicOptions(); applyFilters();
    els.import_result.hidden=false; els.import_result.innerHTML=`<strong>${accepted.length} baris diterima.</strong>${errors.length?`<br>${errors.slice(0,8).map(esc).join('<br>')}${errors.length>8?`<br>…${errors.length-8} kesalahan lain`:''}`:' Tidak ada kesalahan.'}`;
    toast(`${accepted.length} rekaman berhasil diimpor.`);
  },error:()=>toast(`Impor gagal: ${error.message}`)});
}
function saveLocal(){localStorage.setItem('jakbarRoadSafetyLocal',JSON.stringify(state.local));}
function loadLocal(){try{return JSON.parse(localStorage.getItem('jakbarRoadSafetyLocal')||'[]').map(normalizeRecord)}catch{return[]}}

function submitLocalRecord(event) {
  event.preventDefault();
  const form=new FormData(event.currentTarget); const obj=Object.fromEntries(form.entries());
  if(!inPeriod(obj.date)){toast('Tanggal harus berada pada Januari–Juni 2026.');return;}
  const record=normalizeRecord({
    ...obj,id:`USER-${Date.now()}`,record_status:'INPUT_PENGGUNA',coordinate_quality:'Koordinat dimasukkan pengguna',
    vehicles:['Tidak dicantumkan'],weather:'Tidak diketahui',road_condition:'Tidak diketahui',
    verification_note:'Rekaman lokal; validasi dan otorisasi sumber menjadi tanggung jawab pengguna.'
  });
  state.local.push(record);saveLocal();populateDynamicOptions();event.currentTarget.reset();els.record_dialog.close();applyFilters();toast('Rekaman lokal disimpan di browser.');
}
function toast(message) { els.toast.textContent=message;els.toast.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>els.toast.classList.remove('show'),2800); }

function populateDynamicOptions() {
  const preserveDistrict=els.filter_district.value||'all', preserveSeverity=els.filter_severity.value||'all', preserveType=els.filter_type.value||'all';
  els.filter_district.innerHTML='<option value="all">Semua kecamatan</option>'+DISTRICTS.map((d)=>`<option>${esc(d)}</option>`).join('');
  els.filter_severity.innerHTML='<option value="all">Semua tingkat</option>'+SEVERITIES.map((s)=>`<option>${esc(s)}</option>`).join('');
  const types=[...new Set(getAllCurrentRecords().map((r)=>r.accident_type))].sort((a,b)=>a.localeCompare(b,'id'));
  els.filter_type.innerHTML='<option value="all">Semua jenis</option>'+types.map((t)=>`<option>${esc(t)}</option>`).join('');
  els.filter_district.value=DISTRICTS.includes(preserveDistrict)?preserveDistrict:'all';
  els.filter_severity.value=SEVERITIES.includes(preserveSeverity)?preserveSeverity:'all';
  els.filter_type.value=types.includes(preserveType)?preserveType:'all';
  const formDistrict=els.record_form.elements.district;
  formDistrict.innerHTML='<option value="">Pilih kecamatan</option>'+DISTRICTS.map((d)=>`<option>${esc(d)}</option>`).join('');
}
function ensureFullMap() {
  if (state.maps.full) return;
  state.maps.full=createMap('full-map',false);
}
function navigate(section) {
  document.querySelectorAll('.page-section').forEach((el)=>el.classList.toggle('active',el.id===`section-${section}`));
  document.querySelectorAll('.nav-item').forEach((el)=>el.classList.toggle('active',el.dataset.section===section));
  const titles={dashboard:'Dashboard Keselamatan Jalan',map:'Peta Interaktif Jakarta Barat',data:'Data Kecelakaan',analytics:'Analitik Kecelakaan',method:'Sumber & Metodologi'};
  els.page_title.textContent=titles[section]||titles.dashboard;
  els.sidebar.classList.remove('open');
  if (section === 'map') ensureFullMap();
  setTimeout(()=>{
    Object.values(state.maps).forEach((ctx)=>ctx.map.invalidateSize());
    renderCharts();
    renderMaps();
  },80);
}
function setBasemap(value) {
  const ctx=state.maps.full; if(!ctx)return;
  ctx.map.removeLayer(ctx.bases[ctx.activeBase]); ctx.activeBase=value;ctx.bases[value].addTo(ctx.map);ctx.bases[value].bringToBack();
}
function locateUser() {
  const ctx=state.maps.full;
  if(!navigator.geolocation){toast('Browser tidak mendukung geolokasi.');return;}
  navigator.geolocation.getCurrentPosition((pos)=>{
    ctx.userLayer.clearLayers(); const {latitude,longitude,accuracy}=pos.coords;
    L.circleMarker([latitude,longitude],{radius:7,color:'#2563eb',fillColor:'#60a5fa',fillOpacity:1}).bindPopup(`Lokasi Anda<br>Akurasi ±${Math.round(accuracy)} m`).addTo(ctx.userLayer);
    L.circle([latitude,longitude],{radius:accuracy,color:'#2563eb',weight:1,fillOpacity:.06}).addTo(ctx.userLayer);
    ctx.map.setView([latitude,longitude],15);
  },()=>toast('Lokasi tidak dapat diakses. Periksa izin browser.'),{enableHighAccuracy:true,timeout:10000});
}
function bindEvents() {
  document.querySelectorAll('.nav-item').forEach((el)=>el.addEventListener('click',()=>navigate(el.dataset.section)));
  document.querySelectorAll('[data-go-section]').forEach((el)=>el.addEventListener('click',()=>navigate(el.dataset.goSection)));
  $('menu-toggle').addEventListener('click',()=>els.sidebar.classList.toggle('open'));
  ['filter-mode','filter-start','filter-end','filter-district','filter-severity','filter-type','filter-timeband'].forEach((id)=>$(id).addEventListener('change',applyFilters));
  let searchTimer; $('filter-search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(applyFilters,180)});
  $('reset-filters').addEventListener('click',resetFilters);
  $('theme-toggle').addEventListener('click',()=>{
    const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;localStorage.setItem('jakbarTheme',next);renderCharts();
  });
  $('dismiss-alert').addEventListener('click',()=>{els.global_alert.hidden=true;localStorage.setItem('jakbarAlertDismissed','1')});
  $('close-drawer').addEventListener('click',closeDrawer);els.drawer_backdrop.addEventListener('click',closeDrawer);
  $('open-add-record').addEventListener('click',()=>els.record_dialog.showModal());
  $('close-dialog').addEventListener('click',()=>els.record_dialog.close());$('cancel-dialog').addEventListener('click',()=>els.record_dialog.close());
  els.record_form.addEventListener('submit',submitLocalRecord);
  $('page-prev').addEventListener('click',()=>{if(state.page>1){state.page--;renderTable()}});
  $('page-next').addEventListener('click',()=>{const pages=Math.ceil(state.filtered.length/state.perPage);if(state.page<pages){state.page++;renderTable()}});
  document.querySelectorAll('th[data-sort]').forEach((th)=>th.addEventListener('click',()=>{const key=th.dataset.sort;state.sort.direction=state.sort.key===key&&state.sort.direction==='asc'?'desc':'asc';state.sort.key=key;renderTable()}));
  $('export-csv').addEventListener('click',exportCSV);$('export-json').addEventListener('click',exportJSON);$('print-report').addEventListener('click',()=>window.print());
  $('download-template').addEventListener('click',()=>{const a=document.createElement('a');a.href='/data/import-template.csv';a.download='template-impor-kecelakaan-jakbar.csv';a.click()});
  $('csv-import').addEventListener('change',(e)=>{if(e.target.files[0])importCSV(e.target.files[0]);e.target.value=''});
  $('basemap-select').addEventListener('change',(e)=>setBasemap(e.target.value));
  ['layer-markers','layer-heat','layer-district','layer-facilities','heat-weight','heat-radius'].forEach((id)=>$(id).addEventListener(id==='heat-radius'?'input':'change',renderMaps));
  $('fit-map').addEventListener('click',()=>{const ctx=state.maps.full;if(ctx.districts)ctx.map.fitBounds(ctx.districts.getBounds(),{padding:[20,20]});else ctx.map.setView([-6.168,106.759],12)});
  $('locate-user').addEventListener('click',locateUser);
}

async function init() {
  cacheElements();
  document.documentElement.dataset.theme=localStorage.getItem('jakbarTheme')||'light';
  if(localStorage.getItem('jakbarAlertDismissed')==='1')els.global_alert.hidden=true;
  try {
    const [verifiedRes,demoRes]=await Promise.all([fetch('/data/accidents-verified.json'),fetch('/data/accidents-demo.json')]);
    if(!verifiedRes.ok||!demoRes.ok)throw new Error('Dataset lokal tidak ditemukan. Jalankan melalui Vite, bukan membuka index.html langsung.');
    state.verified=(await verifiedRes.json()).map(normalizeRecord);
    state.demo=(await demoRes.json()).map(normalizeRecord);
    state.local=loadLocal();
    populateDynamicOptions();
    state.maps.dashboard=createMap('dashboard-map',true);
    bindEvents();
    applyFilters();
    loadBoundaries();
  } catch(error) {
    console.error(error);document.body.innerHTML=`<main style="max-width:720px;margin:60px auto;padding:24px;font-family:system-ui"><h1>Aplikasi gagal dimuat</h1><p>${esc(error.message)}</p><p>Jalankan <code>npm install</code> lalu <code>npm run dev</code> dari folder proyek.</p></main>`;
  }
}

init();
