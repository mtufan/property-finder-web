import {
  API_BASE,
  DEFAULT_SOFT_KEY,
  LOCAL_DEC_KEY,
  MULTI_COLS,
  SAVED_SEARCHES_KEY,
  SESSION_SOFT_KEY,
  commuteShade,
  encPid,
  escHtml,
  hooks,
  ruleBadges,
  safeUrl,
  state,
  upgradeRmUrl,
} from './state.js';

export function distinctValues(col) {
  const s = new Set();
  state.ITEMS.forEach((it) => s.add(String(it[col] ?? '')));
  return Array.from(s).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function openPopover(ev, col, title) {
  ev.stopPropagation();
  const pop = document.getElementById('ms-popover');
  if (state.activeCol === col && !pop.classList.contains('hidden')) {
    closePopover();
    return;
  }
  state.activeCol = col;
  document.getElementById('ms-title').textContent = title + ' (Multi-Select)';
  document.getElementById('ms-search').value = '';
  renderPopoverList();
  const rect = ev.currentTarget.getBoundingClientRect();
  pop.style.top = Math.min(window.innerHeight - 310, rect.bottom + 6) + 'px';
  pop.style.left = Math.min(window.innerWidth - 270, Math.max(8, rect.left)) + 'px';
  pop.classList.remove('hidden');
}

export function closePopover() {
  document.getElementById('ms-popover').classList.add('hidden');
  state.activeCol = null;
}

export function togglePopoverCountSort() {
  setPopoverSort(state.popoverSortMode === 'count_desc' ? 'count_asc' : 'count_desc');
}

export function setPopoverSort(mode) {
  state.popoverSortMode = mode;
  const azBtn = document.getElementById('pop-srt-az');
  const cntBtn = document.getElementById('pop-srt-count');
  if (azBtn) {
    azBtn.className = (state.popoverSortMode === 'az')
      ? 'px-1.5 py-0.5 rounded bg-[var(--primary)] text-[var(--primary-foreground)] font-bold'
      : 'px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--background)]';
  }
  if (cntBtn) {
    const isCnt = state.popoverSortMode.startsWith('count_');
    cntBtn.textContent = state.popoverSortMode === 'count_desc' ? 'Count ↓' : (state.popoverSortMode === 'count_asc' ? 'Count ↑' : 'Count ↕');
    cntBtn.className = isCnt
      ? 'px-1.5 py-0.5 rounded bg-[var(--primary)] text-[var(--primary-foreground)] font-bold'
      : 'px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--background)]';
  }
  renderPopoverList();
}

export function setPopoverExcludeMode(isExcl) {
  if (!state.activeCol) return;
  state.excludeModes[state.activeCol] = Boolean(isExcl);
  renderPopoverList();
  updateMultiBtnLabels();
  render();
}

export function renderPopoverList() {
  if (!state.activeCol) return;
  const isExcl = Boolean(state.excludeModes[state.activeCol]);
  const incBtn = document.getElementById('pop-mode-inc');
  const excBtn = document.getElementById('pop-mode-exc');
  if (incBtn) {
    incBtn.className = !isExcl
      ? 'px-1.5 py-0.5 rounded bg-[var(--primary)] text-[var(--primary-foreground)] font-bold'
      : 'px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--background)]';
  }
  if (excBtn) {
    excBtn.className = isExcl
      ? 'px-1.5 py-0.5 rounded bg-red-500/80 text-white font-bold'
      : 'px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--background)]';
  }
  const isChildLoc = (state.activeCol === 'area' || state.activeCol === 'postcode');
  const hasBoroughSel = state.selectedSets.borough && state.selectedSets.borough.size > 0;
  const pWrap = document.getElementById('ms-parent-wrap');
  if (pWrap) pWrap.classList.toggle('hidden', !(isChildLoc && hasBoroughSel));
  const followParent = isChildLoc && hasBoroughSel && document.getElementById('ms-follow-parent')?.checked;

  const q = document.getElementById('ms-search').value.trim().toLowerCase();
  const box = document.getElementById('ms-options');
  const countMap = new Map();
  const allowedSet = new Set();
  state.ITEMS.forEach((it) => {
    if ((state.activeProfile === 'score_own_home' || state.activeProfile === 'score_overall') && it.tier === 'Auction' && state.activeCol !== 'tier' && state.selectedSets.tier.size === 0) return;
    if (followParent && !state.selectedSets.borough.has(String(it.borough ?? ''))) return;
    const k = String(it[state.activeCol] ?? '');
    allowedSet.add(k);
    countMap.set(k, (countMap.get(k) || 0) + 1);
  });
  const baseVals = followParent ? Array.from(allowedSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) : distinctValues(state.activeCol);
  const entries = baseVals
    .filter((v) => !q || v.toLowerCase().includes(q))
    .map((v) => ({ val: v, cnt: countMap.get(v) || 0 }));

  if (state.popoverSortMode === 'count_desc') {
    entries.sort((a, b) => (b.cnt - a.cnt) || a.val.localeCompare(b.val, undefined, { numeric: true }));
  } else if (state.popoverSortMode === 'count_asc') {
    entries.sort((a, b) => (a.cnt - b.cnt) || a.val.localeCompare(b.val, undefined, { numeric: true }));
  }

  const sel = state.selectedSets[state.activeCol];
  box.innerHTML = '';
  entries.forEach(({ val: v, cnt }) => {
    const checked = sel.size === 0 ? false : sel.has(v);
    const lbl = document.createElement('label');
    lbl.className = 'flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-[var(--secondary)] cursor-pointer';
    lbl.innerHTML = `<span class="flex items-center gap-1.5 truncate"><input type="checkbox" ${checked ? 'checked' : ''} /> <span class="truncate">${escHtml(v)}</span></span><span class="font-mono text-[10px] text-[var(--muted-foreground)]">${cnt}</span>`;
    lbl.querySelector('input').addEventListener('change', (ev) => {
      if (ev.target.checked) sel.add(v);
      else sel.delete(v);
      updateMultiBtnLabels();
      render();
    });
    box.appendChild(lbl);
  });
}

export function selectAllPopover(all) {
  if (!state.activeCol) return;
  state.selectedSets[state.activeCol].clear();
  if (all) distinctValues(state.activeCol).forEach((v) => state.selectedSets[state.activeCol].add(v));
  renderPopoverList();
  updateMultiBtnLabels();
  render();
}

export function updateMultiBtnLabels() {
  MULTI_COLS.forEach((col) => {
    const btn = document.getElementById('btn-ms-' + col);
    if (!btn) return;
    const sel = state.selectedSets[col];
    const isExcl = Boolean(state.excludeModes[col]);
    if (sel.size === 0) {
      btn.textContent = col === 'bypassed_filter_label' ? '⚡ Bypass: All ▾' : 'All ▾';
      btn.classList.remove('border-[var(--primary)]', 'border-red-500', 'text-red-300', 'font-bold');
    } else if (isExcl) {
      btn.textContent = `✕ Excl (${sel.size})`;
      btn.classList.remove('border-[var(--primary)]');
      btn.classList.add('border-red-500', 'text-red-300', 'font-bold');
    } else {
      const arr = Array.from(sel);
      btn.classList.remove('border-red-500', 'text-red-300');
      btn.textContent = (arr.length <= 2 ? arr.join(', ') : `${arr.length} selected`) + ' ▾';
      btn.classList.add('border-[var(--primary)]', 'font-bold');
    }
  });
}

export function matchNumExpr(val, expr) {
  if (!expr) return true;
  if (val == null || Number.isNaN(val)) return false;
  const s = expr.replace(/[£,\s]/g, '');
  let m;
  if ((m = s.match(/^<=(\d+(?:\.\d+)?)$/))) return val <= Number(m[1]);
  if ((m = s.match(/^<(\d+(?:\.\d+)?)$/))) return val < Number(m[1]);
  if ((m = s.match(/^>=(\d+(?:\.\d+)?)$/))) return val >= Number(m[1]);
  if ((m = s.match(/^>(\d+(?:\.\d+)?)$/))) return val > Number(m[1]);
  if ((m = s.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/))) return val >= Number(m[1]) && val <= Number(m[2]);
  if ((m = s.match(/^(\d+(?:\.\d+)?)$/))) return val <= Number(m[1]);
  return true;
}

export function updateSortIndicators() {
  ['price', 'full_price', 'mechanism', 'lease_yrs', 'monthly_cost', 'score', 'date_display', 'to_work_min', 'to_centre_min', 'walk_min', 'so_rent_pct'].forEach((k) => {
    const el = document.getElementById('srt-' + k);
    if (!el) return;
    el.textContent = (state.sortKey === k) ? (state.sortDir === 1 ? '▲' : '▼') : '↕';
  });
  const sel = document.getElementById('sort-select');
  const v = state.sortKey + ':' + state.sortDir;
  if (sel && [...sel.options].some((o) => o.value === v)) sel.value = v;
}

export function applySortSelect() {
  const [k, d] = document.getElementById('sort-select').value.split(':');
  state.sortKey = k;
  state.sortDir = Number(d);
  updateSortIndicators();
  render();
}

export function toggleSort(k) {
  if (state.sortKey === k) state.sortDir *= -1;
  else {
    state.sortKey = k;
    state.sortDir = (k === 'score' || k === 'date_display' || k === 'lease_yrs') ? -1 : 1;
  }
  updateSortIndicators();
  render();
}

