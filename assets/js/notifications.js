import { API_BASE, encPid, escHtml, fmtTs, state } from './state.js';

export function updateAlertsBadge() {
  const badge = document.getElementById('alerts-unread-badge');
  if (badge) {
    badge.textContent = String(state.ALERTS_UNREAD);
    badge.className = state.ALERTS_UNREAD > 0
      ? 'px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-600 text-white'
      : 'px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-800 text-slate-300';
  }
  const tabCount = document.getElementById('notif-tab-unread');
  if (tabCount) tabCount.textContent = String(state.ALERTS_UNREAD);
}

export async function loadAlertsInbox() {
  try {
    const res = await fetch(API_BASE + '/api/alerts');
    if (!res.ok) return;
    const data = await res.json();
    state.ALERTS_CACHE = Array.isArray(data.alerts) ? data.alerts : [];
    state.ALERTS_UNREAD = Number(data.unread_count || 0);
    updateAlertsBadge();
    renderAlertsPanelList();
  } catch (_) {}
}

export async function loadJobsStatus() {
  try {
    const res = await fetch(API_BASE + '/api/jobs/status');
    if (!res.ok) return;
    const data = await res.json();
    state.JOBS_STATUS_CACHE = {
      automation_enabled: data.automation_enabled,
      jobs: Array.isArray(data.jobs) ? data.jobs : [],
      recent_runs: Array.isArray(data.recent_runs) ? data.recent_runs : [],
    };
    renderJobsStatusSection();
  } catch (_) {}
}

export async function refreshNotificationsTab() {
  await Promise.all([loadJobsStatus(), loadAlertsInbox()]);
}

export function setAlertsFilter(f) {
  state.ALERTS_FILTER = f;
  renderAlertsPanelList();
  renderAlertsModalBody();
}

export async function markAlertRead(id) {
  try {
    const res = await fetch(API_BASE + '/api/alerts/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      const data = await res.json();
      state.ALERTS_CACHE = state.ALERTS_CACHE.map((a) => (String(a.id) === String(id) ? { ...a, is_read: true } : a));
      state.ALERTS_UNREAD = Number(data.unread_count ?? state.ALERTS_CACHE.filter((a) => !a.is_read).length);
      updateAlertsBadge();
      renderAlertsPanelList();
      renderAlertsModalBody();
    }
  } catch (_) {}
}

export async function markAllAlertsRead() {
  try {
    const res = await fetch(API_BASE + '/api/alerts/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mark_all: true }),
    });
    if (res.ok) {
      state.ALERTS_CACHE = state.ALERTS_CACHE.map((a) => ({ ...a, is_read: true }));
      state.ALERTS_UNREAD = 0;
      updateAlertsBadge();
      renderAlertsPanelList();
      renderAlertsModalBody();
    }
  } catch (_) {}
}

function _renderAlertCardsHtml(filtered) {
  if (!filtered.length) {
    return '<div class="text-xs text-slate-400 py-6 text-center">No alerts in this view yet. New &lt; 2.0% Shared Ownership arrivals, price drops, and job warnings will appear here.</div>';
  }
  return filtered.map((a) => {
    const unreadCls = a.is_read ? 'opacity-70 border-slate-800 bg-slate-950/60' : 'border-amber-500/40 bg-slate-950';
    const openBtn = a.pid
      ? `<a href="property.html?pid=${encPid(a.pid)}" class="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold">Open Flat →</a>`
      : '';
    const readBtn = !a.is_read
      ? `<button onclick="markAlertRead('${escHtml(a.id)}')" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold">✓ Read</button>`
      : '<span class="text-[10px] text-slate-500 font-mono">Read</span>';
    return `
      <div class="p-3 rounded-xl border ${unreadCls} flex flex-col gap-1.5">
        <div class="flex items-start justify-between gap-2">
          <div class="text-xs font-bold text-slate-100">${escHtml(a.title)}</div>
          <span class="text-[10px] font-mono text-slate-400 shrink-0">${escHtml(fmtTs(a.created_at))}</span>
        </div>
        ${a.body ? `<div class="text-[11px] text-slate-300">${escHtml(a.body)}</div>` : ''}
        <div class="flex items-center justify-end gap-2 pt-1">${openBtn}${readBtn}</div>
      </div>
    `;
  }).join('');
}

function _getAlertsFilterPillsHtml() {
  const pills = [
    ['ALL', 'All'],
    ['TIER_1_SUPER_STEAL', '🔥 ≤ 1.2%'],
    ['TIER_2_STRONG', '⭐ ≤ 1.6%'],
    ['TIER_3_LOW_RENT', '⚡ < 2.0%'],
    ['JOB_WARNING', '⚠️ Jobs'],
  ];
  return pills.map(([k, lbl]) => {
    const act = state.ALERTS_FILTER === k;
    return `<button onclick="setAlertsFilter('${k}')" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border ${act ? 'bg-amber-500/25 border-amber-400 text-amber-200' : 'bg-slate-800 border-slate-700 text-slate-300'}">${escHtml(lbl)}</button>`;
  }).join('');
}

function _getFilteredAlerts() {
  return state.ALERTS_CACHE.filter((a) => {
    if (state.ALERTS_FILTER === 'ALL') return true;
    if (state.ALERTS_FILTER === 'JOB_WARNING') return a.alert_type === 'JOB_WARNING';
    return a.severity === state.ALERTS_FILTER;
  });
}

