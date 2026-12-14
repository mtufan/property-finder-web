import { API_BASE, encPid, escHtml, fmtTs, hooks, safeUrl, state } from './state.js';

export function getLastActivityTs(it) {
  const candidates = [];
  if (it.enquiry) {
    if (it.enquiry.last_activity_at) candidates.push(it.enquiry.last_activity_at);
    if (it.enquiry.updated_at) candidates.push(it.enquiry.updated_at);
    if (it.enquiry.first_enquired_at) candidates.push(it.enquiry.first_enquired_at);
  }
  if (Array.isArray(it.notes)) {
    for (const n of it.notes) {
      if (n && n.created_at) candidates.push(n.created_at);
    }
  }
  const loc = state.localDecisions[it.pid];
  if (loc && loc.updated_at) candidates.push(loc.updated_at);

  let bestMs = 0;
  let bestIso = null;
  for (const raw of candidates) {
    const ms = Date.parse(raw);
    if (!Number.isNaN(ms) && ms > bestMs) {
      bestMs = ms;
      bestIso = raw;
    }
  }
  return { ms: bestMs, iso: bestIso };
}

export function getTrackedItems() {
  return state.ITEMS.filter((it) => {
    const loc = state.localDecisions[it.pid];
    const isFav = loc ? loc.action === 'FAVOURITE' : (it.status_kind === 'FAVOURITE' || it.status_kind === 'INTERESTED' || it.status_kind === 'RESEARCH');
    return Boolean(it.enquiry) || (it.notes && it.notes.length > 0) || isFav;
  });
}

export function updateEnqTabBadge() {
  const el = document.getElementById('enq-tab-count');
  if (el) el.textContent = String(getTrackedItems().length);
}

export function setEnqFilter(code) {
  state.activeEnqFilter = code || 'ALL';
  renderEnquiriesTab();
}

export function openEnquiryModal(pid) {
  const it = state.ITEMS.find((x) => x.pid === pid);
  if (!it) return;
  state.modalEnqPid = pid;
  document.getElementById('em-prop-title').textContent = `#${it.pid} — ${it.address} (£${it.price.toLocaleString()})`;
  const sel = document.getElementById('em-stage');
  sel.innerHTML = state.ENQUIRY_STAGES.map((s) => `<option value="${escHtml(s.code)}">${escHtml(s.label)}</option>`).join('');
  const enq = it.enquiry || {};
  sel.value = enq.enquiry_stage || 'ENQUIRED_CALLED';
  document.getElementById('em-competing').checked = Boolean(enq.has_competing_offer);
  document.getElementById('em-viewing').value = enq.viewing_at || '';
  document.getElementById('em-offer').value = enq.offer_amount_gbp != null ? enq.offer_amount_gbp : '';
  document.getElementById('em-agent-name').value = enq.agent_contact_name || '';
  document.getElementById('em-agent-phone').value = enq.agent_contact_phone || '';
  document.getElementById('em-note').value = '';
  document.getElementById('em-status-msg').textContent = '';
  const hist = document.getElementById('em-history');
  const notes = it.notes || [];
  hist.innerHTML = notes.length
    ? notes.map((n) => `<div class="p-2 rounded bg-[var(--background)] border border-[var(--border)]"><div class="flex justify-between text-[10px] text-[var(--muted-foreground)] font-mono"><span>${escHtml(n.note_kind)}</span><span>${escHtml(fmtTs(n.created_at))}</span></div><div class="mt-0.5">${escHtml(n.note_body)}</div></div>`).join('')
    : '<div class="text-[var(--muted-foreground)] italic">No notes logged yet.</div>';
  document.getElementById('enquiry-modal').classList.remove('hidden');
  document.getElementById('em-note').focus();
}

export function closeEnquiryModal() {
  document.getElementById('enquiry-modal').classList.add('hidden');
  state.modalEnqPid = null;
}

export async function saveEnquiryModal() {
  if (!state.modalEnqPid) return;
  const msg = document.getElementById('em-status-msg');
  const payload = {
    pid: state.modalEnqPid,
    enquiry_stage: document.getElementById('em-stage').value,
    has_competing_offer: document.getElementById('em-competing').checked,
    viewing_at: document.getElementById('em-viewing').value.trim() || null,
    offer_amount_gbp: document.getElementById('em-offer').value.trim() || null,
    agent_contact_name: document.getElementById('em-agent-name').value.trim() || null,
    agent_contact_phone: document.getElementById('em-agent-phone').value.trim() || null,
    note_body: document.getElementById('em-note').value.trim() || null,
  };
  try {
    msg.textContent = 'Saving to SQLite…';
    const res = await fetch(API_BASE + '/api/enquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Save failed');
    const it = state.ITEMS.find((x) => x.pid === state.modalEnqPid);
    if (it) {
      it.enquiry = data.enquiry;
      it.notes = data.notes || [];
      if (data.enquiry) it.status_label = data.enquiry.stage_short;
      if (it.notes.length) it.status_note = it.notes[0].note_body.slice(0, 90);
      if (it.status_kind === 'ACTIVE') it.status_kind = 'FAVOURITE';
    }
    updateEnqTabBadge();
    closeEnquiryModal();
    hooks.render();
    if (!document.getElementById('panel-enquiries').classList.contains('hidden')) renderEnquiriesTab();
  } catch (err) {
    msg.textContent = 'Error (is server running on :8766?): ' + err.message;
  }
}

