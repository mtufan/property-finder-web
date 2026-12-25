(function () {
  'use strict';

  const SUPABASE_URL = 'https://ilknoapnsnnqtvchzelb.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_yLoD7euTl1Gowq-CXPNIFw_hYNFr8xG';
  const BUNDLES_BUCKET = 'pf-web-bundles';
  const PHOTOS_BUCKET = 'pf-viewing-photos';
  const IDB_NAME = 'pf_cloud_cache_v2';
  const IDB_STORE = 'bundles';
  const SAVED_SEARCHES_KEY = 'pf_v212_saved_searches';
  const DEFAULT_SOFT_KEY = 'pf_v25_default_soft_filters';
  const DEFAULT_EMAIL = '';

  const params = new URLSearchParams(window.location.search);
  const forceCloud = params.get('cloud') === '1';
  const isLocalHost = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
  const IS_CLOUD = forceCloud || !isLocalHost;

  if (!IS_CLOUD) {
    window.PFCloud = { isCloudMode: false };
    return;
  }

  const ENQUIRY_STAGE_META = {
    SHORTLISTED: { num: '0', label: '0 · ★ Shortlisted', short: 'Shortlisted' },
    ENQUIRED_MAILED: { num: '1.1', label: '1.1 · ✉ Emailed / Portal', short: '1.1 Emailed' },
    ENQUIRED_CALLED: { num: '1.2', label: '1.2 · 📞 Called Agent', short: '1.2 Called' },
    WAITING_REPLY: { num: '2.0', label: '2.0 · ⏳ Waiting Reply', short: '2.0 Waiting' },
    VIEWING_BOOKED: { num: '2.5', label: '2.5 · 📅 Viewing Booked', short: '2.5 Booked' },
    VIEWED_SEEN: { num: '3.0', label: '3.0 · 👁 Viewed / Seen', short: '3.0 Seen' },
    OFFER_MADE: { num: '4.0', label: '4.0 · 💷 Offer Made', short: '4.0 Offer Made' },
    OFFER_REJECTED: { num: '5.0', label: '5.0 · ✗ Rejected / Outbid', short: '5.0 Rejected' },
    OFFER_APPROVED: { num: '6.0', label: '6.0 · ✓ Offer Approved', short: '6.0 Approved' },
  };

  function escHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Deterministic 32-bit FNV-1a shard ID (matches Python `compute_detail_shard_id` 1:1)
  function computeDetailShardId(pid, numShards = 64) {
    const bytes = new TextEncoder().encode(String(pid || '').trim());
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) {
      h ^= bytes[i];
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return (h % numShards).toString(16).padStart(2, '0');
  }

  function jsonResponse(obj, status = 200) {
    return new Response(JSON.stringify(obj), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const origFetch = window.fetch.bind(window);
  let sbClient = null;
  let currentUser = null;
  let currentUserRole = 'guest';
  let catalogManifestPromise = null;
  let adminManifestPromise = null;
  const memJsonCache = new Map();

  function getClient() {
    if (!sbClient) {
      if (!window.supabase || !window.supabase.createClient) {
        throw new Error('Supabase JS client not loaded');
      }
      sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true },
      });
    }
    return sbClient;
  }

  // --- IndexedDB Bundle Cache (`v2` — guests only cache `catalog/*`) ---
  function openIdb() {
    return new Promise((resolve) => {
      if (!window.indexedDB) return resolve(null);
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'path' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  }

  async function idbGet(path) {
    const db = await openIdb();
    if (!db) return null;
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(path);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  }

  async function idbPut(rec) {
    const db = await openIdb();
    if (!db) return;
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  async function idbClear() {
    const db = await openIdb();
    if (db) {
      await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
    try {
      if (window.indexedDB) indexedDB.deleteDatabase('pf_cloud_cache_v1');
    } catch (_) {}
  }

  async function clearAllCaches() {
    catalogManifestPromise = null;
    adminManifestPromise = null;
    memJsonCache.clear();
    try { sessionStorage.removeItem('pf_v216_session_soft_filters'); } catch (_) {}
    await idbClear();
  }

  async function gunzipBlobToJson(blob) {
    if (typeof DecompressionStream === 'function') {
      const ds = new DecompressionStream('gzip');
      const stream = blob.stream().pipeThrough(ds);
      const text = await new Response(stream).text();
      return JSON.parse(text);
    }
    const text = await blob.text();
    return JSON.parse(text);
  }

  async function getScopedManifest(scope) {
    const isAdm = scope === 'admin';
    if (isAdm && currentUserRole !== 'admin') {
      throw new Error('Admin role required for admin manifest.');
    }
    if (isAdm) {
      if (!adminManifestPromise) {
        adminManifestPromise = (async () => {
          const sb = getClient();
          const { data, error } = await sb.storage.from(BUNDLES_BUCKET).download('admin/manifest.json');
          if (error || !data) throw new Error(error?.message || 'Could not download admin/manifest.json');
          return JSON.parse(await data.text());
        })();
      }
      return adminManifestPromise;
    }
    if (!catalogManifestPromise) {
      catalogManifestPromise = (async () => {
        const sb = getClient();
        const { data, error } = await sb.storage.from(BUNDLES_BUCKET).download('catalog/manifest.json');
        if (error || !data) throw new Error(error?.message || 'Could not download catalog/manifest.json');
        return JSON.parse(await data.text());
      })();
    }
    return catalogManifestPromise;
  }

  async function fetchScopedBundleJson(scope, relPath) {
    const fullPath = `${scope}/${relPath.replace(/^\/+/, '')}`;
    if (memJsonCache.has(fullPath)) return memJsonCache.get(fullPath);
    const manifest = await getScopedManifest(scope);
    const meta = (manifest.objects || {})[fullPath];
    if (!meta) throw new Error(`Bundle object missing in ${scope}/manifest.json: ${fullPath}`);
    const expectedSha = meta.sha256;

    const cached = await idbGet(fullPath);
    if (cached && cached.sha256 === expectedSha && cached.data) {
      memJsonCache.set(fullPath, cached.data);
      return cached.data;
    }

    const sb = getClient();
    const { data, error } = await sb.storage.from(BUNDLES_BUCKET).download(fullPath);
    if (error || !data) throw new Error(error?.message || `Failed to download ${fullPath}`);
    const parsed = fullPath.endsWith('.gz') ? await gunzipBlobToJson(data) : JSON.parse(await data.text());
    await idbPut({ path: fullPath, sha256: expectedSha, data: parsed, cached_at: Date.now() });
    memJsonCache.set(fullPath, parsed);
    return parsed;
  }

  // --- Auth Overlay ---
  let authReadyResolve = null;
  const authReadyPromise = new Promise((res) => {
    authReadyResolve = res;
  });

  function showToast(msg, tone = 'info') {
    let el = document.getElementById('pf-cloud-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'pf-cloud-toast';
      el.className = 'fixed bottom-4 right-4 z-[9999] max-w-sm px-3.5 py-2.5 rounded-xl border text-xs font-semibold shadow-2xl transition-opacity';
      document.body.appendChild(el);
    }
    el.className =
      'fixed bottom-4 right-4 z-[9999] max-w-sm px-3.5 py-2.5 rounded-xl border text-xs font-semibold shadow-2xl ' +
      (tone === 'error'
        ? 'bg-rose-950/95 border-rose-500/60 text-rose-200'
        : 'bg-slate-900/95 border-sky-500/60 text-sky-200');
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(el._t);
    el._t = setTimeout(() => {
      el.style.display = 'none';
    }, 4500);
  }

  // Strict fail-closed role resolution (`P1-5`): missing/null role -> `'guest'`, never `'admin'`
  async function loadUserRole(user) {
    if (!user || !user.id) {
      currentUserRole = 'unauthorized';
      return currentUserRole;
    }
    const sb = getClient();
    const { data, error } = await sb
      .from('pf_web_allowed_owners')
      .select('user_id, role')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error || !data) {
      currentUserRole = 'unauthorized';
      return currentUserRole;
    }
    currentUserRole = data && data.role === 'admin' ? 'admin' : 'guest';
    return currentUserRole;
  }

  function applyGuestDomRestrictions() {
    if (currentUserRole === 'admin') return;
    const hideIds = ['panel-hard-financial', 'panel-hard-diagnostics', 'map-rules-editor', 'btn-map-edit-prefs', 'map-pref-editor', 'tab-btn-vision', 'panel-vision', 'btn-alerts-inbox', 'tab-btn-notifications', 'panel-notifications'];
    hideIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    });
    const hfBtn = document.getElementById('btn-save-hard-filters');
    if (hfBtn) hfBtn.classList.add('hidden');
  }

  function renderLoginModal(errMsg = '') {
    let modal = document.getElementById('pf-cloud-auth-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'pf-cloud-auth-modal';
      modal.className = 'fixed inset-0 z-[10000] bg-slate-950/95 backdrop-blur-sm flex items-center justify-center p-4';
      document.body.appendChild(modal);
    }
    modal.innerHTML = `
      <div class="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-4 shadow-2xl text-slate-100">
        <div class="space-y-1">
          <div class="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 text-[11px] font-mono font-bold">☁ PROPERTY_FINDER Cloud</div>
          <h2 class="text-lg font-bold">Sign in to Your Private Vault</h2>
          <p class="text-xs text-slate-400">Protected by Supabase Auth &amp; role-based Row-Level Security.</p>
        </div>
        <form id="pf-cloud-login-form" class="space-y-3 text-xs">
          <label class="block space-y-1">
            <span class="text-slate-300 font-semibold">Email</span>
            <input id="pf-login-email" type="email" required value="${escHtml(DEFAULT_EMAIL)}" placeholder="you@example.com" class="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 outline-none focus:border-sky-500" />
          </label>
          <label class="block space-y-1">
            <span class="text-slate-300 font-semibold">Password</span>
            <input id="pf-login-password" type="password" required placeholder="Enter your password" class="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 outline-none focus:border-sky-500" />
          </label>
          ${errMsg ? `<div class="p-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[11px]">${escHtml(errMsg)}</div>` : ''}
          <button type="submit" id="pf-login-submit" class="w-full py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold">Sign In</button>
        </form>
      </div>
    `;
    modal.style.display = 'flex';
    const form = document.getElementById('pf-cloud-login-form');
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const btn = document.getElementById('pf-login-submit');
      btn.disabled = true;
      btn.textContent = 'Signing in…';
      try {
        const email = document.getElementById('pf-login-email').value.trim();
        const password = document.getElementById('pf-login-password').value;
        const { data, error } = await getClient().auth.signInWithPassword({ email, password });
        if (error || !data.session) throw new Error(error?.message || 'Sign in failed');
        currentUser = data.session.user;
        const role = await loadUserRole(currentUser);
        if (role === 'unauthorized') {
          await clearAllCaches();
          await getClient().auth.signOut();
          currentUser = null;
          renderLoginModal('Your account is not whitelisted for this vault. Ask the admin to add your email.');
          return;
        }
        modal.remove();
        injectCloudControls();
        applyGuestDomRestrictions();
        if (authReadyResolve) {
          authReadyResolve(currentUser);
          authReadyResolve = null;
        }
      } catch (err) {
        renderLoginModal(err.message || 'Invalid credentials');
      }
    };
  }

  function injectCloudControls() {
    if (document.getElementById('pf-cloud-controls')) return;
    const isAdmin = currentUserRole === 'admin';
    const roleBadge = isAdmin
      ? '<span class="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-mono font-bold text-[10px] uppercase">Admin</span>'
      : '<span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono font-bold text-[10px] uppercase">Guest</span>';
    const bar = document.createElement('div');
    bar.id = 'pf-cloud-controls';
    bar.className = 'w-full max-w-[1920px] mx-auto mb-2 px-3 py-2 rounded-xl bg-sky-950/50 border border-sky-500/40 flex flex-wrap items-center justify-between gap-2 text-xs';
    bar.innerHTML = `
      <div class="flex flex-wrap items-center gap-2">
        <span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono font-bold text-[11px]">☁ Cloud Live</span>
        ${roleBadge}
        <span class="text-slate-300 font-mono text-[11px] truncate max-w-[200px]">${escHtml(currentUser?.email || '')}</span>
      </div>
      <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
        ${isAdmin ? '<button id="pf-btn-agent-cmd" class="px-2.5 py-1 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-400/50 text-indigo-200 font-semibold">🤖 Ask Mac Agent</button>' : ''}
        <button id="pf-btn-change-pw" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold">🔑 Password</button>
        <button id="pf-btn-refresh-cloud" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold">↻ Refresh Cloud</button>
        <button id="pf-btn-signout" class="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/40 text-rose-200 font-semibold">Sign Out</button>
      </div>
    `;
    document.body.insertBefore(bar, document.body.firstChild);
    applyGuestDomRestrictions();

    if (isAdmin) {
      document.getElementById('pf-btn-agent-cmd').onclick = openAgentCommandModal;
    }
    document.getElementById('pf-btn-change-pw').onclick = openChangePasswordModal;
    document.getElementById('pf-btn-refresh-cloud').onclick = async () => {
      await clearAllCaches();
      window.location.reload();
    };
    document.getElementById('pf-btn-signout').onclick = async () => {
      await clearAllCaches();
      await getClient().auth.signOut();
      window.location.reload();
    };
  }

  function openChangePasswordModal() {
    let modal = document.getElementById('pf-change-pw-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'pf-change-pw-modal';
      modal.className = 'fixed inset-0 z-[9998] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4';
      document.body.appendChild(modal);
    }
    modal.innerHTML = `
      <div class="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 p-5 shadow-2xl space-y-4">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-slate-100">🔑 Change Password</h3>
          <button id="pf-pw-close" class="text-xs px-2 py-1 rounded bg-slate-800 text-slate-300 hover:bg-slate-700">✕</button>
        </div>
        <form id="pf-change-pw-form" class="space-y-3">
          <div>
            <label class="block text-[11px] font-semibold text-slate-300 mb-1" for="pf-pw-new">New Password (min 8 chars)</label>
            <input id="pf-pw-new" type="password" autocomplete="new-password" minlength="8" required class="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 text-xs" />
          </div>
          <div>
            <label class="block text-[11px] font-semibold text-slate-300 mb-1" for="pf-pw-confirm">Confirm New Password</label>
            <input id="pf-pw-confirm" type="password" autocomplete="new-password" minlength="8" required class="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 text-xs" />
          </div>
          <div id="pf-pw-err" class="text-[11px] text-rose-400 hidden"></div>
          <div class="flex justify-end gap-2 pt-1">
            <button type="button" id="pf-pw-cancel" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold">Cancel</button>
            <button type="submit" id="pf-pw-submit" class="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold">Update Password</button>
          </div>
        </form>
      </div>
    `;
    modal.style.display = 'flex';
    document.getElementById('pf-pw-close').onclick = () => modal.remove();
    document.getElementById('pf-pw-cancel').onclick = () => modal.remove();
    document.getElementById('pf-change-pw-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const np = document.getElementById('pf-pw-new').value;
      const cf = document.getElementById('pf-pw-confirm').value;
      const errEl = document.getElementById('pf-pw-err');
      if (!np || np.trim().length < 8) {
        errEl.textContent = 'Password must be at least 8 characters.';
        errEl.classList.remove('hidden');
        return;
      }
      if (np !== cf) {
        errEl.textContent = 'Passwords do not match.';
        errEl.classList.remove('hidden');
        return;
      }
      const btn = document.getElementById('pf-pw-submit');
      btn.disabled = true;
      btn.textContent = 'Updating…';
      const { error } = await getClient().auth.updateUser({ password: np.trim() });
      if (error) {
        errEl.textContent = error.message || 'Password update failed.';
        errEl.classList.remove('hidden');
        btn.disabled = false;
        btn.textContent = 'Update Password';
        return;
      }
      modal.remove();
      showToast('✓ Password updated successfully.');
    };
  }

  async function openAgentCommandModal() {
    let modal = document.getElementById('pf-agent-cmd-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'pf-agent-cmd-modal';
      modal.className = 'fixed inset-0 z-[9998] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4';
      document.body.appendChild(modal);
    }
    const sb = getClient();
    const { data: cmds } = await sb
      .from('pf_web_agent_commands')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(10);

    const listHtml = (cmds || []).length
      ? cmds
          .map((c) => {
            const stCls =
              c.status === 'DONE'
                ? 'text-emerald-300 bg-emerald-500/20'
                : c.status === 'FAILED'
                ? 'text-rose-300 bg-rose-500/20'
                : 'text-amber-300 bg-amber-500/20';
            return `<div class="p-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] space-y-0.5">
              <div class="flex justify-between font-mono"><span class="px-1.5 py-0.5 rounded ${stCls} font-bold">${escHtml(c.status)}</span><span class="text-slate-400">${String(c.created_at || '').slice(0, 16).replace('T', ' ')}</span></div>
              <div class="font-semibold text-slate-100">${escHtml(c.command_text)}</div>
              ${c.result_summary ? `<div class="text-slate-400 font-mono">${escHtml(c.result_summary)}</div>` : ''}
            </div>`;
          })
          .join('')
      : '<div class="text-xs text-slate-400 italic">No queued commands yet.</div>';

    modal.innerHTML = `
      <div class="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-3 text-slate-100 shadow-2xl">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold">🤖 Ask Mac Agent / Queue Command</h3>
          <button id="pf-agent-cmd-x" class="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-xs">✕</button>
        </div>
        <div class="flex flex-wrap gap-1.5 text-[11px]">
          <button id="pf-qscan-rm-so" class="px-2.5 py-1 rounded bg-sky-500/20 border border-sky-500/40 text-sky-200 font-semibold">⚡ Queue RM SO 3d Scan</button>
          <button id="pf-qscan-rm-std" class="px-2.5 py-1 rounded bg-sky-500/20 border border-sky-500/40 text-sky-200 font-semibold">⚡ Queue RM 100% 3d Scan</button>
          <button id="pf-qscan-stb" class="px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 font-semibold">⚡ Queue Share to Buy Scan</button>
        </div>
        <p class="text-[11px] text-slate-400">Structured scans &amp; Area/Owner rule edits run automatically on next <code>CLOUD_QUEUE_SYNC</code> / <code>sync-cloud</code>.</p>
        <textarea id="pf-agent-cmd-input" rows="2" placeholder="Optional manual note/request for your Mac CLI (agent-commands list)…" class="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"></textarea>
        <div class="flex justify-end gap-2">
          <button id="pf-agent-cmd-close" class="px-3 py-1.5 rounded-lg bg-slate-800 text-xs">Close</button>
          <button id="pf-agent-cmd-send" class="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold">Queue Note</button>
        </div>
        <div class="space-y-1.5 max-h-56 overflow-y-auto pt-2 border-t border-slate-800">${listHtml}</div>
      </div>
    `;
    document.getElementById('pf-agent-cmd-x').onclick = () => modal.remove();
    document.getElementById('pf-agent-cmd-close').onclick = () => modal.remove();
    document.getElementById('pf-qscan-rm-so').onclick = async () => {
      await submitAgentCommand('Run 3-day Rightmove Shared Ownership delta scan', 'RUN_SCAN', { target: 'RIGHTMOVE_DELTA', channel: 'SHARED_OWNERSHIP', last_days: 3, max_cards: 150 });
      openAgentCommandModal();
    };
    document.getElementById('pf-qscan-rm-std').onclick = async () => {
      await submitAgentCommand('Run 3-day Rightmove Standard Flats delta scan', 'RUN_SCAN', { target: 'RIGHTMOVE_DELTA', channel: 'STANDARD_FLATS', last_days: 3, max_cards: 150 });
      openAgentCommandModal();
    };
    document.getElementById('pf-qscan-stb').onclick = async () => {
      await submitAgentCommand('Run Share to Buy London delta scan', 'RUN_SCAN', { target: 'SHARE_TO_BUY', max_cards: 150 });
      openAgentCommandModal();
    };
    document.getElementById('pf-agent-cmd-send').onclick = async () => {
      const txt = document.getElementById('pf-agent-cmd-input').value.trim();
      if (!txt) return;
      await submitAgentCommand(txt, 'GENERAL', {});
      openAgentCommandModal();
    };
  }

  async function initAuth() {
    const sb = getClient();
    const { data } = await sb.auth.getSession();
    if (data && data.session && data.session.user) {
      currentUser = data.session.user;
      const role = await loadUserRole(currentUser);
      if (role === 'unauthorized') {
        await clearAllCaches();
        await sb.auth.signOut();
        currentUser = null;
        const showErr = () => renderLoginModal('Your account is not whitelisted for this vault. Ask the admin to add your email.');
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', showErr);
        } else {
          showErr();
        }
        return authReadyPromise;
      }
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
          injectCloudControls();
          applyGuestDomRestrictions();
        });
      } else {
        injectCloudControls();
        applyGuestDomRestrictions();
      }
      if (authReadyResolve) {
        authReadyResolve(currentUser);
        authReadyResolve = null;
      }
      return currentUser;
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => renderLoginModal(''));
    } else {
      renderLoginModal('');
    }
    return authReadyPromise;
  }

  const authInitPromise = initAuth();

  async function ensureUser() {
    if (currentUser) return currentUser;
    return authInitPromise;
  }

  // --- Cloud Data Operations ---
  async function loadLiveMaps() {
    const user = await ensureUser();
    const sb = getClient();
    const [decsRes, enqsRes, notesRes, prefsRes] = await Promise.all([
      sb.from('pf_web_decisions').select('*').eq('owner_user_id', user.id),
      sb.from('pf_web_enquiries').select('*').eq('owner_user_id', user.id),
      sb.from('pf_web_notes').select('*').eq('owner_user_id', user.id).order('created_at', { ascending: false }),
      sb.from('pf_web_user_prefs').select('*').eq('owner_user_id', user.id).maybeSingle(),
    ]);
    return {
      decisions: decsRes.data || [],
      enquiries: enqsRes.data || [],
      notes: notesRes.data || [],
      prefs: prefsRes.data || null,
    };
  }

  function formatEnquiryRow(e) {
    if (!e) return null;
    const st = String(e.enquiry_stage || 'SHORTLISTED').toUpperCase();
    const meta = ENQUIRY_STAGE_META[st] || { num: '', label: st, short: st };
    return {
      canonical_unit_id: e.canonical_unit_id || null,
      enquiry_stage: st,
      stage_label: meta.label,
      stage_short: meta.short,
      contact_channel: e.contact_channel || null,
      agent_contact_name: e.agent_contact_name || null,
      agent_contact_phone: e.agent_contact_phone || null,
      has_competing_offer: Boolean(e.has_competing_offer),
      viewing_at: e.viewing_at || null,
      offer_amount_gbp: e.offer_amount_gbp != null ? Number(e.offer_amount_gbp) : null,
      next_followup_at: e.next_followup_at || null,
      updated_at: e.updated_at,
    };
  }

  function formatNoteRow(n) {
    return {
      id: n.id,
      canonical_unit_id: n.canonical_unit_id || null,
      note_kind: n.note_kind || 'MANUAL_NOTE',
      stage_at_note: n.stage_at_note || '',
      note_body: n.note_body || '',
      created_at: n.created_at,
    };
  }

  async function loadAdminOverlaysIfAdmin() {
    if (currentUserRole !== 'admin') return { overlay: null, configFull: null };
    const [overlay, configFull] = await Promise.all([
      fetchScopedBundleJson('admin', 'owner_overlay.json.gz'),
      fetchScopedBundleJson('admin', 'config_full.json.gz'),
    ]);
    return { overlay, configFull };
  }

  const CATALOG_WIRE_DEFAULTS = {
    min_income_req_gbp: null, max_income_cap_gbp: null, min_income_adj_pts: 0.0,
    max_income_adj_pts: 0.0, income_adj_pts: 0.0, max_cap_tier: null,
    agency_name: '', lsoa_affluence: null, vision_prob: null, vision_netting_prob: null,
    vision_cond_prob: null, vision_sunken_prob: null, vision_kitchen_prob: null,
    vision_roof_prob: null, vision_windowless_prob: null, vision_badges: [],
    vision_soft_penalty_pts: 0.0, has_sloped_roof: false, is_quirky_split: false,
    needs_modernisation: false, modernisation_reason: '', imputed_refurb_gbp: 0,
    vision_ext_photos: null, vision_label: null, to_work_min: null,
    to_work_label: '\u2014', to_work_rail_min: null, to_work_bike_min: null,
    to_work_bike_km: null, to_work_bus_legs: 0, to_centre_min: null,
    to_centre_hub: null, to_centre_label: '\u2014', delta_work_vs_now: null,
    delta_centre_vs_now: null, nearest_station: null, station_lines: [],
    walk_min: null, route_provenance: 'UNKNOWN_ROUTE', commute_flag: null,
    bathrooms: null, has_pool: false, so_income_tax_monthly_gbp: 0.0,
    so_required_gross_gbp: null, score_adjustments: [], rule_score_delta: 0.0,
    rule_notes: [], also_on: [], rent_est: false, so_rent_pct: null,
    status_kind: 'ACTIVE', status_label: 'Active', status_note: '',
    bypassed_filter: '', bypassed_filter_label: 'Clean (No Bypass)',
    is_low_rent_bypass: false, enquiry: null, notes: [], image_url: '', thumbs: [],
    price_drop_gbp: 0, price_drop_pct: 0.0, days_on_market: 0, motivated_seller: false,
    sc_per_sqm_gbp: null, building_sc_outlier: false, building_ews1_status: null,
    building_sibling_count: 1, building_owner_note_count: 0, ppd_median_price_gbp: null,
    ppd_sale_count: 0, ppd_match_level: null, ppd_fmv_deviation_pct: null,
    disguised_studio_flag: false, studio_reason: '', ocr_extracted_sqm: null,
  };

  function hydrateCatalogWirePayload(payload) {
    if (!payload || !Array.isArray(payload.items)) return payload;
    payload.items.forEach((it) => {
      if (!it || typeof it !== 'object') return;
      if (it.score !== undefined) {
        if (it.score_overall === undefined) it.score_overall = it.score;
        if (it.score_own_home === undefined) it.score_own_home = it.score;
      }
      for (const [k, defVal] of Object.entries(CATALOG_WIRE_DEFAULTS)) {
        if (it[k] === undefined) it[k] = Array.isArray(defVal) ? [] : defVal;
      }
    });
    return payload;
  }

  async function handleGetRentals() {
    await ensureUser();
    const [catRentals, live, adm] = await Promise.all([
      fetchScopedBundleJson('catalog', 'rentals.json.gz'),
      loadLiveMaps(),
      loadAdminOverlaysIfAdmin(),
    ]);
    const base = JSON.parse(JSON.stringify(catRentals || { ok: true, items: [] }));
    const rentalsOv = (adm.overlay && adm.overlay.rentals) || {};
    const decByPid = new Map(live.decisions.map((d) => [String(d.pid), d]));
    const notesByPid = new Map();
    for (const n of live.notes) {
      const pid = String(n.pid);
      if (!notesByPid.has(pid)) notesByPid.set(pid, []);
      notesByPid.get(pid).push(formatNoteRow(n));
    }
    let matching = 0;
    base.items = (base.items || []).map((it) => {
      const pid = String(it.pid);
      const copy = { ...it };
      if (currentUserRole === 'admin') {
        const ov = rentalsOv[pid];
        if (ov) {
          copy.status_kind = ov.status_kind || copy.status_kind;
          copy.decision_status = ov.decision_status || copy.decision_status;
          copy.decision_reason = ov.decision_reason || copy.decision_reason;
          copy.notes = ov.notes || copy.notes || [];
          copy.work_delta_vs_now = ov.work_delta_vs_now;
          copy.centre_delta_vs_now = ov.centre_delta_vs_now;
          if (Array.isArray(ov.income_warnings) && ov.income_warnings.length) {
            copy.warnings = [...(copy.warnings || []), ...ov.income_warnings];
          }
          copy.matches_default_criteria = ov.matches_default_criteria;
        }
        const d = decByPid.get(pid);
        if (d) {
          const st = String(d.decision_status || 'UNREVIEWED').toUpperCase();
          copy.decision_status = st;
          copy.decision_reason = d.reason || '';
          copy.status_kind = st === 'FAVOURITE' ? 'FAVOURITE' : st === 'REJECTED' ? 'REJECTED' : 'ACTIVE';
        }
        if (notesByPid.has(pid)) {
          const seen = new Set((copy.notes || []).map((x) => `${x.note_kind}|${x.note_body}`));
          const extra = notesByPid.get(pid).filter((x) => !seen.has(`${x.note_kind}|${x.note_body}`));
          copy.notes = [...extra, ...(copy.notes || [])];
        }
      }
      if (copy.matches_default_criteria) matching += 1;
      return copy;
    });
    if (base.summary) base.summary.matching = matching;
    return jsonResponse(base);
  }

  async function handleGetItems() {
    await ensureUser();
    const [catItems, live, adm] = await Promise.all([
      fetchScopedBundleJson('catalog', 'items.json.gz'),
      loadLiveMaps(),
      loadAdminOverlaysIfAdmin(),
    ]);

    const base = hydrateCatalogWirePayload(JSON.parse(JSON.stringify(catItems)));
    const byPidOverlay = (adm.overlay && adm.overlay.by_pid) || {};
    if (currentUserRole === 'admin' && adm.overlay) {
      if (adm.configFull && adm.configFull.config) base.config = adm.configFull.config;
      base.enquired_count = adm.overlay.enquired_count ?? 0;
      base.vault_breakdown = adm.overlay.vault_breakdown || [];
      base.hidden_by_walk_limit = adm.overlay.hidden_by_walk_limit ?? 0;
      base.hidden_by_owner_rules = adm.overlay.hidden_by_owner_rules ?? 0;
    }

    const decByPid = new Map(live.decisions.map((d) => [String(d.pid), d]));
    const enqByPid = new Map(live.enquiries.map((e) => [String(e.pid), formatEnquiryRow(e)]));
    const notesByPid = new Map();
    for (const n of live.notes) {
      const pid = String(n.pid);
      if (!notesByPid.has(pid)) notesByPid.set(pid, []);
      notesByPid.get(pid).push(formatNoteRow(n));
    }

    // Align `localStorage` keys with `index.html` (`P1-5`), supporting empty saved_searches arrays!
    if (live.prefs) {
      try {
        if (Array.isArray(live.prefs.saved_searches)) {
          localStorage.setItem(SAVED_SEARCHES_KEY, JSON.stringify(live.prefs.saved_searches));
        }
        if (live.prefs.default_soft_filters && typeof live.prefs.default_soft_filters === 'object' && Object.keys(live.prefs.default_soft_filters).length) {
          localStorage.setItem(DEFAULT_SOFT_KEY, JSON.stringify(live.prefs.default_soft_filters));
        }
      } catch (_) {}
    }

    const mergedItems = (base.items || []).map((it) => {
      const pid = String(it.pid);
      const copy = { ...it };
      if (currentUserRole === 'admin' && byPidOverlay[pid]) {
        const ov = byPidOverlay[pid];
        [
          'status_kind',
          'status_label',
          'status_note',
          'enquiry',
          'notes',
          'rule_notes',
          'rule_score_delta',
          'bypassed_filter',
          'bypassed_filter_label',
          'is_low_rent_bypass',
          'max_cap_tier',
          'max_income_adj_pts',
          'min_income_adj_pts',
          'income_adj_pts',
          'delta_work_vs_now',
          'delta_centre_vs_now',
          'imputed_refurb_gbp',
        ].forEach((k) => {
          if (ov[k] !== undefined) copy[k] = ov[k];
        });
      }

      const d = decByPid.get(pid);
      if (d) {
        if (d.decision_status === 'FAVOURITE') {
          copy.status_kind = 'FAVOURITE';
          copy.status_label = '★ Favourite';
        } else if (d.decision_status === 'INTERESTED') {
          copy.status_kind = 'INTERESTED';
          copy.status_label = '✓ Interested';
        } else if (d.decision_status === 'KEEP_FOR_RESEARCH') {
          copy.status_kind = 'RESEARCH';
          copy.status_label = '? Research';
        } else if (d.decision_status === 'REJECTED') {
          copy.status_kind = 'MANUALLY_REMOVED';
          copy.status_label = '✕ Manually Removed';
        } else {
          copy.status_kind = 'ACTIVE';
          copy.status_label = 'Active';
        }
        copy.status_note = d.reason ? String(d.reason).slice(0, 90) : '';
      }
      const eq = enqByPid.get(pid);
      if (eq) {
        copy.enquiry = eq;
        if (copy.status_kind !== 'MANUALLY_REMOVED') {
          copy.status_label = eq.stage_short;
        }
      }
      const nlist = notesByPid.get(pid);
      if (nlist && nlist.length) {
        copy.notes = nlist;
        copy.status_note = nlist[0].note_body.slice(0, 90);
      }
      return copy;
    });

    applyGuestDomRestrictions();
    return jsonResponse({ ...base, items: mergedItems });
  }

  async function handleGetMap() {
    await ensureUser();
    const [catMap, admOverlay] = await Promise.all([
      fetchScopedBundleJson('catalog', 'map.json.gz'),
      currentUserRole === 'admin' ? fetchScopedBundleJson('admin', 'owner_overlay.json.gz') : Promise.resolve(null),
    ]);
    const out = JSON.parse(JSON.stringify(catMap));
    if (currentUserRole === 'admin' && admOverlay) {
      if (admOverlay.baseline_anchor && out.anchors) {
        out.anchors.baseline = admOverlay.baseline_anchor;
      }
      out.lifestyle_overrides = admOverlay.lifestyle_overrides || [];
      const pad = admOverlay.preferred_area_deltas || {};
      (out.preferred_areas || []).forEach((pa) => {
        const d = pad[pa.id];
        if (d) {
          pa.delta_work_vs_now = d.delta_work_vs_now;
          pa.delta_centre_vs_now = d.delta_centre_vs_now;
          pa.lifestyle_override = Boolean(d.lifestyle_override);
        }
      });
    }
    return jsonResponse(out);
  }

  async function handleGetAreas() {
    await ensureUser();
    const [catAreas, admOverlay] = await Promise.all([
      fetchScopedBundleJson('catalog', 'areas.json.gz'),
      currentUserRole === 'admin' ? fetchScopedBundleJson('admin', 'owner_overlay.json.gz') : Promise.resolve(null),
    ]);
    const out = JSON.parse(JSON.stringify(catAreas));
    if (currentUserRole === 'admin' && admOverlay) {
      out.rules = admOverlay.areas_rules || [];
      const dOv = admOverlay.areas_districts || {};
      Object.keys(dOv).forEach((oc) => {
        if (out.districts && out.districts[oc]) {
          Object.assign(out.districts[oc], dOv[oc]);
        }
      });
    }
    return jsonResponse(out);
  }

  async function handleGetConfig() {
    await ensureUser();
    if (currentUserRole === 'admin') {
      return jsonResponse(await fetchScopedBundleJson('admin', 'config_full.json.gz'));
    }
    return jsonResponse(await fetchScopedBundleJson('catalog', 'config.json.gz'));
  }

  async function handleGetProperty(pid) {
    const user = await ensureUser();
    const cleanPid = decodeURIComponent(String(pid || '').trim());
    const sid = computeDetailShardId(cleanPid, 64);
    const sb = getClient();

    const [shardObj, admOverlay, decRes, enqRes, notesRes, photosRes] = await Promise.all([
      fetchScopedBundleJson('catalog', `details/shard_${sid}.json.gz`),
      currentUserRole === 'admin' ? fetchScopedBundleJson('admin', 'owner_overlay.json.gz') : Promise.resolve(null),
      sb.from('pf_web_decisions').select('*').eq('owner_user_id', user.id).eq('pid', cleanPid).maybeSingle(),
      sb.from('pf_web_enquiries').select('*').eq('owner_user_id', user.id).eq('pid', cleanPid).maybeSingle(),
      sb.from('pf_web_notes').select('*').eq('owner_user_id', user.id).eq('pid', cleanPid).order('created_at', { ascending: false }),
      sb.from('pf_web_viewing_photos').select('*').eq('owner_user_id', user.id).eq('pid', cleanPid).order('created_at', { ascending: false }),
    ]);

    const prop = shardObj[cleanPid];
    if (!prop) return jsonResponse({ ok: false, error: `Property ${cleanPid} not found in cloud bundle.` }, 404);
    const out = JSON.parse(JSON.stringify(prop));

    if (currentUserRole === 'admin' && admOverlay && admOverlay.by_pid && admOverlay.by_pid[cleanPid]?.detail) {
      const dOv = admOverlay.by_pid[cleanPid].detail;
      out.decision = dOv.decision || out.decision;
      out.enquiry = dOv.enquiry || null;
      out.notes = dOv.notes || [];
      if (out.mobility) {
        out.mobility.baseline_label = dOv.baseline_label;
        out.mobility.delta_work_vs_now = dOv.delta_work_vs_now;
        out.mobility.delta_centre_vs_now = dOv.delta_centre_vs_now;
      }
      if (out.critical_terms) {
        out.critical_terms.critical_clauses = dOv.critical_clauses || out.critical_terms.critical_clauses;
        out.critical_terms.risk_flags = dOv.risk_flags || out.critical_terms.risk_flags;
      }
      if (dOv.mortgage_and_cashflow) {
        out.mortgage_and_cashflow = dOv.mortgage_and_cashflow;
      }
    }

    if (decRes.data) {
      out.decision = {
        status: decRes.data.decision_status,
        reason: decRes.data.reason || '',
      };
    }
    if (enqRes.data) {
      out.enquiry = formatEnquiryRow(enqRes.data);
    }
    if (notesRes.data && notesRes.data.length) {
      out.notes = notesRes.data.map(formatNoteRow);
    }

    const viewingPhotos = photosRes.data || [];
    out.viewing_photos = [];
    if (viewingPhotos.length) {
      const paths = viewingPhotos.map((vp) => vp.storage_path);
      const { data: signed } = await sb.storage.from(PHOTOS_BUCKET).createSignedUrls(paths, 3600);
      const urlByPath = new Map((signed || []).map((s) => [s.path, s.signedUrl]));
      const vpEnriched = viewingPhotos
        .map((vp) => ({
          id: vp.id,
          url: urlByPath.get(vp.storage_path) || '',
          caption: vp.caption ? `📸 Viewing: ${vp.caption}` : '📸 Viewing Photo',
          created_at: vp.created_at,
        }))
        .filter((x) => x.url);
      out.viewing_photos = vpEnriched;
      out.media = out.media || { photos: [], floorplans: [] };
      out.media.photos = [...vpEnriched.map((v) => ({ url: v.url, caption: v.caption })), ...(out.media.photos || [])];
      out.media.photo_count = out.media.photos.length;
    }

    return jsonResponse({ ok: true, property: out });
  }

  async function handlePostDecision(body) {
    const user = await ensureUser();
    const sb = getClient();
    const pid = String(body.pid || '').trim();
    const action = String(body.action || body.decision_status || '').toUpperCase();
    const reason = String(body.reason || '').trim();
    if (!pid || !['FAVOURITE', 'INTERESTED', 'KEEP_FOR_RESEARCH', 'REJECTED', 'UNREVIEWED'].includes(action)) {
      return jsonResponse({ ok: false, error: 'Invalid pid or action' }, 400);
    }
    const nowIso = new Date().toISOString();
    const { error } = await sb.from('pf_web_decisions').upsert(
      {
        owner_user_id: user.id,
        pid,
        decision_status: action,
        reason,
        source_origin: 'WEB',
        updated_at: nowIso,
      },
      { onConflict: 'owner_user_id,pid' }
    );
    if (error) return jsonResponse({ ok: false, error: error.message }, 400);

    if (reason) {
      await sb.from('pf_web_notes').insert({
        owner_user_id: user.id,
        pid,
        note_kind: 'OWNER_DECISION_NOTE',
        stage_at_note: action,
        note_body: reason,
        source_origin: 'WEB',
      });
    }
    return jsonResponse({ ok: true, pid, decision_status: action, reason });
  }

  async function handlePostEnquiry(body) {
    const user = await ensureUser();
    const sb = getClient();
    const pid = String(body.pid || '').trim();
    const stage = String(body.enquiry_stage || 'SHORTLISTED').trim().toUpperCase();
    if (!pid || !stage) return jsonResponse({ ok: false, error: 'pid and enquiry_stage required' }, 400);

    const nowIso = new Date().toISOString();
    const row = {
      owner_user_id: user.id,
      pid,
      enquiry_stage: stage,
      has_competing_offer: Boolean(body.has_competing_offer),
      contact_channel: body.contact_channel || null,
      agent_contact_name: body.agent_contact_name || null,
      agent_contact_phone: body.agent_contact_phone || null,
      viewing_at: body.viewing_at || null,
      offer_amount_gbp: body.offer_amount_gbp !== undefined && body.offer_amount_gbp !== null && body.offer_amount_gbp !== '' ? Number(body.offer_amount_gbp) : null,
      next_followup_at: body.next_followup_at || null,
      source_origin: 'WEB',
      updated_at: nowIso,
    };
    const { error } = await sb.from('pf_web_enquiries').upsert(row, { onConflict: 'owner_user_id,pid' });
    if (error) return jsonResponse({ ok: false, error: error.message }, 400);

    const noteBody = String(body.note_body || '').trim();
    if (noteBody) {
      await sb.from('pf_web_notes').insert({
        owner_user_id: user.id,
        pid,
        note_kind: String(body.note_kind || 'MANUAL_NOTE'),
        stage_at_note: stage,
        note_body: noteBody,
        source_origin: 'WEB',
      });
    }

    const { data: notesRows } = await sb
      .from('pf_web_notes')
      .select('*')
      .eq('owner_user_id', user.id)
      .eq('pid', pid)
      .order('created_at', { ascending: false });

    return jsonResponse({
      ok: true,
      pid,
      enquiry: formatEnquiryRow(row),
      notes: (notesRows || []).map(formatNoteRow),
    });
  }

  async function handlePostNote(body) {
    const user = await ensureUser();
    const sb = getClient();
    const pid = String(body.pid || '').trim();
    const noteBody = String(body.note_body || '').trim();
    if (!pid || !noteBody) return jsonResponse({ ok: false, error: 'pid and note_body required' }, 400);

    const { data: inserted, error } = await sb
      .from('pf_web_notes')
      .insert({
        owner_user_id: user.id,
        pid,
        note_kind: String(body.note_kind || 'MANUAL_NOTE'),
        note_body: noteBody,
        source_origin: 'WEB',
      })
      .select()
      .single();
    if (error) return jsonResponse({ ok: false, error: error.message }, 400);

    const { data: notesRows } = await sb
      .from('pf_web_notes')
      .select('*')
      .eq('owner_user_id', user.id)
      .eq('pid', pid)
      .order('created_at', { ascending: false });

    return jsonResponse({
      ok: true,
      pid,
      note: formatNoteRow(inserted),
      notes: (notesRows || []).map(formatNoteRow),
    });
  }

  async function submitAgentCommand(commandText, commandKind = 'GENERAL', payload = {}) {
    const user = await ensureUser();
    if (currentUserRole !== 'admin') {
      const msg = 'Admin role required to modify global rules or queue Mac commands.';
      showToast(msg, 'error');
      throw new Error(msg);
    }
    const sb = getClient();
    const { error } = await sb.from('pf_web_agent_commands').insert({
      owner_user_id: user.id,
      command_text: String(commandText || '').slice(0, 3900),
      command_kind: commandKind,
      payload: payload || {},
      status: 'PENDING',
    });
    if (error) {
      showToast('Could not queue command: ' + error.message, 'error');
      throw error;
    }
    showToast('✓ Queued for Mac Agent (runs on next sync-cloud)');
  }

  async function saveUserPrefs(savedSearches, defaultSoftFilters) {
    const user = await ensureUser();
    const sb = getClient();
    const patch = { owner_user_id: user.id, updated_at: new Date().toISOString() };
    if (savedSearches !== undefined) patch.saved_searches = savedSearches;
    if (defaultSoftFilters !== undefined) patch.default_soft_filters = defaultSoftFilters;
    await sb.from('pf_web_user_prefs').upsert(patch, { onConflict: 'owner_user_id' });
  }

  function resizeImageToJpegBlob(file, maxDim = 1600, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Image compression failed'))),
          'image/jpeg',
          quality
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error('Invalid image file'));
      };
      img.src = objUrl;
    });
  }

  async function uploadViewingPhoto(pid, file, caption = '') {
    const user = await ensureUser();
    const sb = getClient();
    const cleanPid = String(pid || '').trim();
    const safePidSeg = cleanPid.replace(/[^A-Za-z0-9_-]/g, '_') || 'unknown';
    const jpegBlob = await resizeImageToJpegBlob(file, 1600, 0.82);
    if (jpegBlob.size > 5 * 1024 * 1024) {
      throw new Error('Compressed photo exceeds 5 MB limit.');
    }
    const rand = Math.random().toString(36).slice(2, 8);
    const storagePath = `${user.id}/${safePidSeg}/${Date.now()}_${rand}.jpg`;

    const { error: upErr } = await sb.storage
      .from(PHOTOS_BUCKET)
      .upload(storagePath, jpegBlob, { contentType: 'image/jpeg', upsert: false });
    if (upErr) throw new Error(upErr.message);

    const { data: ins, error: dbErr } = await sb
      .from('pf_web_viewing_photos')
      .insert({
        owner_user_id: user.id,
        pid: cleanPid.slice(0, 128),
        storage_path: storagePath,
        caption: String(caption || '').trim().slice(0, 1000),
      })
      .select()
      .single();
    if (dbErr) throw new Error(dbErr.message);

    const { data: signed } = await sb.storage.from(PHOTOS_BUCKET).createSignedUrl(storagePath, 3600);
    return {
      id: ins.id,
      url: signed?.signedUrl || '',
      caption: ins.caption ? `📸 Viewing: ${ins.caption}` : '📸 Viewing Photo',
      created_at: ins.created_at,
    };
  }

  // --- Fetch Interceptor for `/api/*` ---
  window.fetch = async function (input, init = {}) {
    const rawUrl = typeof input === 'string' ? input : input?.url || '';
    let path = '';
    try {
      const u = new URL(rawUrl, window.location.origin);
      path = u.pathname;
    } catch (_) {
      path = rawUrl;
    }

    if (!path.startsWith('/api/')) {
      return origFetch(input, init);
    }

    const method = String((init && init.method) || 'GET').toUpperCase();
    try {
      if (path.startsWith('/api/health')) {
        return jsonResponse({ status: 'ok', version: 'cloud', mode: 'SUPABASE_CLOUD_LIVE' });
      }
      if (path.startsWith('/api/vision/status')) {
        return jsonResponse({ ok: true, total_labeled: 0, flagged_count: 0, cloud_readonly: true });
      }
      if (path.startsWith('/api/items')) {
        return await handleGetItems();
      }
      if (path.startsWith('/api/rentals')) {
        return await handleGetRentals();
      }
      if (path.startsWith('/api/market-pulse') && method === 'GET') {
        await ensureUser();
        const [catMp, adm] = await Promise.all([
          fetchScopedBundleJson('catalog', 'market_pulse.json.gz'),
          loadAdminOverlaysIfAdmin(),
        ]);
        const out = JSON.parse(JSON.stringify(catMp || { ok: false, outcodes: {}, boroughs: {} }));
        const mpOv = (adm.overlay && adm.overlay.market_pulse) || null;
        if (currentUserRole === 'admin' && mpOv) {
          if (mpOv.personal_profile) out.personal_profile = mpOv.personal_profile;
          if (mpOv.selection) out.selection = mpOv.selection;
          if (mpOv.owner_meta && out.outcodes) {
            for (const [oc, m] of Object.entries(mpOv.owner_meta)) {
              if (out.outcodes[oc]) {
                out.outcodes[oc].owner_counts = m.owner_counts || out.outcodes[oc].owner_counts;
                out.outcodes[oc].reason_tags = m.reason_tags || out.outcodes[oc].reason_tags;
              }
            }
          }
        }
        return jsonResponse(out);
      }
      if (path.startsWith('/api/property/')) {
        const pid = path.split('/api/property/')[1].replace(/^\/+|\/+$/g, '');
        return await handleGetProperty(pid);
      }
      if (path.startsWith('/api/map') && method === 'GET') {
        return await handleGetMap();
      }
      if (path.startsWith('/api/areas')) {
        return await handleGetAreas();
      }
      if (path.startsWith('/api/geo/districts')) {
        await ensureUser();
        return jsonResponse(await fetchScopedBundleJson('catalog', 'districts.geojson.gz'));
      }
      if (path.startsWith('/api/geo/boroughs')) {
        await ensureUser();
        return jsonResponse(await fetchScopedBundleJson('catalog', 'boroughs.geojson.gz'));
      }
      if (path.startsWith('/api/config') && method === 'GET') {
        return await handleGetConfig();
      }
      if (path.startsWith('/api/alerts') && method === 'GET') {
        const user = await ensureUser();
        if (currentUserRole !== 'admin') {
          return jsonResponse({ ok: true, unread_count: 0, alerts: [] });
        }
        const { data, error } = await getClient()
          .from('pf_web_alerts')
          .select('*')
          .eq('owner_user_id', user.id)
          .order('is_read', { ascending: true })
          .order('created_at', { ascending: false })
          .limit(100);
        if (error) {
          return jsonResponse({ ok: true, unread_count: 0, alerts: [], warning: error.message });
        }
        const rows = Array.isArray(data) ? data : [];
        const unread = rows.filter((r) => !r.is_read).length;
        return jsonResponse({ ok: true, unread_count: unread, alerts: rows });
      }
      if (path.startsWith('/api/jobs/status') && method === 'GET') {
        await ensureUser();
        if (currentUserRole !== 'admin') {
          return jsonResponse({ ok: true, jobs: [], recent_runs: [] });
        }
        const adm = await loadAdminOverlaysIfAdmin();
        const js = (adm.overlay && adm.overlay.job_status) || { jobs: [], recent_runs: [] };
        return jsonResponse({ ok: true, ...js });
      }
      if (path.startsWith('/api/enquiries') && method === 'GET') {
        const live = await loadLiveMaps();
        const enquiries = {};
        const notes = {};
        for (const e of live.enquiries) enquiries[String(e.pid)] = formatEnquiryRow(e);
        for (const n of live.notes) {
          const p = String(n.pid);
          if (!notes[p]) notes[p] = [];
          notes[p].push(formatNoteRow(n));
        }
        return jsonResponse({ ok: true, enquiries, notes });
      }

      const body = init && init.body ? JSON.parse(String(init.body)) : {};
      if (path.startsWith('/api/alerts/read') && method === 'POST') {
        const user = await ensureUser();
        if (currentUserRole !== 'admin') {
          return jsonResponse({ ok: false, error: 'Admin role required' }, 403);
        }
        const now = new Date().toISOString();
        const sb = getClient();
        if (body.mark_all) {
          await sb
            .from('pf_web_alerts')
            .update({ is_read: true, read_at: now, updated_at: now })
            .eq('owner_user_id', user.id)
            .eq('is_read', false);
        } else if (body.id) {
          await sb
            .from('pf_web_alerts')
            .update({ is_read: true, read_at: now, updated_at: now })
            .eq('owner_user_id', user.id)
            .eq('id', String(body.id));
        }
        const { count } = await sb
          .from('pf_web_alerts')
          .select('id', { count: 'exact', head: true })
          .eq('owner_user_id', user.id)
          .eq('is_read', false);
        return jsonResponse({ ok: true, unread_count: Number(count || 0) });
      }
      if (path.startsWith('/api/decision') && method === 'POST') {
        return await handlePostDecision(body);
      }
      if (path.startsWith('/api/enquiry') && method === 'POST') {
        return await handlePostEnquiry(body);
      }
      if (path.startsWith('/api/note') && method === 'POST') {
        return await handlePostNote(body);
      }
      if (path.startsWith('/api/owner-rules') && method === 'POST') {
        if (currentUserRole !== 'admin') {
          showToast('Admin role required to modify global rules or queue Mac commands.', 'error');
          return jsonResponse({ ok: false, error: 'Admin role required' }, 403);
        }
        const label = body.outcode
          ? `Area rule: ${body.action} ${body.outcode}`
          : 'Update owner_rules configuration';
        await submitAgentCommand(label, 'AREA_RULE', body);
        return jsonResponse({ ok: true, queued_for_mac: true, result: { active_shortlist: 'queued' } });
      }
      if (path.startsWith('/api/config') && method === 'POST') {
        if (currentUserRole !== 'admin') {
          showToast('Admin role required to modify global rules or queue Mac commands.', 'error');
          return jsonResponse({ ok: false, error: 'Admin role required' }, 403);
        }
        await submitAgentCommand('Update engine_config.json & recompute vault', 'CONFIG_CHANGE', body);
        return jsonResponse({ ok: true, queued_for_mac: true });
      }
      if (path.startsWith('/api/mobility/fetch-exact') && method === 'POST') {
        if (currentUserRole !== 'admin') {
          return jsonResponse({ ok: false, error: 'Exact TfL routing requires admin role.' }, 403);
        }
        const pid = String(body.pid || '').trim();
        await submitAgentCommand(`Seed exact TfL route for #${pid}`, 'ROUTE_SEED_PID', { pid });
        return jsonResponse({ ok: true, queued_for_mac: true });
      }

      return jsonResponse({ ok: false, error: `Endpoint ${path} is local Mac only.` }, 501);
    } catch (err) {
      return jsonResponse({ ok: false, error: err?.message || 'Cloud bridge error' }, 500);
    }
  };

  window.PFCloud = {
    isCloudMode: true,
    role: () => currentUserRole,
    isAdmin: () => currentUserRole === 'admin',
    uploadViewingPhoto,
    submitAgentCommand,
    saveUserPrefs,
    refreshCloudCache: clearAllCaches,
    signOut: async () => {
      await clearAllCaches();
      await getClient().auth.signOut();
      window.location.reload();
    },
  };
})();
