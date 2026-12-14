import { render } from './explorer.js';
import { hydrateHardFilterForm } from './hard_filters.js';
import { API_BASE, VISION_SEEN_STORAGE_KEY, escHtml, safeUrl, state, upgradeRmUrl } from './state.js';

export function persistVisionSeenPids() {
  try {
    sessionStorage.setItem(VISION_SEEN_STORAGE_KEY, JSON.stringify(Array.from(state.VISION_SEEN_PIDS)));
  } catch (_) {}
}

export function markVisionPidSeen(pid) {
  if (!pid) return;
  const s = String(pid);
  state.VISION_SEEN_PIDS.delete(s);
  state.VISION_SEEN_PIDS.add(s);
  persistVisionSeenPids();
}

export function hydrateCardSavedTags(cur) {
  state.VISION_SELECTED_PHOTOS.clear();
  state.VISION_AUTOSAVE_STATE = '';
  if (!cur) return;
  if (cur._localSelectedMap instanceof Map && cur._localSelectedMap.size > 0) {
    cur._localSelectedMap.forEach((v, k) => state.VISION_SELECTED_PHOTOS.set(k, v));
    state.VISION_AUTOSAVE_STATE = 'saved';
    return;
  }
  const savedByUrl = cur.saved_photo_tags || {};
  const allPhotos = cur.photos || [];
  allPhotos.forEach((p, idx) => {
    const u = upgradeRmUrl(p.url || '');
    const lbl = savedByUrl[u] || savedByUrl[p.url || ''];
    if (lbl && lbl !== 'CLEAN_EXTERIOR' && lbl !== 'CLEAN_INTERIOR') {
      state.VISION_SELECTED_PHOTOS.set(idx, lbl);
    }
  });
  if (state.VISION_SELECTED_PHOTOS.size > 0) state.VISION_AUTOSAVE_STATE = 'saved';
}

export function updateVisionKpiUi(st) {
  if (!st) return;
  state.VISION_STATUS = st;
  const fb = document.getElementById('vis-tab-flagged');
  if (fb) fb.textContent = String(st.flagged_ex_council_count ?? 0);
  const lc = st.label_counts || {};
  const plc = st.photo_label_counts || {};
  const outPhotos = (plc.EX_COUNCIL || 0) + (plc.NETTED_UGLY_BALCONY || 0) + (plc.OUTSIDE_UGLY || 0);
  const bsmtPhotos = (plc.SUB_FIRST_FLOOR || 0);
  const inPhotos = (plc.INSIDE_UGLY || 0) + (plc.CONDITION_RED_FLAG || 0);
  const kitPhotos = (plc.TINY_KITCHEN || 0);
  const cleanPhotos = (plc.CLEAN_EXTERIOR || 0) + (plc.CLEAN_INTERIOR || 0);
  const kpi = document.getElementById('vis-kpi-line');
  if (kpi) {
    kpi.innerHTML = `Embedded: <strong class="text-white">${(st.embedded_properties || 0).toLocaleString()}</strong> · Seen: <strong class="text-sky-300">${(st.seen_count || 0).toLocaleString()}</strong> · Taught Photos: <span class="text-rose-300 font-bold">${outPhotos} Out/Council</span> · <span class="text-orange-300 font-bold">${bsmtPhotos} Bsmt/GF</span> · <span class="text-fuchsia-300 font-bold">${inPhotos} Inside Ugly</span> · <span class="text-yellow-300 font-bold">${kitPhotos} Tiny Kit</span> · <span class="text-emerald-300 font-bold">${cleanPhotos} Clean (${lc.KEEP_GOOD_BUILDING || 0} Flats)</span>`;
  }
}

export async function fetchVisionStatusBadge() {
  try {
    const r = await fetch(API_BASE + '/api/vision/status');
    if (r.ok) {
      const d = await r.json();
      if (d.ok) updateVisionKpiUi(d);
    }
  } catch (_) {}
}

export function resetVisionSeenAndLoad() {
  state.VISION_SEEN_PIDS.clear();
  persistVisionSeenPids();
  loadVisionBatch();
}

export function loadNextFreshVisionBatch() {
  state.VISION_BATCH.forEach((x) => { if (x?.pid) markVisionPidSeen(x.pid); });
  loadVisionBatch();
}