export function syncMobileFilterInputs() {
  const pairs = [['f-addr', 'm-addr'], ['f-score', 'm-score'], ['f-work', 'm-work']];
  pairs.forEach(([deskId, mobId]) => {
    const d = document.getElementById(deskId);
    const m = document.getElementById(mobId);
    if (d && m) m.value = d.value || '';
  });
}

export function openFiltersDrawer() {
  document.getElementById('filters-drawer-backdrop')?.classList.remove('hidden');
  document.getElementById('filters-drawer')?.classList.remove('hidden');
}

export function closeFiltersDrawer() {
  document.getElementById('filters-drawer-backdrop')?.classList.add('hidden');
  document.getElementById('filters-drawer')?.classList.add('hidden');
}

export function toggleQuick2Bath() {
  const s = state.selectedSets.baths_band;
  if (!s) return;
  if (s.has('2+ Baths')) s.delete('2+ Baths');
  else {
    s.clear();
    state.excludeModes.baths_band = false;
    s.add('2+ Baths');
  }
  updateMultiBtnLabels();
  render();
}

export function toggleQuickDrops() {
  state.onlyDrops = !state.onlyDrops;
  render();
}

export function applyQuickRentPreset(val) {
  const el = document.getElementById('f-rent-pct');
  if (el) el.value = val || '';
  render();
}

export function removeFilterChip(kind, key) {
  if (kind === 'multi' && state.selectedSets[key]) {
    state.selectedSets[key].clear();
    state.excludeModes[key] = false;
    updateMultiBtnLabels();
  } else if (kind === 'input') {
    const el = document.getElementById(key);
    if (el) el.value = '';
    if (key === 'f-addr') {
      const q = document.getElementById('q-addr');
      if (q) q.value = '';
    }
  } else if (kind === 'check') {
    const el = document.getElementById(key);
    if (el) el.checked = false;
  } else if (kind === 'drops') {
    state.onlyDrops = false;
  }
  render();
}

