// Shared mutable state, wire hydration, and pure helpers for Control Center.

export const API_BASE = location.protocol.startsWith('http') ? '' : 'http://127.0.0.1:8766';
export const LOCAL_DEC_KEY = 'pf_v23_local_decisions';
export const SESSION_UI_STATE_KEY = 'pf_v216_session_ui_state';
export const DEFAULT_SOFT_KEY = 'pf_v25_default_soft_filters';
export const SESSION_SOFT_KEY = 'pf_v216_session_soft_filters';
export const SAVED_SEARCHES_KEY = 'pf_v212_saved_searches';
export const VISION_SEEN_STORAGE_KEY = 'pf_v210_vision_seen_pids';

export const MULTI_COLS = [
  'platform', 'postcode', 'area', 'borough', 'nearest_station', 'beds_type', 'baths_band',
  'price_band', 'fmv_band', 'tier', 'mechanism', 'lease_band', 'mo_band', 'status_label', 'bypassed_filter_label',
];

export const SHADES_8 = ['#15803d', '#22c55e', '#84cc16', '#eab308', '#f59e0b', '#f97316', '#ef4444', '#991b1b'];
export const WORK_STEPS = [15, 20, 25, 30, 35, 45, 55];
export const CENTRE_STEPS = [10, 13, 16, 19, 22, 25, 32];

export const CATALOG_ITEM_WIRE_DEFAULTS = {
  min_income_req_gbp: null,
  max_income_cap_gbp: null,
  min_income_adj_pts: 0.0,
  max_income_adj_pts: 0.0,
  income_adj_pts: 0.0,
  max_cap_tier: null,
  agency_name: '',
  lsoa_affluence: null,
  vision_prob: null,
  vision_netting_prob: null,
  vision_cond_prob: null,
  vision_sunken_prob: null,
  vision_kitchen_prob: null,
  vision_roof_prob: null,
  vision_windowless_prob: null,
  vision_badges: [],
  vision_soft_penalty_pts: 0.0,
  has_sloped_roof: false,
  is_quirky_split: false,
  needs_modernisation: false,
  modernisation_reason: '',
  imputed_refurb_gbp: 0,
  vision_ext_photos: null,
  vision_label: null,
  to_work_min: null,
  to_work_label: '\u2014',
  to_work_rail_min: null,
  to_work_bike_min: null,
  to_work_bike_km: null,
  to_work_bus_legs: 0,
  to_centre_min: null,
  to_centre_hub: null,
  to_centre_label: '\u2014',
  delta_work_vs_now: null,
  delta_centre_vs_now: null,
  nearest_station: null,
  station_lines: [],
  walk_min: null,
  route_provenance: 'UNKNOWN_ROUTE',
  commute_flag: null,
  bathrooms: null,
  has_pool: false,
  so_income_tax_monthly_gbp: 0.0,
  so_required_gross_gbp: null,
  score_adjustments: [],
  rule_score_delta: 0.0,
  rule_notes: [],
  also_on: [],
  rent_est: false,
  so_rent_pct: null,
  status_kind: 'ACTIVE',
  status_label: 'Active',
  status_note: '',
  bypassed_filter: '',
  bypassed_filter_label: 'Clean (No Bypass)',
  is_low_rent_bypass: false,
  enquiry: null,
  notes: [],
  image_url: '',
  price_drop_gbp: 0,
  price_drop_pct: 0.0,
  days_on_market: 0,
  motivated_seller: false,
  sc_per_sqm_gbp: null,
  building_sc_outlier: false,
  building_ews1_status: null,
  building_sibling_count: 1,
  building_owner_note_count: 0,
  ppd_median_price_gbp: null,
  ppd_sale_count: 0,
  ppd_match_level: null,
  ppd_fmv_deviation_pct: null,
  disguised_studio_flag: false,
  studio_reason: '',
  ocr_extracted_sqm: null,
};