export function stepVisionCard(delta) {
  if (!state.VISION_BATCH.length) return;
  const curNow = state.VISION_BATCH[state.VISION_IDX];
  if (curNow?.pid && delta > 0) markVisionPidSeen(curNow.pid);
  const nxt = state.VISION_IDX + delta;
  if (nxt < 0) return;
  if (nxt >= state.VISION_BATCH.length) {
    loadNextFreshVisionBatch();
    return;
  }
  state.VISION_IDX = nxt;
  hydrateCardSavedTags(state.VISION_BATCH[state.VISION_IDX]);
  renderVisionStage();
}

export async function loadVisionBatch() {
  const stage = document.getElementById('vis-card-stage');
  const mode = document.getElementById('vis-mode-select')?.value || 'mixed';
  const exclArr = Array.from(state.VISION_SEEN_PIDS);
  if (stage) stage.innerHTML = `<div class="text-center py-10 text-[var(--muted-foreground)] font-mono">Loading 16 fresh property galleries (${escHtml(mode)}, skipping ${exclArr.length} already-seen flats)…</div>`;
  try {
    const r = await fetch(`${API_BASE}/api/vision/next-batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ limit: 16, mode, exclude_pids: exclArr }),
    });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d.error || 'Failed to load vision batch');
    updateVisionKpiUi(d.status);
    state.VISION_BATCH = d.batch || [];
    if (state.VISION_BATCH.length && state.VISION_BATCH[0].exhausted_cycle) {
      state.VISION_SEEN_PIDS.clear();
      persistVisionSeenPids();
    }
    state.VISION_IDX = 0;
    hydrateCardSavedTags(state.VISION_BATCH[0]);
    renderVisionStage();
  } catch (err) {
    if (stage) stage.innerHTML = `<div class="text-center py-8 text-rose-400 font-mono">Vision API error: ${escHtml(err.message)}</div>`;
  }
}

export function buildSelectedPhotosPayload(cur) {
  const allPhotos = cur?.photos || [];
  const selectedArr = [];
  let hasOut = false, hasBsmt = false, hasIn = false, hasKit = false, hasRoof = false;
  state.VISION_SELECTED_PHOTOS.forEach((lbl, idx) => {
    const p = allPhotos[idx];
    if (!p) return;
    if (lbl === 'OUTSIDE_UGLY' || lbl === 'EX_COUNCIL' || lbl === 'NETTED_UGLY_BALCONY') hasOut = true;
    else if (lbl === 'SUB_FIRST_FLOOR') hasBsmt = true;
    else if (lbl === 'INSIDE_UGLY' || lbl === 'CONDITION_RED_FLAG') hasIn = true;
    else if (lbl === 'TINY_KITCHEN') hasKit = true;
    else if (lbl === 'SLOPED_ROOF_VELUX') hasRoof = true;
    selectedArr.push({
      url: p.url || '',
      label: lbl,
      image_base64: p.image_base64 || '',
    });
  });
  const overallLbl = selectedArr.length === 0
    ? 'CLEAR'
    : (hasOut ? 'OUTSIDE_UGLY' : (hasBsmt ? 'SUB_FIRST_FLOOR' : (hasKit ? 'TINY_KITCHEN' : (hasIn ? 'INSIDE_UGLY' : (hasRoof ? 'SLOPED_ROOF_VELUX' : 'OUTSIDE_UGLY')))));
  return { overallLbl, selectedArr };
}

export async function autoSaveCurrentCardTags() {
  if (!state.VISION_BATCH.length || state.VISION_IDX >= state.VISION_BATCH.length) return;
  const cur = state.VISION_BATCH[state.VISION_IDX];
  cur._localSelectedMap = new Map(state.VISION_SELECTED_PHOTOS);
  if (!cur._hadSavedOnce && state.VISION_SELECTED_PHOTOS.size === 0) return;
  cur._hadSavedOnce = true;
  state.VISION_AUTOSAVE_STATE = 'saving';
  renderVisionStage();
  const { overallLbl, selectedArr } = buildSelectedPhotosPayload(cur);
  try {
    const r = await fetch(API_BASE + '/api/vision/label', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pid: cur.pid,
        label: overallLbl,
        image_url: cur.top_trigger_image_url || '',
        selected_photos: selectedArr,
        retrain: false,
      }),
    });
    const d = await r.json();
    if (r.ok && d.ok) {
      state.VISION_AUTOSAVE_STATE = state.VISION_SELECTED_PHOTOS.size > 0 ? 'saved' : '';
      if (d.status) updateVisionKpiUi(d.status);
      state.VISION_PENDING_RETRAIN += 1;
    } else {
      state.VISION_AUTOSAVE_STATE = 'error';
    }
  } catch (_) {
    state.VISION_AUTOSAVE_STATE = 'error';
  }
  if (state.VISION_BATCH[state.VISION_IDX]?.pid === cur.pid) renderVisionStage();
}

export function toggleGuiltyPhoto(idx) {
  const cur = state.VISION_SELECTED_PHOTOS.get(idx);
  if (!cur) state.VISION_SELECTED_PHOTOS.set(idx, 'OUTSIDE_UGLY');
  else if (cur === 'OUTSIDE_UGLY' || cur === 'EX_COUNCIL' || cur === 'NETTED_UGLY_BALCONY') state.VISION_SELECTED_PHOTOS.set(idx, 'SUB_FIRST_FLOOR');
  else if (cur === 'SUB_FIRST_FLOOR') state.VISION_SELECTED_PHOTOS.set(idx, 'INSIDE_UGLY');
  else if (cur === 'INSIDE_UGLY' || cur === 'CONDITION_RED_FLAG') state.VISION_SELECTED_PHOTOS.set(idx, 'TINY_KITCHEN');
  else if (cur === 'TINY_KITCHEN') state.VISION_SELECTED_PHOTOS.set(idx, 'SLOPED_ROOF_VELUX');
  else state.VISION_SELECTED_PHOTOS.delete(idx);
  autoSaveCurrentCardTags();
}

export function setPhotoTagDirect(ev, idx, targetLbl) {
  ev.stopPropagation();
  const cur = state.VISION_SELECTED_PHOTOS.get(idx);
  if (cur === targetLbl) state.VISION_SELECTED_PHOTOS.delete(idx);
  else state.VISION_SELECTED_PHOTOS.set(idx, targetLbl);
  autoSaveCurrentCardTags();
}

export function renderVisionStage() {
  const stage = document.getElementById('vis-card-stage');
  if (!stage) return;
  if (!state.VISION_BATCH.length || state.VISION_IDX >= state.VISION_BATCH.length) {
    stage.innerHTML = `
      <div class="text-center py-10 space-y-3">
        <div class="text-sm font-bold text-emerald-400">✓ Batch Complete! Retraining 4-head model &amp; pulling next 16 properties…</div>
        <button onclick="forceVisionRetrain()" class="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-bold">⚡ Retrain &amp; Load Next 16 Properties</button>
      </div>`;
    return;
  }
  const cur = state.VISION_BATCH[state.VISION_IDX];
  const detailUrl = './property.html?pid=' + encodeURIComponent(cur.pid);
  const selCount = state.VISION_SELECTED_PHOTOS.size;
  const allPhotos = cur.photos || [];
  if (allPhotos.length <= 2 && !cur._hydrated) {
    cur._hydrated = true;
    fetch(API_BASE + '/api/property/' + encodeURIComponent(cur.pid))
      .then((r) => r.json())
      .then((d) => {
        const mp = d?.property?.media?.photos || [];
        if (mp.length > allPhotos.length) {
          const existingByUrl = new Map(allPhotos.map((x) => [upgradeRmUrl(x.url), x]));
          cur.photos = mp.map((m) => existingByUrl.get(upgradeRmUrl(m.url)) || { url: m.url, caption: m.caption || '' });
          if (state.VISION_BATCH[state.VISION_IDX]?.pid === cur.pid) renderVisionStage();
        }
      })
      .catch(() => {});
  }

  const photosHtml = allPhotos.map((p, idx) => {
    const isTrig = p.url && p.url === cur.top_trigger_image_url && (cur.ex_council_prob || 0) >= 0.45;
    const isCondTrig = p.url && p.url === cur.condition_trigger_image_url && (cur.condition_red_flag_prob || 0) >= 0.55;
    const isSunkTrig = p.url && p.url === cur.sunken_trigger_url && (cur.sunken_basement_prob || 0) >= 0.55;
    const isKitTrig = p.url && p.url === cur.tiny_kitchen_trigger_url && (cur.tiny_kitchen_prob || 0) >= 0.55;
    const imgSrc = p.image_base64 ? p.image_base64 : upgradeRmUrl(p.url);
    const tag = state.VISION_SELECTED_PHOTOS.get(idx);
    let borderCls = isTrig ? 'border-amber-400/80' : (isSunkTrig ? 'border-orange-400/80' : (isKitTrig ? 'border-yellow-400/80' : (isCondTrig ? 'border-fuchsia-400/70' : 'border-[var(--border)] hover:border-slate-400')));
    let overlayBadge = '';
    if (tag === 'OUTSIDE_UGLY' || tag === 'EX_COUNCIL' || tag === 'NETTED_UGLY_BALCONY') {
      borderCls = 'border-rose-500 ring-2 ring-rose-500/70';
      overlayBadge = '<div class="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-rose-600 text-white font-mono font-bold text-[10px] shadow">✓ 🏢 OUTSIDE UGLY / COUNCIL</div>';
    } else if (tag === 'SUB_FIRST_FLOOR') {
      borderCls = 'border-orange-400 ring-2 ring-orange-400/70';
      overlayBadge = '<div class="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-orange-500 text-white font-mono font-bold text-[10px] shadow">✓ ⬇ UNDER 1ST / SUNKEN / NETTED</div>';
    } else if (tag === 'INSIDE_UGLY' || tag === 'CONDITION_RED_FLAG') {
      borderCls = 'border-fuchsia-400 ring-2 ring-fuchsia-500/70';
      overlayBadge = '<div class="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-fuchsia-600 text-white font-mono font-bold text-[10px] shadow">✓ 🚩 INSIDE UGLY / CONDITION</div>';
    } else if (tag === 'TINY_KITCHEN') {
      borderCls = 'border-yellow-400 ring-2 ring-yellow-400/70';
      overlayBadge = '<div class="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-yellow-500 text-slate-950 font-mono font-bold text-[10px] shadow">✓ 🍳 KITCHEN TOO SMALL</div>';
    } else if (tag === 'SLOPED_ROOF_VELUX') {
      borderCls = 'border-indigo-400 ring-2 ring-indigo-400/70';
      overlayBadge = '<div class="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-indigo-500 text-white font-mono font-bold text-[10px] shadow">✓ 📐 ROOF / TILTED WINDOW (-8pt)</div>';
    } else if (isTrig) {
      overlayBadge = '<div class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-amber-500/90 text-slate-950 font-mono font-bold text-[10px] shadow">🎯 AI Outside Suspect</div>';
    } else if (isSunkTrig) {
      overlayBadge = '<div class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-orange-500/90 text-white font-mono font-bold text-[10px] shadow">⬇ AI Sunken Suspect</div>';
    } else if (isKitTrig) {
      overlayBadge = '<div class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-yellow-400/95 text-slate-950 font-mono font-bold text-[10px] shadow">🍳 AI Tiny Kit Suspect</div>';
    } else if (isCondTrig) {
      overlayBadge = '<div class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-fuchsia-500/90 text-white font-mono font-bold text-[10px] shadow">🚩 AI Inside Suspect</div>';
    }

    const isOut = tag === 'OUTSIDE_UGLY' || tag === 'EX_COUNCIL' || tag === 'NETTED_UGLY_BALCONY';
    const isBsmt = tag === 'SUB_FIRST_FLOOR';
    const isIn = tag === 'INSIDE_UGLY' || tag === 'CONDITION_RED_FLAG';
    const isKit = tag === 'TINY_KITCHEN';
    const isRoof = tag === 'SLOPED_ROOF_VELUX';

    return `
      <div onclick="toggleGuiltyPhoto(${idx})" class="cursor-pointer select-none relative rounded-xl overflow-hidden border-2 ${borderCls} bg-black/40 flex flex-col transition">
        ${overlayBadge}
        ${!p.image_base64 ? `<a href="${escHtml(safeUrl(imgSrc))}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" title="Open full-size image in new tab" class="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 hover:bg-black text-white font-mono text-[10px]">🔍</a>` : ''}
        <img src="${escHtml(safeUrl(imgSrc))}" class="w-full h-44 object-cover" loading="lazy" />
        <div class="px-1.5 py-1 bg-[var(--background)] space-y-1">
          <div class="flex items-center justify-between text-[10px] font-mono">
            <span class="truncate max-w-[155px] font-semibold">#${idx + 1} ${escHtml(p.caption || '')}</span>
            <span class="text-[var(--muted-foreground)]">${p.zs_council != null ? `C:${Math.round(p.zs_council * 100)}%` : ''}</span>
          </div>
          <div class="grid grid-cols-5 gap-0.5 text-[8.5px] font-mono font-bold">
            <button onclick="setPhotoTagDirect(event,${idx},'OUTSIDE_UGLY')" title="1-click Outside Ugly / Ex-Council" class="py-0.5 rounded border ${isOut ? 'bg-rose-600 text-white border-rose-400' : 'border-rose-500/40 text-rose-300 hover:bg-rose-500/20'}">🏢Out</button>
            <button onclick="setPhotoTagDirect(event,${idx},'SUB_FIRST_FLOOR')" title="1-click Under 1st Floor / Sunken / Netted" class="py-0.5 rounded border ${isBsmt ? 'bg-orange-500 text-white border-orange-300' : 'border-orange-500/40 text-orange-300 hover:bg-orange-500/20'}">⬇Bsm</button>
            <button onclick="setPhotoTagDirect(event,${idx},'INSIDE_UGLY')" title="1-click Inside Ugly / Pipes / Stairs in Toilet" class="py-0.5 rounded border ${isIn ? 'bg-fuchsia-600 text-white border-fuchsia-300' : 'border-fuchsia-500/40 text-fuchsia-300 hover:bg-fuchsia-500/20'}">🚩In</button>
            <button onclick="setPhotoTagDirect(event,${idx},'TINY_KITCHEN')" title="1-click Kitchen Is Too Small" class="py-0.5 rounded border ${isKit ? 'bg-yellow-400 text-slate-950 border-yellow-200' : 'border-yellow-500/40 text-yellow-300 hover:bg-yellow-500/20'}">🍳Kit</button>
            <button onclick="setPhotoTagDirect(event,${idx},'SLOPED_ROOF_VELUX')" title="1-click Roof Floor / Tilted Velux Window (-8 pts)" class="py-0.5 rounded border ${isRoof ? 'bg-indigo-500 text-white border-indigo-300' : 'border-indigo-500/40 text-indigo-300 hover:bg-indigo-500/20'}">📐Roof</button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  const autoSaveBadge = state.VISION_AUTOSAVE_STATE === 'saving'
    ? '<span class="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-mono font-bold text-[11px]">⏳ Saving…</span>'
    : (state.VISION_AUTOSAVE_STATE === 'saved'
      ? `<span class="px-2 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/60 text-emerald-300 font-mono font-bold text-[11px]">✓ Auto-Saved (${selCount} photo${selCount === 1 ? '' : 's'})</span>`
      : (state.VISION_AUTOSAVE_STATE === 'error'
        ? '<span class="px-2 py-0.5 rounded bg-rose-500/25 text-rose-300 font-mono font-bold text-[11px]">⚠ Save Error</span>'
        : ''));

  const floorBadge = cur.floor_tier === 'BASEMENT_OR_LOWER_GROUND'
    ? '<span class="px-2 py-0.5 rounded bg-orange-500/25 text-orange-300 font-mono font-bold">⬇ Basement / Lower Ground</span>'
    : (cur.floor_tier === 'GROUND_FLOOR'
      ? '<span class="px-2 py-0.5 rounded bg-amber-500/25 text-amber-300 font-mono font-bold">⬇ Ground Floor</span>'
      : (cur.floor_tier === 'UPPER_FLOOR'
        ? '<span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono">⬆ Upper Floor</span>'
        : ''));

  stage.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
      <div class="space-y-1">
        <div class="flex flex-wrap items-center gap-2">
          <div class="inline-flex items-center gap-1">
            <button onclick="stepVisionCard(-1)" ${state.VISION_IDX <= 0 ? 'disabled' : ''} title="Previous card in batch (← Arrow)" class="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] disabled:opacity-40 font-mono font-bold">←</button>
            <span class="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-mono font-bold">Property ${state.VISION_IDX + 1} / ${state.VISION_BATCH.length}</span>
            <button onclick="stepVisionCard(1)" title="Next card (→ Arrow — clicked photo tags are already auto-saved!)" class="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] font-mono font-bold">→</button>
          </div>
          <span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono">${escHtml(cur.query_reason || '')}</span>
          ${floorBadge}
          ${autoSaveBadge}
          <a href="${detailUrl}" target="_blank" class="text-sm font-bold hover:underline">${escHtml(cur.address)} (${escHtml(cur.postcode || cur.outcode)}) ↗</a>
          <span class="font-mono text-[11px] text-[var(--muted-foreground)]">${allPhotos.length} Photos</span>
        </div>
        <div class="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--muted-foreground)]">
          <span>Price: <strong class="text-white">£${Math.round(cur.price).toLocaleString()}</strong> (${escHtml(cur.sale_mechanism)})</span>
          <span>Math v3 Score: <strong class="text-sky-300">${cur.score.toFixed(1)}</strong></span>
          <span>LSOA Council: <strong class="${cur.lsoa_council_pct >= 30 ? 'text-rose-300' : 'text-emerald-300'}">${cur.lsoa_council_pct}%</strong></span>
          <span>Affluence: <strong>${cur.lsoa_affluence}</strong></span>
          <a href="${escHtml(safeUrl(cur.street_view_url || '#'))}" target="_blank" rel="noopener noreferrer" class="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 font-bold hover:bg-indigo-500/35">📍 Google Street View ↗</a>
          <a href="${escHtml(safeUrl(cur.url || (String(cur.pid).startsWith('stb_') ? ('https://www.sharetobuy.com/properties/' + String(cur.pid).slice(4) + '/') : ('https://www.rightmove.co.uk/properties/' + cur.pid))))}" target="_blank" rel="noopener noreferrer" class="underline text-[var(--muted-foreground)] hover:text-white">#${escHtml(cur.pid)} ${escHtml(cur.platform || (String(cur.pid).startsWith('stb_') ? 'Share to Buy' : 'Rightmove'))} ↗</a>
        </div>
      </div>
      <div class="flex items-center gap-2 font-mono">
        <div class="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-right">
          <div class="text-[10px] text-[var(--muted-foreground)]">Out · Bsmt · In · Kit</div>
          <div class="text-xs font-bold">
            <span class="text-rose-400">${Math.round((cur.ex_council_prob || 0) * 100)}%</span> ·
            <span class="text-orange-300">${Math.round((cur.sunken_basement_prob || 0) * 100)}%</span> ·
            <span class="text-fuchsia-300">${Math.round((cur.condition_red_flag_prob || 0) * 100)}%</span> ·
            <span class="text-yellow-300">${Math.round((cur.tiny_kitchen_prob || 0) * 100)}%</span>
          </div>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-2.5 max-h-[62vh] overflow-y-auto pr-1">
      ${photosHtml}
    </div>

    <div class="grid grid-cols-1 md:grid-cols-4 gap-2.5 pt-2 border-t border-[var(--border)]">
      <button onclick="stepVisionCard(1)" class="py-3 px-3 rounded-xl border-2 ${selCount > 0 ? 'border-emerald-400 bg-emerald-600 text-white shadow-lg' : 'border-[var(--border)] bg-[var(--secondary)] text-white'} font-bold text-left transition">
        <div class="text-xs font-mono">[Enter / →] ${selCount > 0 ? '✓ Tags Auto-Saved!' : 'Browse Next'}</div>
        <div class="text-sm mt-0.5">${selCount > 0 ? `Next Card (${selCount} Photo Tag${selCount > 1 ? 's' : ''} Saved) →` : '→ Next Property Card'}</div>
      </button>
      <button onclick="submitVisionLabel('KEEP_GOOD_BUILDING')" class="py-3 px-3 rounded-xl border-2 border-emerald-500/60 bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-200 font-bold text-left transition">
        <div class="text-xs font-mono text-emerald-300">[Space / Key 3] Keep &amp; Whitelist</div>
        <div class="text-sm mt-0.5">✅ All Photos Fine — Good Flat</div>
      </button>
      <button onclick="submitVisionLabel('OUTSIDE_UGLY')" class="py-3 px-3 rounded-xl border border-rose-500/50 bg-rose-500/10 hover:bg-rose-500/25 text-rose-200 font-semibold text-left transition">
        <div class="text-xs font-mono text-rose-300">[Key 1] Quick Bldg Exclude</div>
        <div class="text-sm mt-0.5">🏢 Outside Ugly / Ex-Council</div>
      </button>
      <button onclick="submitVisionLabel('SUB_FIRST_FLOOR')" class="py-3 px-3 rounded-xl border border-orange-500/50 bg-orange-500/10 hover:bg-orange-500/25 text-orange-200 font-semibold text-left transition">
        <div class="text-xs font-mono text-orange-300">[Key 2] Quick Floor Exclude</div>
        <div class="text-sm mt-0.5">⬇ Under 1st Floor / Basement</div>
      </button>
    </div>
  `;
}

export async function submitSelectedGuiltyPhotos() {
  stepVisionCard(1);
}

export async function submitVisionLabel(label, selectedPhotosArr = null) {
  if (!state.VISION_BATCH.length || state.VISION_IDX >= state.VISION_BATCH.length) return;
  const cur = state.VISION_BATCH[state.VISION_IDX];
  markVisionPidSeen(cur.pid);
  state.VISION_SELECTED_PHOTOS.clear();
  state.VISION_AUTOSAVE_STATE = '';
  state.VISION_IDX += 1;
  state.VISION_PENDING_RETRAIN += 1;
  const doRetrainNow = (state.VISION_PENDING_RETRAIN >= 8 || state.VISION_IDX >= state.VISION_BATCH.length);
  if (doRetrainNow) state.VISION_PENDING_RETRAIN = 0;
  if (state.VISION_IDX < state.VISION_BATCH.length) hydrateCardSavedTags(state.VISION_BATCH[state.VISION_IDX]);
  renderVisionStage();
  try {
    const r = await fetch(API_BASE + '/api/vision/label', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pid: cur.pid,
        label,
        image_url: cur.top_trigger_image_url || '',
        selected_photos: selectedPhotosArr,
        retrain: doRetrainNow,
      }),
    });
    const d = await r.json();
    if (r.ok && d.ok && d.status) updateVisionKpiUi(d.status);
    if (state.VISION_IDX >= state.VISION_BATCH.length) {
      await forceVisionRetrain();
    }
  } catch (_) {}
}

export async function forceVisionRetrain() {
  const btn = document.getElementById('btn-vis-retrain');
  if (btn) btn.textContent = '⏳ Retraining All 4 Heads (<0.25s)…';
  try {
    const r = await fetch(API_BASE + '/api/vision/retrain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const d = await r.json();
    if (r.ok && d.ok) {
      state.VISION_PENDING_RETRAIN = 0;
      updateVisionKpiUi(d.status);
      const ir = await fetch(API_BASE + '/api/items', { cache: 'no-store' });
      if (ir.ok) {
        const payload = await ir.json();
        state.ITEMS = payload.items || [];
        state.ITEMS.forEach((it) => { it.score = it[state.activeProfile]; });
        const lrbEl = document.getElementById('low-rent-bypass-count');
        if (lrbEl) lrbEl.textContent = String(state.ITEMS.filter((x) => x.is_low_rent_bypass).length);
        state.VAULT_BREAKDOWN = payload.vault_breakdown || [];
        document.getElementById('hf-tab-hidden').textContent = String(payload.hidden_by_hard_filters || 0);
        hydrateHardFilterForm();
        render(true);
      }
      await loadNextFreshVisionBatch();
    }
  } catch (_) {}
  if (btn) btn.textContent = '⚡ Retrain All 4 Heads & Refresh (<0.25s)';
}