export async function quickStageChange(pid, newStage) {
  const it = state.ITEMS.find((x) => x.pid === pid);
  if (!it) return;
  try {
    const res = await fetch(API_BASE + '/api/enquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid, enquiry_stage: newStage }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Failed');
    it.enquiry = data.enquiry;
    it.notes = data.notes || [];
    if (data.enquiry) it.status_label = data.enquiry.stage_short;
    updateEnqTabBadge();
    hooks.render();
    renderEnquiriesTab();
  } catch (err) {
    alert('Could not save stage: ' + err.message);
  }
}

export async function toggleCompetingOffer(pid) {
  const it = state.ITEMS.find((x) => x.pid === pid);
  if (!it) return;
  const curStage = (it.enquiry && it.enquiry.enquiry_stage) ? it.enquiry.enquiry_stage : 'SHORTLISTED';
  const nextFlag = !(it.enquiry && it.enquiry.has_competing_offer);
  try {
    const res = await fetch(API_BASE + '/api/enquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid, enquiry_stage: curStage, has_competing_offer: nextFlag }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Failed');
    it.enquiry = data.enquiry;
    it.notes = data.notes || [];
    updateEnqTabBadge();
    hooks.render();
    renderEnquiriesTab();
  } catch (err) {
    alert('Could not toggle competing offer: ' + err.message);
  }
}

export async function quickAddNote(pid) {
  const inp = document.getElementById('qnote-' + encPid(pid));
  if (!inp) return;
  const txt = inp.value.trim();
  if (!txt) return;
  try {
    const res = await fetch(API_BASE + '/api/note', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid, note_body: txt }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Failed');
    const it = state.ITEMS.find((x) => x.pid === pid);
    if (it) {
      it.notes = data.notes || [];
      if (it.notes.length) it.status_note = it.notes[0].note_body.slice(0, 90);
    }
    inp.value = '';
    updateEnqTabBadge();
    hooks.render();
    renderEnquiriesTab();
  } catch (err) {
    alert('Could not save note: ' + err.message);
  }
}

