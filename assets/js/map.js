import { clearAllFilters, render, updateMultiBtnLabels } from './explorer.js';
import {
  CENTRE_STEPS,
  SHADES_8,
  WORK_STEPS,
  commuteShade,
  encPid,
  escHtml,
  loadControlCenterData,
  loadSessionUiState,
  saveSessionUiState,
  state,
  switchTab,
} from './state.js';

const TUBE_LINES_DATA = [
  {
    name: 'Jubilee Line',
    color: '#A0A5A9',
    coords: [
      [51.6194, -0.3028], [51.5635, -0.2795], [51.5472, -0.1803], [51.5226, -0.1571],
      [51.5142, -0.1494], [51.5010, -0.1254], [51.5036, -0.1143], [51.5052, -0.0864],
      [51.4979, -0.0637], [51.4982, -0.0502], [51.5051, -0.0209], [51.5005, 0.0039],
      [51.5147, 0.0082], [51.5416, -0.0042],
    ],
  },
  {
    name: 'Metropolitan Line',
    color: '#9B0056',
    coords: [
      [51.5793, -0.3370], [51.5635, -0.2795], [51.5472, -0.1803], [51.5226, -0.1571],
      [51.5260, -0.1359], [51.5308, -0.1238], [51.5203, -0.1053], [51.5178, -0.0823],
      [51.5143, -0.0755],
    ],
  },
  {
    name: 'Northern Line',
    color: '#cbd5e1',
    coords: [
      [51.6506, -0.1943], [51.6012, -0.1932], [51.5874, -0.1650], [51.5568, -0.1780],
      [51.5392, -0.1426], [51.5282, -0.1337], [51.5165, -0.1310], [51.5113, -0.1281],
      [51.5036, -0.1143], [51.4884, -0.1053], [51.4618, -0.1384], [51.4526, -0.1480],
      [51.4431, -0.1525], [51.4275, -0.1680], [51.4022, -0.1948],
    ],
  },
  {
    name: 'Elizabeth Line',
    color: '#9333ea',
    coords: [
      [51.5152, -0.3017], [51.5169, -0.2676], [51.5154, -0.1755], [51.5142, -0.1494],
      [51.5165, -0.1310], [51.5203, -0.1053], [51.5178, -0.0823], [51.5194, -0.0612],
      [51.5051, -0.0209], [51.4916, 0.0718],
    ],
  },
  {
    name: 'Elizabeth Line (Stratford)',
    color: '#9333ea',
    coords: [[51.5194, -0.0612], [51.5416, -0.0042]],
  },
  {
    name: 'Victoria Line',
    color: '#0098D4',
    coords: [
      [51.5830, -0.0195], [51.5822, -0.0749], [51.5642, -0.1065], [51.5460, -0.1040],
      [51.5308, -0.1238], [51.5282, -0.1337], [51.5152, -0.1415], [51.5067, -0.1428],
      [51.4965, -0.1447], [51.4861, -0.1253], [51.4723, -0.1230], [51.4627, -0.1145],
    ],
  },
  {
    name: 'Central Line',
    color: '#E32017',
    coords: [
      [51.5120, -0.2239], [51.5094, -0.1967], [51.5142, -0.1494], [51.5152, -0.1415],
      [51.5165, -0.1310], [51.5174, -0.1200], [51.5133, -0.0886], [51.5178, -0.0823],
      [51.5270, -0.0549], [51.5249, -0.0332], [51.5416, -0.0042], [51.5566, -0.0053],
    ],
  },
];

export async function initAndRenderMap() {
  if (!state.MAP_DATA) {
    try {
      const r = await fetch('/api/map');
      if (r.ok) state.MAP_DATA = await r.json();
      const cs = (state.MAP_DATA && state.MAP_DATA.colour_scale) || {};
      if (Array.isArray(cs.work_steps) && cs.work_steps.length === 7) WORK_STEPS.splice(0, 7, ...cs.work_steps);
      if (Array.isArray(cs.centre_steps) && cs.centre_steps.length === 7) CENTRE_STEPS.splice(0, 7, ...cs.centre_steps);
      if (Array.isArray(cs.shades) && cs.shades.length === 8) SHADES_8.splice(0, 8, ...cs.shades);
    } catch (_) {}
  }
  if (!state.LEAFLET_MAP && typeof L !== 'undefined') {
    const uiState = loadSessionUiState();
    const mv = Array.isArray(uiState.mapView) && uiState.mapView.length === 3 ? uiState.mapView : [51.528, -0.12, 11];
    state.LEAFLET_MAP = L.map('london-map', { preferCanvas: true }).setView([Number(mv[0]), Number(mv[1])], Number(mv[2]));
    const tcfg = ((state.ACTIVE_CONFIG || {}).mobility_profile || {}).map_tiles || {};
    L.tileLayer(tcfg.url || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: tcfg.attribution || '&copy; OpenStreetMap contributors · Powered by TfL Open Data',
      maxZoom: tcfg.max_zoom || 19,
    }).addTo(state.LEAFLET_MAP);
    state.MAP_LAYER = L.layerGroup().addTo(state.LEAFLET_MAP);
    state.LEAFLET_MAP.on('moveend', () => {
      const c = state.LEAFLET_MAP.getCenter();
      saveSessionUiState({ mapView: [Number(c.lat.toFixed(5)), Number(c.lng.toFixed(5)), state.LEAFLET_MAP.getZoom()] });
    });
  }
  if (state.LEAFLET_MAP) setTimeout(() => state.LEAFLET_MAP.invalidateSize(), 120);
  renderMapLayer();
}