let initialLocalDecisions = {};
try {
  initialLocalDecisions = JSON.parse(localStorage.getItem(LOCAL_DEC_KEY) || '{}') || {};
} catch (_) {}

const initialSelectedSets = {};
const initialExcludeModes = {};
MULTI_COLS.forEach((c) => {
  initialSelectedSets[c] = new Set();
  initialExcludeModes[c] = false;
});

const initialVisionSeenPids = new Set();
try {
  const savedSeen = JSON.parse(sessionStorage.getItem(VISION_SEEN_STORAGE_KEY) || '[]');
  if (Array.isArray(savedSeen)) savedSeen.forEach((p) => initialVisionSeenPids.add(String(p)));
} catch (_) {}

export const state = {
  ITEMS: [],
  ENQUIRY_STAGES: [],
  STAGE_MAP: {},
  ACTIVE_CONFIG: {},
  VAULT_BREAKDOWN: [],
  TOTAL_IN_VAULT: 0,
  activeEnqFilter: 'ALL',
  modalEnqPid: null,
  localDecisions: initialLocalDecisions,
  pendingAction: null,
  isLiveServer: false,
  activeProfile: 'score_overall',
  selectedSets: initialSelectedSets,
  excludeModes: initialExcludeModes,
  activeCol: null,
  sortKey: 'score',
  sortDir: -1,
  onlyDrops: false,
  popoverSortMode: 'az',
  currentPage: 1,
  pageSize: 100,
  lastFilterSig: '',
  renderTimer: null,
  expandedBuildingGroups: new Set(),
  galState: { photos: [], floorplans: [], mode: 'photos', idx: 0 },
  mediaCache: {},
  SAVED_SEARCHES: [],
  ACTIVE_SAVED_SEARCH_ID: null,
  softFiltersHydrated: false,
  MAP_DATA: null,
  LEAFLET_MAP: null,
  MAP_LAYER: null,
  MAP_MODE: 'preferred',
  DRILL_REGION: null,
  DRILL_BOROUGH: null,
  MAP_PIN_FILTERS: { '22so': false, lowrent: false, favs: false },
  SHOW_TUBE_LINES: false,
  TUBE_LAYER: null,
  MAP_PIN_LAYER: null,
  GEO_DISTRICTS: null,
  AREAS_DATA: null,
  VISION_BATCH: [],
  VISION_IDX: 0,
  VISION_STATUS: null,
  VISION_PENDING_RETRAIN: 0,
  VISION_SELECTED_PHOTOS: new Map(),
  VISION_AUTOSAVE_STATE: '',
  VISION_SEEN_PIDS: initialVisionSeenPids,
  ALERTS_CACHE: [],
  ALERTS_UNREAD: 0,
  ALERTS_FILTER: 'ALL',
  JOBS_STATUS_CACHE: { jobs: [], recent_runs: [] },
};

// Cross-module callback hooks registered by main.js to avoid circular imports.
export const hooks = {
  render: () => {},
  renderEnquiriesTab: () => {},
  initAndRenderMap: () => {},
  loadVisionBatch: () => {},
  refreshNotificationsTab: () => {},
  loadDefaultSoftFilters: () => {},
  hydrateHardFilterForm: () => {},
  checkLiveServer: () => {},
  syncMapPinFilterBtn: () => {},
  setMapMode: () => {},
};

export function hydrateCatalogItems(payload) {
  if (!payload || !Array.isArray(payload.items)) return payload;
  payload.items.forEach((it) => {
    if (!it || typeof it !== 'object') return;
    if (it.score !== undefined) {
      if (it.score_overall === undefined) it.score_overall = it.score;
      if (it.score_own_home === undefined) it.score_own_home = it.score;
    }
    for (const [k, defVal] of Object.entries(CATALOG_ITEM_WIRE_DEFAULTS)) {
      if (it[k] === undefined) {
        it[k] = Array.isArray(defVal) ? [] : defVal;
      }
    }
  });
  return payload;
}

