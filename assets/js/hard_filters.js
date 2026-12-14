import { API_BASE, escHtml, hooks, state } from './state.js';

export function hydrateHardFilterForm() {
  const r = state.ACTIVE_CONFIG.discovery_machine_rules || {};
  document.getElementById('hf-min-beds').value = r.min_bedrooms ?? 1;
  document.getElementById('hf-max-open').value = r.max_open_market_price_gbp ?? 375000;
  document.getElementById('hf-max-so-share').value = r.max_so_share_price_gbp ?? 300000;
  document.getElementById('hf-max-so-fmv').value = r.max_so_full_market_value_gbp ?? 850000;
  const scEl = document.getElementById('hf-max-sc');
  if (scEl) scEl.value = r.max_annual_service_charge_gbp ?? 5000;
  document.getElementById('hf-min-lease').value = r.min_lease_years_hard_exclude ?? 100;
  document.getElementById('hf-max-days').value = r.max_days_since_added ?? '';
  document.getElementById('hf-vision-thresh').value = Math.round((r.vision_ex_council_prob_threshold ?? 0.72) * 100);
  document.getElementById('hf-excl-vision').checked = (r.exclude_vision_ex_council !== false);
  document.getElementById('hf-excl-basement').checked = Boolean(r.exclude_basement_and_lower_ground);
  document.getElementById('hf-excl-ground').checked = Boolean(r.exclude_ground_floor);
  document.getElementById('hf-excl-inside').checked = Boolean(r.exclude_vision_inside_ugly);
  document.getElementById('hf-excl-kitchen').checked = Boolean(r.exclude_tiny_kitchen);
  document.getElementById('hf-excl-auction').checked = Boolean(r.exclude_auctions);
  document.getElementById('hf-excl-age').checked = Boolean(r.exclude_age_restricted);
  document.getElementById('hf-excl-cash').checked = Boolean(r.exclude_cash_buyers_only);

  const orBox = document.getElementById('hf-owner-rules-list');
  if (orBox) {
    const rules = (state.ACTIVE_CONFIG.owner_rules && state.ACTIVE_CONFIG.owner_rules.rules) || [];
    const gateTypes = new Set(['MAX_DEPOSIT', 'MIN_SCORE', 'BUDGET_BY_BEDS', 'SO_HA_AFFORDABILITY', 'AREA_EXCLUDE']);
    orBox.innerHTML = rules.filter((rule) => gateTypes.has(rule.type)).map((rule) => {
      let detail = '';
      if (rule.type === 'MAX_DEPOSIT') detail = `${rule.min_deposit_pct ?? 10}% ≤ £${Number(rule.max_deposit_gbp || 0).toLocaleString()}`;
      else if (rule.type === 'MIN_SCORE') detail = `Score ≥ ${rule.min_score_100 ?? ''}`;
      else if (rule.type === 'SO_HA_AFFORDABILITY') detail = `£${Math.round((rule.clean_gross_gbp || 0) / 1000)}k–£${Math.round((rule.upper_gross_gbp || 0) / 1000)}k gross`;
      else if (rule.type === 'BUDGET_BY_BEDS') detail = `Ceiling £${Number(rule.global_max_monthly_gbp || 0).toLocaleString()}/mo`;
      else if (rule.type === 'AREA_EXCLUDE') detail = `${((rule.scope && rule.scope.outcodes) || []).length} outcodes`;
      return `
        <label class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] cursor-pointer">
          <span class="min-w-0">
            <span class="font-semibold block truncate">${escHtml(rule.label || rule.id)}</span>
            <span class="font-mono text-[10px] text-[var(--muted-foreground)]">${escHtml(rule.id)}${detail ? ' · ' + escHtml(detail) : ''}</span>
          </span>
          <input type="checkbox" data-owner-rule-id="${escHtml(rule.id)}" ${rule.active !== false ? 'checked' : ''} />
        </label>
      `;
    }).join('');
  }

  const b = state.ACTIVE_CONFIG.buyer_financial_profile || {};
  document.getElementById('bf-rate').value = b.interest_rate_annual_pct ?? 5.0;
  document.getElementById('bf-term').value = b.mortgage_term_years ?? 25;
  document.getElementById('bf-max-mort').value = b.working_max_mortgage_gbp ?? 315000;
  document.getElementById('bf-deposit').value = b.target_deposit_gbp ?? 45000;
  document.getElementById('bf-min-dep-pct').value = b.min_deposit_pct ?? 10.0;
  document.getElementById('bf-rent').value = b.benchmark_market_rent_mid_gbp ?? 1950;

  const vtb = document.getElementById('vault-tbody');
  vtb.innerHTML = '';
  state.VAULT_BREAKDOWN.forEach((row) => {
    const sent = row.effective_visibility_status === 'EVALUATED_SHORTLIST_CANDIDATE';
    const tr = document.createElement('tr');
    tr.className = 'border-b border-[var(--border)]';
    tr.innerHTML = `
      <td class="p-2 font-mono">${escHtml(row.effective_visibility_status)}</td>
      <td class="p-2 font-mono font-semibold">${escHtml(row.machine_filter_code)}</td>
      <td class="p-2 font-mono font-bold">${Number(row.cnt || 0)}</td>
      <td class="p-2 font-mono ${sent ? 'text-emerald-400 font-bold' : 'text-[var(--muted-foreground)]'}">${sent ? 'YES (Rendered)' : 'NO (Cached in SQLite Only)'}</td>
    `;
    vtb.appendChild(tr);
  });
}