export function renderActiveFilterChips() {
  const bar = document.getElementById('active-filter-chips-bar');
  const box = document.getElementById('active-filter-chips-list');
  const badge = document.getElementById('filters-active-badge');
  if (!bar || !box) return;
  const chips = [];
  const inputDefs = [
    ['f-pid', 'ID'], ['f-addr', 'Search'], ['f-work', 'Work'], ['f-centre', 'Centre'],
    ['f-walk', 'Walk'], ['f-rent-pct', 'Rem. Rent'], ['f-score', 'Score'],
    ['f-date', 'Date'], ['f-date-window', 'Activity'], ['f-date-from', 'From'], ['f-date-to', 'To'], ['f-min-inc-expr', 'MinInc'],
  ];
  inputDefs.forEach(([id, lbl]) => {
    const v = (document.getElementById(id)?.value || '').trim();
    if (v) chips.push({ kind: 'input', key: id, text: `${lbl}: ${v}` });
  });
  if (document.getElementById('f-min-inc-only')?.checked) chips.push({ kind: 'check', key: 'f-min-inc-only', text: 'Stated MinInc only' });
  if (document.getElementById('f-group-bldg')?.checked) chips.push({ kind: 'check', key: 'f-group-bldg', text: '🏢 Group by Building' });
  if (document.getElementById('f-hide-removed')?.checked) chips.push({ kind: 'check', key: 'f-hide-removed', text: 'Hide Disapproved' });
  if (document.getElementById('f-hide-low-rent-bypass')?.checked) chips.push({ kind: 'check', key: 'f-hide-low-rent-bypass', text: 'Hide Low-Rent Exceptions' });
  if (state.onlyDrops) chips.push({ kind: 'drops', key: 'onlyDrops', text: '📉 Price Drops / Motivated' });
  MULTI_COLS.forEach((c) => {
    const s = state.selectedSets[c];
    if (s && s.size > 0) {
      const vals = Array.from(s).slice(0, 2).join(', ') + (s.size > 2 ? ` +${s.size - 2}` : '');
      chips.push({ kind: 'multi', key: c, text: `${state.excludeModes[c] ? 'NOT ' : ''}${c.replace(/_/g, ' ')}: ${vals}` });
    }
  });
  if (badge) {
    badge.textContent = String(chips.length);
    badge.classList.toggle('hidden', chips.length === 0);
  }
  if (!chips.length) {
    bar.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  bar.classList.remove('hidden');
  box.innerHTML = chips.map((ch) =>
    `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--secondary)] border border-[var(--border)] text-[11px] font-mono">
      <span>${escHtml(ch.text)}</span>
      <button onclick="removeFilterChip('${ch.kind}','${escHtml(ch.key)}')" class="text-[var(--muted-foreground)] hover:text-rose-300 font-bold">×</button>
    </span>`
  ).join('');
}

export function onDateWindowPresetChange() {
  const winEl = document.getElementById('f-date-window');
  const val = (winEl?.value || '').trim();
  if (val && val !== 'reduced') {
    const fromEl = document.getElementById('f-date-from');
    const toEl = document.getElementById('f-date-to');
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
  }
  render();
}

export function onCustomDateRangeChange() {
  const fromVal = (document.getElementById('f-date-from')?.value || '').trim();
  const toVal = (document.getElementById('f-date-to')?.value || '').trim();
  const winEl = document.getElementById('f-date-window');
  if ((fromVal || toVal) && winEl && winEl.value && winEl.value !== 'reduced') {
    winEl.value = '';
  }
  render();
}

export function clearAllFilters() {
  ['f-pid', 'f-addr', 'q-addr', 'f-work', 'f-centre', 'f-walk', 'f-rent-pct', 'q-rent-preset', 'f-score', 'f-date', 'f-date-window', 'f-date-from', 'f-date-to', 'f-min-inc-expr', 'm-addr', 'm-score', 'm-work'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const mio = document.getElementById('f-min-inc-only'); if (mio) mio.checked = false;
  const hlrb = document.getElementById('f-hide-low-rent-bypass'); if (hlrb) hlrb.checked = false;
  const gb = document.getElementById('f-group-bldg'); if (gb) gb.checked = false;
  const hr = document.getElementById('f-hide-removed'); if (hr) hr.checked = false;
  state.onlyDrops = false;
  MULTI_COLS.forEach((c) => { state.selectedSets[c].clear(); state.excludeModes[c] = false; });
  state.ACTIVE_SAVED_SEARCH_ID = null;
  renderSavedSearchesBar();
  updateMultiBtnLabels();
  closePopover();
  render();
}

export function buildingGroupInfo(it) {
  const addr = String(it.address || '').trim();
  let label = addr;
  if (addr.includes('|')) {
    label = addr.split('|')[0].trim();
  } else {
    label = addr.replace(/^(?:flat|apartment|apt|unit|plot)\s+[a-z0-9.\-]+\s*,?\s*/i, '').split(',')[0].trim();
  }
  const norm = label.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 28);
  const oc = String(it.postcode || '').toUpperCase().trim();
  return { key: `${oc}::${norm || it.pid}`, label: label || addr };
}

export function toggleBuildingGroup(bKey) {
  if (state.expandedBuildingGroups.has(bKey)) state.expandedBuildingGroups.delete(bKey);
  else state.expandedBuildingGroups.add(bKey);
  render(true);
}

export function scheduleRender() {
  if (state.renderTimer) clearTimeout(state.renderTimer);
  state.renderTimer = setTimeout(() => { render(); }, 120);
}

export function setPage(p) {
  state.currentPage = Math.max(1, p);
  render(true);
}

export function setPageSize(sz) {
  state.pageSize = Number(sz) || 100;
  state.currentPage = 1;
  render(true);
}

export function renderPagerBars(totalItems, totalPages, startIdx, endIdx) {
  const html = totalItems === 0
    ? '<span class="text-[var(--muted-foreground)] font-mono">0 matching properties</span><span></span>'
    : `
      <div class="flex items-center gap-2 font-mono">
        <span>Rows <strong>${startIdx + 1}–${endIdx}</strong> of <strong>${totalItems.toLocaleString()}</strong></span>
        <span class="text-[var(--muted-foreground)]">·</span>
        <label class="flex items-center gap-1 text-[var(--muted-foreground)]">
          <span>Per page:</span>
          <select onchange="setPageSize(this.value)" class="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]">
            ${[50, 100, 250, 500].map((n) => `<option value="${n}" ${n === state.pageSize ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="flex items-center gap-1 font-mono">
        <button onclick="setPage(1)" ${state.currentPage <= 1 ? 'disabled' : ''} class="px-2 py-1 rounded border border-[var(--border)] bg-[var(--background)] disabled:opacity-40 hover:bg-[var(--secondary)]">⟪ First</button>
        <button onclick="setPage(${state.currentPage - 1})" ${state.currentPage <= 1 ? 'disabled' : ''} class="px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--background)] disabled:opacity-40 hover:bg-[var(--secondary)]">← Prev</button>
        <span class="px-2.5 py-1 rounded bg-[var(--secondary)] font-bold">Page ${state.currentPage} / ${totalPages}</span>
        <button onclick="setPage(${state.currentPage + 1})" ${state.currentPage >= totalPages ? 'disabled' : ''} class="px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--background)] disabled:opacity-40 hover:bg-[var(--secondary)]">Next →</button>
        <button onclick="setPage(${totalPages})" ${state.currentPage >= totalPages ? 'disabled' : ''} class="px-2 py-1 rounded border border-[var(--border)] bg-[var(--background)] disabled:opacity-40 hover:bg-[var(--secondary)]">Last ⟫</button>
      </div>
    `;
  const pt = document.getElementById('pager-top');
  const pb = document.getElementById('pager-bottom');
  if (pt) pt.innerHTML = html;
  if (pb) pb.innerHTML = html;
}

export function render(keepPage = false) {
  const fp = document.getElementById('f-pid').value.trim().toLowerCase();
  const fa = document.getElementById('f-addr').value.trim().toLowerCase();
  const fwk = (document.getElementById('f-work')?.value || '').trim();
  const fct = (document.getElementById('f-centre')?.value || '').trim();
  const fwlk = (document.getElementById('f-walk')?.value || '').trim();
  const frp = document.getElementById('f-rent-pct').value.trim();
  const fsc = document.getElementById('f-score').value.trim();
  const fd = document.getElementById('f-date').value.trim().toLowerCase();
  const fDateWin = (document.getElementById('f-date-window')?.value || '').trim();
  const fDateFrom = (document.getElementById('f-date-from')?.value || '').trim();
  const fDateTo = (document.getElementById('f-date-to')?.value || '').trim();
  const fMinInc = (document.getElementById('f-min-inc-expr')?.value || '').trim();
  const fIncOnly = Boolean(document.getElementById('f-min-inc-only')?.checked);

  function matchDateWindow(dateDisplay, winVal, nowMs) {
    if (!winVal) return true;
    const s = String(dateDisplay || '');
    if (winVal === 'reduced') return s.toLowerCase().includes('reduced');
    const matches = s.match(/\d{4}-\d{2}-\d{2}/g);
    if (!matches || matches.length === 0) return false;
    const latest = matches[matches.length - 1];
    const ts = Date.parse(latest + 'T00:00:00Z');
    if (Number.isNaN(ts)) return false;
    return ((nowMs - ts) / 86400000) <= (Number(winVal) + 0.999);
  }

  function matchDateRange(dateDisplay, fromIso, toIso) {
    if (!fromIso && !toIso) return true;
    const s = String(dateDisplay || '');
    const matches = s.match(/\d{4}-\d{2}-\d{2}/g);
    if (!matches || matches.length === 0) return false;
    const latest = matches[matches.length - 1];
    if (fromIso && latest < fromIso) return false;
    if (toIso && latest > toIso) return false;
    return true;
  }

  function matchIncomeExpr(val, rawExpr, requireStated) {
    if (!rawExpr) return true;
    if (val == null) return !requireStated;
    const normTok = (s) => {
      const clean = String(s || '').trim().toLowerCase().replace(/[£,\s]/g, '');
      const n = parseFloat(clean.replace(/k$/, ''));
      if (Number.isNaN(n)) return null;
      return (clean.endsWith('k') || n < 500) ? n * 1000 : n;
    };
    const ex = rawExpr.trim();
    const mRange = ex.match(/^([£\d.,k\s]+)[-–]([£\d.,k\s]+)$/i);
    if (mRange) {
      const lo = normTok(mRange[1]), hi = normTok(mRange[2]);
      if (lo != null && hi != null) return val >= lo && val <= hi;
    }
    const mOp = ex.match(/^(<=|>=|<|>|=)?\s*([£\d.,k\s]+)$/i);
    if (mOp) {
      const op = mOp[1] || '<=';
      const t = normTok(mOp[2]);
      if (t == null) return true;
      if (op === '<=') return val <= t;
      if (op === '<') return val < t;
      if (op === '>=') return val >= t;
      if (op === '>') return val > t;
      return Math.abs(val - t) < 1;
    }
    return true;
  }

  const hideRem = Boolean(document.getElementById('f-hide-removed')?.checked);
  const hideLowRentBypass = Boolean(document.getElementById('f-hide-low-rent-bypass')?.checked);
  const filterSig = JSON.stringify([
    state.activeProfile, state.sortKey, state.sortDir, state.onlyDrops, hideRem, hideLowRentBypass, fp, fa, fwk, fct, fwlk, frp, fsc, fd, fDateWin, fMinInc, fIncOnly,
    MULTI_COLS.map((c) => [c, Boolean(state.excludeModes[c]), Array.from(state.selectedSets[c]).sort()]),
  ]);
  if (!keepPage && filterSig !== state.lastFilterSig) {
    state.currentPage = 1;
  }
  state.lastFilterSig = filterSig;

  const nowMs = Date.now();
  let list = state.ITEMS.filter((it) => {
    if ((state.activeProfile === 'score_own_home' || state.activeProfile === 'score_overall') && it.tier === 'Auction' && state.selectedSets.tier.size === 0) return false;
    if (hideLowRentBypass && it.is_low_rent_bypass) return false;
    if (state.onlyDrops && !((it.price_drop_pct || 0) > 0 || it.motivated_seller)) return false;
    if (fp && !it.pid.toLowerCase().includes(fp)) return false;
    if (fa) {
      const addrLow = it.address.toLowerCase();
      const terms = fa.split(',').map((t) => t.trim()).filter(Boolean);
      for (const term of terms) {
        if (term.startsWith('-') && term.length > 1) {
          if (addrLow.includes(term.slice(1).trim())) return false;
        } else if (!addrLow.includes(term)) {
          return false;
        }
      }
    }
    if (fwk && !matchNumExpr(it.to_work_min, fwk)) return false;
    if (fct && !matchNumExpr(it.to_centre_min, fct)) return false;
    if (fwlk && !matchNumExpr(it.walk_min, fwlk)) return false;
    if (frp && !matchNumExpr(it.so_rent_pct, frp)) return false;
    if (fsc && !matchNumExpr(it.score, fsc)) return false;
    if (fd && !it.date_display.toLowerCase().includes(fd)) return false;
    if (fDateWin && !matchDateWindow(it.date_display, fDateWin, nowMs)) return false;
    if ((fDateFrom || fDateTo) && !matchDateRange(it.date_display, fDateFrom, fDateTo)) return false;
    if (fIncOnly && !fMinInc && it.min_income_req_gbp == null) return false;
    if (fMinInc && !matchIncomeExpr(it.min_income_req_gbp, fMinInc, fIncOnly)) return false;
    for (const col of MULTI_COLS) {
      const sel = state.selectedSets[col];
      if (sel.size > 0) {
        const hasVal = sel.has(String(it[col] ?? ''));
        if (state.excludeModes[col] ? hasVal : !hasVal) return false;
      }
    }
    return true;
  });

  const isRem = (it) => {
    const loc = state.localDecisions[it.pid];
    if (loc) return loc.action === 'REJECTED';
    return it.status_kind === 'MANUALLY_REMOVED' || it.status_kind === 'REJECTED';
  };

  const globalPool = state.ITEMS.filter((x) => !((state.activeProfile === 'score_own_home' || state.activeProfile === 'score_overall') && x.tier === 'Auction'));
  globalPool.sort((a, b) => {
    const ra = isRem(a) ? 1 : 0, rb = isRem(b) ? 1 : 0;
    if (ra !== rb) return ra - rb;
    return ((b[state.activeProfile] ?? b.score ?? -1) - (a[state.activeProfile] ?? a.score ?? -1));
  });
  const globalRankByPid = new Map();
  globalPool.forEach((x, idx) => globalRankByPid.set(x.pid, idx + 1));

  if (hideRem) list = list.filter((it) => !isRem(it));

  list.sort((a, b) => {
    const ra = isRem(a) ? 1 : 0, rb = isRem(b) ? 1 : 0;
    if (ra !== rb) return ra - rb;
    const va = a[state.sortKey], vb = b[state.sortKey];
    if (typeof va === 'number' || typeof vb === 'number') {
      const na = va == null ? (state.sortDir === 1 ? 1e12 : -1e12) : va;
      const nb = vb == null ? (state.sortDir === 1 ? 1e12 : -1e12) : vb;
      return (na - nb) * state.sortDir;
    }
    return String(va ?? '').localeCompare(String(vb ?? '')) * state.sortDir;
  });

  const groupByBldg = Boolean(document.getElementById('f-group-bldg')?.checked);
  let displayEntries = [];
  if (groupByBldg) {
    const grpMap = new Map();
    for (const it of list) {
      const bInfo = buildingGroupInfo(it);
      if (!grpMap.has(bInfo.key)) grpMap.set(bInfo.key, { bInfo, members: [] });
      grpMap.get(bInfo.key).members.push(it);
    }
    for (const g of grpMap.values()) {
      displayEntries.push({ it: g.members[0], bKey: g.bInfo.key, bLabel: g.bInfo.label, sibCount: g.members.length - 1, isChild: false });
      if (g.members.length > 1 && state.expandedBuildingGroups.has(g.bInfo.key)) {
        for (let k = 1; k < g.members.length; k++) {
          displayEntries.push({ it: g.members[k], bKey: g.bInfo.key, bLabel: g.bInfo.label, sibCount: 0, isChild: true });
        }
      }
    }
  } else {
    displayEntries = list.map((it) => ({ it, bKey: null, bLabel: '', sibCount: 0, isChild: false }));
  }

  const totalPages = Math.max(1, Math.ceil(displayEntries.length / state.pageSize));
  if (state.currentPage > totalPages) state.currentPage = totalPages;
  const startIdx = (state.currentPage - 1) * state.pageSize;
  const endIdx = Math.min(displayEntries.length, startIdx + state.pageSize);
  const pageSlice = displayEntries.slice(startIdx, endIdx);
  renderPagerBars(displayEntries.length, totalPages, startIdx, endIdx);

  const aucHidden = ((state.activeProfile === 'score_own_home' || state.activeProfile === 'score_overall') && state.selectedSets.tier.size === 0)
    ? state.ITEMS.filter((x) => x.tier === 'Auction').length : 0;
  document.getElementById('count-badge-right').textContent =
    `Showing ${list.length.toLocaleString()} Active${groupByBldg ? ` (${displayEntries.length.toLocaleString()} bldgs)` : ''}${aucHidden ? ' (+' + aucHidden + ' Auctions in Wildcard)' : ''} | ${state.TOTAL_IN_VAULT.toLocaleString()} Searched in DB`;
  const tb = document.getElementById('tbody');
  tb.innerHTML = '';
  const frag = document.createDocumentFragment();
  const colorMap = {
    FAVOURITE: 'text-amber-400 font-bold',
    INTERESTED: 'text-sky-400 font-semibold',
    RESEARCH: 'text-purple-400 font-semibold',
    MANUALLY_REMOVED: 'text-red-400 font-semibold',
    ACTIVE: 'text-emerald-400 font-mono',
  };
  pageSlice.forEach((entry, idxInSlice) => {
    const it = entry.it;
    const i = startIdx + idxInSlice;
    const loc = state.localDecisions[it.pid];
    const removed = isRem(it);
    const tr = document.createElement('tr');
    tr.className = 'border-b border-[var(--border)] ' + (removed ? 'opacity-55 ' : '') + (entry.isChild ? 'bg-slate-900/60' : '');
    const pEnc = encPid(it.pid);
    const bKeyEnc = entry.bKey ? encPid(entry.bKey) : '';
    const bGroupPill = entry.sibCount > 0
      ? ` <button onclick="toggleBuildingGroup(decodeURIComponent('${bKeyEnc}'))" class="px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 text-sky-300 border border-sky-500/40 font-mono text-[9px] font-bold">${state.expandedBuildingGroups.has(entry.bKey) ? '▾ Hide' : '🏢 +' + entry.sibCount + ' plots ▾'}</button>`
      : (entry.isChild ? '<span class="text-sky-400 font-mono mr-1">↳</span>' : '');
    const detailUrl = './property.html?pid=' + encodeURIComponent(it.pid);
    const gRank = globalRankByPid.get(it.pid) ?? (i + 1);
    const showFilterIdx = (gRank !== (i + 1));
    const idxBadge = `<a href="${detailUrl}" target="_blank" rel="noopener noreferrer" title="London-Wide Rank #${gRank} (Filtered Row #${i + 1}) — Open Detail Page" class="px-2 py-0.5 rounded bg-[var(--secondary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] font-mono font-bold inline-block transition whitespace-nowrap">#${gRank} ↗</a>${showFilterIdx ? `<div class="text-[9px] text-[var(--muted-foreground)] font-mono mt-0.5 text-center">(${i + 1})</div>` : ''}`;
    const img = it.image_url
      ? `<button onclick="openGalleryLightbox(decodeURIComponent('${pEnc}'))" title="Click to browse larger photos" class="block focus:outline-none group relative"><img src="${escHtml(safeUrl(it.image_url))}" class="w-16 h-11 object-cover rounded border border-[var(--border)] group-hover:border-[var(--primary)] transition" loading="lazy" /><span class="absolute bottom-0.5 right-0.5 bg-black/75 text-[9px] px-1 rounded text-white font-mono">🔍</span></button>`
      : '<div class="w-16 h-11 rounded border border-[var(--border)] flex items-center justify-center text-[10px]">—</div>';
    const rentTag = it.rent_est ? '<div class="text-[10px] text-amber-400 font-mono">⚠ Rent est 2.75%</div>' : '';
    const effKind = loc ? (loc.action === 'FAVOURITE' ? 'FAVOURITE' : (loc.action === 'REJECTED' ? 'MANUALLY_REMOVED' : 'ACTIVE')) : it.status_kind;
    const effLabel = it.enquiry && !removed ? it.enquiry.stage_short : (loc ? (loc.action === 'FAVOURITE' ? '★ Favourite' : (loc.action === 'REJECTED' ? '✕ Manually Removed' : 'Active')) : it.status_label);
    const effNote = (it.notes && it.notes.length) ? it.notes[0].note_body.slice(0, 70) : (loc ? (loc.reason || (loc.action === 'FAVOURITE' ? 'Marked favourite' : (loc.action === 'REJECTED' ? 'Manually disapproved' : 'Restored'))) : it.status_note);
    const compPill = (it.enquiry && it.enquiry.has_competing_offer) ? ' <span class="px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[9px]">⚠ Offer</span>' : '';
    const notePill = (it.notes && it.notes.length) ? ` <span class="px-1 py-0.5 rounded bg-sky-500/20 text-sky-300 font-mono text-[9px]">📝 ${it.notes.length}</span>` : '';
    const statusCell = `<span class="${colorMap[effKind] || ''}">${escHtml(effLabel)}</span>${compPill}${notePill}<div class="text-[10px] text-[var(--muted-foreground)] truncate max-w-[160px]" title="${escHtml(effNote)}">${escHtml(effNote)}</div>`;
    const intelBadges = [
      (it.price_drop_pct > 0) ? ` <span class="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40" title="Price dropped £${Number(it.price_drop_gbp || 0).toLocaleString()} (${it.price_drop_pct}%) · ${it.days_on_market || 0}d on market">📉 -${Number(it.price_drop_pct).toFixed(1)}%</span>` : '',
      (it.motivated_seller && !(it.price_drop_pct > 0)) ? ` <span class="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold bg-amber-500/20 text-amber-200 border border-amber-500/40" title="Listed ${it.days_on_market || 0} days — potential motivated seller">⏳ ${it.days_on_market}d</span>` : '',
      (it.ppd_fmv_deviation_pct != null && it.ppd_sale_count > 0) ? ` <span class="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold ${it.ppd_fmv_deviation_pct <= -5 ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40' : (it.ppd_fmv_deviation_pct >= 10 ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40' : 'bg-slate-700/60 text-slate-200')}" title="HM Land Registry Sold Median (${it.ppd_sale_count} ${escHtml(it.ppd_match_level || '')} sales): £${Number(it.ppd_median_price_gbp || 0).toLocaleString()}">📊 ${it.ppd_fmv_deviation_pct > 0 ? '+' : ''}${it.ppd_fmv_deviation_pct}% vs sold</span>` : '',
      it.building_sc_outlier ? ` <span class="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold bg-rose-500/25 text-rose-200 border border-rose-500/40" title="Service Charge outlier for block: £${it.sc_per_sqm_gbp}/m²">⚠️ High SC £${Math.round(it.sc_per_sqm_gbp || 0)}/m²</span>` : '',
      it.building_ews1_status === 'EWS1_PASS' ? ' <span class="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold bg-emerald-500/20 text-emerald-300" title="EWS1 A1/A2/B1 or compliant certificate mentioned in block">🛡️ EWS1 Pass</span>' : (it.building_ews1_status === 'CLADDING_RISK' ? ' <span class="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold bg-rose-600/30 text-rose-200" title="Cladding / EWS1 B2 risk mentioned in block">⚠️ Cladding Risk</span>' : ''),
      it.disguised_studio_flag ? ` <span class="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/50" title="${escHtml(it.studio_reason || 'Floorplan OCR suggests open-plan studio layout')}">⚠️ Studio?</span>` : '',
    ].join('');
    const actionCell = removed
      ? `<div class="flex items-center gap-1"><button onclick="openEnquiryModal(decodeURIComponent('${pEnc}'))" title="Enquiry Stage & Notes" class="px-2 py-1 rounded border border-sky-500/40 text-sky-300 hover:bg-sky-500/10 font-bold">📝</button><button onclick="restoreItem(decodeURIComponent('${pEnc}'))" title="Restore Property" class="px-2 py-1 rounded border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 font-bold">↺</button></div>`
      : `<div class="flex items-center gap-1"><button onclick="openActionModal(decodeURIComponent('${pEnc}'),'FAVOURITE')" title="Mark Favourite" class="px-2 py-1 rounded border border-amber-500/40 text-amber-400 hover:bg-amber-500/10 font-bold">★</button><button onclick="openEnquiryModal(decodeURIComponent('${pEnc}'))" title="Enquiry Stage & Notes" class="px-2 py-1 rounded border border-sky-500/40 text-sky-300 hover:bg-sky-500/10 font-bold">📝</button><button onclick="openActionModal(decodeURIComponent('${pEnc}'),'REJECTED')" title="Disapprove / Move to Bottom" class="px-2 py-1 rounded border border-red-500/40 text-red-400 hover:bg-red-500/10 font-bold">✕</button></div>`;
    tr.innerHTML = `
      <td class="p-2">${idxBadge}</td>
      <td class="p-2">${img}</td>
      <td class="p-2 font-mono text-[var(--muted-foreground)]">${escHtml(it.pid)}</td>
      <td class="p-2 font-mono">${escHtml(it.platform)}${(it.also_on || []).map((a) => ` <a href="${escHtml(safeUrl(a.url))}" target="_blank" rel="noopener noreferrer" title="Same physical flat also listed on ${escHtml(a.portal)} (#${escHtml(a.pid)})" class="px-1 py-0.5 rounded bg-teal-500/20 hover:bg-teal-500/35 text-teal-300 border border-teal-500/40 font-mono text-[9px] font-bold">🔗+${escHtml(a.portal)}</a>`).join('')}</td>
      <td class="p-2">${bGroupPill}<a href="${escHtml(safeUrl(it.url))}" target="_blank" rel="noopener noreferrer" class="underline font-semibold">${escHtml(it.address)}</a>${it.is_low_rent_bypass ? ` <span class="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/50" title="Low-Rent (&lt;2.5%) Hard-Filter Bypass: ${escHtml(it.bypassed_filter)}">🔓 Bypass: ${escHtml(String(it.bypassed_filter || '').replace(/^EXCLUDED_/, '').replace(/^RULE:/, ''))}</span>` : ''}${it.max_income_cap_gbp != null && it.max_income_cap_gbp < 90000 ? ((it.max_income_adj_pts || 0) > 0 ? ` <span class="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold ${it.max_income_cap_gbp <= 60000 ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40' : 'bg-teal-500/20 text-teal-200 border border-teal-400/30'}" title="Preferred Low-Competition S106 Max Income Cap: £${Math.round(it.max_income_cap_gbp).toLocaleString()} — disqualifies higher-earning households (+${it.max_income_adj_pts} pts boost)">${it.max_income_cap_gbp <= 60000 ? '🎯 S106 Cap' : '✨ S106 Cap'} £${(it.max_income_cap_gbp / 1000).toFixed(1)}k (+${it.max_income_adj_pts})</span>` : ` <span class="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold bg-rose-600/30 text-rose-200" title="Strict S106 Max Income Cap (£${Math.round(it.max_income_cap_gbp).toLocaleString()}) below configured income (${it.max_income_adj_pts || 0} pts)">⚠️ Cap £${(it.max_income_cap_gbp / 1000).toFixed(1)}k</span>`) : ''}${it.min_income_req_gbp != null ? ` <span class="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold ${it.min_income_req_gbp > 60000 ? 'bg-rose-500/25 text-rose-200' : (it.min_income_req_gbp > 56000 ? 'bg-amber-500/25 text-amber-200' : (it.min_income_req_gbp <= 52000 ? 'bg-emerald-500/25 text-emerald-200' : 'bg-slate-600/40 text-slate-200'))}" title="Explicit Minimum Income Requirement: £${Math.round(it.min_income_req_gbp).toLocaleString()} (score adj: ${(it.min_income_adj_pts || 0) > 0 ? '+' : ''}${it.min_income_adj_pts || 0} pts)">💰 Min £${(it.min_income_req_gbp / 1000).toFixed(1)}k${(it.min_income_adj_pts || 0) !== 0 ? ` (${(it.min_income_adj_pts || 0) > 0 ? '+' : ''}${it.min_income_adj_pts})` : ''}</span>` : ''}${ruleBadges(it)}${it.has_pool ? ' <span class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-mono text-[10px]">🏊 Pool</span>' : ''}${it.needs_modernisation ? ` <span class="px-1.5 py-0.5 rounded bg-orange-500/25 text-orange-200 font-mono text-[9px]" title="Needs Modernisation (${escHtml(it.modernisation_reason || 'Turnkey Refurb')}): ${it.imputed_refurb_gbp ? '+£' + Number(it.imputed_refurb_gbp).toLocaleString() + ' cash CapEx + ' : ''}hassle penalty">🛠️ Mod${it.imputed_refurb_gbp ? ' +£' + Math.round(Number(it.imputed_refurb_gbp) / 1000) + 'k' : ''}</span>` : ''}${it.has_sloped_roof ? ' <span class="px-1.5 py-0.5 rounded bg-indigo-500/25 text-indigo-200 font-mono text-[9px]" title="Attic / Sloped Roof / Tilted Velux Window (-8 pts)">📐 Roof/Velux</span>' : ''}${it.is_quirky_split ? ' <span class="px-1.5 py-0.5 rounded bg-purple-500/25 text-purple-200 font-mono text-[9px]" title="Split-level / quirky internal stairs (-6.5 pts)">🪜 Split-Level</span>' : ''}${it.vision_label === 'INTERIOR_PHOTOS_ONLY' ? ' <span class="px-1 py-0.5 rounded bg-slate-700/70 text-amber-300 font-mono text-[9px]" title="Agent uploaded interior photos only — no exterior shot found">⚠ No Ext Photo</span>' : (it.vision_label === 'KEEP_GOOD_BUILDING' ? ' <span class="px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[9px]">✓ Good Bldg</span>' : (it.vision_prob != null && it.vision_prob >= 0.48 ? ` <span class="px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[9px]" title="Outside Ugliness / Ex-Council prob: ${Math.round(it.vision_prob * 100)}%">🏢 ${Math.round(it.vision_prob * 100)}%?</span>` : ''))}${it.vision_cond_prob != null && it.vision_cond_prob >= 0.64 ? ` <span class="px-1 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-300 font-mono text-[9px]" title="Inside Ugliness / Exposed Boiler Pipes / Quirky Bathroom: ${Math.round(it.vision_cond_prob * 100)}%">🚩 In ${Math.round(it.vision_cond_prob * 100)}%</span>` : ''}${it.vision_kitchen_prob != null && it.vision_kitchen_prob >= 0.58 ? ` <span class="px-1 py-0.5 rounded bg-yellow-500/20 text-yellow-300 font-mono text-[9px]" title="Small/Cramped Kitchen prob: ${Math.round(it.vision_kitchen_prob * 100)}%">🍳 Kit ${Math.round(it.vision_kitchen_prob * 100)}%</span>` : ''}${intelBadges}</td>
      <td class="p-2 font-mono font-semibold">${escHtml(it.postcode)}</td>
      <td class="p-2">${escHtml(it.area)}${it.affluence != null ? `<div class="font-mono text-[10px] mt-0.5 ${it.affluence >= 72 ? 'text-emerald-400 font-semibold' : (it.affluence >= 55 ? 'text-sky-300' : (it.affluence < 45 ? 'text-amber-400' : 'text-[var(--muted-foreground)]'))}" title="Pure Affluence Score: ${escHtml(it.affluence)}/100 (Street LSOA21: ${it.lsoa_affluence != null ? escHtml(it.lsoa_affluence) : '—'})">Affl ${Math.round(it.affluence)}</div>` : ''}</td>
      <td class="p-2 font-semibold">${escHtml(it.borough)}</td>
      <td class="p-2 font-mono text-[11px]" title="${escHtml(it.to_work_label || '')} (${escHtml(it.route_provenance || 'UNKNOWN_ROUTE')})">
        ${it.to_work_min != null ? `<span class="px-1.5 py-0.5 rounded font-bold text-white" style="background:${commuteShade(it.to_work_min, 'work')}">${Number(it.to_work_min)}m</span>${it.delta_work_vs_now != null ? `<div class="text-[10px] ${it.delta_work_vs_now <= 0 ? 'text-emerald-400' : 'text-amber-300'}">${it.delta_work_vs_now > 0 ? '+' : ''}${Number(it.delta_work_vs_now)}m vs now</div>` : ''}` : '<span class="text-slate-500">—</span>'}
      </td>
      <td class="p-2 font-mono text-[11px]" title="${escHtml(it.to_centre_label || '')}">
        ${it.to_centre_min != null ? `<span class="px-1.5 py-0.5 rounded font-bold text-white" style="background:${commuteShade(it.to_centre_min, 'centre')}">${Number(it.to_centre_min)}m</span><div class="text-[10px] text-[var(--muted-foreground)] truncate max-w-[90px]">${escHtml(it.to_centre_hub || '')}</div>` : '<span class="text-slate-500">—</span>'}
      </td>
      <td class="p-2 text-[11px]">
        ${it.nearest_station ? `<div class="truncate max-w-[110px] font-semibold" title="${escHtml(it.nearest_station)}">${escHtml(it.nearest_station.replace(' Underground Station', '').replace(' Rail Station', ''))}</div><div class="font-mono text-[10px] text-[var(--muted-foreground)]">${it.walk_min != null ? Number(it.walk_min) + 'm walk' : ''}</div>` : '<span class="text-slate-500">—</span>'}
      </td>
      <td class="p-2 font-mono">${escHtml(it.beds_type)}</td>
      <td class="p-2 font-mono">${it.bathrooms != null ? (Number(it.bathrooms) >= 2 ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">${Number(it.bathrooms)}ba</span>` : `${Number(it.bathrooms)}ba`) : '<span class="text-slate-500">—</span>'}</td>
      <td class="p-2 font-mono font-semibold">£${Number(it.price).toLocaleString()}</td>
      <td class="p-2 font-mono">${it.full_price != null ? '£' + Math.round(it.full_price).toLocaleString() : '—'}</td>
      <td class="p-2 font-mono font-semibold">${escHtml(it.tier)}</td>
      <td class="p-2 font-mono">${escHtml(it.mechanism)}</td>
      <td class="p-2 font-mono">${it.so_rent_pct != null ? (it.rent_est ? `<span class="text-amber-400" title="Estimated 2.75% fallback">${Number(it.so_rent_pct).toFixed(2)}% <span class="text-[9px]">(est)</span></span>` : `<span class="${it.so_rent_pct <= 2.0 ? 'text-emerald-400 font-bold' : ''}">${Number(it.so_rent_pct).toFixed(2)}%</span>`) : '—'}</td>
      <td class="p-2 font-mono">${it.lease_yrs != null ? Number(it.lease_yrs) + 'y' : '—'}</td>
      <td class="p-2 font-mono font-semibold">${it.monthly_cost != null ? '£' + Math.round(it.monthly_cost).toLocaleString() + '/mo' + (it.tier === 'Auction' ? ' <span class="text-[10px] text-amber-400">(Guide ⚠)</span>' : '') : '—'}</td>
      <td class="p-2 font-mono font-bold" title="Own Home: ${escHtml(it.score_own_home)} | Invest: ${escHtml(it.score_investment)} | Wildcard: ${escHtml(it.score_wildcard)}">${it.score != null ? Number(it.score).toFixed(1) : '—'}${rentTag}</td>
      <td class="p-2 font-mono">${escHtml(it.date_display)}</td>
      <td class="p-2">${statusCell}</td>
      <td class="p-2">${actionCell}</td>
    `;
    frag.appendChild(tr);
  });
  tb.appendChild(frag);

  const mobBox = document.getElementById('mobile-cards');
  if (mobBox) {
    mobBox.innerHTML = pageSlice.map((entry, idxInSlice) => {
      const it = entry.it;
      const pEnc = encPid(it.pid);
      const i = startIdx + idxInSlice;
      const loc = state.localDecisions[it.pid];
      const removed = isRem(it);
      const detailUrl = './property.html?pid=' + encodeURIComponent(it.pid);
      const portalHref = escHtml(safeUrl(it.url));
      const gRank = globalRankByPid.get(it.pid) ?? (i + 1);
      const effLabel = it.enquiry && !removed ? it.enquiry.stage_short : (loc ? (loc.action === 'FAVOURITE' ? '★ Favourite' : (loc.action === 'REJECTED' ? '✕ Removed' : 'Active')) : it.status_label);
      const effNote = (it.notes && it.notes.length) ? it.notes[0].note_body.slice(0, 75) : (loc?.reason || it.status_note || '');
      const thumb = it.image_url
        ? `<button onclick="openGalleryLightbox(decodeURIComponent('${pEnc}'))" class="shrink-0 relative"><img src="${escHtml(safeUrl(it.image_url))}" class="w-24 h-20 object-cover rounded-lg border border-[var(--border)]" loading="lazy" /><span class="absolute bottom-1 right-1 bg-black/75 text-[9px] px-1 rounded text-white font-mono">🔍</span></button>`
        : '<div class="w-24 h-20 shrink-0 rounded-lg border border-[var(--border)] flex items-center justify-center text-xs text-[var(--muted-foreground)]">—</div>';
      const workBadge = it.to_work_min != null ? `<span class="px-1.5 py-0.5 rounded font-mono font-bold text-white" style="background:${commuteShade(it.to_work_min, 'work')}">${Number(it.to_work_min)}m FR</span>` : '';
      const walkTxt = it.nearest_station ? `${escHtml(it.nearest_station.replace(' Underground Station', '').replace(' Rail Station', ''))}${it.walk_min != null ? ' · ' + Number(it.walk_min) + 'm' : ''}` : '';
      const alsoOnHtml = (it.also_on || []).map((a) => ` <a href="${escHtml(safeUrl(a.url))}" target="_blank" rel="noopener noreferrer" title="Same physical flat also listed on ${escHtml(a.portal)} (#${escHtml(a.pid)})" class="px-1 py-0.5 rounded bg-teal-500/20 hover:bg-teal-500/35 text-teal-300 border border-teal-500/40 font-mono text-[9px] font-bold">🔗+${escHtml(a.portal)}</a>`).join('');
      return `
        <div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-3 space-y-2 ${removed ? 'opacity-60' : ''}">
          <div class="flex gap-2.5">
            ${thumb}
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex items-center justify-between gap-1">
                <a href="${detailUrl}" class="px-1.5 py-0.5 rounded bg-[var(--secondary)] hover:bg-[var(--primary)] font-mono font-bold text-[11px]">#${gRank} · ${it.score != null ? Number(it.score).toFixed(1) : '—'}</a>
                <span class="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 font-mono text-[10px]">${escHtml(it.mechanism)} · ${escHtml(it.beds_type)}${it.bathrooms != null ? ` · ${Number(it.bathrooms)}ba` : ''}</span>
              </div>
              <a href="${portalHref}" target="_blank" rel="noopener noreferrer" class="block font-bold text-xs leading-snug text-white hover:underline">${escHtml(it.address)} ↗</a>
              <div class="text-[11px] font-mono text-[var(--muted-foreground)]">${escHtml(it.postcode)} · ${escHtml(it.area)} · <a href="${portalHref}" target="_blank" rel="noopener noreferrer" class="underline text-sky-400 hover:text-sky-300 font-semibold">${escHtml(it.platform || 'Portal')} ↗</a>${alsoOnHtml}</div>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span class="font-bold text-white">£${Number(it.price).toLocaleString()}</span>
            ${it.full_price != null && it.full_price !== it.price ? `<span class="text-[var(--muted-foreground)]">(FMV £${Math.round(it.full_price).toLocaleString()})</span>` : ''}
            ${it.monthly_cost != null ? `<span class="text-emerald-300 font-semibold">£${Math.round(it.monthly_cost).toLocaleString()}/mo</span>` : ''}
            ${it.so_rent_pct != null ? `<span class="text-sky-300">Rent ${Number(it.so_rent_pct).toFixed(2)}%</span>` : ''}
          </div>
          <div class="flex flex-wrap items-center gap-1.5 text-[10px]">
            ${workBadge}
            ${walkTxt ? `<span class="px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] font-mono">${walkTxt}</span>` : ''}
            ${it.is_low_rent_bypass ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 font-mono font-bold text-amber-200">🔓 ${escHtml(String(it.bypassed_filter || '').replace(/^EXCLUDED_/, '').replace(/^RULE:/, ''))}</span>` : ''}
            ${it.price_drop_pct > 0 ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 font-mono font-bold text-emerald-300">📉 -${Number(it.price_drop_pct).toFixed(1)}%</span>` : ''}
            ${(it.ppd_fmv_deviation_pct != null && it.ppd_sale_count > 0) ? `<span class="px-1.5 py-0.5 rounded bg-slate-800 border border-[var(--border)] font-mono font-bold">📊 ${it.ppd_fmv_deviation_pct > 0 ? '+' : ''}${it.ppd_fmv_deviation_pct}% sold</span>` : ''}
            ${it.disguised_studio_flag ? '<span class="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 font-mono font-bold text-amber-200">⚠️ Studio?</span>' : ''}
            <span class="px-1.5 py-0.5 rounded bg-[var(--background)] font-mono text-amber-300">${escHtml(effLabel)}</span>
          </div>
          ${effNote ? `<div class="text-[11px] text-[var(--muted-foreground)] truncate">${escHtml(effNote)}</div>` : ''}
          <div class="grid grid-cols-4 gap-1.5 pt-1 border-t border-[var(--border)]/60 text-xs">
            ${removed
              ? `<button onclick="restoreItem(decodeURIComponent('${pEnc}'))" class="col-span-2 py-2 rounded-lg border border-emerald-500/40 text-emerald-300 font-bold">↺ Restore</button>`
              : `<button onclick="openActionModal(decodeURIComponent('${pEnc}'),'FAVOURITE')" class="py-2 rounded-lg border border-amber-500/40 text-amber-300 font-bold">★ Fav</button>
                 <button onclick="openActionModal(decodeURIComponent('${pEnc}'),'REJECTED')" class="py-2 rounded-lg border border-red-500/40 text-red-300 font-bold">✕ Rej</button>`
            }
            <button onclick="openEnquiryModal(decodeURIComponent('${pEnc}'))" class="py-2 rounded-lg border border-sky-500/40 text-sky-300 font-bold">📝 Note</button>
            <a href="${detailUrl}" class="py-2 rounded-lg bg-[var(--primary)] text-white font-bold text-center">Open →</a>
          </div>
        </div>
      `;
    }).join('');
  }
  saveSessionSoftFilters();
  const qa = document.getElementById('q-addr');
  if (qa && qa.value !== document.getElementById('f-addr').value) qa.value = document.getElementById('f-addr').value;
  const qp = document.getElementById('q-rent-preset');
  if (qp) {
    const rv = document.getElementById('f-rent-pct').value.trim();
    qp.value = ['<=1.2', '<=1.6', '<=2.0', '<=2.5'].includes(rv) ? rv : '';
  }
  const qb = document.getElementById('btn-quick-2bath');
  if (qb) {
    const on = state.selectedSets.baths_band && state.selectedSets.baths_band.has('2+ Baths') && !state.excludeModes.baths_band;
    qb.className = on
      ? 'px-2.5 py-1.5 rounded-lg border border-emerald-500/60 bg-emerald-500/20 text-emerald-200 font-bold whitespace-nowrap'
      : 'px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] font-semibold whitespace-nowrap';
  }
  const qd = document.getElementById('btn-quick-drops');
  if (qd) {
    qd.className = state.onlyDrops
      ? 'px-2.5 py-1.5 rounded-lg border border-emerald-500/60 bg-emerald-500/20 text-emerald-200 font-bold whitespace-nowrap'
      : 'px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] font-semibold whitespace-nowrap';
  }
  const dsc = document.getElementById('drawer-show-count');
  if (dsc) dsc.textContent = `Show ${list.length.toLocaleString()} flats`;
  renderActiveFilterChips();
}

export function openActionModal(pid, action) {
  const it = state.ITEMS.find((x) => x.pid === pid);
  if (!it) return;
  const bInfo = buildingGroupInfo(it);
  const siblings = state.ITEMS.filter((x) => {
    const locX = state.localDecisions[x.pid];
    const isRejX = locX ? locX.action === 'REJECTED' : (x.status_kind === 'MANUALLY_REMOVED' || x.status_kind === 'REJECTED');
    return !isRejX && buildingGroupInfo(x).key === bInfo.key;
  });
  state.pendingAction = { pid, action, bInfo, siblingPids: siblings.map((x) => x.pid) };
  const isFav = (action === 'FAVOURITE');
  document.getElementById('modal-title').textContent = isFav ? '★ Mark as Favourite' : '✕ Remove Property';
  document.getElementById('modal-prop').textContent = `#${it.pid} — ${it.address} (£${it.price.toLocaleString()})`;
  document.getElementById('modal-reason-lbl').textContent = isFav
    ? 'Why is this a favourite? (optional — leave blank if you want)'
    : 'Why are you removing this? (optional — leave blank if you want)';
  const bBtn = document.getElementById('modal-reject-bldg-btn');
  if (bBtn) {
    if (!isFav && siblings.length > 1) {
      bBtn.textContent = `✕ Reject all ${siblings.length} in "${bInfo.label.slice(0, 26)}"`;
      bBtn.classList.remove('hidden');
    } else {
      bBtn.classList.add('hidden');
    }
  }
  document.getElementById('modal-reason').value = '';
  document.getElementById('action-modal').classList.remove('hidden');
  setTimeout(() => document.getElementById('modal-reason').focus(), 30);
}

export async function confirmRejectBuildingModal() {
  if (!state.pendingAction || !state.pendingAction.siblingPids || !state.pendingAction.siblingPids.length) return;
  const reason = document.getElementById('modal-reason').value.trim() || `Rejected building: ${state.pendingAction.bInfo.label}`;
  const pids = [...state.pendingAction.siblingPids];
  closeActionModal();
  for (const spid of pids) {
    state.localDecisions[spid] = { action: 'REJECTED', reason };
  }
  try { localStorage.setItem(LOCAL_DEC_KEY, JSON.stringify(state.localDecisions)); } catch (_) {}
  render(true);
  for (const spid of pids) {
    try {
      await fetch(API_BASE + '/api/decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pid: spid, action: 'REJECTED', reason }),
      });
    } catch (_) {}
  }
}

export function closeActionModal() {
  document.getElementById('action-modal').classList.add('hidden');
  state.pendingAction = null;
}

export async function confirmActionModal() {
  if (!state.pendingAction) return;
  const { pid, action } = state.pendingAction;
  const reason = document.getElementById('modal-reason').value.trim();
  state.localDecisions[pid] = { action, reason };
  try { localStorage.setItem(LOCAL_DEC_KEY, JSON.stringify(state.localDecisions)); } catch (_) {}
  try {
    const res = await fetch(API_BASE + '/api/decision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid, action, reason }),
    });
    if (res.ok) {
      state.isLiveServer = true;
      const badge = document.getElementById('server-status');
      badge.textContent = `✓ Saved #${pid} permanently to SQLite`;
      badge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-mono border border-emerald-500/40 text-emerald-400';
    }
  } catch (_) {
    const badge = document.getElementById('server-status');
    badge.textContent = '⚠ Local server offline — saved in browser only';
    badge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-mono border border-amber-500/40 text-amber-400';
  }
  closeActionModal();
  render(true);
}