export function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function encPid(s) {
  return encodeURIComponent(String(s ?? '')).replace(/'/g, '%27');
}

export function safeUrl(u) {
  const raw = String(u ?? '').trim();
  if (!raw) return '#';
  if (/^data:image\/(?:jpeg|png|webp|gif);base64,/i.test(raw)) return raw;
  try {
    const parsed = new URL(raw, window.location.origin);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'blob:') {
      return parsed.href;
    }
  } catch (_) {}
  return '#';
}

export function fmtTs(iso) {
  if (!iso) return '';
  return String(iso).replace('T', ' ').slice(0, 16);
}

export function ruleBadges(it) {
  const notes = it.rule_notes || [];
  const style = {
    BUDGET: 'bg-rose-500/25 text-rose-200',
    PRIME: 'bg-emerald-500/25 text-emerald-200',
    WARN: 'bg-amber-500/30 text-amber-200',
    FLEX: 'bg-sky-500/25 text-sky-200',
  };
  const icon = { BUDGET: '📉', PRIME: '💎', WARN: '⚠', FLEX: '↔' };
  return notes
    .map((n) => ` <span class="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold ${style[n.kind] || 'bg-slate-600/40'}" title="${escHtml(n.text || '')}">${icon[n.kind] || '•'} ${n.kind === 'BUDGET' ? (n.delta > 0 ? '+' : '') + Number(n.delta).toFixed(1) + ' budget' : (n.kind === 'PRIME' ? 'Prime' : (n.kind === 'WARN' ? 'Pinned' : 'Flex'))}</span>`)
    .join('');
}

export function upgradeRmUrl(u) {
  return (u || '')
    .replace('media.rightmove.co.uk:443/', 'media.rightmove.co.uk/')
    .replace(/\/dir\/crop\/[^/]+\//, '/')
    .replace(/_max_\d+x\d+(?=\.[a-zA-Z]+$)/, '');
}

export function loadSessionUiState() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_UI_STATE_KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
}

export function saveSessionUiState(patch) {
  try {
    const cur = loadSessionUiState();
    sessionStorage.setItem(SESSION_UI_STATE_KEY, JSON.stringify(Object.assign(cur, patch || {})));
  } catch (_) {}
}

export function commuteShade(mins, kind) {
  if (mins == null || isNaN(mins)) return '#64748b';
  const steps = kind === 'centre' ? CENTRE_STEPS : WORK_STEPS;
  for (let i = 0; i < steps.length; i++) {
    if (mins <= steps[i]) return SHADES_8[i];
  }
  return SHADES_8[7];
}

export function switchProfile() {
  state.activeProfile = document.getElementById('profile-select').value;
  state.ITEMS.forEach((it) => { it.score = it[state.activeProfile]; });
  const lrbEl = document.getElementById('low-rent-bypass-count');
  if (lrbEl) lrbEl.textContent = String(state.ITEMS.filter((x) => x.is_low_rent_bypass).length);
  hooks.render();
}

export function switchTab(tab) {
  saveSessionUiState({ activeTab: tab });
  const tabs = ['explorer', 'vision', 'map', 'enquiries', 'hard', 'notifications'];
  tabs.forEach((t) => {
    const active = (t === tab);
    document.getElementById('panel-' + t)?.classList.toggle('hidden', !active);
    const btn = document.getElementById('tab-btn-' + t);
    if (btn) {
      btn.className = active
        ? 'px-3 py-1.5 rounded-lg font-bold border border-[var(--primary)] bg-[var(--secondary)] text-[var(--secondary-foreground)]'
        : (t === 'vision'
          ? 'px-3 py-1.5 rounded-lg font-semibold border border-amber-500/50 bg-amber-500/10 text-amber-300'
          : 'px-3 py-1.5 rounded-lg font-semibold border border-[var(--border)] bg-[var(--background)]');
    }
  });
  if (tab === 'enquiries') hooks.renderEnquiriesTab();
  if (tab === 'map') hooks.initAndRenderMap();
  if (tab === 'vision') hooks.loadVisionBatch();
  if (tab === 'notifications') hooks.refreshNotificationsTab();
}