export function setMapMode(mode) {
  state.MAP_MODE = mode;
  saveSessionUiState({ mapMode: mode });
  state.DRILL_REGION = null;
  state.DRILL_BOROUGH = null;
  const onCls = 'px-3 py-1.5 rounded-lg font-bold bg-[var(--primary)] text-[var(--primary-foreground)]';
  const offCls = 'px-3 py-1.5 rounded-lg font-semibold border border-[var(--border)] bg-[var(--background)]';
  ['preferred', 'all', 'areas'].forEach((m) => {
    const b = document.getElementById('map-mode-' + m);
    if (b) b.className = mode === m ? onCls : offCls;
  });
  document.getElementById('map-area-metric').classList.toggle('hidden', mode !== 'areas');
  const isGuestCloud = Boolean(window.PFCloud && window.PFCloud.isCloudMode && !window.PFCloud.isAdmin());
  document.getElementById('map-rules-editor').classList.toggle('hidden', mode !== 'areas' || isGuestCloud);
  document.getElementById('map-travel-select').classList.toggle('hidden', mode === 'areas');
  if (mode === 'areas') {
    loadAreasData().then(() => {
      if (!isGuestCloud) renderRulesEditor();
      renderMapLayer();
    });
    return;
  }
  renderMapLayer();
}

export function resetMapDrill() {
  state.DRILL_REGION = null;
  state.DRILL_BOROUGH = null;
  renderMapLayer();
}

export function drillMapRegion(region) {
  state.DRILL_REGION = region;
  renderMapLayer();
}

export function drillMapBorough(borough) {
  state.DRILL_BOROUGH = borough;
  renderMapLayer();
}

export function filterTableByOutcodesOrBorough(outcodes, borough) {
  clearAllFilters();
  if (outcodes && outcodes.length) {
    outcodes.forEach((oc) => state.selectedSets.postcode.add(oc));
    updateMultiBtnLabels();
  } else if (borough) {
    state.selectedSets.borough.add(borough);
    updateMultiBtnLabels();
  }
  switchTab('explorer');
  render();
}

export function pickMetricMinutes(obj, dest, travel) {
  if (dest === 'centre') return obj.to_centre_min ?? obj.centre_median_min ?? null;
  if (travel === 'bike') return obj.to_work_bike_min ?? null;
  if (travel === 'rail') return obj.to_work_rail_min ?? null;
  if (travel === 'bus1') return obj.to_work_min ?? obj.work_median_min ?? null;
  return obj.to_work_min ?? obj.work_median_min ?? null;
}

export function renderMapLegend(dest) {
  const steps = dest === 'centre' ? CENTRE_STEPS : WORK_STEPS;
  const labels = steps.map((s, i) => (i === 0 ? `≤${s}m` : `${steps[i - 1] + 1}–${s}m`)).concat([`>${steps[steps.length - 1]}m`]);
  const el = document.getElementById('map-legend');
  el.innerHTML = labels.map((l, i) => `<span class="inline-flex items-center gap-1"><span style="width:10px;height:10px;border-radius:2px;background:${SHADES_8[i]};display:inline-block;"></span>${l}</span>`).join(' ')
    + ' <span class="inline-flex items-center gap-1"><span style="width:10px;height:10px;border-radius:2px;background:#64748b;display:inline-block;"></span>Unknown</span>';
}