export async function restoreItem(pid) {
  state.localDecisions[pid] = { action: 'UNREVIEWED', reason: '' };
  try { localStorage.setItem(LOCAL_DEC_KEY, JSON.stringify(state.localDecisions)); } catch (_) {}
  try {
    await fetch(API_BASE + '/api/decision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid, action: 'UNREVIEWED', reason: '' }),
    });
  } catch (_) {}
  render(true);
}

export async function openGalleryLightbox(pid) {
  const it = state.ITEMS.find((x) => x.pid === pid);
  if (!it) return;
  document.getElementById('gal-title').textContent = it.address;
  document.getElementById('gal-sub').textContent = `#${it.pid} • £${it.price.toLocaleString()} (${it.mechanism}) — Loading high-res gallery…`;
  document.getElementById('gal-detail-link').href = './property.html?pid=' + encodeURIComponent(pid);
  state.galState = {
    photos: it.image_url ? [{ url: upgradeRmUrl(it.image_url), caption: 'Main Photo' }] : [],
    floorplans: [],
    mode: 'photos',
    idx: 0,
  };
  document.getElementById('gallery-modal').classList.remove('hidden');
  renderGalleryView();

  if (state.mediaCache[pid]) {
    state.galState.photos = state.mediaCache[pid].photos;
    state.galState.floorplans = state.mediaCache[pid].floorplans;
    document.getElementById('gal-sub').textContent = `#${it.pid} • £${it.price.toLocaleString()} (${it.mechanism})`;
    renderGalleryView();
    return;
  }

  try {
    const res = await fetch(API_BASE + '/api/property/' + encodeURIComponent(pid));
    const data = await res.json();
    if (res.ok && data.ok && data.property && data.property.media) {
      const m = data.property.media;
      if (m.photos && m.photos.length > 0) state.galState.photos = m.photos;
      state.galState.floorplans = (m.floorplans || []).map((u, i) => ({ url: u, caption: `Floorplan ${i + 1}` }));
      state.mediaCache[pid] = { photos: state.galState.photos, floorplans: state.galState.floorplans };
    }
  } catch (_) {}
  document.getElementById('gal-sub').textContent = `#${it.pid} • £${it.price.toLocaleString()} (${it.mechanism})`;
  renderGalleryView();
}