export async function checkLiveServer() {
  try {
    const res = await fetch(API_BASE + '/api/health');
    if (res.ok) {
      state.isLiveServer = true;
      const badge = document.getElementById('server-status');
      badge.textContent = 'Live Local Server Connected (SQLite Permanent Save)';
      badge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-mono border border-emerald-500/40 text-emerald-400';
      document.getElementById('save-msg').textContent = 'Connected to local SQLite Vault — clicking Save re-filters & reloads immediately.';
    }
  } catch (_) {}
}

export async function saveHardFilters() {
  const msg = document.getElementById('save-msg');
  const updated = JSON.parse(JSON.stringify(state.ACTIVE_CONFIG));
  const r = updated.discovery_machine_rules;
  r.min_bedrooms = Number(document.getElementById('hf-min-beds').value || 1);
  r.max_open_market_price_gbp = Number(document.getElementById('hf-max-open').value || 375000);
  r.max_so_share_price_gbp = Number(document.getElementById('hf-max-so-share').value || 300000);
  const fmvVal = document.getElementById('hf-max-so-fmv').value.trim();
  r.max_so_full_market_value_gbp = fmvVal === '' ? null : Number(fmvVal);
  const scValEl = document.getElementById('hf-max-sc');
  if (scValEl) {
    const scVal = scValEl.value.trim();
    r.max_annual_service_charge_gbp = scVal === '' ? null : Number(scVal);
  }
  const leaseVal = document.getElementById('hf-min-lease').value.trim();
  r.min_lease_years_hard_exclude = leaseVal === '' ? null : Number(leaseVal);
  const daysVal = document.getElementById('hf-max-days').value.trim();
  r.max_days_since_added = daysVal === '' ? null : Number(daysVal);
  const visPct = Number(document.getElementById('hf-vision-thresh').value || 72);
  r.vision_ex_council_prob_threshold = Math.min(0.95, Math.max(0.35, visPct / 100.0));
  r.exclude_vision_ex_council = document.getElementById('hf-excl-vision').checked;
  r.exclude_basement_and_lower_ground = document.getElementById('hf-excl-basement').checked;
  r.exclude_ground_floor = document.getElementById('hf-excl-ground').checked;
  r.exclude_vision_inside_ugly = document.getElementById('hf-excl-inside').checked;
  r.exclude_tiny_kitchen = document.getElementById('hf-excl-kitchen').checked;
  r.exclude_auctions = document.getElementById('hf-excl-auction').checked;
  r.exclude_age_restricted = document.getElementById('hf-excl-age').checked;
  r.exclude_cash_buyers_only = document.getElementById('hf-excl-cash').checked;

  const orInputs = document.querySelectorAll('#hf-owner-rules-list input[data-owner-rule-id]');
  if (orInputs.length && updated.owner_rules && Array.isArray(updated.owner_rules.rules)) {
    const activeById = new Map(Array.from(orInputs).map((el) => [el.dataset.ownerRuleId, el.checked]));
    updated.owner_rules.rules.forEach((rule) => {
      if (activeById.has(rule.id)) rule.active = activeById.get(rule.id);
    });
  }

  const b = updated.buyer_financial_profile || (updated.buyer_financial_profile = {});
  b.interest_rate_annual_pct = Number(document.getElementById('bf-rate').value || 5.0);
  b.mortgage_term_years = Number(document.getElementById('bf-term').value || 25);
  b.working_max_mortgage_gbp = Number(document.getElementById('bf-max-mort').value || 315000);
  b.target_deposit_gbp = Number(document.getElementById('bf-deposit').value || 45000);
  b.min_deposit_pct = Number(document.getElementById('bf-min-dep-pct').value || 10.0);
  b.benchmark_market_rent_mid_gbp = Number(document.getElementById('bf-rent').value || 1950);

  if (updated.search_channels && updated.search_channels.SHARED_OWNERSHIP) {
    updated.search_channels.SHARED_OWNERSHIP.min_bedrooms = r.min_bedrooms;
    updated.search_channels.SHARED_OWNERSHIP.max_price_gbp = r.max_so_share_price_gbp;
  }
  if (updated.search_channels && updated.search_channels.STANDARD_FLATS) {
    updated.search_channels.STANDARD_FLATS.min_bedrooms = r.min_bedrooms;
    updated.search_channels.STANDARD_FLATS.max_price_gbp = r.max_open_market_price_gbp;
  }
  if (updated.search_channels && updated.search_channels.SHARE_TO_BUY_SO) {
    updated.search_channels.SHARE_TO_BUY_SO.min_bedrooms = r.min_bedrooms;
    updated.search_channels.SHARE_TO_BUY_SO.max_full_market_price_gbp = r.max_so_full_market_value_gbp;
  }

  try {
    msg.textContent = 'Recomputing SQLite Vault & rebuilding HTML…';
    const res = await fetch(API_BASE + '/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config: updated, change_note: 'Updated Level-1 Hard Filters in Unified Control Center' }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to save config');
    location.reload();
  } catch (err) {
    msg.textContent = 'Start local server (`python3 -m src.v2.cli serve-backoffice`) to save from browser: ' + err.message;
  }
}