export function renderMapLayer() {
  if (!state.MAP_DATA || !state.MAP_LAYER) return;
  state.MAP_LAYER.clearLayers();
  if (state.MAP_MODE === 'areas') {
    renderAreasLayer();
    renderTubeLinesOverlay();
    renderMapPinOverlay();
    return;
  }
  const dest = document.getElementById('map-dest-select').value;
  const travel = document.getElementById('map-travel-select').value;
  renderMapLegend(dest);

  const base = state.MAP_DATA.anchors.baseline;
  const wkLabel = (state.MAP_DATA.anchors.work && state.MAP_DATA.anchors.work.label) || 'Work';
  const destSel = document.getElementById('map-dest-select');
  if (destSel && destSel.options[0]) destSel.options[0].textContent = `Destination: ${wkLabel}`;
  const estBench = Object.entries(base.user_estimated_benchmarks || {}).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v.minutes}m`).join(' · ');
  document.getElementById('map-baseline-card').innerHTML = `
    <div class="font-bold text-cyan-300">🏠 ${escHtml(base.label)}</div>
    <div>To ${escHtml(wkLabel)}: <strong>${base.routed_work_min != null ? base.routed_work_min + 'm' : '—'}</strong> (TfL)</div>
    <div>To Centre: <strong>${base.routed_centre_min != null ? base.routed_centre_min + 'm' : '—'}</strong> (${escHtml(base.routed_centre_hub || '—')})${estBench ? ` · <span class="text-[var(--muted-foreground)]">Your est: ${escHtml(estBench)}</span>` : ''}</div>
  `;

  const wk = state.MAP_DATA.anchors.work;
  L.circleMarker([wk.lat, wk.lon], { radius: 8, color: '#ffffff', fillColor: '#3b82f6', fillOpacity: 1, weight: 2 })
    .bindPopup(`<strong>🏢 ${escHtml(wk.label)}</strong><br/>Work destination (09:15 arr)`).addTo(state.MAP_LAYER);

  const sideList = document.getElementById('map-side-list');
  const bc = document.getElementById('map-breadcrumb');
  const rstBtn = document.getElementById('map-reset-drill');

  if (state.MAP_MODE === 'preferred') {
    bc.textContent = `Preferred Areas (${state.MAP_DATA.preferred_areas.length})`;
    rstBtn.classList.add('hidden');
    document.getElementById('map-side-title').textContent = 'Preferred Areas';
    const cards = [];
    state.MAP_DATA.preferred_areas.forEach((pa) => {
      const mins = pickMetricMinutes(pa, dest, travel);
      const col = commuteShade(mins, dest);
      if (pa.lat != null && pa.lon != null) {
        const rad = Math.max(9, Math.min(20, 8 + Math.sqrt(pa.listing_count || 1)));
        const m = L.circleMarker([pa.lat, pa.lon], { radius: rad, color: pa.lifestyle_override ? '#fbbf24' : '#f8fafc', fillColor: col, fillOpacity: 0.85, weight: pa.lifestyle_override ? 3 : 1.5 });
        m.bindPopup(`
          <div style="min-width:190px;font-size:12px;">
            <strong>${escHtml(pa.label)}</strong> (${pa.listing_count} flats)<br/>
            ${escHtml(wkLabel)}: <b>${pa.to_work_min != null ? pa.to_work_min + 'm' : 'Unknown'}</b> ${pa.delta_work_vs_now != null ? '(' + (pa.delta_work_vs_now > 0 ? '+' : '') + pa.delta_work_vs_now + 'm vs now)' : ''}<br/>
            Centre: <b>${pa.to_centre_min != null ? pa.to_centre_min + 'm' : 'Unknown'}</b> ${pa.to_centre_hub ? '(' + escHtml(pa.to_centre_hub) + ')' : ''}<br/>
            ${pa.nearest_station ? `Station: ${escHtml(pa.nearest_station)} (${pa.walk_min ?? '?'}m walk)<br/>` : ''}
            <button onclick="filterTableByOutcodesOrBorough(JSON.parse(decodeURIComponent('${encPid(JSON.stringify(pa.outcodes || []))}')), null)" style="margin-top:6px;padding:3px 8px;background:#3b82f6;color:#fff;border-radius:4px;font-weight:bold;">Filter Explorer Table →</button>
          </div>
        `);
        m.addTo(state.MAP_LAYER);
      }
      cards.push(`
        <div onclick="filterTableByOutcodesOrBorough(JSON.parse(decodeURIComponent('${encPid(JSON.stringify(pa.outcodes || []))}')), null)" class="p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] hover:border-[var(--primary)] cursor-pointer flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="font-semibold truncate">${escHtml(pa.label)} ${pa.lifestyle_override ? '✨' : ''}</div>
            <div class="text-[10px] text-[var(--muted-foreground)]">${pa.listing_count} flats · ${pa.to_centre_min != null ? 'Centre ' + pa.to_centre_min + 'm' : 'Centre —'}</div>
          </div>
          <span class="px-2 py-0.5 rounded font-mono font-bold text-white shrink-0" style="background:${col}">${mins != null ? mins + 'm' : '—'}</span>
        </div>
      `);
    });
    sideList.innerHTML = cards.join('');
  } else {
    if (!state.DRILL_BOROUGH) {
      bc.textContent = state.DRILL_REGION ? `All London → ${state.DRILL_REGION}` : 'All London (Select Region or Borough)';
      rstBtn.classList.toggle('hidden', !state.DRILL_REGION);
      document.getElementById('map-side-title').textContent = state.DRILL_REGION ? `${state.DRILL_REGION} Boroughs` : 'Regions & Boroughs';
      const bList = state.MAP_DATA.boroughs.filter((b) => !state.DRILL_REGION || b.region === state.DRILL_REGION);
      bList.forEach((b) => {
        if (b.lat == null || b.lon == null) return;
        const mins = pickMetricMinutes(b, dest, travel);
        const col = commuteShade(mins, dest);
        const m = L.circleMarker([b.lat, b.lon], { radius: Math.max(10, Math.min(22, 8 + Math.sqrt(b.listing_count / 3))), color: '#f8fafc', fillColor: col, fillOpacity: 0.8, weight: 1.5 });
        m.on('click', () => { state.DRILL_BOROUGH = b.borough; renderMapLayer(); });
        m.bindTooltip(`${b.borough} (${b.listing_count} flats · ${mins != null ? mins + 'm med' : 'Unknown'})`);
        m.addTo(state.MAP_LAYER);
      });
      const regBtns = !state.DRILL_REGION ? state.MAP_DATA.regions.map((r) => `
        <div onclick="drillMapRegion(decodeURIComponent('${encPid(r.region)}'))" class="p-2 rounded-lg bg-[var(--secondary)] hover:border-[var(--primary)] border border-[var(--border)] cursor-pointer flex justify-between">
          <span class="font-bold">${escHtml(r.region)} London</span>
          <span class="font-mono text-[11px]">${r.listing_count} flats</span>
        </div>
      `).join('') : '';
      const bCards = bList.map((b) => {
        const mins = pickMetricMinutes(b, dest, travel);
        const col = commuteShade(mins, dest);
        return `
          <div onclick="drillMapBorough(decodeURIComponent('${encPid(b.borough)}'))" class="p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] hover:border-[var(--primary)] cursor-pointer flex items-center justify-between">
            <div><div class="font-semibold">${escHtml(b.borough)}</div><div class="text-[10px] text-[var(--muted-foreground)]">${b.listing_count} flats · ${b.routed_count} routed</div></div>
            <span class="px-2 py-0.5 rounded font-mono font-bold text-white" style="background:${col}">${mins != null ? mins + 'm' : '—'}</span>
          </div>
        `;
      }).join('');
      sideList.innerHTML = regBtns + bCards;
    } else {
      bc.textContent = `All London → ${state.DRILL_BOROUGH} (Flat Pins)`;
      rstBtn.classList.remove('hidden');
      document.getElementById('map-side-title').textContent = `${state.DRILL_BOROUGH} Flats`;
      const bFlats = state.ITEMS.filter((it) => it.borough === state.DRILL_BOROUGH && it.lat != null && it.lon != null).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
      bFlats.slice(0, 250).forEach((it) => {
        const mins = pickMetricMinutes(it, dest, travel);
        const col = commuteShade(mins, dest);
        L.circleMarker([it.lat, it.lon], { radius: 6, color: '#ffffff', fillColor: col, fillOpacity: 0.9, weight: 1 })
          .bindPopup(`
            <div style="min-width:190px;font-size:12px;">
              <strong>#${escHtml(it.pid)} · ${escHtml(it.address)}</strong><br/>
              £${Number(it.price).toLocaleString()} (${escHtml(it.mechanism)}) · ${it.monthly_cost != null ? '£' + Math.round(it.monthly_cost) + '/mo' : ''}<br/>
              ${escHtml(wkLabel)}: <b>${it.to_work_min != null ? it.to_work_min + 'm' : 'Unknown'}</b> · Centre: <b>${it.to_centre_min != null ? it.to_centre_min + 'm' : 'Unknown'}</b><br/>
              <a href="./property.html?pid=${encodeURIComponent(it.pid)}" onclick="event.stopPropagation()" style="display:inline-block;margin-top:4px;padding:3px 8px;background:#2563eb;color:#fff;border-radius:5px;font-weight:bold;text-decoration:none;">Open Property Page →</a> <a href="./property.html?pid=${encodeURIComponent(it.pid)}" onclick="event.stopPropagation();window.open(this.href,'_blank');return false;" title="Open in new tab" style="display:inline-block;margin-top:4px;padding:3px 7px;background:#334155;color:#fff;border-radius:5px;font-weight:bold;text-decoration:none;">↗</a>
            </div>
          `).addTo(state.MAP_LAYER);
      });
      sideList.innerHTML = (bFlats.length > 250 ? `<div class="p-2 mb-1 rounded bg-amber-500/15 text-amber-200 text-[11px]">Showing top 250 of ${bFlats.length} flats on the map (sorted by score). Use the table for the full list.</div>` : '') + `<button onclick="filterTableByOutcodesOrBorough(null,decodeURIComponent('${encPid(state.DRILL_BOROUGH)}'))" class="w-full py-1.5 rounded bg-[var(--primary)] text-[var(--primary-foreground)] font-bold">Filter Explorer Table to ${escHtml(state.DRILL_BOROUGH)} (${bFlats.length}) →</button>`;
    }
  }
  renderPrefEditor();
  renderTubeLinesOverlay();
  renderMapPinOverlay();
}

export function toggleTubeLinesOverlay() {
  state.SHOW_TUBE_LINES = !state.SHOW_TUBE_LINES;
  saveSessionUiState({ showTubeLines: state.SHOW_TUBE_LINES });
  renderTubeLinesOverlay();
}

export function renderTubeLinesOverlay() {
  const btn = document.getElementById('map-toggle-tube');
  if (btn) {
    btn.className = state.SHOW_TUBE_LINES
      ? 'px-2.5 py-1.5 rounded-lg border border-purple-400/70 bg-purple-500/25 text-purple-200 font-bold'
      : 'px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] font-semibold';
  }
  if (!state.LEAFLET_MAP) return;
  if (!state.TUBE_LAYER) state.TUBE_LAYER = L.layerGroup().addTo(state.LEAFLET_MAP);
  state.TUBE_LAYER.clearLayers();
  if (!state.SHOW_TUBE_LINES) return;
  TUBE_LINES_DATA.forEach((line) => {
    L.polyline(line.coords, { color: line.color, weight: 3.5, opacity: 0.88 })
      .bindTooltip(line.name, { sticky: true })
      .addTo(state.TUBE_LAYER);
  });
}

export function syncMapPinFilterBtn(key) {
  const mapIds = { '22so': 'map-f-22so', lowrent: 'map-f-lowrent', favs: 'map-f-favs' };
  const activeClasses = {
    '22so': 'px-2.5 py-1.5 rounded-lg border border-emerald-500/60 bg-emerald-500/20 text-emerald-200 font-bold',
    lowrent: 'px-2.5 py-1.5 rounded-lg border border-amber-500/60 bg-amber-500/20 text-amber-200 font-bold',
    favs: 'px-2.5 py-1.5 rounded-lg border border-yellow-400/60 bg-yellow-500/20 text-yellow-200 font-bold',
  };
  const btn = document.getElementById(mapIds[key]);
  if (btn) {
    btn.className = state.MAP_PIN_FILTERS[key]
      ? activeClasses[key]
      : 'px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] font-semibold';
  }
}

export function toggleMapPinFilter(key) {
  state.MAP_PIN_FILTERS[key] = !state.MAP_PIN_FILTERS[key];
  saveSessionUiState({ mapPinFilters: { ...state.MAP_PIN_FILTERS } });
  syncMapPinFilterBtn(key);
  renderMapPinOverlay();
}

export function renderMapPinOverlay() {
  const badge = document.getElementById('map-pin-count');
  if (!state.LEAFLET_MAP) return;
  if (!state.MAP_PIN_LAYER) state.MAP_PIN_LAYER = L.layerGroup().addTo(state.LEAFLET_MAP);
  state.MAP_PIN_LAYER.clearLayers();
  const anyOn = state.MAP_PIN_FILTERS['22so'] || state.MAP_PIN_FILTERS.lowrent || state.MAP_PIN_FILTERS.favs;
  if (!anyOn) {
    if (badge) badge.classList.add('hidden');
    return;
  }
  const matched = state.ITEMS.filter((it) => {
    if (it.lat == null || it.lon == null) return false;
    if (state.MAP_PIN_FILTERS['22so']) {
      const isSO = String(it.mechanism || '').includes('SO') || String(it.tier || '').includes('Shared');
      const has2Bed = /^(?:[2-9]|\d{2,})bd\b/i.test(String(it.beds_type || ''));
      const has2Bath = it.baths_band === '2+ Baths' || (it.bathrooms != null && Number(it.bathrooms) >= 2);
      if (!isSO || !has2Bed || !has2Bath) return false;
    }
    if (state.MAP_PIN_FILTERS.lowrent) {
      if (it.so_rent_pct == null || Number(it.so_rent_pct) > 1.6) return false;
    }
    if (state.MAP_PIN_FILTERS.favs) {
      const loc = state.localDecisions[it.pid];
      const isFav = (loc && loc.action === 'FAVOURITE') || it.status_kind === 'FAVOURITE' || Boolean(it.enquiry);
      if (!isFav) return false;
    }
    return true;
  }).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  if (badge) {
    badge.textContent = `${matched.length} pins`;
    badge.classList.remove('hidden');
  }
  const fillCol = state.MAP_PIN_FILTERS.favs ? '#facc15' : (state.MAP_PIN_FILTERS['22so'] ? '#10b981' : '#f59e0b');
  matched.slice(0, 300).forEach((it) => {
    const rr = it.so_rent_pct != null ? ` · Rem ${Number(it.so_rent_pct).toFixed(2)}%` : '';
    const ba = it.bathrooms != null ? `/${Number(it.bathrooms)}ba` : '';
    L.circleMarker([it.lat, it.lon], { radius: 7, color: '#ffffff', fillColor: fillCol, fillOpacity: 0.95, weight: 2 })
      .bindPopup(`
        <div style="min-width:205px;font-size:12px;">
          <strong>#${escHtml(it.pid)} · ${escHtml(it.address)}</strong><br/>
          Score: <b>${it.score != null ? Number(it.score).toFixed(1) : '—'}</b> · ${escHtml(it.beds_type)}${ba}<br/>
          £${Number(it.price).toLocaleString()} (${escHtml(it.mechanism)})${rr} · ${it.monthly_cost != null ? '£' + Math.round(it.monthly_cost) + '/mo' : ''}<br/>
          Finchley: <b>${it.to_work_min != null ? it.to_work_min + 'm' : '—'}</b> · Centre: <b>${it.to_centre_min != null ? it.to_centre_min + 'm' : '—'}</b><br/>
          <a href="./property.html?pid=${encodeURIComponent(it.pid)}" onclick="event.stopPropagation()" style="display:inline-block;margin-top:4px;padding:3px 8px;background:#2563eb;color:#fff;border-radius:5px;font-weight:bold;text-decoration:none;">Open Property Page →</a> <a href="./property.html?pid=${encodeURIComponent(it.pid)}" onclick="event.stopPropagation();window.open(this.href,'_blank');return false;" title="Open in new tab" style="display:inline-block;margin-top:4px;padding:3px 7px;background:#334155;color:#fff;border-radius:5px;font-weight:bold;text-decoration:none;">↗</a>
        </div>
      `).addTo(state.MAP_PIN_LAYER);
  });
}

export async function loadAreasData() {
  try {
    if (!state.GEO_DISTRICTS) {
      const g = await fetch('/api/geo/districts');
      if (g.ok) state.GEO_DISTRICTS = await g.json();
    }
    const a = await fetch('/api/areas', { cache: 'no-store' });
    if (a.ok) state.AREAS_DATA = await a.json();
  } catch (e) { console.warn('areas load failed', e); }
}

function _rampColour(v, lo, hi, invert) {
  if (v == null || isNaN(v)) return '#334155';
  let t = Math.max(0, Math.min(1, (v - lo) / ((hi - lo) || 1)));
  if (invert) t = 1 - t;
  return SHADES_8[Math.min(7, Math.floor(t * 7.999))];
}

export function areaColour(st, metric) {
  if (!st) return metric === 'status' ? '#1e293b' : '#334155';
  if (metric === 'status') {
    if (st.excluded_by) return '#b91c1c';
    if (st.flex_by && st.flex_by.length) return '#f59e0b';
    return st.visible > 0 ? '#16a34a' : '#475569';
  }
  if (metric === 'visible') return _rampColour(st.visible, 0, 60, true);
  if (metric === 'monthly') return _rampColour(st.median_monthly, 1300, 2300, false);
  if (metric === 'work') return commuteShade(st.work_min, 'work');
  if (metric === 'centre') return commuteShade(st.centre_min, 'centre');
  if (metric === 'affluence') return _rampColour(st.median_affluence, 35, 85, true);
  if (metric === 'score') return _rampColour(st.median_score, 50, 85, true);
  return '#334155';
}

export function renderAreasLayer() {
  const metric = document.getElementById('map-area-metric').value;
  const sideList = document.getElementById('map-side-list');
  const isGuestCloud = Boolean(window.PFCloud && window.PFCloud.isCloudMode && !window.PFCloud.isAdmin());
  document.getElementById('map-breadcrumb').textContent = isGuestCloud
    ? 'District Stats — click a district to inspect & filter Explorer'
    : 'Areas & Rules — click a district to exclude / flex / clear';
  document.getElementById('map-reset-drill').classList.add('hidden');
  document.getElementById('map-side-title').textContent = isGuestCloud ? 'Districts' : 'Areas & Rules';
  const legend = document.getElementById('map-legend');
  legend.innerHTML = metric === 'status'
    ? [['#16a34a', 'Has visible flats'], ['#f59e0b', 'Flex limits'], ['#b91c1c', 'Excluded'], ['#475569', 'No visible flats'], ['#1e293b', 'No data']]
        .map(([c, l]) => `<span class="inline-flex items-center gap-1"><span style="width:10px;height:10px;border-radius:2px;background:${c};display:inline-block;"></span>${l}</span>`).join(' ')
    : `<span>Green = better · Red = worse (${escHtml(metric)})</span>`;
  if (!state.GEO_DISTRICTS || !state.AREAS_DATA) {
    sideList.innerHTML = '<div class="text-amber-300">District boundaries not loaded. Run: python3 scripts/build_london_district_geojson.py</div>';
    return;
  }
  const D = state.AREAS_DATA.districts || {};
  const layer = L.geoJSON(state.GEO_DISTRICTS, {
    style: (f) => {
      const st = D[f.properties.outcode];
      return { color: '#0f172a', weight: 0.8, fillColor: areaColour(st, metric), fillOpacity: st ? 0.62 : 0.25 };
    },
    onEachFeature: (f, lyr) => {
      const oc = f.properties.outcode;
      const st = D[oc];
      lyr.bindTooltip(`${oc}${st ? ` · ${st.visible} visible` : ''}${st && st.excluded_by ? ' · ⛔ excluded' : ''}${st && st.flex_by && st.flex_by.length ? ' · ↔ flex' : ''}`, { sticky: true });
      lyr.on('click', () => {
        const s = st || {};
        const adminBtns = isGuestCloud ? '' : `
          <button onclick="postAreaAction('exclude',decodeURIComponent('${encPid(oc)}'))" style="padding:3px 8px;background:#dc2626;color:#fff;border-radius:4px;font-weight:700">⛔ Exclude</button>
          <button onclick="postAreaAction('flex',decodeURIComponent('${encPid(oc)}'))" style="padding:3px 8px;background:#f59e0b;color:#000;border-radius:4px;font-weight:700">↔ Flex</button>
          <button onclick="postAreaAction('clear',decodeURIComponent('${encPid(oc)}'))" style="padding:3px 8px;background:#334155;color:#fff;border-radius:4px;font-weight:700">↺ Clear</button>
        `;
        lyr.bindPopup(`
          <div style="min-width:220px;font-size:12px;line-height:1.5">
            <div style="font-weight:800;font-size:14px">${escHtml(oc)}</div>
            Visible: <b>${s.visible ?? 0}</b> · Hidden by rules: <b>${s.hidden_by_rules ?? 0}</b> · Area-excluded: <b>${s.hidden_by_area ?? 0}</b><br/>
            SO: ${s.so_count ?? 0} · 2-bed+: ${s.two_bed_plus ?? 0}<br/>
            Median monthly: <b>${s.median_monthly != null ? '£' + Math.round(s.median_monthly).toLocaleString() : '—'}</b> · Score: <b>${s.median_score ?? '—'}</b><br/>
            Work: <b>${s.work_min != null ? s.work_min + 'm' : '—'}</b> · Centre: <b>${s.centre_min != null ? s.centre_min + 'm' : '—'}</b> · Affluence: <b>${s.median_affluence ?? '—'}</b><br/>
            ${s.excluded_by ? `<span style="color:#f87171">⛔ Excluded by ${escHtml(s.excluded_by)}</span><br/>` : ''}
            ${(s.flex_by || []).length ? `<span style="color:#fbbf24">↔ Flex by ${escHtml(s.flex_by.join(', '))}</span><br/>` : ''}
            <div style="display:flex;gap:4px;margin-top:6px;flex-wrap:wrap">
              ${adminBtns}
              <button onclick="filterTableByOutcodesOrBorough([decodeURIComponent('${encPid(oc)}')], null)" style="padding:3px 8px;background:#3b82f6;color:#fff;border-radius:4px;font-weight:700">Table →</button>
            </div>
          </div>`).openPopup();
      });
    },
  });
  layer.addTo(state.MAP_LAYER);
  const wk = state.MAP_DATA && state.MAP_DATA.anchors && state.MAP_DATA.anchors.work;
  if (wk && wk.lat != null) L.circleMarker([wk.lat, wk.lon], { radius: 7, color: '#fff', fillColor: '#3b82f6', fillOpacity: 1, weight: 2 }).bindPopup(`🏢 ${escHtml(wk.label)}`).addTo(state.MAP_LAYER);

  const rows = Object.entries(D).filter(([, s]) => s.visible > 0 || s.excluded_by)
    .sort((a, b) => (b[1].visible - a[1].visible));
  const excl = rows.filter(([, s]) => s.excluded_by).map(([oc]) => oc);
  const exclHtml = isGuestCloud ? '' : `
    <div class="p-2 rounded bg-[var(--background)] border border-[var(--border)]">
      <div class="font-bold mb-1">⛔ Excluded (${excl.length})</div>
      <div class="font-mono text-[10px] leading-relaxed">${excl.sort().map((oc) => `<button onclick="postAreaAction('clear',decodeURIComponent('${encPid(oc)}'))" title="Click to un-exclude" class="px-1 mr-1 mb-1 rounded bg-rose-600/30 hover:bg-rose-600/60">${escHtml(oc)} ✕</button>`).join('') || '—'}</div>
    </div>
  `;
  sideList.innerHTML = `
    ${exclHtml}
    <div class="font-bold mt-2">Districts by visible flats</div>
    ${rows.filter(([, s]) => !s.excluded_by).slice(0, 60).map(([oc, s]) => `
      <div onclick="filterTableByOutcodesOrBorough([decodeURIComponent('${encPid(oc)}')], null)" class="p-1.5 rounded bg-[var(--background)] border border-[var(--border)] hover:border-[var(--primary)] cursor-pointer flex justify-between">
        <span class="font-mono font-bold">${escHtml(oc)}${(s.flex_by || []).length ? ' ↔' : ''}</span>
        <span class="font-mono text-[10px]">${Number(s.visible || 0)} · £${s.median_monthly != null ? Math.round(s.median_monthly) : '—'} · ${s.work_min != null ? Number(s.work_min) + 'm' : '—'}</span>
      </div>`).join('')}`;
}

export function renderRulesEditor() {
  const box = document.getElementById('rules-list');
  const rules = (state.AREAS_DATA && state.AREAS_DATA.rules) || ((state.ACTIVE_CONFIG.owner_rules || {}).rules) || [];
  box.innerHTML = rules.map((r, idx) => `
    <div class="p-2 rounded-lg bg-[var(--background)] border ${r.active === false ? 'border-[var(--border)] opacity-60' : 'border-[var(--primary)]/40'}">
      <div class="flex items-center justify-between gap-2 mb-1">
        <div><span class="font-bold">${escHtml(r.label || r.id)}</span> <span class="font-mono text-[10px] text-[var(--muted-foreground)]">${escHtml(r.type)} · ${escHtml(r.id)}</span></div>
        <label class="flex items-center gap-1 font-semibold"><input type="checkbox" id="rule-active-${idx}" ${r.active === false ? '' : 'checked'} /> Active</label>
      </div>
      <textarea id="rule-json-${idx}" rows="7" class="w-full font-mono text-[10px] p-1.5 rounded border border-[var(--border)] bg-[var(--card)]">${escHtml(JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => !['id', 'type', 'active', 'label'].includes(k))), null, 1))}</textarea>
    </div>`).join('');
  box.dataset.count = String(rules.length);
}

function _setRulesStatus(t) {
  const el = document.getElementById('rules-status');
  if (el) el.textContent = t;
}

export async function refreshAfterRuleChange(resp) {
  const c = resp && resp.result && resp.result.owner_rules && resp.result.owner_rules.counts;
  _setRulesStatus(c ? `✓ Saved · visible ${c.visible} · hidden by rules ${c.hidden} · penalised ${c.penalised}` : '✓ Saved');
  state.MAP_DATA = null;
  await loadControlCenterData();
  await loadAreasData();
  if (!state.MAP_DATA) {
    try {
      const r = await fetch('/api/map');
      if (r.ok) state.MAP_DATA = await r.json();
    } catch (_) {}
  }
  renderRulesEditor();
  renderMapLayer();
}

export async function postAreaAction(action, outcode) {
  _setRulesStatus(`⏳ ${action} ${outcode}… re-filtering`);
  const r = await fetch('/api/owner-rules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, outcode }),
  });
  const j = await r.json();
  if (!j.ok) { _setRulesStatus('✕ ' + (j.error || 'failed')); return; }
  if (state.LEAFLET_MAP) state.LEAFLET_MAP.closePopup();
  await refreshAfterRuleChange(j);
}

export async function quickAreaAction(action) {
  const ocs = (document.getElementById('rules-quick-outcodes').value || '').split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
  for (const oc of ocs) { await postAreaAction(action, oc); }
}

export async function saveAllRules() {
  const rules = (state.AREAS_DATA && state.AREAS_DATA.rules) || [];
  const out = [];
  for (let i = 0; i < rules.length; i++) {
    let body;
    try { body = JSON.parse(document.getElementById('rule-json-' + i).value || '{}'); }
    catch (e) { _setRulesStatus(`✕ Rule ${rules[i].id}: invalid JSON (${e.message})`); return; }
    out.push({ id: rules[i].id, type: rules[i].type, label: rules[i].label, active: document.getElementById('rule-active-' + i).checked, ...body });
  }
  const section = Object.assign({}, state.ACTIVE_CONFIG.owner_rules || {}, { rules: out });
  _setRulesStatus('⏳ Saving & re-filtering…');
  const r = await fetch('/api/owner-rules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ owner_rules: section }),
  });
  const j = await r.json();
  if (!j.ok) { _setRulesStatus('✕ ' + (j.error || 'failed')); return; }
  await refreshAfterRuleChange(j);
}

export function togglePrefEditor() {
  document.getElementById('map-pref-editor').classList.toggle('hidden');
  renderPrefEditor();
}

export function renderPrefEditor() {
  if (!state.MAP_DATA) return;
  const ovs = new Set(state.MAP_DATA.lifestyle_overrides || []);
  document.getElementById('map-pref-list').innerHTML = state.MAP_DATA.preferred_areas.map((pa, idx) => `
    <div class="p-2 rounded bg-[var(--background)] border border-[var(--border)] flex items-center justify-between gap-2">
      <div class="truncate"><span class="font-semibold">${escHtml(pa.label)}</span> <span class="font-mono text-[10px] text-[var(--muted-foreground)]">${(pa.outcodes || []).join(',')}</span></div>
      <div class="flex items-center gap-1 shrink-0">
        <button onclick="toggleAreaOverride(decodeURIComponent('${encPid(pa.id)}'))" class="px-1.5 py-0.5 rounded text-[10px] ${ovs.has(pa.id) ? 'bg-amber-500/30 text-amber-300 border border-amber-500/50 font-bold' : 'border border-[var(--border)]'}">${ovs.has(pa.id) ? '✨ Override ON' : 'Override'}</button>
        <button onclick="removePreferredArea(${idx})" class="px-1.5 py-0.5 rounded text-[10px] text-rose-400 border border-rose-500/30">✕</button>
      </div>
    </div>
  `).join('');
}

export async function persistMapPrefs(preferred_areas, lifestyle_overrides) {
  const r = await fetch('/api/map/preferences', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ preferred_areas, lifestyle_overrides }),
  });
  if (r.ok) {
    const mr = await fetch('/api/map');
    if (mr.ok) state.MAP_DATA = await mr.json();
    renderMapLayer();
  }
}

export function toggleAreaOverride(areaId) {
  const ovs = new Set(state.MAP_DATA.lifestyle_overrides || []);
  if (ovs.has(areaId)) ovs.delete(areaId);
  else ovs.add(areaId);
  persistMapPrefs(null, Array.from(ovs));
}

export function removePreferredArea(idx) {
  const next = state.MAP_DATA.preferred_areas.filter((_, i) => i !== idx).map((p) => ({ id: p.id, label: p.label, outcodes: p.outcodes, borough: p.borough }));
  persistMapPrefs(next, null);
}

export function addPreferredArea() {
  const label = (document.getElementById('new-pref-label').value || '').trim();
  const ocs = (document.getElementById('new-pref-outcodes').value || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  const borough = (document.getElementById('new-pref-borough').value || '').trim();
  if (!label || !ocs.length) return;
  const id = label.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 24);
  const next = state.MAP_DATA.preferred_areas.map((p) => ({ id: p.id, label: p.label, outcodes: p.outcodes, borough: p.borough })).concat([{ id, label, outcodes: ocs, borough }]);
  document.getElementById('new-pref-label').value = '';
  document.getElementById('new-pref-outcodes').value = '';
  document.getElementById('new-pref-borough').value = '';
  persistMapPrefs(next, null);
}