export function closeGalleryLightbox() {
  document.getElementById('gallery-modal').classList.add('hidden');
}

export function setGalleryMode(mode) {
  state.galState.mode = mode;
  state.galState.idx = 0;
  renderGalleryView();
}

export function stepGallery(delta) {
  const arr = state.galState.mode === 'floorplans' ? state.galState.floorplans : state.galState.photos;
  if (!arr.length) return;
  state.galState.idx = (state.galState.idx + delta + arr.length) % arr.length;
  renderGalleryView();
}

export function renderGalleryView() {
  const fpBtn = document.getElementById('gal-tab-fp');
  fpBtn.classList.toggle('hidden', state.galState.floorplans.length === 0);
  document.getElementById('gal-tab-photos').className = state.galState.mode === 'photos'
    ? 'px-2.5 py-1 rounded bg-[var(--primary)] text-[var(--primary-foreground)] font-bold'
    : 'px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--background)] font-semibold';
  fpBtn.className = state.galState.mode === 'floorplans'
    ? 'px-2.5 py-1 rounded bg-[var(--primary)] text-[var(--primary-foreground)] font-bold'
    : (state.galState.floorplans.length ? 'px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--background)] font-semibold' : 'hidden');

  const arr = state.galState.mode === 'floorplans' ? state.galState.floorplans : state.galState.photos;
  const cur = arr[state.galState.idx] || { url: '', caption: '' };
  document.getElementById('gal-main-img').src = cur.url ? safeUrl(cur.url) : '';
  document.getElementById('gal-counter').textContent = arr.length
    ? `${state.galState.mode === 'floorplans' ? 'Floorplan' : 'Photo'} ${state.galState.idx + 1} of ${arr.length}`
    : 'No images available';
  document.getElementById('gal-caption').textContent = cur.caption || '';

  const thumbs = document.getElementById('gal-thumbs');
  thumbs.innerHTML = '';
  arr.forEach((im, idx) => {
    const b = document.createElement('button');
    b.className = 'shrink-0 rounded overflow-hidden border-2 ' + (idx === state.galState.idx ? 'border-[var(--primary)]' : 'border-transparent opacity-65 hover:opacity-100');
    b.innerHTML = `<img src="${escHtml(safeUrl(im.url))}" class="w-16 h-12 object-cover" loading="lazy" />`;
    b.onclick = () => { state.galState.idx = idx; renderGalleryView(); };
    thumbs.appendChild(b);
  });
}

