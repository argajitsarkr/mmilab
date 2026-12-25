// ── MMI Lab Dashboard Application ──
(function() {
  const API = '/api';
  const token = localStorage.getItem('mmilab_token');
  const user = JSON.parse(localStorage.getItem('mmilab_user') || 'null');

  if (!token || !user) { window.location.href = 'login.html'; return; }

  // PI-only actions. The API enforces this too - this only hides controls that would 403.
  const isPI = user.role === 'pi';

  // Temporary password for PI-initiated resets. The alphabet leaves out characters that are
  // easily misread aloud or on paper (0/O, 1/l/I), since these get read out to people.
  function makeTempPassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const bytes = new Uint32Array(10);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => chars[b % chars.length]).join('');
  }

  // Set role class on body
  document.body.classList.add(`role-${user.role}`);
  document.getElementById('userName').textContent = user.name;
  document.getElementById('userRole').textContent = user.role === 'pi' ? 'Principal Investigator' : 'PhD Scholar';

  // ── Force password change on first login ──
  if (localStorage.getItem('mmilab_force_pw') === '1') {
    document.addEventListener('DOMContentLoaded', showForcePasswordModal);
    if (document.readyState !== 'loading') showForcePasswordModal();
  }
  function showForcePasswordModal() {
    let overlay = document.querySelector('.force-pw-overlay');
    if (overlay) return; // already showing
    overlay = document.createElement('div');
    overlay.className = 'force-pw-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:9999;display:flex;align-items:center;justify-content:center;';
    overlay.innerHTML = `
      <div style="background:var(--color-dark-surface,#1a1a1a);border:1px solid var(--brand-orange,#e65100);padding:40px;max-width:420px;width:90%;">
        <h2 style="margin:0 0 8px;color:var(--brand-orange,#e65100);font-size:1.1rem;">Change Your Password</h2>
        <p style="color:#aaa;font-size:0.85rem;margin:0 0 24px;">You must set a new personal password before continuing. The default password is no longer valid after first login.</p>
        <input type="password" id="forcePwNew" placeholder="New password (min 8 chars)" style="width:100%;padding:12px;margin-bottom:12px;background:#111;color:#fff;border:1px solid #333;font-size:0.9rem;">
        <input type="password" id="forcePwConfirm" placeholder="Confirm new password" style="width:100%;padding:12px;margin-bottom:16px;background:#111;color:#fff;border:1px solid #333;font-size:0.9rem;">
        <div id="forcePwError" style="color:#f87171;font-size:0.8rem;margin-bottom:12px;display:none;"></div>
        <button id="forcePwBtn" style="width:100%;padding:12px;background:var(--brand-orange,#e65100);color:#fff;border:none;cursor:pointer;font-weight:600;font-size:0.9rem;">Set New Password</button>
      </div>`;
    document.body.appendChild(overlay);

    document.getElementById('forcePwBtn').addEventListener('click', async () => {
      const pw = document.getElementById('forcePwNew').value;
      const pw2 = document.getElementById('forcePwConfirm').value;
      const errEl = document.getElementById('forcePwError');
      errEl.style.display = 'none';
      if (pw.length < 8) { errEl.textContent = 'Password must be at least 8 characters.'; errEl.style.display = 'block'; return; }
      if (pw !== pw2) { errEl.textContent = 'Passwords do not match.'; errEl.style.display = 'block'; return; }
      try {
        const res = await fetch('/api/auth/force-change-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
          body: JSON.stringify({ newPassword: pw })
        });
        const data = await res.json();
        if (!res.ok || data.error) throw new Error(data.error || 'Failed');
        localStorage.removeItem('mmilab_force_pw');
        overlay.remove();
        alert('Password changed successfully! Welcome to the dashboard.');
      } catch (e) {
        errEl.textContent = e.message || 'Error changing password. Try again.';
        errEl.style.display = 'block';
      }
    });
  }

  // ── API Helper ──
  async function api(endpoint, options = {}) {
    const res = await fetch(`${API}${endpoint}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, ...(options.headers || {}) }
    });
    if (res.status === 401) { localStorage.clear(); window.location.href = 'login.html'; return; }
    return res.json();
  }

  // ── Navigation ──
  const navItems = document.querySelectorAll('.dash-nav-item');
  const pages = document.querySelectorAll('.dash-page');

  function navigateTo(page) {
    navItems.forEach(n => n.classList.toggle('active', n.dataset.page === page));
    pages.forEach(p => p.classList.toggle('active', p.id === `page-${page}`));
    loadPage(page);
    // Close mobile sidebar
    document.getElementById('sidebar').classList.remove('open');
  }

  navItems.forEach(item => item.addEventListener('click', () => navigateTo(item.dataset.page)));

  // Handle hash navigation (for QR code links)
  function handleHash() {
    const hash = window.location.hash.replace('#', '');
    if (hash.startsWith('stock/')) {
      navigateTo('stock');
    } else if (hash.startsWith('consumables')) {
      navigateTo('consumables');
    } else if (hash) {
      navigateTo(hash);
    }
  }
  window.addEventListener('hashchange', handleHash);

  // ── Logout ──
  function logout() { localStorage.clear(); window.location.href = 'login.html'; }
  document.getElementById('logoutBtn').addEventListener('click', logout);
  document.getElementById('logoutBtnMobile')?.addEventListener('click', logout);

  // ── Mobile Menu ──
  document.getElementById('menuToggle')?.addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
  });

  // ── Page Loaders ──
  async function loadPage(page) {
    switch(page) {
      case 'overview': return loadOverview();
      case 'stock': return loadStock();
      case 'consumables': return loadConsumables();
      case 'docs': return loadDocs();

      case 'scholars': return user.role === 'pi' ? loadScholars() : null;
      case 'profile': return loadProfile();
    }
  }

  // ══════════════════════════════════════
  // ── OVERVIEW PAGE
  // ══════════════════════════════════════
  async function loadOverview() {
    const el = document.getElementById('page-overview');

    const html = `
      <div class="dash-header" style="margin-bottom: 24px;">
        <h1>Welcome, ${user.role === 'pi' ? 'Dr. Bhattacharjee' : user.name.split(' ').pop()}</h1>
        <p>Lab stock at a glance, and how to keep it accurate</p>
      </div>

      <!-- Stats render here first; the SOP guides follow underneath -->
      <div id="ovStats"></div>

      <div class="ov-card">
        <h3 style="font-family: var(--font-display); font-size: 1.5rem; margin-bottom: 24px; color: var(--brand-orange); border-bottom: 2px solid var(--color-warm-border); padding-bottom: 12px;">How to use the Stock Registry</h3>

        <p style="color: var(--color-text-secondary); margin-bottom: 16px; line-height: 1.6;">
          The Stock Registry is the central database for all bacterial strains and vials stored in the MMI Lab <strong>-80°C freezer</strong>.
          To maintain an accurate inventory and prevent loss of critical strains, please follow these guidelines carefully.
        </p>

        <div style="background: rgba(209, 90, 43, 0.06); border: 1px solid var(--color-warm-border); padding: 16px; border-radius: 4px; margin-bottom: 24px;">
          <h4 style="margin-bottom: 8px; font-size: 0.9rem;">Our -80°C Freezer Layout</h4>
          <p style="color: var(--color-text-secondary); font-size: 0.85rem; line-height: 1.6; margin-bottom: 8px;">
            We have <strong>one -80°C freezer</strong> with two storage areas:
          </p>
          <ul style="color: var(--color-text-secondary); font-size: 0.85rem; margin-left: 20px; line-height: 1.6;">
            <li><strong>Top Shelf</strong> - Samples are stored here (cryovials in labeled boxes).</li>
            <li><strong>Below Top Shelf</strong> - Additional storage area for samples.</li>
          </ul>
          <p style="color: var(--color-text-secondary); font-size: 0.85rem; line-height: 1.6; margin-top: 8px;">
            When adding stock, always select the correct <strong>Shelf</strong>, then specify the <strong>Box</strong> (e.g., Box W1, Box M1) and <strong>Grid Position</strong> (e.g., A1, B3).
          </p>
        </div>

        <div style="display: grid; gap: 24px; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));">

          <div class="ov-subcard">
            <h4 style="margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--brand-orange)" stroke-width="2" style="width:18px;height:18px;"><path d="M12 5v14M5 12h14"/></svg>
              Step 1: Adding a New Stock
            </h4>
            <ol style="color: var(--color-text-secondary); font-size: 0.9rem; margin-left: 20px; line-height: 1.6;">
              <li>Go to <strong>"Stock Registry"</strong> in the sidebar and click <strong>"+ Add Stock"</strong>.</li>
              <li>Enter the <strong>Vial ID</strong> using the format: <code style="background: rgba(0,0,0,0.06); padding: 1px 4px;">XX-NN-T</code> (e.g., <code style="background: rgba(0,0,0,0.06); padding: 1px 4px;">VC-03-W</code> for Vibrio cholerae, vial 3, Working).</li>
              <li>Choose <strong>Master</strong> (never to be routinely cultured) or <strong>Working</strong> stock.</li>
              <li>Select the <strong>Shelf</strong> (Top Shelf or Below Top Shelf), then enter the <strong>Box</strong> and <strong>Grid position</strong>.</li>
              <li>Click <strong>"Add Stock"</strong> to save.</li>
            </ol>
          </div>

          <div class="ov-subcard">
            <h4 style="margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--brand-orange)" stroke-width="2" style="width:18px;height:18px;"><path d="M9 11l3 3L22 4M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>
              Step 2: Check-Out / Check-In
            </h4>
            <ol style="color: var(--color-text-secondary); font-size: 0.9rem; margin-left: 20px; line-height: 1.6;">
              <li>When <strong>removing</strong> a vial from the freezer, click <strong>"Check Out"</strong> on that row. The status changes to <span class="badge badge-in-use">In Use</span>.</li>
              <li>When <strong>returning</strong> the vial to its exact location, click <strong>"Check In"</strong>. The status returns to <span class="badge badge-available">Available</span>.</li>
              <li>Every check-out/in is logged with your name and timestamp for accountability.</li>
            </ol>
          </div>

          <div class="ov-subcard">
            <h4 style="margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--brand-orange)" stroke-width="2" style="width:18px;height:18px;"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2M10 11v6M14 11v6"/></svg>
              Depleting & Deleting
            </h4>
            <ul style="color: var(--color-text-secondary); font-size: 0.9rem; margin-left: 20px; line-height: 1.6;">
              <li>If a vial is emptied, contaminated, or destroyed - <strong>do not delete</strong> the record. Click <strong>"Mark Depleted"</strong> instead to keep the history.</li>
              <li><strong style="color: #dc2626;">Never deplete a Master Stock</strong> without permission from the PI.</li>
              <li>Only the <strong>person who added the entry</strong> (or the PI) can delete it.</li>
            </ul>
          </div>

          <div class="ov-subcard">
            <h4 style="margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--brand-orange)" stroke-width="2" style="width:18px;height:18px;"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><path d="M7 7h.01M17 7h.01M7 17h.01M17 17h.01"/></svg>
              QR Codes & History
            </h4>
            <ul style="color: var(--color-text-secondary); font-size: 0.9rem; margin-left: 20px; line-height: 1.6;">
              <li>Click <strong>"QR"</strong> on any vial to generate a printable QR code label.</li>
              <li>Affix the printed QR label securely to the cryovial <strong>before</strong> freezing.</li>
              <li>Click <strong>"Log"</strong> to view the full activity history (who added, checked out, checked in, etc.).</li>
            </ul>
          </div>

        </div>
      </div>

      <div class="ov-card">
        <h3 style="font-family: var(--font-display); font-size: 1.5rem; margin-bottom: 24px; color: var(--brand-orange); border-bottom: 2px solid var(--color-warm-border); padding-bottom: 12px;">How to use the Consumables Tracker</h3>

        <p style="color: var(--color-text-secondary); margin-bottom: 16px; line-height: 1.6;">
          The Consumables Tracker manages lab supplies like Petri plates, syringe filters, well plates, etc.
          Every withdrawal is permanently logged with your name and timestamp. <strong>You cannot edit or delete entries</strong> - if you make a mistake, submit a correction instead.
        </p>

        <div style="background: rgba(209, 90, 43, 0.06); border: 1px solid var(--color-warm-border); padding: 16px; border-radius: 4px; margin-bottom: 24px;">
          <h4 style="margin-bottom: 8px; font-size: 0.9rem;">Box Statuses</h4>
          <ul style="color: var(--color-text-secondary); font-size: 0.85rem; margin-left: 20px; line-height: 1.6;">
            <li><span class="badge badge-available">Active</span> - Open for withdrawal. Use these boxes.</li>
            <li><span class="badge badge-in-use">Locked</span> - Reserved or not yet opened. Cannot withdraw from these.</li>
            <li><span class="badge badge-depleted">Empty</span> - Fully consumed. View-only for audit purposes.</li>
          </ul>
          <p style="color: var(--color-text-secondary); font-size: 0.85rem; line-height: 1.6; margin-top: 8px;">
            Multiple boxes of the same item can be <strong>Active</strong> at once (e.g. lab stock + personal purchase shared with the group).
          </p>
        </div>

        <div style="display: grid; gap: 24px; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));">

          <div class="ov-subcard">
            <h4 style="margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--brand-orange)" stroke-width="2" style="width:18px;height:18px;"><path d="M12 5v14M5 12h14"/></svg>
              Withdrawing Items
            </h4>
            <ol style="color: var(--color-text-secondary); font-size: 0.9rem; margin-left: 20px; line-height: 1.6;">
              <li>Go to <strong>"Consumables"</strong> in the sidebar.</li>
              <li>Find the <span class="badge badge-available">Active</span> box for the item you need.</li>
              <li>Click <strong>"Withdraw"</strong>, enter the quantity taken.</li>
              <li>Optionally add a note (e.g. "Plating V. cholerae isolates").</li>
              <li>The system <strong>automatically records your name and the exact IST time</strong>. You cannot backdate.</li>
            </ol>
          </div>

          <div class="ov-subcard">
            <h4 style="margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--brand-orange)" stroke-width="2" style="width:18px;height:18px;"><path d="M4 7h16M4 12h16M4 17h10"/></svg>
              Corrections (No Edit / No Delete)
            </h4>
            <ul style="color: var(--color-text-secondary); font-size: 0.9rem; margin-left: 20px; line-height: 1.6;">
              <li>Entries are <strong>permanent</strong>. You cannot edit or delete any log.</li>
              <li>If you made a mistake (e.g. entered 50 instead of 5, or broke plates), click <strong>"Correction"</strong> on that box.</li>
              <li>Enter a <strong>positive number</strong> to return items, or <strong>negative</strong> to record additional usage/breakage.</li>
              <li>A <strong>written reason is required</strong> - both the original entry and the correction stay in the audit trail.</li>
            </ul>
          </div>

          <div class="ov-subcard">
            <h4 style="margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--brand-orange)" stroke-width="2" style="width:18px;height:18px;"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
              Viewing Usage History
            </h4>
            <ul style="color: var(--color-text-secondary); font-size: 0.9rem; margin-left: 20px; line-height: 1.6;">
              <li>Click <strong>"Ledger"</strong> on any box to see its full history - who took what, when, and how much was left.</li>
              <li>Click <strong>"View Full Ledger"</strong> at the top to see all activity across all item types.</li>
              <li>Everyone can view all logs - <strong>transparency and accountability</strong> is the goal.</li>
            </ul>
          </div>

          <div class="ov-subcard">
            <h4 style="margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--brand-orange)" stroke-width="2" style="width:18px;height:18px;"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              Rules & Anti-Tampering
            </h4>
            <ul style="color: var(--color-text-secondary); font-size: 0.9rem; margin-left: 20px; line-height: 1.6;">
              <li><strong style="color: #dc2626;">Never forget to log</strong> - every item you take must be recorded immediately.</li>
              <li>Timestamps are set by the <strong>server</strong>, not your device - no backdating possible.</li>
              <li>Only the lab manager can add new boxes, activate/lock them, or mark them empty.</li>
              <li>If a box runs out during your withdrawal, it is automatically marked <span class="badge badge-depleted">Empty</span>.</li>
            </ul>
          </div>

        </div>
      </div>
    `;
    el.innerHTML = html;

    // Load consumables usage stats dynamically
    loadOverviewStats(el);
  }

  // Stats block at the top of the overview: KPI tiles, a usage chart, an item-type
  // breakdown and a per-scholar table. Everything degrades to a placeholder if the
  // API is unreachable - the SOP guides below must still render.
  const OV_COLORS = ['#D15A2B','#2BA850','#2563eb','#9333ea','#D19D2B','#0891b2','#be185d','#DC2626'];

  // The API buckets months with SQLite strftime over IST timestamps, so the key must be
  // built from local date parts. toISOString() is UTC and shifts the month backwards
  // for the first 5.5 hours of every month in IST.
  function monthKey(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  async function loadOverviewStats(el) {
    const host = el.querySelector('#ovStats');
    if (!host) return;

    let strains = [], summary = [], stats = { monthly: [], userTotals: [] };
    try {
      [strains, summary, stats] = await Promise.all([
        api('/strains'),
        api('/consumables/summary'),
        api('/consumables/stats?months=3')
      ]);
    } catch (e) {
      console.log('Overview stats failed to load:', e);
      return;
    }
    if (!Array.isArray(strains)) strains = [];
    if (!Array.isArray(summary)) summary = [];
    if (!stats || !Array.isArray(stats.monthly)) stats = { monthly: [], userTotals: [] };

    host.innerHTML = renderOvTop(strains, summary, stats) + renderOvSplit(summary, stats);
  }

  // -- Hero usage card + KPI tiles --------------------------------------------
  function renderOvTop(strains, summary, stats) {
    const thisMonth = monthKey(new Date());
    const monthTotal = stats.monthly
      .filter(r => r.month === thisMonth)
      .reduce((sum, r) => sum + r.total_qty, 0);
    const myMonthTotal = stats.monthly
      .filter(r => r.month === thisMonth && r.user_name === user.name)
      .reduce((sum, r) => sum + r.total_qty, 0);

    const available = strains.filter(s => s.Status === 'Available').length;
    const inUse = strains.filter(s => s.Status === 'In Use').length;
    const consumableUnitTotal = summary.reduce((sum, s) => sum + s.total_qty, 0);
    const lowTypes = summary.filter(s => s.total_qty > 0 && s.total_qty <= CONS_LOW_STOCK).length;
    const outTypes = summary.filter(s => s.total_qty === 0).length;
    const noActive = summary.filter(s => s.total_qty > 0 && s.active_boxes === 0).length;

    let stockNote = 'All item types stocked';
    let stockClass = 'good';
    if (outTypes) { stockNote = `${outTypes} item type${outTypes !== 1 ? 's' : ''} out of stock`; stockClass = 'warn'; }
    else if (lowTypes) { stockNote = `${lowTypes} running low`; stockClass = 'warn'; }
    else if (noActive) { stockNote = `${noActive} with no active box`; stockClass = 'warn'; }

    return `
      <div class="ov-top">
        <div class="ov-card">
          <div class="ov-hero-head">
            <div>
              <div class="ov-hero-value">${monthTotal}</div>
              <div class="ov-section-sub" style="margin: 4px 0 0;">Consumable units withdrawn this month</div>
            </div>
            <div style="text-align: right;">
              <div class="ov-label">Your share</div>
              <div style="font-size: 1.2rem; font-weight: 700; color: var(--brand-orange);">${myMonthTotal}</div>
            </div>
          </div>
          ${renderOvChart(stats)}
        </div>

        <div class="ov-kpis">
          <div class="ov-kpi">
            <div class="ov-label">Vials in freezer</div>
            <div class="ov-kpi-value">${strains.length}</div>
            <div class="ov-kpi-note">${available} available &middot; ${inUse} in use</div>
          </div>
          <div class="ov-kpi">
            <div class="ov-label">Consumables in stock</div>
            <div class="ov-kpi-value">${consumableUnitTotal}<span>units</span></div>
            <div class="ov-kpi-note ${stockClass}">${stockNote}</div>
          </div>
          <div class="ov-kpi">
            <div class="ov-label">Item types tracked</div>
            <div class="ov-kpi-value">${summary.length}</div>
            <div class="ov-kpi-note">${summary.reduce((n, s) => n + s.active_boxes, 0)} active boxes</div>
          </div>
        </div>
      </div>`;
  }

  // -- Stacked bars: per scholar, per month, coloured by item type -------------
  function renderOvChart(stats) {
    const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const now = new Date();
    const months = [];
    for (let i = 2; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({ key: monthKey(d), label: monthNames[d.getMonth()] + ' ' + d.getFullYear() });
    }

    if (!stats.monthly.length) {
      return '<div class="ov-empty">No withdrawals recorded yet. Usage will chart here once scholars start logging.</div>';
    }

    const users = [...new Set(stats.monthly.map(r => r.user_name))].sort();
    const itemTypes = [...new Set(stats.monthly.map(r => r.item_type))].sort();
    const lookup = {};
    stats.monthly.forEach(r => { lookup[r.user_name + '|' + r.item_type + '|' + r.month] = r.total_qty; });
    const userMonthTotal = (u, mKey) => itemTypes.reduce((sum, t) => sum + (lookup[u + '|' + t + '|' + mKey] || 0), 0);

    let maxVal = 0;
    users.forEach(u => months.forEach(m => { maxVal = Math.max(maxVal, userMonthTotal(u, m.key)); }));
    if (maxVal === 0) maxVal = 1;

    let html = `<div class="ov-legend">
      ${itemTypes.map((t, i) => `<span><i style="background: ${OV_COLORS[i % OV_COLORS.length]};"></i>${escHtml(t)}</span>`).join('')}
    </div>`;

    months.forEach(m => {
      const monthUsers = users.filter(u => userMonthTotal(u, m.key) > 0);
      html += `<div class="ov-month-label">${m.label}</div>`;
      if (!monthUsers.length) {
        html += '<div class="ov-empty" style="padding: 4px 0;">No withdrawals this month.</div>';
        return;
      }
      monthUsers.forEach(u => {
        const total = userMonthTotal(u, m.key);
        const shortName = u.replace(/^(Mr\.|Ms\.|Dr\.)\s*/, '').split(' ').pop();
        const segments = itemTypes
          .map((t, i) => ({ type: t, val: lookup[u + '|' + t + '|' + m.key] || 0, color: OV_COLORS[i % OV_COLORS.length] }))
          .filter(s => s.val > 0);
        html += `<div class="ov-bar-row">
          <span class="ov-bar-name">${escHtml(shortName)}</span>
          <div class="ov-bar-track" title="${escHtml(u)}: ${total} units">
            ${segments.map(s => `<div style="width: ${(s.val / maxVal) * 100}%; background: ${s.color}; display: flex; align-items: center; justify-content: center;" title="${escHtml(s.type)}: ${s.val}">
              ${s.val >= 3 ? `<span style="font-size: 0.65rem; color: white; font-weight: 600;">${s.val}</span>` : ''}
            </div>`).join('')}
          </div>
          <span class="ov-bar-total">${total}</span>
        </div>`;
      });
    });
    return html;
  }

  // -- Stock share by item type + all-time usage table -------------------------
  function renderOvSplit(summary, stats) {
    const totalUnits = summary.reduce((sum, s) => sum + s.total_qty, 0);
    const ranked = [...summary].sort((a, b) => b.total_qty - a.total_qty);

    const breakdown = totalUnits > 0
      ? ranked.map((s, i) => {
          const pct = Math.round((s.total_qty / totalUnits) * 100);
          return `<div class="ov-breakdown-row">
            <span class="dot" style="background: ${OV_COLORS[i % OV_COLORS.length]};"></span>
            <span class="name" title="${escHtml(s.item_type)}">${escHtml(s.item_type)}</span>
            <span class="pct">${pct}%</span>
          </div>`;
        }).join('')
      : '<div class="ov-empty">No consumable boxes yet.</div>';

    const bar = totalUnits > 0
      ? `<div class="ov-bar-track" style="height: 10px; margin-bottom: 16px;">
          ${ranked.map((s, i) => `<div style="width: ${(s.total_qty / totalUnits) * 100}%; background: ${OV_COLORS[i % OV_COLORS.length]};" title="${escHtml(s.item_type)}: ${s.total_qty}"></div>`).join('')}
        </div>`
      : '';

    const totals = stats.userTotals || [];
    const table = totals.length
      ? `<div class="dash-table-wrap" style="border-radius: 10px;"><table class="dash-table" style="font-size: 0.82rem;">
          <thead><tr><th>Scholar</th><th>Item Type</th><th>Total Withdrawn</th><th>Withdrawals</th></tr></thead>
          <tbody>${totals.map(r => `<tr>
            <td>${escHtml(r.user_name.replace(/^(Mr\.|Ms\.|Dr\.)\s*/, ''))}</td>
            <td>${escHtml(r.item_type)}</td>
            <td><strong>${r.total_qty}</strong></td>
            <td>${r.withdrawal_count} times</td>
          </tr>`).join('')}</tbody>
        </table></div>`
      : '<div class="ov-empty">No withdrawals logged yet.</div>';

    return `
      <div class="ov-split">
        <div class="ov-card">
          <div class="ov-section-title" style="font-size: 1.1rem;">Stock share</div>
          <div class="ov-section-sub">${totalUnits} units across ${summary.length} item type${summary.length !== 1 ? 's' : ''}</div>
          ${bar}
          ${breakdown}
        </div>
        <div class="ov-card">
          <div class="ov-section-title" style="font-size: 1.1rem;">All-time usage by scholar</div>
          <div class="ov-section-sub">Withdrawals only - untracked usage found at recount is not attributed to anyone</div>
          <div style="max-height: 320px; overflow-y: auto;">${table}</div>
        </div>
      </div>`;
  }

  // ══════════════════════════════════════
  // ── STOCK REGISTRY PAGE
  // ══════════════════════════════════════
  async function loadStock() {
    const el = document.getElementById('page-stock');
    el.innerHTML = `
      <div class="dash-header">
        <h1>Bacteria Stock Registry</h1>
        <p>Search, manage, and track all bacterial strains</p>
      </div>
      <div class="dash-toolbar" style="flex-wrap: wrap; gap: 12px;">
        <input class="dash-search" id="stockSearch" type="text" placeholder="Search by Phenotype (e.g. biofilm) or Location..." style="flex: 1; min-width: 200px;">
        <select class="dash-select" id="organismFilter" style="min-width: 150px;">
          <option value="all">All Organisms</option>
        </select>
        <select class="dash-select" id="typeFilter" style="min-width: 140px;">
          <option value="all">All Types</option>
          <option value="Master">Master Stocks</option>
          <option value="Working" selected>Working Stocks</option>
        </select>
        <select class="dash-select" id="stockFilter" style="min-width: 130px;">
          <option value="all">All Status</option>
          <option value="Available">Available</option>
          <option value="In Use">In Use</option>
          <option value="Depleted">Depleted</option>
        </select>
        <button class="dash-btn" id="addStrainBtn">+ Add Stock</button>
      </div>
      <div id="stockTable"></div>
    `;

    let searchTimeout;
    const searchInput = document.getElementById('stockSearch');
    const orgSelect = document.getElementById('organismFilter');
    const typeSelect = document.getElementById('typeFilter');
    const filterSelect = document.getElementById('stockFilter');

    // Populate organisms
    const orgs = await api('/strains/organisms');
    orgs.forEach(o => orgSelect.add(new Option(o, o)));

    async function refreshStock() {
      const search = searchInput.value;
      const org = orgSelect.value;
      const type = typeSelect.value;
      const status = filterSelect.value;
      const strains = await api(`/strains?search=${encodeURIComponent(search)}&organism=${encodeURIComponent(org)}&stockType=${encodeURIComponent(type)}&status=${encodeURIComponent(status)}`);
      renderStrainTable(strains);
    }

    searchInput.addEventListener('input', () => { clearTimeout(searchTimeout); searchTimeout = setTimeout(refreshStock, 300); });
    orgSelect.addEventListener('change', refreshStock);
    typeSelect.addEventListener('change', refreshStock);
    filterSelect.addEventListener('change', refreshStock);
    document.getElementById('addStrainBtn').addEventListener('click', showAddStrainModal);
    refreshStock();
  }

  function renderStrainTable(strains) {
    const el = document.getElementById('stockTable');
    if (!strains.length) {
      el.innerHTML = '<div style="padding: 40px; text-align: center; border: var(--border-light); background: white;"><p style="color: var(--color-text-secondary);">No strains found.</p></div>';
      return;
    }
    el.innerHTML = `<div class="dash-table-wrap"><table class="dash-table">
      <thead><tr><th>Vial ID</th><th>Organism</th><th>Phenotype / Resistance</th><th>Location</th><th>Stock Type</th><th>Added By</th><th>Action</th></tr></thead>
      <tbody>${strains.map(s => {
        const canDelete = user.role === 'pi' || s.added_by === user.id;
        return `<tr>
        <td><strong>${s.Vial_ID}</strong></td>
        <td><em>${s.Organism}</em></td>
        <td><span style="font-size: 0.8rem;">${s.Phenotype_Notes || '-'}</span></td>
        <td><span style="font-size: 0.8rem;">${s.Freezer_Location || '-'}</span></td>
        <td><span class="badge ${s.Stock_Type === 'Master' ? 'badge-depleted' : 'badge-active'}" style="opacity:0.8">${s.Stock_Type}</span></td>
        <td><span style="font-size: 0.8rem;">${s.added_by_name || '-'}</span></td>
        <td>
          <div style="font-weight: 600; margin-bottom: 4px; font-size: 0.7rem; color: var(--color-text-secondary);">
            <span class="badge badge-${s.Status === 'Available' ? 'available' : s.Status === 'In Use' ? 'in-use' : 'depleted'}">${s.Status}</span>
          </div>
          <button class="dash-btn" style="padding: 6px 12px; font-size: 0.65rem; margin-bottom: 2px;" onclick="window.dashApp.showEditStrainModal('${s.Vial_ID}')">Edit</button>
          ${s.Status === 'Available' ? `<button class="dash-btn" style="padding: 6px 12px; font-size: 0.65rem;" onclick="window.dashApp.checkoutStrain('${s.Vial_ID}')">Check Out</button>` : ''}
          ${s.Status === 'In Use' ? `<button class="dash-btn-outline" style="padding: 6px 12px; font-size: 0.65rem;" onclick="window.dashApp.checkinStrain('${s.Vial_ID}')">Check In</button>` : ''}
          <button class="dash-btn-outline" style="padding: 6px 12px; font-size: 0.65rem; margin-top:2px;" onclick="window.dashApp.showQR('${s.Vial_ID}')">QR</button>
          <button class="dash-btn-outline" style="padding: 6px 12px; font-size: 0.65rem; margin-top:2px;" onclick="window.dashApp.showHistory('${s.Vial_ID}')">Log</button>
          ${canDelete ? `<button class="dash-btn-outline" style="padding: 6px 12px; font-size: 0.65rem; margin-top:2px; color: #dc2626; border-color: rgba(220,38,38,0.3);" onclick="window.dashApp.deleteStrain('${s.Vial_ID}')">Delete</button>` : ''}
        </td>
      </tr>`;
      }).join('')}</tbody>
    </table></div>`;
  }

  // ── Modal System ──
  function showModal(title, content, actions, opts = {}) {
    let overlay = document.querySelector('.dash-modal-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'dash-modal-overlay';
      document.body.appendChild(overlay);
    }
    const minimizable = opts.minimizable !== false; // default true
    overlay.innerHTML = `<div class="dash-modal">
      <div class="dash-modal-header">
        <h2>${title}</h2>
        <div class="dash-modal-header-btns">
          ${minimizable ? '<button class="dash-modal-minimize-btn" title="Minimize">&#x2015;</button>' : ''}
          <button class="dash-modal-close-btn" title="Close">&#x2715;</button>
        </div>
      </div>
      <div class="dash-modal-body">${content}</div>
      <div class="dash-modal-actions">${actions || ''}</div>
    </div>`;
    overlay.classList.remove('minimized');
    overlay.classList.add('active');
    // Assigned, not added: the overlay element persists between modals, so
    // addEventListener here would stack a new handler on every open.
    overlay.onclick = (e) => { if (e.target === overlay) closeModal(); };
    overlay.querySelector('.dash-modal-close-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      closeModal();
    });
    if (minimizable) {
      overlay.querySelector('.dash-modal-minimize-btn').addEventListener('click', (e) => {
        // Without this the click bubbles to the header handler below, which sees
        // the freshly added 'minimized' class and restores it again immediately.
        e.stopPropagation();
        if (overlay.classList.contains('minimized')) restoreModal(); else minimizeModal();
      });
      // Click the collapsed title bar to restore
      overlay.querySelector('.dash-modal-header').addEventListener('click', (e) => {
        if (overlay.classList.contains('minimized') && !e.target.closest('.dash-modal-header-btns')) {
          restoreModal();
        }
      });
    }
  }
  function closeModal() {
    const overlay = document.querySelector('.dash-modal-overlay');
    if (overlay) { overlay.classList.remove('active', 'minimized'); }
  }
  function minimizeModal() {
    const overlay = document.querySelector('.dash-modal-overlay');
    if (overlay) { overlay.classList.remove('active'); overlay.classList.add('minimized'); }
  }
  function restoreModal() {
    const overlay = document.querySelector('.dash-modal-overlay');
    if (overlay) { overlay.classList.remove('minimized'); overlay.classList.add('active'); }
  }

  // deleteStrain is now on window.dashApp below

  function showAddStrainModal() {
    showModal('Add New Stock Vial', `
      <p style="margin-bottom: 20px; padding: 12px; background: var(--color-warm-surface); border: 1px solid var(--color-warm-border); border-radius: 4px; font-size: 0.85rem; color: var(--color-text-secondary);">
        <strong>Naming convention:</strong> Use format <code>XX-NN-T</code> where XX = organism code (e.g. VC, SA, AB), NN = serial number, T = M (Master) or W (Working). Example: <code>VC-03-W</code>
      </p>
      <div class="dash-form-group"><label class="dash-form-label">Vial ID *</label><input class="dash-input" id="newVialId" placeholder="e.g. VC-03-W"></div>
      <div class="dash-form-group"><label class="dash-form-label">Organism *</label><input class="dash-input" id="newOrganism" placeholder="e.g. Vibrio cholerae O1 El Tor"></div>
      <div class="dash-form-group">
        <label class="dash-form-label">Stock Type *</label>
        <select class="dash-input" id="newStockType">
            <option value="Working">Working Stock</option>
            <option value="Master">Master Stock</option>
        </select>
      </div>
      <div class="dash-form-group"><label class="dash-form-label">Phenotype / Resistance Notes</label><textarea class="dash-input dash-textarea" id="newNotes" placeholder="e.g. Ampicillin-resistant, heavy metal tolerant, high biofilm former..."></textarea></div>
      <fieldset style="border: var(--border-light); padding: 16px; margin-bottom: 20px;">
        <legend style="font-size: 0.7rem; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--color-text-secondary); padding: 0 8px;">Freezer Location (-80°C)</legend>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div class="dash-form-group" style="margin-bottom: 0;">
            <label class="dash-form-label">Shelf *</label>
            <select class="dash-input" id="newShelf">
                <option value="">Select shelf...</option>
                <option value="Top Shelf">Top Shelf</option>
                <option value="Below Top Shelf">Below Top Shelf</option>
            </select>
          </div>
          <div class="dash-form-group" style="margin-bottom: 0;">
            <label class="dash-form-label">Box / Rack</label>
            <input class="dash-input" id="newBox" placeholder="e.g. Box W1">
          </div>
        </div>
        <div class="dash-form-group" style="margin-top: 12px; margin-bottom: 0;">
          <label class="dash-form-label">Grid Position</label>
          <input class="dash-input" id="newGrid" placeholder="e.g. A1, B3">
        </div>
      </fieldset>
    `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Cancel</button>
       <button class="dash-btn" onclick="window.dashApp.addStrain()">Add Stock</button>`);
  }

  // ══════════════════════════════════════
  // ── CONSUMABLES TRACKING PAGE
  // ══════════════════════════════════════
  let consumableTypes = [];       // names, used by the "Add Box" modal
  let consumableUnits = {};       // name -> unit
  let consBoxCache = [];          // last fetched boxes, so modals need no extra round trip
  let consSearchTerm = '';
  // Mirrors BOX_MANAGER_EMAILS in api/routes/consumables.js - keep both in step.
  const BOX_MANAGER_EMAILS = ['argajit05@gmail.com', 'iammou2001@gmail.com'];
  const isBoxManager = user.role === 'pi' || BOX_MANAGER_EMAILS.includes(user.email);

  // Stock below this level (summed across all non-empty boxes) gets a "running low" flag
  const CONS_LOW_STOCK = 20;

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  // Safely embed a string as a JS argument inside an HTML onclick attribute
  function jsArg(s) { return escHtml(JSON.stringify(String(s == null ? '' : s))); }

  async function loadConsumableTypes() {
    const types = await api('/consumables/types');
    consumableTypes = types.map(t => typeof t === 'string' ? t : t.name);
    consumableUnits = {};
    types.forEach(t => { if (typeof t !== 'string') consumableUnits[t.name] = t.unit || 'pcs'; });
    return consumableTypes;
  }

  async function loadConsumables() {
    await loadConsumableTypes();
    const el = document.getElementById('page-consumables');
    el.innerHTML = `
      <div class="dash-header">
        <h1>Consumables Tracker</h1>
        <p>Batch management with append-only audit ledger</p>
      </div>
      <div class="dash-toolbar">
        <input type="search" class="dash-search" id="consSearch" placeholder="Search box label or item type...">
        <select class="dash-select" id="consTypeFilter" style="min-width: 180px;">
          <option value="all">All Item Types</option>
          ${consumableTypes.map(t => `<option value="${escHtml(t)}">${escHtml(t)}</option>`).join('')}
        </select>
        <button class="dash-btn-outline" id="consLedgerBtn">View Full Ledger</button>
        <button class="dash-btn-outline" id="consArchiveBtn">Archive</button>
        ${isBoxManager ? '<button class="dash-btn-outline" id="consManageTypesBtn">Manage Types</button>' : ''}
        ${isBoxManager ? '<button class="dash-btn" id="consAddBoxBtn">+ Add New Box</button>' : ''}
      </div>
      <div id="consSummary"></div>
      <div id="consBoxes"></div>
    `;

    consSearchTerm = '';
    document.getElementById('consTypeFilter').addEventListener('change', refreshConsumables);
    const searchEl = document.getElementById('consSearch');
    let searchTimer;
    searchEl.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { consSearchTerm = searchEl.value.trim().toLowerCase(); refreshConsumables(); }, 200);
    });
    document.getElementById('consLedgerBtn').addEventListener('click', () => window.dashApp.showFullLedger());
    document.getElementById('consArchiveBtn').addEventListener('click', () => window.dashApp.showArchive());
    // Close any open overflow menu when clicking elsewhere on the page
    if (!window.__consMenuCloser) {
      window.__consMenuCloser = true;
      document.addEventListener('click', (e) => {
        document.querySelectorAll('details.cons-menu[open]').forEach(d => {
          if (!d.contains(e.target)) d.removeAttribute('open');
        });
      });
    }
    if (isBoxManager) {
      document.getElementById('consAddBoxBtn').addEventListener('click', () => window.dashApp.showAddBoxModal());
      document.getElementById('consManageTypesBtn').addEventListener('click', () => window.dashApp.showManageTypes());
    }
    refreshConsumables();
  }

  async function refreshConsumables() {
    const typeVal = document.getElementById('consTypeFilter').value;
    const [boxes, summary] = await Promise.all([
      api(`/consumables?item_type=${encodeURIComponent(typeVal)}`),
      api('/consumables/summary')
    ]);

    consBoxCache = boxes;
    let visibleBoxes = boxes;
    let visibleSummary = summary;
    if (consSearchTerm) {
      visibleBoxes = boxes.filter(b =>
        b.box_label.toLowerCase().includes(consSearchTerm) ||
        b.item_type.toLowerCase().includes(consSearchTerm));
      const shownTypes = new Set(visibleBoxes.map(b => b.item_type));
      visibleSummary = summary.filter(s => shownTypes.has(s.item_type));
    } else if (typeVal !== 'all') {
      visibleSummary = summary.filter(s => s.item_type === typeVal);
    }

    renderConsSummary(visibleSummary, visibleBoxes);
    renderConsBoxes(visibleBoxes);
  }

  // -- Top row: one stock tile per item type --
  function renderConsSummary(summary, boxes) {
    const el = document.getElementById('consSummary');
    if (!summary.length) { el.innerHTML = ''; return; }

    // Which types currently have a box a scholar can actually withdraw from
    const hasActive = {};
    boxes.forEach(b => { if (b.status === 'active') hasActive[b.item_type] = true; });

    el.innerHTML = `<div class="cons-stats">
      ${summary.map(s => {
        const unit = consumableUnits[s.item_type] || 'pcs';
        const state = s.total_qty === 0 ? 'is-out' : s.total_qty <= CONS_LOW_STOCK ? 'is-low' : '';
        const boxWord = `${s.active_boxes} active box${s.active_boxes !== 1 ? 'es' : ''}`;
        let flag = '';
        if (s.total_qty === 0) flag = 'Out of stock';
        else if (s.total_qty <= CONS_LOW_STOCK) flag = 'Running low';
        else if (!hasActive[s.item_type]) flag = 'No active box';
        return `
        <div class="cons-stat ${state}">
          <div class="cons-stat-name">${escHtml(s.item_type)}</div>
          <div class="cons-stat-value">${s.total_qty}<span>${escHtml(unit)}</span></div>
          <div class="cons-stat-sub">${boxWord}${s.empty_boxes ? ` &middot; ${s.empty_boxes} used up` : ''}</div>
          ${flag ? `<div class="cons-stat-sub cons-stat-flag">${flag}</div>` : ''}
        </div>`;
      }).join('')}
    </div>`;
  }

  // -- One card per item type, boxes listed inside in FIFO order from the API --
  function renderConsBoxes(boxes) {
    const el = document.getElementById('consBoxes');
    if (!boxes.length) {
      el.innerHTML = `<div class="cons-blank"><p>${consSearchTerm
        ? 'No boxes match your search.'
        : 'No boxes yet. ' + (isBoxManager ? 'Click "+ Add New Box" to start.' : 'Ask Argajit or the PI to add boxes.')}</p></div>`;
      return;
    }

    const grouped = {};
    boxes.forEach(b => { (grouped[b.item_type] = grouped[b.item_type] || []).push(b); });

    el.innerHTML = Object.entries(grouped).map(([type, typeBoxes]) => {
      const unit = consumableUnits[type] || 'pcs';
      const live = typeBoxes.filter(b => b.status !== 'empty');
      const used = typeBoxes.filter(b => b.status === 'empty');
      const total = live.reduce((sum, b) => sum + b.current_qty, 0);
      const activeCount = live.filter(b => b.status === 'active').length;
      const lockedCount = live.filter(b => b.status === 'locked').length;

      const metaBits = [`${activeCount} active`];
      if (lockedCount) metaBits.push(`${lockedCount} locked`);

      return `
      <div class="cons-group">
        <div class="cons-group-head">
          <div class="cons-group-title">${escHtml(type)}</div>
          <div class="cons-group-meta">
            <span class="cons-group-total">${total} ${escHtml(unit)}</span> in stock &middot; ${metaBits.join(' &middot; ')}
          </div>
        </div>
        ${live.length
          ? live.map(b => renderConsBoxRow(b, unit)).join('')
          : '<div class="cons-box" style="color: var(--color-text-secondary); font-size: 0.85rem;">No boxes in use. All boxes of this item are in the archive.</div>'}
        ${used.length ? `
          <div class="cons-archive-line">
            <span>${used.length} box${used.length !== 1 ? 'es' : ''} used up</span>
            <button class="cons-archive-link" onclick="window.dashApp.showArchive(${jsArg(type)})">View archive</button>
          </div>` : ''}
      </div>`;
    }).join('');
  }

  // Only in-use boxes reach this - used-up ones are shown in the archive instead
  function renderConsBoxRow(b, unit) {
    const pct = b.initial_qty > 0 ? Math.round((b.current_qty / b.initial_qty) * 100) : 0;
    const barColor = pct > 50 ? '#2BA850' : pct > 20 ? '#D19D2B' : '#DC2626';
    const isActive = b.status === 'active';
    const label = jsArg(b.box_label);

    // Everything except the primary action lives in the overflow menu
    const menuItems = [];
    if (isActive) menuItems.push(`<button onclick="window.dashApp.showCorrectionModal(${b.id})">Correction entry</button>`);
    menuItems.push(`<button onclick="window.dashApp.showRecountModal(${b.id})">Recount stock</button>`);
    if (isBoxManager) {
      menuItems.push('<hr>' +
        `<button onclick="window.dashApp.showRenameBoxModal(${b.id}, ${label})">Rename box</button>` +
        `<button onclick="window.dashApp.toggleBox(${b.id})">${isActive ? 'Lock box' : 'Activate box'}</button>` +
        `<button class="danger" onclick="window.dashApp.markBoxEmpty(${b.id})">Mark as used up</button>` +
        `<button class="danger" onclick="window.dashApp.deleteBox(${b.id}, ${label})">Delete box</button>`);
    }

    return `
      <div class="cons-box ${isActive ? '' : 'is-locked'}">
        <div>
          <div class="cons-box-label">${escHtml(b.box_label)}</div>
          <div class="cons-box-date">Added ${new Date(b.added_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
        </div>
        <div class="cons-bar-wrap">
          <div class="cons-bar"><div class="cons-bar-fill" style="background: ${barColor}; width: ${pct}%;"></div></div>
          <div class="cons-bar-caption"><strong>${b.current_qty}</strong> of ${b.initial_qty} ${escHtml(unit)} left &middot; ${pct}%</div>
        </div>
        <span class="badge ${isActive ? 'badge-available' : 'badge-in-use'}">${isActive ? 'Active' : 'Locked'}</span>
        <div class="cons-actions">
          ${isActive ? `<button class="dash-btn cons-btn-sm" onclick="window.dashApp.showWithdrawModal(${b.id})">Withdraw</button>` : ''}
          <button class="dash-btn-outline cons-btn-sm" onclick="window.dashApp.showBoxLedger(${b.id}, ${label})">Ledger</button>
          <details class="cons-menu">
            <summary title="More actions">&#8942;</summary>
            <div class="cons-menu-list">${menuItems.join('')}</div>
          </details>
        </div>
      </div>`;
  }

  // ══════════════════════════════════════
  // ── DOCUMENTS PAGE
  // ══════════════════════════════════════
  // ── Document category & folder definitions ──
  const DOC_CATEGORIES = [
    { value: 'Protocol', label: 'Protocol / SOP' },
    { value: 'Budget', label: 'Budget' },
    { value: 'Bill', label: 'Bill / Invoice / Receipt' },
    { value: 'CV', label: 'CV / Resume' },
    { value: 'Draft', label: 'Draft / Manuscript' },
    { value: 'Forwarding Letter', label: 'Forwarding Letter' },
    { value: 'Project Proposal', label: 'Project Proposal' },
    { value: 'Report', label: 'Report' },
    { value: 'Thesis', label: 'Thesis / Dissertation' },
    { value: 'Publication', label: 'Publication / Paper' },
    { value: 'Certificate', label: 'Certificate' },
    { value: 'Agreement', label: 'MoU / Agreement' },
    { value: 'Uncategorized', label: 'Uncategorized' }
  ];

  const DOC_FOLDERS = [
    { value: '', label: 'No Folder (General)' },
    { value: 'DBT Project', label: 'DBT Project' },
    { value: 'ICMR Project', label: 'ICMR Project' },
    { value: 'DST Project', label: 'DST Project' },
    { value: 'SERB Project', label: 'SERB Project' },
    { value: 'UGC Project', label: 'UGC Project' },
    { value: 'Lab Admin', label: 'Lab Administration' },
    { value: 'Personal', label: 'Personal Documents' }
  ];

  async function loadDocs() {
    const el = document.getElementById('page-docs');

    // Fetch folder summary and projects in parallel
    let folderData = { total: 0, tagCounts: [], projectCounts: [], folderCounts: [] };
    let projects = [];
    try {
      [folderData, projects] = await Promise.all([
        api('/docs/folders'),
        api('/projects')
      ]);
    } catch(e) { /* continue with defaults */ }

    const catOptions = DOC_CATEGORIES.map(c => `<option value="${c.value}">${c.label}</option>`).join('');
    const folderOptions = DOC_FOLDERS.map(f => `<option value="${f.value}">${f.label}</option>`).join('');
    const projectOptions = (projects || []).map(p => `<option value="${p.id}">${p.title}</option>`).join('');

    el.innerHTML = `
      <div class="dash-header">
        <h1>Document Repository</h1>
        <p>Organize, search, and manage all lab documents by category, project, or folder</p>
      </div>

      <div class="docs-layout" style="display: flex; gap: 20px; flex-wrap: wrap;">
        <!-- Left sidebar: Folder navigation -->
        <div id="docSidebar" class="docs-rail">
          <div style="border: var(--border-light); background: white;">
            <div style="padding: 14px 16px; border-bottom: var(--border-light); font-weight: 700; font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.5px; color: var(--color-text-secondary);">Browse</div>

            <div class="doc-folder-item active" data-filter="all" data-type="all" style="padding: 12px 16px; cursor: pointer; font-size: 0.9rem; display: flex; justify-content: space-between; border-bottom: var(--border-light);">
              <span>All Documents</span>
              <span style="background: var(--brand-orange); color: white; font-size: 0.75rem; padding: 2px 8px; border-radius: 10px;">${folderData.total || 0}</span>
            </div>

            <div style="padding: 10px 16px 6px; font-weight: 600; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.5px; color: var(--color-text-secondary);">By Category</div>
            ${(folderData.tagCounts || []).map(t => `
              <div class="doc-folder-item" data-filter="${t.tag}" data-type="tag" style="padding: 8px 16px 8px 24px; cursor: pointer; font-size: 0.85rem; display: flex; justify-content: space-between;">
                <span>${t.tag}</span>
                <span style="color: var(--color-text-secondary); font-size: 0.8rem;">${t.count}</span>
              </div>
            `).join('')}

            ${(folderData.folderCounts || []).length ? `
              <div style="padding: 10px 16px 6px; font-weight: 600; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.5px; color: var(--color-text-secondary); border-top: var(--border-light); margin-top: 4px;">By Folder</div>
              ${(folderData.folderCounts || []).map(f => `
                <div class="doc-folder-item" data-filter="${f.folder}" data-type="folder" style="padding: 8px 16px 8px 24px; cursor: pointer; font-size: 0.85rem; display: flex; justify-content: space-between;">
                  <span>${f.folder}</span>
                  <span style="color: var(--color-text-secondary); font-size: 0.8rem;">${f.count}</span>
                </div>
              `).join('')}
            ` : ''}

            ${(folderData.projectCounts || []).length ? `
              <div style="padding: 10px 16px 6px; font-weight: 600; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.5px; color: var(--color-text-secondary); border-top: var(--border-light); margin-top: 4px;">By Project</div>
              ${(folderData.projectCounts || []).map(p => `
                <div class="doc-folder-item" data-filter="${p.project_id}" data-type="project" style="padding: 8px 16px 8px 24px; cursor: pointer; font-size: 0.85rem; display: flex; justify-content: space-between;">
                  <span>${p.project_title || 'Unnamed Project'}</span>
                  <span style="color: var(--color-text-secondary); font-size: 0.8rem;">${p.count}</span>
                </div>
              `).join('')}
            ` : ''}
          </div>
        </div>

        <!-- Right content: Search + documents -->
        <div style="flex: 1; min-width: 0;">
          <div class="dash-toolbar" style="flex-wrap: wrap; gap: 12px; margin-bottom: 16px;">
            <input class="dash-search" id="docSearch" type="text" placeholder="Search inside documents (full-text search)...">
            <button class="dash-btn" id="uploadDocBtn">+ Upload Document</button>
          </div>
          <div id="docCurrentFilter" style="margin-bottom: 12px; font-size: 0.85rem; color: var(--color-text-secondary);"></div>
          <div id="docsContainer" class="dash-cards docs-grid"></div>
        </div>
      </div>
    `;

    // Current filter state
    let currentFilter = { type: 'all', value: 'all' };
    let searchTimeout;
    const searchInput = document.getElementById('docSearch');

    async function refreshDocs() {
      const search = searchInput.value;
      let url = `/docs?search=${encodeURIComponent(search)}`;
      if (currentFilter.type === 'tag') url += `&tag=${encodeURIComponent(currentFilter.value)}`;
      else if (currentFilter.type === 'folder') url += `&folder=${encodeURIComponent(currentFilter.value)}`;
      else if (currentFilter.type === 'project') url += `&project_id=${encodeURIComponent(currentFilter.value)}`;

      const docs = await api(url);
      renderDocs(docs, search);

      // Update filter label
      const filterEl = document.getElementById('docCurrentFilter');
      if (currentFilter.type === 'all') filterEl.textContent = '';
      else if (currentFilter.type === 'tag') filterEl.textContent = `Showing: ${currentFilter.value}`;
      else if (currentFilter.type === 'folder') filterEl.textContent = `Folder: ${currentFilter.value}`;
      else if (currentFilter.type === 'project') filterEl.textContent = `Project documents`;
    }

    // Sidebar click handlers
    el.querySelectorAll('.doc-folder-item').forEach(item => {
      item.addEventListener('click', () => {
        el.querySelectorAll('.doc-folder-item').forEach(i => i.classList.remove('active'));
        item.classList.add('active');
        currentFilter = { type: item.dataset.type, value: item.dataset.filter };
        refreshDocs();
      });
    });

    searchInput.addEventListener('input', () => { clearTimeout(searchTimeout); searchTimeout = setTimeout(refreshDocs, 400); });
    document.getElementById('uploadDocBtn').addEventListener('click', () => showUploadDocModal(projects));

    refreshDocs();
  }

  function getFileIcon(mimetype) {
    if (mimetype.includes('pdf')) return '<svg viewBox="0 0 24 24" fill="none" stroke="#e65100" stroke-width="1.5" style="width:28px;height:28px;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>';
    if (mimetype.includes('word') || mimetype.includes('document')) return '<svg viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="1.5" style="width:28px;height:28px;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>';
    if (mimetype.includes('image')) return '<svg viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="1.5" style="width:28px;height:28px;"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>';
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width:28px;height:28px;"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><polyline points="13 2 13 9 20 9"></polyline></svg>';
  }

  function formatBytes(bytes) {
    if (bytes == 0) return '0 Bytes';
    var k = 1024, dm = 2, sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'], i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }

  function renderDocs(docs, searchPhrase) {
    const el = document.getElementById('docsContainer');
    if (!docs || !docs.length) {
      el.innerHTML = '<div style="grid-column: 1 / -1; padding: 40px; text-align: center; border: var(--border-light); background: white;"><p style="color: var(--color-text-secondary);">No documents found. Upload one to get started.</p></div>';
      return;
    }

    const highlight = (text) => {
      if (!searchPhrase) return text;
      try {
        const regex = new RegExp(`(${searchPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
        return text.replace(regex, '<span class="doc-search-highlight">$1</span>');
      } catch(e) { return text; }
    };

    const currentToken = localStorage.getItem('mmilab_token');

    el.innerHTML = docs.map(d => `
      <div class="doc-card" style="display: flex; flex-direction: column; justify-content: space-between;">
        <div>
          <div style="display: flex; align-items: flex-start; gap: 10px; margin-bottom: 10px;">
            <div style="flex-shrink: 0;">${getFileIcon(d.mimetype)}</div>
            <div style="min-width: 0;">
              <div class="doc-title" style="font-weight: 600; font-size: 0.9rem; word-break: break-word;">${highlight(d.original_name)}</div>
            </div>
          </div>
          <div class="doc-meta" style="font-size: 0.8rem; color: var(--color-text-secondary); line-height: 1.6;">
            <span class="badge badge-active" style="margin-right: 4px;">${d.tag}</span>
            ${d.folder ? `<span class="badge" style="background: #e0e7ff; color: #3730a3; margin-right: 4px;">${d.folder}</span>` : ''}
            ${d.project_title ? `<span class="badge" style="background: #fef3c7; color: #92400e;">${d.project_title}</span>` : ''}<br>
            Uploaded by <strong>${d.uploader_name || 'Unknown'}</strong><br>
            ${new Date(d.upload_date).toLocaleDateString()} &bull; ${formatBytes(d.size)}
          </div>
        </div>
        <div class="doc-actions" style="display: flex; gap: 8px; margin-top: 12px;">
          <a href="/api/docs/${d.id}/download?token=${currentToken}" target="_blank" class="dash-btn" style="text-decoration: none; flex: 1; text-align: center; font-size: 0.85rem;">Download</a>
          ${(d.uploader_id === user.id || user.role === 'pi') ? `<button class="dash-btn-outline" style="padding: 8px 10px;" onclick="window.dashApp.deleteDoc(${d.id})" title="Delete document"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width:16px;height:16px;"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2M10 11v6M14 11v6"/></svg></button>` : ''}
        </div>
      </div>
    `).join('');
  }

  function showUploadDocModal(projects) {
    const catOptions = DOC_CATEGORIES.map(c => `<option value="${c.value}" ${c.value === 'Uncategorized' ? 'selected' : ''}>${c.label}</option>`).join('');
    const folderOptions = DOC_FOLDERS.map(f => `<option value="${f.value}">${f.label}</option>`).join('');
    const projectOptions = (projects || []).map(p => `<option value="${p.id}">${p.title}</option>`).join('');

    showModal('Upload Document', `
      <form id="uploadDocForm">
        <p style="margin-bottom: 16px; color: var(--color-text-secondary); font-size: 0.85rem;">Upload PDFs, Word Documents, Images, or Text files. They will be scanned and fully indexed for searching.</p>

        <div class="dash-form-group">
          <label class="dash-form-label">Document File *</label>
          <input type="file" id="docFile" class="dash-input" accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.xls,.xlsx,.csv" required>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div class="dash-form-group">
            <label class="dash-form-label">Category *</label>
            <select class="dash-input" id="docTag">${catOptions}</select>
          </div>
          <div class="dash-form-group">
            <label class="dash-form-label">Folder</label>
            <select class="dash-input" id="docFolder">${folderOptions}</select>
          </div>
        </div>

        ${projectOptions ? `
        <div class="dash-form-group">
          <label class="dash-form-label">Link to Project (optional)</label>
          <select class="dash-input" id="docProject">
            <option value="">-- None --</option>
            ${projectOptions}
          </select>
        </div>
        ` : ''}

        <div class="dash-form-group">
          <label style="display: flex; align-items: center; gap: 8px; font-size: 0.9rem;">
            <input type="checkbox" id="docIsPublic" checked> Make available to all scholars in the lab
          </label>
        </div>

        <div id="uploadStatus" style="margin-top: 12px; font-weight: 600; color: var(--brand-orange); display: none;">Uploading and indexing...</div>
      </form>
    `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Cancel</button>
       <button class="dash-btn" onclick="document.getElementById('uploadDocForm').dispatchEvent(new Event('submit'))">Upload & Index</button>`);

    document.getElementById('uploadDocForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fileInput = document.getElementById('docFile');
      if (!fileInput.files.length) return alert('Please select a file.');

      document.getElementById('uploadStatus').style.display = 'block';

      const formData = new FormData();
      formData.append('document', fileInput.files[0]);
      formData.append('tag', document.getElementById('docTag').value);
      formData.append('folder', document.getElementById('docFolder').value);
      formData.append('isPublic', document.getElementById('docIsPublic').checked);
      const projSelect = document.getElementById('docProject');
      if (projSelect && projSelect.value) formData.append('project_id', projSelect.value);

      try {
        const res = await fetch('/api/docs', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` },
          body: formData
        });

        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error((data && data.error) || 'Upload failed');
        }

        closeModal();

        // Show indexing feedback
        if (data && data.indexed_chars !== undefined) {
          if (data.indexed_chars > 0) {
            console.log(`Document indexed: ${data.indexed_chars} characters extracted for search.`);
          } else {
            alert('Document uploaded, but no searchable text could be extracted. The file may be scanned/image-based or in an unsupported format. You can still download it.');
          }
        }

        loadDocs();
      } catch (err) {
        alert('Upload failed: ' + err.message);
        document.getElementById('uploadStatus').style.display = 'none';
      }
    });
  }

  // ══════════════════════════════════════
  // ── PROJECTS PAGE
  // ══════════════════════════════════════
  async function loadProjects() {
    const el = document.getElementById('page-projects');
    const projects = await api('/projects');
    el.innerHTML = `
      <div class="dash-header">
        <h1>Projects</h1>
        <p>Active and completed funded research projects</p>
      </div>
      ${user.role === 'pi' ? `<div style="margin-bottom: 20px;"><button class="dash-btn" onclick="window.dashApp.showAddProject()">+ Add Project</button></div>` : ''}
      <div class="dash-cards">
        ${projects.length ? projects.map(p => `
          <div class="dash-card">
            <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 12px;">
              <div class="dash-card-title">${p.title}</div>
              <span class="badge badge-${p.status}">${p.status}</span>
            </div>
            ${p.funding_agency ? `<div style="font-size: 0.8rem; color: var(--color-text-secondary); margin-bottom: 8px;">Funded by: <strong>${p.funding_agency}</strong></div>` : ''}
            ${p.description ? `<p style="font-size: 0.85rem; color: var(--color-text-secondary); margin-bottom: 12px;">${p.description}</p>` : ''}
            <div style="font-size: 0.75rem; color: var(--color-text-secondary);">
              ${p.start_date ? `${p.start_date}${p.end_date ? ' → ' + p.end_date : ''}` : ''}
            </div>
            ${p.member_names ? `<div style="margin-top: 12px; font-size: 0.8rem;">Team: ${p.member_names}</div>` : ''}
          </div>
        `).join('') : '<p style="color: var(--color-text-secondary);">No projects yet. ${user.role === "pi" ? "Click the button above to add one." : ""}</p>'}
      </div>
    `;
  }

  // ══════════════════════════════════════
  // ── ALL SCHOLARS PAGE (PI only)
  // ══════════════════════════════════════
  async function loadScholars() {
    const el = document.getElementById('page-scholars');
    const data = await api('/dashboard/pi/overview');
    el.innerHTML = `
      <div class="dash-header">
        <h1>All Scholars</h1>
        <p>Overview of all lab members and their activity</p>
      </div>
      <div class="dash-cards">
        ${data.scholars.map(s => `
          <div class="dash-card">
            <div class="dash-card-header">
              <img class="dash-card-avatar" src="${s.photo_url || 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><rect fill=%22%23E0D8CF%22 width=%22100%22 height=%22100%22/><text x=%2250%22 y=%2255%22 font-size=%2240%22 text-anchor=%22middle%22 fill=%22%236B6560%22>${escHtml(s.name.charAt(0))}</text></svg>'}" alt="${escHtml(s.name)}">
              <div>
                <div class="dash-card-title">${escHtml(s.name)}</div>
                <div class="dash-card-subtitle">${escHtml(s.email)}</div>
              </div>
            </div>
            ${s.research_topic ? `<div style="font-size: 0.85rem; color: var(--color-text-secondary); margin-bottom: 8px;"><strong>Research:</strong> ${escHtml(s.research_topic)}</div>` : ''}
            ${s.enrollment_date ? `<div style="font-size: 0.8rem; color: var(--color-text-secondary);">Enrolled: ${escHtml(s.enrollment_date)}</div>` : ''}
            ${isPI ? `<div style="margin-top: 14px;">
              <button class="dash-btn-outline dash-btn-sm" onclick="window.dashApp.showResetPasswordModal(${s.id}, ${jsArg(s.name)})">Reset password</button>
            </div>` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }

  // ══════════════════════════════════════
  // ── PROFILE PAGE
  // ══════════════════════════════════════
  async function loadProfile() {
    const el = document.getElementById('page-profile');
    const data = await api(`/dashboard/${user.id}`);
    const p = data.profile || {};

    el.innerHTML = `
      <div class="dash-header">
        <h1>My Profile</h1>
        <p>Edit your dashboard and research information</p>
      </div>
      <div style="border: var(--border-light); background: white; padding: 32px; max-width: 640px;">
        <div style="display: flex; align-items: center; gap: 20px; margin-bottom: 32px; padding-bottom: 24px; border-bottom: var(--border-light);">
          <img style="width: 72px; height: 72px; border-radius: 50%; object-fit: cover; background: var(--color-warm-surface);" src="${user.photo_url || ''}" alt="${user.name}">
          <div>
            <div style="font-size: 1.25rem; font-weight: 600;">${user.name}</div>
            <div style="font-size: 0.85rem; color: var(--color-text-secondary);">${user.email}</div>
            <span class="badge badge-${user.role}" style="margin-top: 6px;">${user.role === 'pi' ? 'Principal Investigator' : 'Scholar'}</span>
          </div>
        </div>
        <form id="profileForm">
          <div class="dash-form-group"><label class="dash-form-label">Research Topic</label><textarea class="dash-input dash-textarea" id="profTopic">${p.research_topic || ''}</textarea></div>
          <div class="dash-form-group"><label class="dash-form-label">Enrollment Date</label><input class="dash-input" id="profEnrollment" type="date" value="${p.enrollment_date || ''}"></div>
          <div class="dash-form-group"><label class="dash-form-label">Current Experiments</label><textarea class="dash-input dash-textarea" id="profExperiments">${p.current_experiments || ''}</textarea></div>
          <div class="dash-form-group"><label class="dash-form-label">Notes</label><textarea class="dash-input dash-textarea" id="profNotes">${p.notes || ''}</textarea></div>
          <button type="submit" class="dash-btn">Save Changes</button>
        </form>
        <div style="margin-top: 32px; padding-top: 24px; border-top: var(--border-light);">
          <h3 style="font-family: var(--font-display); margin-bottom: 16px;">Change Password</h3>
          <form id="passwordForm">
            <div class="dash-form-group"><label class="dash-form-label">Current Password</label><input class="dash-input" id="currentPw" type="password"></div>
            <div class="dash-form-group"><label class="dash-form-label">New Password</label><input class="dash-input" id="newPw" type="password" minlength="6"></div>
            <button type="submit" class="dash-btn-outline">Change Password</button>
          </form>
        </div>
      </div>
    `;

    document.getElementById('profileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api(`/dashboard/${user.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          research_topic: document.getElementById('profTopic').value,
          enrollment_date: document.getElementById('profEnrollment').value,
          current_experiments: document.getElementById('profExperiments').value,
          notes: document.getElementById('profNotes').value
        })
      });
      alert('Profile saved!');
    });

    document.getElementById('passwordForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const result = await api('/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({
            currentPassword: document.getElementById('currentPw').value,
            newPassword: document.getElementById('newPw').value
          })
        });
        if (result.error) throw new Error(result.error);
        alert('Password changed!');
        document.getElementById('passwordForm').reset();
      } catch (err) {
        alert('Error: ' + err.message);
      }
    });
  } // <-- End of loadProfile

  // ══════════════════════════════════════
  // ── GLOBAL ACTIONS (exposed to window)
  // ══════════════════════════════════════
  window.dashApp = {
    closeModal, minimizeModal, restoreModal,

    async addStrain() {
      const organism = document.getElementById('newOrganism').value.trim();
      const vialId = document.getElementById('newVialId').value.trim();
      const shelf = document.getElementById('newShelf').value;
      if (!organism || !vialId) return alert('Vial ID and Organism are required.');
      if (!shelf) return alert('Please select a shelf location (Top Shelf or Below Top Shelf).');

      // Build location string: "-80°C / Top Shelf / Box W1, A1"
      const box = document.getElementById('newBox').value.trim();
      const grid = document.getElementById('newGrid').value.trim();
      let location = `-80°C / ${shelf}`;
      if (box) location += ` / ${box}`;
      if (grid) location += `, ${grid}`;

      const result = await api('/strains', {
        method: 'POST',
        body: JSON.stringify({
          Vial_ID: vialId,
          Organism: organism,
          Stock_Type: document.getElementById('newStockType').value,
          Freezer_Location: location,
          Phenotype_Notes: document.getElementById('newNotes').value
        })
      });
      if (result.error) return alert(result.error);
      closeModal();
      loadStock();
    },

    async showEditStrainModal(id) {
      const strain = await api(`/strains/${id}`);
      // Parse existing location to pre-fill fields
      const loc = strain.Freezer_Location || '';
      let editShelf = '', editBox = '', editGrid = '';
      if (loc.includes('Top Shelf') && !loc.includes('Below')) editShelf = 'Top Shelf';
      else if (loc.includes('Below Top Shelf')) editShelf = 'Below Top Shelf';
      // Extract box and grid from location string like "-80°C / Top Shelf / Box W1, A1"
      const locParts = loc.split('/').map(p => p.trim());
      if (locParts.length >= 3) {
        const boxGrid = locParts.slice(2).join('/').trim();
        const commaIdx = boxGrid.indexOf(',');
        if (commaIdx > -1) {
          editBox = boxGrid.substring(0, commaIdx).trim();
          editGrid = boxGrid.substring(commaIdx + 1).trim();
        } else {
          editBox = boxGrid;
        }
      }

      showModal('Edit Stock Vial', `
        <div class="dash-form-group"><label class="dash-form-label">Vial ID</label><input class="dash-input" value="${strain.Vial_ID}" disabled></div>
        <div class="dash-form-group"><label class="dash-form-label">Organism *</label><input class="dash-input" id="editOrganism" value="${strain.Organism}"></div>
        <div class="dash-form-group">
          <label class="dash-form-label">Stock Type *</label>
          <select class="dash-input" id="editStockType">
              <option value="Working" ${strain.Stock_Type === 'Working' ? 'selected' : ''}>Working Stock</option>
              <option value="Master" ${strain.Stock_Type === 'Master' ? 'selected' : ''}>Master Stock</option>
          </select>
        </div>
        <div class="dash-form-group"><label class="dash-form-label">Phenotype / Resistance Notes</label><textarea class="dash-input dash-textarea" id="editNotes">${strain.Phenotype_Notes || ''}</textarea></div>
        <fieldset style="border: var(--border-light); padding: 16px; margin-bottom: 20px;">
          <legend style="font-size: 0.7rem; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--color-text-secondary); padding: 0 8px;">Freezer Location (-80°C)</legend>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
            <div class="dash-form-group" style="margin-bottom: 0;">
              <label class="dash-form-label">Shelf</label>
              <select class="dash-input" id="editShelf">
                  <option value="">Select shelf...</option>
                  <option value="Top Shelf" ${editShelf === 'Top Shelf' ? 'selected' : ''}>Top Shelf</option>
                  <option value="Below Top Shelf" ${editShelf === 'Below Top Shelf' ? 'selected' : ''}>Below Top Shelf</option>
              </select>
            </div>
            <div class="dash-form-group" style="margin-bottom: 0;">
              <label class="dash-form-label">Box / Rack</label>
              <input class="dash-input" id="editBox" value="${editBox}">
            </div>
          </div>
          <div class="dash-form-group" style="margin-top: 12px; margin-bottom: 0;">
            <label class="dash-form-label">Grid Position</label>
            <input class="dash-input" id="editGrid" value="${editGrid}">
          </div>
        </fieldset>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Cancel</button>
         <button class="dash-btn" onclick="window.dashApp.editStrain('${strain.Vial_ID}')">Save Changes</button>`);
    },

    async editStrain(id) {
      const organism = document.getElementById('editOrganism').value.trim();
      if (!organism) return alert('Organism is required');
      const shelf = document.getElementById('editShelf').value;
      const box = document.getElementById('editBox').value.trim();
      const grid = document.getElementById('editGrid').value.trim();
      let location = '';
      if (shelf) {
        location = `-80°C / ${shelf}`;
        if (box) location += ` / ${box}`;
        if (grid) location += `, ${grid}`;
      }
      await api(`/strains/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          Organism: organism,
          Stock_Type: document.getElementById('editStockType').value,
          Freezer_Location: location,
          Phenotype_Notes: document.getElementById('editNotes').value
        })
      });
      closeModal();
      loadStock();
    },

    async checkoutStrain(id) {
      if (!confirm('Check out this strain?')) return;
      await api(`/strains/${id}/checkout`, { method: 'POST', body: JSON.stringify({}) });
      loadStock();
    },

    async checkinStrain(id) {
      const passage = prompt('Updated passage number (leave blank to skip):');
      await api(`/strains/${id}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ passage_number: passage ? parseInt(passage) : null })
      });
      // Refresh current page
      const activePage = document.querySelector('.dash-nav-item.active')?.dataset.page;
      loadPage(activePage || 'overview');
    },

    async showQR(id) {
      const data = await api(`/strains/${id}/qrcode`);
      showModal('QR Code Label', `
        <div class="qr-container">
          <img src="${data.qr}" alt="QR Code">
          <div class="qr-label">${data.strain_id}</div>
          <div class="qr-sublabel">${data.organism}</div>
          <div style="margin-top: 16px;"><button class="dash-btn-outline" onclick="window.print()">Print Label</button></div>
        </div>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Close</button>`);
    },

    async showHistory(id) {
      const logs = await api(`/strains/${id}/history`);
      const strain = await api(`/strains/${id}`);
      showModal(`History - ${strain.strain_id}`, `
        <p style="margin-bottom: 16px; color: var(--color-text-secondary);"><em>${strain.organism}</em></p>
        ${logs.length ? logs.map(l => `
          <div class="activity-item">
            <div class="activity-dot"></div>
            <div><div class="activity-text"><span class="badge badge-${l.action === 'checkout' ? 'in-use' : l.action === 'checkin' ? 'available' : l.action === 'depleted' ? 'depleted' : 'active'}">${l.action}</span> by ${l.user_name}</div>
            <div class="activity-time">${new Date(l.timestamp).toLocaleString()}${l.notes ? ' - ' + l.notes : ''}</div></div>
          </div>
        `).join('') : '<p style="color: var(--color-text-secondary);">No history yet.</p>'}
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Close</button>`);
    },

    async showAddProject() {
      const users = await api('/auth/users');
      const scholars = users.filter(u => u.role === 'scholar');
      showModal('Add New Project', `
        <div class="dash-form-group"><label class="dash-form-label">Project Title *</label><input class="dash-input" id="projTitle"></div>
        <div class="dash-form-group"><label class="dash-form-label">Funding Agency</label><input class="dash-input" id="projFunding" placeholder="e.g. DBT, DST-SERB, ICMR"></div>
        <div class="dash-form-group"><label class="dash-form-label">Description</label><textarea class="dash-input dash-textarea" id="projDesc"></textarea></div>
        <div class="dash-form-group"><label class="dash-form-label">Start Date</label><input class="dash-input" id="projStart" type="date"></div>
        <div class="dash-form-group"><label class="dash-form-label">End Date</label><input class="dash-input" id="projEnd" type="date"></div>
        <div class="dash-form-group"><label class="dash-form-label">Team Members</label>
          <div id="projMembers">${scholars.map(s => `<label style="display: block; padding: 6px 0; font-size: 0.9rem;"><input type="checkbox" value="${s.id}" style="margin-right: 8px;">${s.name}</label>`).join('')}</div>
        </div>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Cancel</button>
         <button class="dash-btn" onclick="window.dashApp.addProject()">Create Project</button>`);
    },

    async deleteStrain(id) {
      if (!confirm(`Are you sure you want to permanently delete strain "${id}"?\n\nThis action cannot be undone. Only the person who added this entry (or the PI) can delete it.`)) return;
      const result = await api(`/strains/${id}`, { method: 'DELETE' });
      if (result.error) return alert('Delete failed: ' + result.error);
      loadStock();
    },

    async deleteDoc(id) {
      if (!confirm('Are you sure you want to permanently delete this document?\n\nThis action cannot be undone.')) return;
      try {
        const result = await api(`/docs/${id}`, { method: 'DELETE' });
        if (result && result.error) {
          alert('Delete failed: ' + result.error);
          return;
        }
        loadDocs();
      } catch(e) {
        alert('Delete failed: ' + (e.message || 'Unknown error'));
      }
    },

    async addProject() {
      const title = document.getElementById('projTitle').value.trim();
      if (!title) return alert('Project title is required');
      const memberCheckboxes = document.querySelectorAll('#projMembers input:checked');
      const member_ids = Array.from(memberCheckboxes).map(cb => parseInt(cb.value));

      await api('/projects', {
        method: 'POST',
        body: JSON.stringify({
          title,
          funding_agency: document.getElementById('projFunding').value,
          description: document.getElementById('projDesc').value,
          start_date: document.getElementById('projStart').value,
          end_date: document.getElementById('projEnd').value,
          member_ids
        })
      });
      closeModal();
      loadProjects();
    },

    // ── Consumables Modal Actions ──
    showAddBoxModal() {
      showModal('Add New Consumable Box', `
        <div class="dash-form-group">
          <label class="dash-form-label">Item Type *</label>
          <select class="dash-input" id="newBoxType">
            ${consumableTypes.map(t => `<option value="${escHtml(t)}">${escHtml(t)}</option>`).join('')}
          </select>
        </div>
        <div class="dash-form-group">
          <label class="dash-form-label">Box Label *</label>
          <input class="dash-input" id="newBoxLabel" placeholder="e.g. Petri Box #3 (HiMedia, Mar 2026)">
        </div>
        <div class="dash-form-group">
          <label class="dash-form-label">Initial Quantity *</label>
          <input class="dash-input" id="newBoxQty" type="number" inputmode="numeric" min="1" placeholder="e.g. 200">
        </div>
        <p style="font-size: 0.8rem; color: var(--color-text-secondary); margin-top: 8px;">
          New boxes start <strong>locked</strong>. Use the <strong>Activate</strong> button to make them available for withdrawal.
        </p>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Cancel</button>
         <button class="dash-btn" onclick="window.dashApp.addBox()">Add Box</button>`);
    },

    async addBox() {
      const item_type = document.getElementById('newBoxType').value;
      const box_label = document.getElementById('newBoxLabel').value.trim();
      const initial_qty = document.getElementById('newBoxQty').value;
      if (!box_label) return alert('Box label is required.');
      if (!initial_qty || parseInt(initial_qty) <= 0) return alert('Enter a valid quantity.');
      const result = await api('/consumables/boxes', {
        method: 'POST',
        body: JSON.stringify({ item_type, box_label, initial_qty: parseInt(initial_qty) })
      });
      if (result.error) return alert(result.error);
      closeModal();
      refreshConsumables();
    },

    // The screen scholars use most, usually on a phone at the bench:
    // one-tap amounts first, keyboard only for unusual quantities.
    showWithdrawModal(boxId) {
      const box = consBoxCache.find(b => b.id === boxId);
      const unit = box ? (consumableUnits[box.item_type] || 'pcs') : 'pcs';
      const title = box ? `Withdraw - ${escHtml(box.item_type)}` : 'Withdraw from Box';

      showModal(title, `
        ${box ? `<p style="font-size: 0.85rem; color: var(--color-text-secondary); margin-bottom: 16px;">
          ${escHtml(box.box_label)} &middot; <strong>${box.current_qty} ${escHtml(unit)}</strong> left
        </p>` : ''}
        <div class="dash-form-group">
          <label class="dash-form-label">Quantity to withdraw *</label>
          <div class="qty-presets">
            ${[1, 2, 5, 10, 20].map(n => `<button type="button" class="qty-preset" data-qty="${n}">${n}</button>`).join('')}
          </div>
          <input class="dash-input" id="withdrawQty" type="number" inputmode="numeric" min="1"
                 ${box ? `max="${box.current_qty}"` : ''} placeholder="Or type an amount">
        </div>
        <div class="dash-form-group">
          <label class="dash-form-label">Purpose / Notes</label>
          <input class="dash-input" id="withdrawNotes" placeholder="e.g. Plating V. cholerae isolates">
        </div>
        <p style="font-size: 0.8rem; color: var(--color-text-secondary);">
          Timestamp is set automatically by the server. You cannot backdate entries.
        </p>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Cancel</button>
         <button class="dash-btn" onclick="window.dashApp.withdraw(${boxId})">Confirm Withdrawal</button>`);

      const qtyInput = document.getElementById('withdrawQty');
      const presets = [...document.querySelectorAll('.qty-preset')];
      const syncPresets = () => {
        presets.forEach(p => p.classList.toggle('selected', p.dataset.qty === qtyInput.value));
      };
      presets.forEach(p => p.addEventListener('click', () => {
        qtyInput.value = p.dataset.qty;
        syncPresets();
      }));
      qtyInput.addEventListener('input', syncPresets);
      qtyInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') window.dashApp.withdraw(boxId);
      });
    },

    async withdraw(boxId) {
      const qty = document.getElementById('withdrawQty').value;
      const notes = document.getElementById('withdrawNotes').value;
      if (!qty || parseInt(qty) <= 0) return alert('Enter a valid quantity.');
      const result = await api(`/consumables/${boxId}/withdraw`, {
        method: 'POST',
        body: JSON.stringify({ qty: parseInt(qty), notes })
      });
      if (result.error) return alert(result.error);
      closeModal();
      refreshConsumables();
    },

    // Physical stock count. Whatever is missing against the recorded quantity is
    // logged as untracked usage - items that left without a withdrawal entry.
    async showRecountModal(boxId) {
      let box = consBoxCache.find(b => b.id === boxId);
      if (!box) {
        const boxes = await api('/consumables?item_type=all');
        box = Array.isArray(boxes) ? boxes.find(b => b.id === boxId) : null;
      }
      if (!box) return alert('Box not found.');
      const unit = consumableUnits[box.item_type] || 'pcs';

      showModal(`Recount Stock - ${escHtml(box.box_label)}`, `
        <p style="font-size: 0.85rem; color: var(--color-text-secondary); margin-bottom: 16px;">
          Count what is physically in the box and enter it below. Anything missing against the
          recorded quantity is logged as <strong>used but not tracked</strong>.
        </p>
        <div style="display: flex; gap: 12px; margin-bottom: 20px;">
          <div style="flex: 1; background: var(--color-warm-surface); padding: 12px 14px; border-radius: 4px;">
            <div class="dash-form-label" style="margin-bottom: 4px;">Recorded now</div>
            <div style="font-size: 1.3rem; font-weight: 700;">${box.current_qty} <span style="font-size: 0.8rem; font-weight: 500; color: var(--color-text-secondary);">${escHtml(unit)}</span></div>
          </div>
          <div style="flex: 1; background: var(--color-warm-surface); padding: 12px 14px; border-radius: 4px;">
            <div class="dash-form-label" style="margin-bottom: 4px;">Box size</div>
            <div style="font-size: 1.3rem; font-weight: 700;">${box.initial_qty} <span style="font-size: 0.8rem; font-weight: 500; color: var(--color-text-secondary);">${escHtml(unit)}</span></div>
          </div>
        </div>
        <div class="dash-form-group">
          <label class="dash-form-label">Actual Count *</label>
          <input class="dash-input" id="recountQty" type="number" inputmode="numeric" min="0" max="${box.initial_qty}" placeholder="How many are actually in the box?">
        </div>
        <div id="recountGap" style="font-size: 0.85rem; margin-bottom: 20px; min-height: 20px;"></div>
        <div class="dash-form-group">
          <label class="dash-form-label">Note (optional)</label>
          <input class="dash-input" id="recountNotes" placeholder="e.g. Counted during monthly stock check">
        </div>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Cancel</button>
         <button class="dash-btn" onclick="window.dashApp.submitRecount(${boxId})">Save Count</button>`);

      // Live preview of the gap so the person counting sees the consequence before saving
      const qtyInput = document.getElementById('recountQty');
      const gapEl = document.getElementById('recountGap');
      qtyInput.addEventListener('input', () => {
        const counted = parseInt(qtyInput.value);
        if (Number.isNaN(counted)) { gapEl.innerHTML = ''; return; }
        const gap = box.current_qty - counted;
        if (counted < 0 || counted > box.initial_qty) {
          gapEl.innerHTML = `<span style="color: #DC2626;">Enter a number between 0 and ${box.initial_qty}.</span>`;
        } else if (gap > 0) {
          gapEl.innerHTML = `<span style="color: #DC2626; font-weight: 600;">${gap} ${escHtml(unit)} used but not tracked</span> will be recorded in the ledger.`;
        } else if (gap < 0) {
          gapEl.innerHTML = `<span style="color: #D19D2B; font-weight: 600;">${-gap} ${escHtml(unit)} more than recorded</span> - the count will be corrected upwards.`;
        } else {
          gapEl.innerHTML = `<span style="color: #2BA850; font-weight: 600;">Matches the recorded quantity.</span> The check is still logged.`;
        }
      });
      qtyInput.focus();
    },

    async submitRecount(boxId) {
      const raw = document.getElementById('recountQty').value;
      if (raw === '') return alert('Enter the number of items you counted.');
      const counted = parseInt(raw);
      if (Number.isNaN(counted) || counted < 0) return alert('Enter a valid count.');

      const result = await api(`/consumables/${boxId}/recount`, {
        method: 'POST',
        body: JSON.stringify({ counted_qty: counted, notes: document.getElementById('recountNotes').value })
      });
      if (result.error) return alert(result.error);

      closeModal();
      refreshConsumables();
      if (result.untracked > 0) alert(`${result.message}\n\nRecorded as untracked usage in the ledger.`);
    },

    showCorrectionModal(boxId) {
      showModal('Submit Correction', `
        <p style="font-size: 0.85rem; color: var(--color-text-secondary); margin-bottom: 16px;">
          Use this to fix mistakes. <strong>Positive</strong> number = return items. <strong>Negative</strong> number = remove more (e.g. breakage).
          <br>Entries cannot be edited or deleted - corrections create a new audit trail entry.
        </p>
        <div class="dash-form-group">
          <label class="dash-form-label">Correction Quantity *</label>
          <input class="dash-input" id="corrQty" type="number" inputmode="numeric" placeholder="e.g. -3 (broke 3) or +5 (return 5)">
        </div>
        <div class="dash-form-group">
          <label class="dash-form-label">Reason (required) *</label>
          <input class="dash-input" id="corrNotes" placeholder="e.g. Accidentally broke 3 plates during autoclaving">
        </div>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Cancel</button>
         <button class="dash-btn" onclick="window.dashApp.submitCorrection(${boxId})">Submit Correction</button>`);
    },

    async submitCorrection(boxId) {
      const qty = document.getElementById('corrQty').value;
      const notes = document.getElementById('corrNotes').value.trim();
      if (!qty || parseInt(qty) === 0) return alert('Correction quantity cannot be 0.');
      if (!notes) return alert('You must provide a reason for the correction.');
      const result = await api(`/consumables/${boxId}/correction`, {
        method: 'POST',
        body: JSON.stringify({ qty: parseInt(qty), notes })
      });
      if (result.error) return alert(result.error);
      closeModal();
      refreshConsumables();
    },

    // ── PI: reset a scholar's password ──
    // Hands out a one-time temporary password; the API sets must_change_password,
    // so the scholar is forced to choose their own at next login.
    showResetPasswordModal(userId, name) {
      showModal(`Reset password - ${escHtml(name)}`, `
        <p style="font-size: 0.85rem; color: var(--color-text-secondary); margin-bottom: 16px;">
          This replaces ${escHtml(name)}'s password with a temporary one. They must set their own
          password the next time they log in, and the temporary one stops working then.
        </p>
        <div class="dash-form-group">
          <label class="dash-form-label">Temporary password *</label>
          <div style="display: flex; gap: 8px;">
            <input class="dash-input" id="resetPwValue" minlength="8" value="${escHtml(makeTempPassword())}" style="flex: 1; font-family: ui-monospace, monospace;">
            <button class="dash-btn-outline dash-btn-sm" onclick="document.getElementById('resetPwValue').value = window.dashApp.makeTempPassword()">New</button>
          </div>
          <p style="font-size: 0.75rem; color: var(--color-text-secondary); margin-top: 6px;">
            At least 8 characters. Edit it if you prefer something easier to read out.
          </p>
        </div>
        <div id="resetPwResult"></div>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Cancel</button>
         <button class="dash-btn" id="resetPwConfirm" onclick="window.dashApp.resetUserPassword(${userId}, ${jsArg(name)})">Reset password</button>`);
    },

    makeTempPassword,

    async resetUserPassword(userId, name) {
      const input = document.getElementById('resetPwValue');
      const newPassword = input.value.trim();
      if (newPassword.length < 8) return alert('Password must be at least 8 characters.');

      const result = await api('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ userId, newPassword })
      });
      if (result.error) return alert(result.error);

      // Keep the modal open: the password is shown only once, so it must be read or copied now.
      input.disabled = true;
      const confirmBtn = document.getElementById('resetPwConfirm');
      if (confirmBtn) confirmBtn.remove();
      document.getElementById('resetPwResult').innerHTML = `
        <div style="background: rgba(43,168,80,0.08); border: 1px solid rgba(43,168,80,0.35); border-radius: 8px; padding: 16px;">
          <div style="font-weight: 600; margin-bottom: 10px;">Password reset for ${escHtml(name)}</div>
          <div style="font-size: 0.85rem; color: var(--color-text-secondary); margin-bottom: 10px;">
            Give them this temporary password in person. It is not shown again.
          </div>
          <div style="display: flex; gap: 8px; align-items: center;">
            <code style="flex: 1; background: white; border: var(--border-light); border-radius: 6px; padding: 12px; font-size: 1rem; letter-spacing: 0.04em; word-break: break-all;">${escHtml(newPassword)}</code>
            <button class="dash-btn-outline dash-btn-sm" onclick="window.dashApp.copyText(${jsArg(newPassword)}, this)">Copy</button>
          </div>
        </div>`;
    },

    async copyText(text, btn) {
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = 'Copied';
        setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
      } catch (e) {
        // Clipboard needs a secure context and permission; selecting the text still works.
        alert('Could not copy automatically - select the password and copy it manually.');
      }
    },

    // Rename a box. `archiveScope` is null when renaming from the main list;
    // from the archive it carries the item type ('' for the lab-wide archive)
    // so that view can be reopened afterwards.
    showRenameBoxModal(boxId, currentLabel, archiveScope = null) {
      showModal('Rename Box', `
        <div class="dash-form-group">
          <label class="dash-form-label">Box Label *</label>
          <input class="dash-input" id="renameBoxLabel" maxlength="100" value="${escHtml(currentLabel)}">
        </div>
        <p style="font-size: 0.8rem; color: var(--color-text-secondary);">
          The rename is recorded in this box's ledger, so earlier entries stay traceable.
        </p>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Cancel</button>
          <button class="dash-btn" onclick="window.dashApp.renameBox(${boxId}, ${archiveScope === null ? 'null' : jsArg(archiveScope)})">Save</button>`);
      const input = document.getElementById('renameBoxLabel');
      input.focus();
      input.select();
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') window.dashApp.renameBox(boxId, archiveScope);
      });
    },

    async renameBox(boxId, archiveScope = null) {
      const newLabel = document.getElementById('renameBoxLabel').value.trim();
      if (!newLabel) return alert('Box label cannot be empty.');

      const result = await api(`/consumables/${boxId}/label`, {
        method: 'PATCH',
        body: JSON.stringify({ box_label: newLabel })
      });
      if (result.error) return alert(result.error);

      closeModal();
      refreshConsumables();
      if (archiveScope !== null) window.dashApp.showArchive(archiveScope || undefined);
    },

    // Used-up boxes are kept out of the main list - they live here.
    // Pass an item type to scope the archive, or nothing for every item.
    async showArchive(itemType) {
      const all = await api(`/consumables?item_type=${encodeURIComponent(itemType || 'all')}`);
      const used = all.filter(b => b.status === 'empty');
      const scoped = !!itemType;

      const totalUnits = used.reduce((sum, b) => sum + b.initial_qty, 0);
      const unitLabel = scoped ? (consumableUnits[itemType] || 'pcs') : 'units';

      showModal(scoped ? `Archive - ${escHtml(itemType)}` : 'Archive - All Used-Up Boxes', `
        <p style="font-size: 0.85rem; color: var(--color-text-secondary); margin-bottom: 16px;">
          ${used.length} box${used.length !== 1 ? 'es' : ''} fully consumed
          &middot; ${totalUnits} ${escHtml(unitLabel)} used in total.
          Ledger history is kept for every archived box.
        </p>
        <div style="max-height: 420px; overflow-y: auto;">
        ${used.length ? `<table class="dash-table" style="font-size: 0.85rem;">
          <thead><tr>
            <th>Box Label</th>${scoped ? '' : '<th>Item Type</th>'}
            <th>Size</th><th>Added</th><th>Used Up</th><th></th>
          </tr></thead>
          <tbody>${used.map(b => `<tr>
            <td><strong>${escHtml(b.box_label)}</strong></td>
            ${scoped ? '' : `<td>${escHtml(b.item_type)}</td>`}
            <td>${b.initial_qty} ${escHtml(consumableUnits[b.item_type] || 'pcs')}</td>
            <td style="white-space: nowrap;">${new Date(b.added_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
            <td style="white-space: nowrap;">${b.emptied_at ? new Date(b.emptied_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'}</td>
            <td style="white-space: nowrap; text-align: right;">
              <button class="dash-btn-outline cons-btn-sm" onclick="window.dashApp.showBoxLedger(${b.id}, ${jsArg(b.box_label)})">Ledger</button>
              ${isBoxManager ? `<button class="dash-btn-outline cons-btn-sm" style="margin-left: 4px;" onclick="window.dashApp.showRenameBoxModal(${b.id}, ${jsArg(b.box_label)}, ${jsArg(itemType || '')})">Rename</button>` : ''}
              ${isBoxManager ? `<button class="dash-btn-outline cons-btn-sm" style="color: #DC2626; border-color: rgba(220,38,38,0.3); margin-left: 4px;" onclick="window.dashApp.deleteBox(${b.id}, ${jsArg(b.box_label)}, true)">Delete</button>` : ''}
            </td>
          </tr>`).join('')}</tbody>
        </table>` : '<p style="color: var(--color-text-secondary);">Nothing archived yet.</p>'}
        </div>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Close</button>`);
    },

    async showBoxLedger(boxId, boxLabel) {
      const logs = await api(`/consumables/${boxId}/ledger`);
      const actionBadge = (l) => {
        if (l.action === 'withdraw') return 'badge-in-use';
        if (l.action === 'return') return 'badge-available';
        if (l.action === 'correction') return 'badge-depleted';
        if (l.action === 'recount') return l.qty > 0 ? 'badge-depleted' : 'badge-active';
        return 'badge-active';
      };
      // A recount that found a gap is untracked usage - the notes spell out the direction
      const actionLabel = (l) => l.action === 'rename' ? 'renamed'
        : l.action === 'recount' ? (l.qty > 0 ? 'untracked' : 'recount')
        : l.action;
      const qtyCell = (l) => {
        if (l.action === 'rename' || l.qty === 0) return '-';
        if (l.action === 'recount') return String(l.qty);
        return (l.action === 'withdraw' || l.action === 'correction' ? '-' : '+') + l.qty;
      };
      showModal(`Ledger - ${escHtml(boxLabel)}`, `
        <div style="max-height: 400px; overflow-y: auto;">
        ${logs.length ? `<table class="dash-table" style="font-size: 0.85rem;">
          <thead><tr><th>Time</th><th>Action</th><th>Qty</th><th>After</th><th>By</th><th>Notes</th></tr></thead>
          <tbody>${logs.map(l => `<tr>
            <td style="font-size: 0.75rem; white-space: nowrap;">${new Date(l.timestamp).toLocaleString()}</td>
            <td><span class="badge ${actionBadge(l)}">${actionLabel(l)}</span></td>
            <td>${qtyCell(l)}</td>
            <td><strong>${l.qty_after}</strong></td>
            <td style="font-size: 0.8rem;">${escHtml(l.user_name)}</td>
            <td style="font-size: 0.8rem;">${escHtml(l.notes) || "-"}</td>
          </tr>`).join('')}</tbody>
        </table>` : '<p style="color: var(--color-text-secondary);">No entries yet.</p>'}
        </div>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Close</button>`);
    },

    async showFullLedger() {
      const typeVal = document.getElementById('consTypeFilter')?.value || 'all';
      const logs = await api(`/consumables/ledger/all?item_type=${encodeURIComponent(typeVal)}`);
      const actionBadge = (l) => {
        if (l.action === 'withdraw') return 'badge-in-use';
        if (l.action === 'return') return 'badge-available';
        if (l.action === 'correction') return 'badge-depleted';
        if (l.action === 'recount') return l.qty > 0 ? 'badge-depleted' : 'badge-active';
        return 'badge-active';
      };
      // A recount that found a gap is untracked usage - the notes spell out the direction
      const actionLabel = (l) => l.action === 'rename' ? 'renamed'
        : l.action === 'recount' ? (l.qty > 0 ? 'untracked' : 'recount')
        : l.action;
      const qtyCell = (l) => {
        if (l.action === 'rename' || l.qty === 0) return '-';
        if (l.action === 'recount') return String(l.qty);
        return (l.action === 'withdraw' || l.action === 'correction' ? '-' : '+') + l.qty;
      };
      showModal('Full Consumables Ledger', `
        <p style="font-size: 0.8rem; color: var(--color-text-secondary); margin-bottom: 12px;">Last 200 entries. All entries are permanent and cannot be edited or deleted.</p>
        <div style="max-height: 450px; overflow-y: auto;">
        ${logs.length ? `<table class="dash-table" style="font-size: 0.8rem;">
          <thead><tr><th>Time</th><th>Item</th><th>Box</th><th>Action</th><th>Qty</th><th>After</th><th>By</th><th>Notes</th></tr></thead>
          <tbody>${logs.map(l => `<tr>
            <td style="font-size: 0.7rem; white-space: nowrap;">${new Date(l.timestamp).toLocaleString()}</td>
            <td style="font-size: 0.75rem;">${escHtml(l.item_type)}</td>
            <td style="font-size: 0.75rem;">${escHtml(l.box_label)}</td>
            <td><span class="badge ${actionBadge(l)}">${actionLabel(l)}</span></td>
            <td>${qtyCell(l)}</td>
            <td><strong>${l.qty_after}</strong></td>
            <td style="font-size: 0.75rem;">${escHtml(l.user_name)}</td>
            <td style="font-size: 0.75rem;">${escHtml(l.notes) || "-"}</td>
          </tr>`).join('')}</tbody>
        </table>` : '<p style="color: var(--color-text-secondary);">No entries yet.</p>'}
        </div>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Close</button>`);
    },

    async markBoxEmpty(boxId) {
      if (!confirm('Mark this box as empty? The next queued box will become active (FIFO).')) return;
      const result = await api(`/consumables/${boxId}/mark-empty`, { method: 'POST', body: JSON.stringify({}) });
      if (result.error) return alert(result.error);
      refreshConsumables();
    },

    async deleteBox(boxId, boxLabel, fromArchive) {
      if (!confirm(`Permanently delete box "${boxLabel}" and ALL its ledger entries?\n\nThis action cannot be undone.`)) return;
      const result = await api(`/consumables/${boxId}`, { method: 'DELETE' });
      if (result.error) return alert('Delete failed: ' + result.error);
      refreshConsumables();
      // Deleted from inside the archive modal - close it so the list can't go stale
      if (fromArchive) closeModal();
    },

    async toggleBox(boxId) {
      const result = await api(`/consumables/${boxId}/toggle`, { method: 'POST', body: JSON.stringify({}) });
      if (result.error) return alert(result.error);
      refreshConsumables();
    },

    async showManageTypes() {
      const types = await api('/consumables/types');
      showModal('Manage Item Types', `
        <p style="font-size: 0.85rem; color: var(--color-text-secondary); margin-bottom: 16px;">
          Add or remove consumable item types. Types with existing boxes cannot be deleted.
        </p>
        <div style="display: flex; gap: 8px; margin-bottom: 16px;">
          <input class="dash-input" id="newTypeName" placeholder="New type name (e.g. Gloves Box)" style="flex:1;">
          <input class="dash-input" id="newTypeUnit" placeholder="Unit (pcs)" style="width: 80px;">
          <button class="dash-btn" onclick="window.dashApp.addItemType()">Add</button>
        </div>
        <div id="typesList" style="max-height: 50vh; overflow-y: auto; border: var(--border-light); border-radius: 4px;">
          ${types.map(t => `
            <div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; border-bottom: 1px solid var(--color-warm-border, #e5e1dc);">
              <div>
                <strong>${escHtml(t.name)}</strong>
                <span style="font-size: 0.75rem; color: var(--color-text-secondary); margin-left: 8px;">(${escHtml(t.unit || 'pcs')})</span>
              </div>
              <button class="dash-btn-outline" style="padding: 4px 10px; font-size: 0.7rem; color: #dc2626; border-color: rgba(220,38,38,0.3);" onclick="window.dashApp.deleteItemType(${t.id}, ${jsArg(t.name)})">Remove</button>
            </div>
          `).join('')}
        </div>
      `, `<button class="dash-btn-outline" onclick="window.dashApp.closeModal()">Close</button>`);
    },

    async addItemType() {
      const name = document.getElementById('newTypeName').value.trim();
      const unit = document.getElementById('newTypeUnit').value.trim() || 'pcs';
      if (!name) return alert('Enter a type name.');
      const result = await api('/consumables/types', {
        method: 'POST',
        body: JSON.stringify({ name, unit })
      });
      if (result.error) return alert(result.error);
      // Refresh the modal and the types list
      await loadConsumableTypes();
      window.dashApp.showManageTypes();
    },

    async deleteItemType(id, name) {
      if (!confirm(`Delete item type "${name}"?`)) return;
      const result = await api(`/consumables/types/${id}`, { method: 'DELETE' });
      if (result.error) return alert(result.error);
      await loadConsumableTypes();
      window.dashApp.showManageTypes();
    }
  };

  // ── Initial Load ──
  handleHash();
  if (!window.location.hash) loadOverview();
})();