export function renderAlertsPanelList() {
  const pillsEl = document.getElementById('notif-alerts-pills');
  const listEl = document.getElementById('notif-alerts-list');
  if (pillsEl) pillsEl.innerHTML = _getAlertsFilterPillsHtml();
  if (listEl) listEl.innerHTML = _renderAlertCardsHtml(_getFilteredAlerts());
}

function _jobHealthBadgeClass(h) {
  if (h === 'OK') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  if (h === 'PARTIAL' || h === 'OVERDUE') return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  if (h === 'FAILED') return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  return 'bg-slate-800 text-slate-300 border-slate-700';
}

export function renderJobsStatusSection() {
  const cardsEl = document.getElementById('notif-jobs-cards');
  const tableEl = document.getElementById('notif-runs-table');
  const jobs = state.JOBS_STATUS_CACHE.jobs || [];
  const runs = state.JOBS_STATUS_CACHE.recent_runs || [];
  if (cardsEl) {
    if (!jobs.length) {
      cardsEl.innerHTML = '<div class="col-span-full text-slate-400 py-4 text-center">No job status data loaded yet. Run <code>sync-cloud</code> or refresh locally.</div>';
    } else {
      cardsEl.innerHTML = jobs.map((j) => {
        const lr = j.last_run;
        const lastStr = lr ? `${fmtTs(lr.started_at)} (${lr.age_hours ?? '?'}h ago · ${lr.duration_sec ?? '?'}s)` : 'Never ran in job_runs';
        const stepsHtml = lr && Array.isArray(lr.steps)
          ? lr.steps.slice(0, 6).map((s) => `<span class="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-mono">${escHtml(s.summary || s.step)}</span>`).join('')
          : '';
        return `
          <div class="p-3 rounded-xl border border-[var(--border)] bg-slate-950/70 space-y-2 flex flex-col justify-between">
            <div class="space-y-1">
              <div class="flex items-center justify-between gap-1.5">
                <span class="font-mono font-bold text-[11px] truncate">${escHtml(j.job_id)}</span>
                <span class="px-1.5 py-0.5 rounded border text-[10px] font-bold ${_jobHealthBadgeClass(j.health)}">${escHtml(j.health)}</span>
              </div>
              <div class="text-[11px] text-sky-300 font-mono">⏰ ${escHtml(j.schedule)}</div>
              <div class="text-[11px] text-slate-400">Last: ${escHtml(lastStr)}</div>
            </div>
            ${stepsHtml ? `<div class="flex flex-wrap gap-1 pt-1">${stepsHtml}</div>` : ''}
          </div>
        `;
      }).join('');
    }
  }
  if (tableEl) {
    if (!runs.length) {
      tableEl.innerHTML = '<div class="text-slate-400 py-4 text-center">No runs logged in <code>job_runs</code> yet.</div>';
    } else {
      const rowsHtml = runs.map((r) => {
        const stepSummary = (r.steps || []).map((s) => s.summary || s.step).join(' · ');
        return `
          <tr class="border-b border-slate-800/80 hover:bg-slate-900/50">
            <td class="py-2 px-2 font-mono whitespace-nowrap">${escHtml(fmtTs(r.started_at))}</td>
            <td class="py-2 px-2 font-mono font-bold whitespace-nowrap">${escHtml(r.job_id)}</td>
            <td class="py-2 px-2 whitespace-nowrap"><span class="px-1.5 py-0.5 rounded border text-[10px] font-bold ${_jobHealthBadgeClass(r.status)}">${escHtml(r.status)}</span></td>
            <td class="py-2 px-2 font-mono">${escHtml(String(r.duration_sec ?? '—'))}s</td>
            <td class="py-2 px-2 text-slate-300">${escHtml(stepSummary || r.error_text || '—')}</td>
          </tr>
        `;
      }).join('');
      tableEl.innerHTML = `
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-slate-700 text-slate-400 font-mono text-[11px]">
              <th class="py-2 px-2">Started (UTC)</th>
              <th class="py-2 px-2">Job</th>
              <th class="py-2 px-2">Status</th>
              <th class="py-2 px-2">Duration</th>
              <th class="py-2 px-2">Steps &amp; Report</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;
    }
  }
}

export function renderAlertsModalBody() {
  const container = document.getElementById('pf-alerts-modal-list');
  if (!container) return;
  const pillsEl = document.getElementById('pf-alerts-filter-pills');
  if (pillsEl) pillsEl.innerHTML = _getAlertsFilterPillsHtml();
  container.innerHTML = _renderAlertCardsHtml(_getFilteredAlerts());
}

export async function openAlertsModal() {
  await loadAlertsInbox();
  let modal = document.getElementById('pf-alerts-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'pf-alerts-modal';
    modal.className = 'fixed inset-0 z-[9995] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4';
    document.body.appendChild(modal);
  }
  modal.innerHTML = `
    <div class="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 p-5 shadow-2xl space-y-3 text-slate-100">
      <div class="flex items-center justify-between gap-2">
        <h3 class="text-sm font-bold">🔔 Low-Rent SO (&lt; 2.0%) &amp; Job Alert Inbox</h3>
        <div class="flex items-center gap-2">
          <button onclick="markAllAlertsRead()" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200">Mark All Read</button>
          <button onclick="document.getElementById('pf-alerts-modal').remove()" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300">✕</button>
        </div>
      </div>
      <div id="pf-alerts-filter-pills" class="flex flex-wrap gap-1.5"></div>
      <div id="pf-alerts-modal-list" class="overflow-y-auto space-y-2 pr-1"></div>
    </div>
  `;
  modal.style.display = 'flex';
  renderAlertsModalBody();
}