export function saveSessionSoftFilters() {
  if (!state.softFiltersHydrated) return;
  try {
    const s = captureCurrentSoftFilterState();
    s.activeSavedSearchId = state.ACTIVE_SAVED_SEARCH_ID || null;
    s.currentPage = state.currentPage || 1;
    sessionStorage.setItem(SESSION_SOFT_KEY, JSON.stringify(s));
  } catch (_) {}
}

export function captureCurrentSoftFilterState() {
  return {
    inputs: {
      'f-pid': document.getElementById('f-pid')?.value || '',
      'f-addr': document.getElementById('f-addr')?.value || '',
      'f-work': document.getElementById('f-work')?.value || '',
      'f-centre': document.getElementById('f-centre')?.value || '',
      'f-walk': document.getElementById('f-walk')?.value || '',
      'f-rent-pct': document.getElementById('f-rent-pct')?.value || '',
      'f-score': document.getElementById('f-score')?.value || '',
      'f-date': document.getElementById('f-date')?.value || '',
      'f-date-window': document.getElementById('f-date-window')?.value || '',
      'f-date-from': document.getElementById('f-date-from')?.value || '',
      'f-date-to': document.getElementById('f-date-to')?.value || '',
      'f-min-inc-expr': document.getElementById('f-min-inc-expr')?.value || '',
    },
    minIncOnly: Boolean(document.getElementById('f-min-inc-only')?.checked),
    groupByBldg: Boolean(document.getElementById('f-group-bldg')?.checked),
    activeProfile: state.activeProfile,
    hideRemoved: Boolean(document.getElementById('f-hide-removed')?.checked),
    hideLowRentBypass: Boolean(document.getElementById('f-hide-low-rent-bypass')?.checked),
    sortKey: state.sortKey,
    sortDir: state.sortDir,
    selected: Object.fromEntries(MULTI_COLS.map((c) => [c, Array.from(state.selectedSets[c])])),
    excludeModes: { ...state.excludeModes },
  };
}