export function renderEnquiriesTab() {
  const tracked = getTrackedItems();
  document.getElementById('enq-summary-count').textContent = `${tracked.length} tracked`;
  const counts = { ALL: tracked.length, COMPETING: 0 };
  state.ENQUIRY_STAGES.forEach((s) => { counts[s.code] = 0; });
  tracked.forEach((it) => {
    const st = (it.enquiry && it.enquiry.enquiry_stage) ? it.enquiry.enquiry_stage : 'SHORTLISTED';
    counts[st] = (counts[st] || 0) + 1;
    if (it.enquiry && it.enquiry.has_competing_offer) counts.COMPETING += 1;
  });

  const pillsEl = document.getElementById('enq-stage-pills');
  const pillDefs = [
    { code: 'ALL', label: `All (${counts.ALL})` },
    ...state.ENQUIRY_STAGES.map((s) => ({ code: s.code, label: `${s.short} (${counts[s.code] || 0})` })),
    { code: 'COMPETING', label: `⚠ Competing Offer (${counts.COMPETING})` },
  ];
  pillsEl.innerHTML = pillDefs.map((p) => {
    const active = (state.activeEnqFilter === p.code);
    const cls = active
      ? 'px-2.5 py-1 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] font-bold'
      : 'px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] font-semibold';
    return `<button onclick="setEnqFilter(decodeURIComponent('${encPid(p.code)}'))" class="${cls}">${escHtml(p.label)}</button>`;
  }).join('');

  const filtered = tracked.filter((it) => {
    const st = (it.enquiry && it.enquiry.enquiry_stage) ? it.enquiry.enquiry_stage : 'SHORTLISTED';
    if (state.activeEnqFilter === 'ALL') return true;
    if (state.activeEnqFilter === 'COMPETING') return Boolean(it.enquiry && it.enquiry.has_competing_offer);
    return st === state.activeEnqFilter;
  }).sort((a, b) => {
    const diff = getLastActivityTs(b).ms - getLastActivityTs(a).ms;
    if (diff !== 0) return diff;
    return (Number(b.score) || 0) - (Number(a.score) || 0);
  });

  const cardsEl = document.getElementById('enq-cards');
  if (!filtered.length) {
    cardsEl.innerHTML = `<div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-8 text-center text-xs text-[var(--muted-foreground)]">No properties in this stage yet. Click <strong>📝</strong> on any flat in the Explorer tab to log a call, email, or note.</div>`;
    return;
  }

  cardsEl.innerHTML = filtered.map((it) => {
    const enq = it.enquiry || { enquiry_stage: 'SHORTLISTED', has_competing_offer: false };
    const notes = it.notes || [];
    const pEnc = encPid(it.pid);
    const detailUrl = './property.html?pid=' + encodeURIComponent(it.pid);
    const stageOpts = state.ENQUIRY_STAGES.map((s) => `<option value="${escHtml(s.code)}" ${s.code === enq.enquiry_stage ? 'selected' : ''}>${escHtml(s.label)}</option>`).join('');
    const compBadge = enq.has_competing_offer
      ? `<button onclick="toggleCompetingOffer(decodeURIComponent('${pEnc}'))" class="px-2 py-1 rounded bg-amber-500/20 border border-amber-400 text-amber-300 font-bold">⚠ Competing Offer</button>`
      : `<button onclick="toggleCompetingOffer(decodeURIComponent('${pEnc}'))" class="px-2 py-1 rounded border border-[var(--border)] text-[var(--muted-foreground)] hover:text-amber-300">Flag Competing Offer</button>`;
    const lastIso = getLastActivityTs(it).iso;
    const metaChips = [
      lastIso ? `<span class="px-2 py-0.5 rounded bg-[var(--secondary)] font-mono">🕒 ${escHtml(fmtTs(lastIso))}</span>` : '',
      it.agency_name ? `<span class="px-2 py-0.5 rounded bg-[var(--secondary)] font-mono">🏢 ${escHtml(it.agency_name)}</span>` : '',
      enq.viewing_at ? `<span class="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-mono">📅 ${escHtml(enq.viewing_at)}</span>` : '',
      enq.offer_amount_gbp != null ? `<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono">💷 Offer £${Math.round(enq.offer_amount_gbp).toLocaleString()}</span>` : '',
      enq.agent_contact_name ? `<span class="px-2 py-0.5 rounded bg-[var(--secondary)] font-mono">👤 ${escHtml(enq.agent_contact_name)}${enq.agent_contact_phone ? ' · ' + escHtml(enq.agent_contact_phone) : ''}</span>` : '',
    ].filter(Boolean).join(' ');
    const notesHtml = notes.slice(0, 4).map((n) => `
      <div class="p-2 rounded bg-[var(--background)] border border-[var(--border)] text-[11px]">
        <span class="font-mono text-[10px] text-[var(--muted-foreground)] mr-2">${escHtml(fmtTs(n.created_at))}</span>
        <span>${escHtml(n.note_body)}</span>
      </div>
    `).join('');
    return `
      <div class="bg-[var(--card)] border ${enq.has_competing_offer ? 'border-amber-500/60' : 'border-[var(--border)]'} rounded-xl p-3.5 text-xs space-y-2.5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex items-start gap-3">
            ${it.image_url ? `<img src="${escHtml(safeUrl(it.image_url))}" class="w-24 h-16 object-cover rounded-lg border border-[var(--border)] shrink-0" />` : ''}
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <a href="${detailUrl}" target="_blank" rel="noopener noreferrer" class="text-sm font-bold hover:underline">${escHtml(it.address)} ↗</a>
                <span class="font-mono text-[11px] text-[var(--muted-foreground)]">#${escHtml(it.pid)} · ${escHtml(it.postcode)} (${escHtml(it.borough)})</span>
              </div>
              <div class="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                <span class="font-bold">£${Number(it.price).toLocaleString()}</span>
                <span class="text-[var(--muted-foreground)]">${escHtml(it.mechanism)}</span>
                <span>${it.monthly_cost != null ? '£' + Math.round(it.monthly_cost).toLocaleString() + '/mo' : '—'}</span>
                <span class="text-sky-300 font-bold">Score ${it.score != null ? Number(it.score).toFixed(1) : '—'}</span>
                <a href="${escHtml(safeUrl(it.url))}" target="_blank" rel="noopener noreferrer" class="underline text-[var(--muted-foreground)]">${escHtml(it.platform || 'Portal')} ↗</a>
              </div>
              ${metaChips ? `<div class="flex flex-wrap gap-1.5 pt-0.5">${metaChips}</div>` : ''}
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <select onchange="quickStageChange(decodeURIComponent('${pEnc}'), this.value)" class="px-2.5 py-1.5 rounded-lg border border-[var(--primary)] bg-[var(--background)] font-bold text-xs">${stageOpts}</select>
            ${compBadge}
            <button onclick="openEnquiryModal(decodeURIComponent('${pEnc}'))" class="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] font-semibold">Edit Details</button>
          </div>
        </div>
        <div class="space-y-1.5">${notesHtml || '<div class="text-[11px] text-[var(--muted-foreground)] italic">No notes yet.</div>'}</div>
        <div class="flex items-center gap-2 pt-1">
          <input id="qnote-${pEnc}" onkeydown="if(event.key==='Enter')quickAddNote(decodeURIComponent('${pEnc}'))" type="text" placeholder="Quick note (press Enter to append)…" class="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs" />
          <button onclick="quickAddNote(decodeURIComponent('${pEnc}'))" class="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-bold">+ Add Note</button>
        </div>
      </div>
    `;
  }).join('');
}