export async function loadControlCenterData() {
  let data = null;
  if (location.protocol.startsWith('http')) {
    try {
      const r = await fetch('/api/items', { cache: 'no-store' });
      if (r.ok) data = await r.json();
    } catch (_) {}
  }
  if (!data) {
    try {
      const r = await fetch('./items.json', { cache: 'no-store' });
      if (r.ok) data = await r.json();
    } catch (_) {}
  }
  if (!data) {
    document.getElementById('vault-kpi-banner').textContent = 'Failed to load /api/items — start local server with: python3 -m src.v2.cli serve-backoffice --port 8766';
    return;
  }
  hydrateCatalogItems(data);
  state.ITEMS = data.items || [];
  state.ENQUIRY_STAGES = data.enquiry_stages || [];
  state.STAGE_MAP = Object.fromEntries(state.ENQUIRY_STAGES.map((s) => [s.code, s]));
  state.ACTIVE_CONFIG = data.config || {};
  state.VAULT_BREAKDOWN = data.vault_breakdown || [];
  state.TOTAL_IN_VAULT = Number(data.total_cached_in_sqlite || 0);
  const hiddenCount = Number(data.hidden_by_hard_filters || 0);
  const appTitle = data.app_title || 'PROPERTY_FINDER';
  document.title = `${appTitle} — Unified Control Center`;
  const badgeEl = document.getElementById('app-title-badge');
  if (badgeEl) badgeEl.textContent = appTitle;
  const kpiEl = document.getElementById('vault-kpi-banner');
  if (kpiEl) kpiEl.textContent = `Level-1 Passed: ${state.ITEMS.length} | Cached in SQLite Vault: ${state.TOTAL_IN_VAULT} (${hiddenCount} hidden by Hard Filters)`;
  const enqEl = document.getElementById('enq-tab-count');
  if (enqEl) enqEl.textContent = String(data.enquired_count ?? 0);
  const hfEl = document.getElementById('hf-tab-hidden');
  if (hfEl) hfEl.textContent = String(hiddenCount);
  const vtEl = document.getElementById('vault-total-heading');
  if (vtEl) vtEl.textContent = String(state.TOTAL_IN_VAULT);
  state.ITEMS.forEach((it) => { it.score = it[state.activeProfile]; });
  const lrbEl = document.getElementById('low-rent-bypass-count');
  if (lrbEl) lrbEl.textContent = String(state.ITEMS.filter((x) => x.is_low_rent_bypass).length);
  hooks.loadDefaultSoftFilters();
  hooks.hydrateHardFilterForm();
  hooks.checkLiveServer();
  hooks.render();
  if (!document.getElementById('panel-enquiries').classList.contains('hidden')) {
    hooks.renderEnquiriesTab();
  }
  const uiState = loadSessionUiState();
  if (uiState.mapPinFilters && typeof uiState.mapPinFilters === 'object') {
    Object.keys(state.MAP_PIN_FILTERS).forEach((k) => {
      state.MAP_PIN_FILTERS[k] = Boolean(uiState.mapPinFilters[k]);
      hooks.syncMapPinFilterBtn(k);
    });
  }
  if (typeof uiState.showTubeLines === 'boolean') {
    state.SHOW_TUBE_LINES = uiState.showTubeLines;
  }
  if (uiState.mapMode && ['preferred', 'all', 'areas'].includes(uiState.mapMode) && uiState.mapMode !== state.MAP_MODE) {
    hooks.setMapMode(uiState.mapMode);
  }
  if (uiState.activeTab && uiState.activeTab !== 'explorer') {
    switchTab(uiState.activeTab);
  }
}