export function applySoftFilterState(sfState) {
  if (!sfState) return;
  ['f-pid', 'f-addr', 'f-work', 'f-centre', 'f-walk', 'f-rent-pct', 'f-score', 'f-date', 'f-date-window', 'f-date-from', 'f-date-to', 'f-min-inc-expr'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = (sfState.inputs && sfState.inputs[id]) ? sfState.inputs[id] : '';
  });
  syncMobileFilterInputs();
  const mio = document.getElementById('f-min-inc-only');
  if (mio) mio.checked = Boolean(sfState.minIncOnly);
  const gb = document.getElementById('f-group-bldg');
  if (gb) gb.checked = Boolean(sfState.groupByBldg);
  if (sfState.activeProfile) {
    state.activeProfile = sfState.activeProfile;
    const ps = document.getElementById('profile-select');
    if (ps) ps.value = state.activeProfile;
    state.ITEMS.forEach((it) => { it.score = it[state.activeProfile]; });
  }
  const hr = document.getElementById('f-hide-removed');
  if (hr) hr.checked = Boolean(sfState.hideRemoved);
  const hlrb = document.getElementById('f-hide-low-rent-bypass');
  if (hlrb) hlrb.checked = Boolean(sfState.hideLowRentBypass);
  if (sfState.sortKey) state.sortKey = sfState.sortKey;
  if (sfState.sortDir) state.sortDir = Number(sfState.sortDir);
  const sel = document.getElementById('sort-select');
  if (sel && sel.querySelector(`option[value="${state.sortKey}:${state.sortDir}"]`)) {
    sel.value = `${state.sortKey}:${state.sortDir}`;
  }
  MULTI_COLS.forEach((c) => {
    state.selectedSets[c].clear();
    (sfState.selected?.[c] || []).forEach((v) => state.selectedSets[c].add(v));
    state.excludeModes[c] = Boolean(sfState.excludeModes?.[c]);
  });
  updateMultiBtnLabels();
}