export async function runDiagnosticLookup() {
  const inp = document.getElementById('diag-query');
  const box = document.getElementById('diag-results');
  if (!inp || !box) return;
  const q = inp.value.trim();
  if (!q) {
    box.innerHTML = '<div class="text-[var(--muted-foreground)] italic">Enter a URL, PID, or address first.</div>';
    return;
  }
  box.innerHTML = '<div class="text-[var(--muted-foreground)] font-mono">Searching SQLite vault…</div>';
  try {
    const res = await fetch(API_BASE + '/api/diagnostics/lookup?q=' + encodeURIComponent(q));
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Lookup failed');
    const matches = data.matches || [];
    if (!matches.length) {
      box.innerHTML = '<div class="p-3 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)]">No matching listing found in SQLite vault.</div>';
      return;
    }
    box.innerHTML = matches.map((m) => {
      const vis = m.effective_visibility_status === 'EVALUATED_SHORTLIST_CANDIDATE';
      const badgeCls = vis
        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
        : 'bg-rose-500/20 text-rose-300 border-rose-500/40';
      const pinBtn = m.can_pin_exempt
        ? `<button onclick="pinExemptPid('${escHtml(m.pid)}')" class="px-2.5 py-1 rounded bg-amber-500/25 hover:bg-amber-500/40 text-amber-200 border border-amber-400/50 font-bold">📌 Pin &amp; Exempt</button>`
        : '<span class="text-emerald-400 font-mono text-[11px]">✓ Visible in Explorer</span>';
      return `
        <div class="p-3 rounded-lg bg-[var(--background)] border border-[var(--border)] space-y-1.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="font-bold">#${escHtml(m.pid)} · ${escHtml(m.address)} (${escHtml(m.postcode)})</div>
            <div class="flex items-center gap-2">
              <span class="px-2 py-0.5 rounded border text-[10px] font-mono font-bold ${badgeCls}">${escHtml(m.effective_visibility_status)}</span>
              ${pinBtn}
            </div>
          </div>
          <div class="font-mono text-[11px] text-[var(--muted-foreground)] flex flex-wrap gap-3">
            <span>Portal: <strong class="text-white">${escHtml(m.portal)}</strong></span>
            <span>Price: <strong class="text-white">${m.price != null ? '£' + Math.round(m.price).toLocaleString() : '—'}</strong> (${escHtml(m.mechanism)})</span>
            <span>Score: <strong class="text-sky-300">${m.score != null ? m.score : '—'}</strong></span>
            <span>Decision: <strong>${escHtml(m.decision_status)}</strong></span>
          </div>
          <div class="text-[11px]">
            <strong>Machine Filter:</strong> <span class="font-mono text-amber-300">${escHtml(m.machine_filter_code || '—')}</span>
            ${m.owner_suppression_rule_code ? ` · <strong>Owner Rule:</strong> <span class="font-mono text-rose-300">${escHtml(m.owner_suppression_rule_code)}</span>` : ''}
            ${m.merged_into_pid ? ` · <strong>Merged Into:</strong> <span class="font-mono text-sky-300">#${escHtml(m.merged_into_pid)}</span>` : ''}
          </div>
          <div class="text-[11px] text-[var(--muted-foreground)]"><strong>Explanation:</strong> ${escHtml(m.explanation || '—')}</div>
          <div class="text-[11px] font-mono text-[var(--muted-foreground)]"><strong>Vision:</strong> ${escHtml(m.vision_summary)}</div>
        </div>
      `;
    }).join('');
  } catch (err) {
    box.innerHTML = `<div class="text-rose-400 font-mono">Diagnostic error: ${escHtml(err.message)}</div>`;
  }
}

export async function pinExemptPid(pid) {
  try {
    const res = await fetch(API_BASE + '/api/diagnostics/pin-exempt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Pin & Exempt failed');
    await hooks.loadControlCenterData?.();
    await runDiagnosticLookup();
  } catch (err) {
    alert('Could not Pin & Exempt: ' + err.message);
  }
}