export function defaultSeededSavedSearches() {
  return [
    {
      id: 'low_rent_so_default',
      name: '💎 Low-Rent SO (≤2.5%)',
      state: {
        inputs: { 'f-pid': '', 'f-addr': '-pegler', 'f-rent-pct': '<=2.5', 'f-score': '', 'f-date': '' },
        hideRemoved: true,
        sortKey: 'so_rent_pct',
        sortDir: 1,
        selected: {},
        excludeModes: {},
      },
    },
    {
      id: 'two_bed_two_bath_so',
      name: '🏠 2+2 SO (≤1.8%)',
      state: {
        inputs: { 'f-pid': '', 'f-addr': '', 'f-rent-pct': '<=1.8', 'f-score': '', 'f-date': '' },
        hideRemoved: true,
        sortKey: 'score',
        sortDir: -1,
        selected: { tier: ['Shared Ownership'], baths_band: ['2+ Baths'] },
        excludeModes: {},
      },
    },
  ];
}

export function loadSavedSearches() {
  let arr = null;
  try { arr = JSON.parse(localStorage.getItem(SAVED_SEARCHES_KEY) || 'null'); } catch (_) {}
  if (!Array.isArray(arr)) {
    arr = defaultSeededSavedSearches();
    persistSavedSearches(arr);
  }
  state.SAVED_SEARCHES = arr;
  renderSavedSearchesBar();
}

export function persistSavedSearches(arr) {
  state.SAVED_SEARCHES = arr;
  try { localStorage.setItem(SAVED_SEARCHES_KEY, JSON.stringify(arr)); } catch (_) {}
  if (window.PFCloud && window.PFCloud.isCloudMode && window.PFCloud.saveUserPrefs) {
    window.PFCloud.saveUserPrefs(arr, undefined).catch(() => {});
  }
  renderSavedSearchesBar();
}

export function renderSavedSearchesBar() {
  const box = document.getElementById('saved-searches-list');
  if (!box) return;
  if (!state.SAVED_SEARCHES.length) {
    box.innerHTML = '<span class="text-[var(--muted-foreground)] italic">No saved searches yet — set your filters and click "+ Save Current Search".</span>';
  } else {
    box.innerHTML = state.SAVED_SEARCHES.map((s) => {
      const isAct = s.id === state.ACTIVE_SAVED_SEARCH_ID;
      const cls = isAct
        ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold shadow'
        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25 font-semibold';
      return `<button onclick="applySavedSearch(decodeURIComponent('${encPid(s.id)}'))" class="px-2.5 py-1 rounded-lg border transition ${cls}">${escHtml(s.name)}</button>`;
    }).join('');
  }
  const hasAct = Boolean(state.ACTIVE_SAVED_SEARCH_ID && state.SAVED_SEARCHES.some((s) => s.id === state.ACTIVE_SAVED_SEARCH_ID));
  ['btn-saved-update', 'btn-saved-rename', 'btn-saved-delete'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', !hasAct);
  });
}

export function applySavedSearch(id) {
  const item = state.SAVED_SEARCHES.find((s) => s.id === id);
  if (!item) return;
  state.ACTIVE_SAVED_SEARCH_ID = id;
  applySoftFilterState(item.state);
  renderSavedSearchesBar();
  render();
}

export function createSavedSearchFromCurrent() {
  const name = prompt('New Saved Search name (e.g. "Fast Commute 100% Flats" or "N1C / E9 Modern"):');
  if (!name || !name.trim()) return;
  const newId = 'ss_' + Date.now();
  const next = [...state.SAVED_SEARCHES, { id: newId, name: name.trim(), state: captureCurrentSoftFilterState() }];
  state.ACTIVE_SAVED_SEARCH_ID = newId;
  persistSavedSearches(next);
}

export function updateActiveSavedSearch() {
  if (!state.ACTIVE_SAVED_SEARCH_ID) return;
  const idx = state.SAVED_SEARCHES.findIndex((s) => s.id === state.ACTIVE_SAVED_SEARCH_ID);
  if (idx < 0) return;
  const next = state.SAVED_SEARCHES.slice();
  next[idx] = { ...next[idx], state: captureCurrentSoftFilterState() };
  persistSavedSearches(next);
  const btn = document.getElementById('btn-saved-update');
  if (btn) {
    const orig = btn.textContent;
    btn.textContent = '✓ Updated!';
    setTimeout(() => { btn.textContent = orig; }, 1400);
  }
}

export function renameActiveSavedSearch() {
  if (!state.ACTIVE_SAVED_SEARCH_ID) return;
  const idx = state.SAVED_SEARCHES.findIndex((s) => s.id === state.ACTIVE_SAVED_SEARCH_ID);
  if (idx < 0) return;
  const newName = prompt('Rename Saved Search:', state.SAVED_SEARCHES[idx].name);
  if (!newName || !newName.trim()) return;
  const next = state.SAVED_SEARCHES.slice();
  next[idx] = { ...next[idx], name: newName.trim() };
  persistSavedSearches(next);
}

export function deleteActiveSavedSearch() {
  if (!state.ACTIVE_SAVED_SEARCH_ID) return;
  const item = state.SAVED_SEARCHES.find((s) => s.id === state.ACTIVE_SAVED_SEARCH_ID);
  if (!item || !confirm(`Delete saved search "${item.name}"?`)) return;
  const next = state.SAVED_SEARCHES.filter((s) => s.id !== state.ACTIVE_SAVED_SEARCH_ID);
  state.ACTIVE_SAVED_SEARCH_ID = null;
  persistSavedSearches(next);
}

export function saveDefaultSoftFilters() {
  const sfState = captureCurrentSoftFilterState();
  try { localStorage.setItem(DEFAULT_SOFT_KEY, JSON.stringify(sfState)); } catch (_) {}
  if (window.PFCloud && window.PFCloud.isCloudMode && window.PFCloud.saveUserPrefs) {
    window.PFCloud.saveUserPrefs(undefined, sfState).catch(() => {});
  }
  const btn = document.getElementById('btn-save-default');
  if (btn) {
    const orig = btn.textContent;
    btn.textContent = '✓ Saved!';
    setTimeout(() => { btn.textContent = orig; }, 1500);
  }
}

export function loadDefaultSoftFilters() {
  loadSavedSearches();
  let sessionState = null;
  try { sessionState = JSON.parse(sessionStorage.getItem(SESSION_SOFT_KEY) || 'null'); } catch (_) {}
  if (sessionState && typeof sessionState === 'object') {
    applySoftFilterState(sessionState);
    if (sessionState.activeSavedSearchId) {
      state.ACTIVE_SAVED_SEARCH_ID = sessionState.activeSavedSearchId;
      renderSavedSearchesBar();
    }
    if (Number(sessionState.currentPage) > 1) {
      state.currentPage = Number(sessionState.currentPage);
    }
    state.softFiltersHydrated = true;
    return;
  }
  let sfState = null;
  try { sfState = JSON.parse(localStorage.getItem(DEFAULT_SOFT_KEY) || 'null'); } catch (_) {}
  if (sfState) {
    applySoftFilterState(sfState);
  }
  state.softFiltersHydrated = true;
}
