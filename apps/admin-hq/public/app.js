// ClearDeal Hub — Private Command HQ script.
// Plain JavaScript. No external libraries.
// Auth: the admin secret is kept in memory and sent as X-Admin-Secret.
// Demo requires an explicit localhost preview.

(function () {
  'use strict';

  var config = window.HITL_CONFIG || {};
  var API_BASE = typeof config.API_BASE === 'string' ? config.API_BASE.replace(/\/+$/, '') : '';
  var DEMO = location.hostname === 'localhost' && location.search === '?demo' && !API_BASE;
  var TOKEN_KEY = 'hitl_hq_token';
  var STREAMS = ['AFFILIATE', 'CONTENT', 'B2B', 'POD', 'ARBITRAGE'];
  var STREAM_META = {
    AFFILIATE: { label: 'Affiliate', icon: '\uD83D\uDD17' },
    CONTENT: { label: 'Content', icon: '\uD83C\uDFAC' },
    B2B: { label: 'B2B', icon: '\uD83C\uDFE2' },
    POD: { label: 'Print-on-Demand', icon: '\uD83D\uDCE6' },
    ARBITRAGE: { label: 'Arbitrage', icon: '\u2696\uFE0F' },
  };

  var state = {
    token: '',
    activeTab: 'radar',
    agents: [],
    approvals: [],
    orders: [],
    deadLetters: [],
    ledgerEntries: [],
    ledgerTotals: [],
    updatedAt: null,
  };

  // ---------------------------------------------------------------------------
  // DOM references
  // ---------------------------------------------------------------------------

  var loginView = document.getElementById('login-view');
  var appView = document.getElementById('app-view');
  var loginForm = document.getElementById('login-form');
  var secretInput = document.getElementById('admin-secret');
  var loginError = document.getElementById('login-error');
  var loginSubmit = document.getElementById('login-submit');
  var loginSubmitLabel = document.getElementById('login-submit-label');
  var demoBanner = document.getElementById('demo-banner');
  var demoBadge = document.getElementById('demo-badge');
  var updatedAtEl = document.getElementById('updated-at');
  var refreshButton = document.getElementById('refresh-button');
  var lockButton = document.getElementById('lock-button');
  var runDealScan = document.getElementById('run-deal-scan');
  var runDealScanLabel = document.getElementById('run-deal-scan-label');
  var globalError = document.getElementById('global-error');
  var tabNav = document.getElementById('tab-nav');
  var tabButtons = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));
  var panels = Array.prototype.slice.call(document.querySelectorAll('[role="tabpanel"]'));
  var approvalsBadge = document.getElementById('approvals-badge');
  var healthSummary = document.getElementById('health-summary');
  var agentsGrid = document.getElementById('agents-grid');
  var approvalsList = document.getElementById('approvals-list');
  var ordersCount = document.getElementById('orders-count');
  var ordersTableWrap = document.getElementById('orders-table-wrap');
  var dlqCount = document.getElementById('dlq-count');
  var dlqTableWrap = document.getElementById('dlq-table-wrap');
  var ledgerCards = document.getElementById('ledger-cards');
  var ledgerForm = document.getElementById('ledger-form');
  var ledgerError = document.getElementById('ledger-error');
  var ledgerSubmit = document.getElementById('ledger-submit');
  var ledgerSubmitLabel = document.getElementById('ledger-submit-label');
  var ledgerTableWrap = document.getElementById('ledger-table-wrap');
  var ledgerCount = document.getElementById('ledger-count');
  var toastEl = document.getElementById('toast');

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value).replace(
      /[&<>"']/g,
      function (ch) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
      },
    );
  }

  function formatMoney(amount, currency) {
    var value = Number(amount);
    if (!Number.isFinite(value)) return '\u2014';
    try {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: currency || 'USD',
      }).format(value);
    } catch (error) {
      return value.toFixed(2) + ' ' + (currency || 'USD');
    }
  }

  function formatDateTime(iso) {
    var date = new Date(iso);
    if (isNaN(date.getTime())) return '\u2014';
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function relativeTime(iso) {
    var time = new Date(iso).getTime();
    if (!Number.isFinite(time)) return 'unknown time';
    var diff = Date.now() - time;
    var abs = Math.abs(diff);
    if (abs < 45000) return 'just now';
    var suffix = diff >= 0 ? 'ago' : 'from now';
    var minutes = Math.round(abs / 60000);
    if (minutes < 60) return minutes + ' min ' + suffix;
    var hours = Math.round(minutes / 60);
    if (hours < 24) return hours + ' h ' + suffix;
    return Math.round(hours / 24) + ' d ' + suffix;
  }

  function timeoutSignal(ms) {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      return AbortSignal.timeout(ms);
    }
    return undefined;
  }

  function statusPill(status) {
    var value = String(status || 'RED');
    var classes = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ';
    if (value === 'GREEN') {
      classes += 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30';
    } else if (value === 'YELLOW') {
      classes += 'bg-amber-500/15 text-amber-300 ring-amber-500/30';
    } else {
      classes += 'bg-rose-500/15 text-rose-300 ring-rose-500/30';
    }
    return '<span class="' + classes + '">' + escapeHtml(value) + '</span>';
  }

  function orderStatusPill(status) {
    var value = String(status || 'NEW');
    var classes = 'inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ';
    if (value === 'NEW') classes += 'bg-sky-500/15 text-sky-300 ring-sky-500/30';
    else if (value === 'QUOTED') classes += 'bg-amber-500/15 text-amber-300 ring-amber-500/30';
    else if (value === 'APPROVED' || value === 'FULFILLED') classes += 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30';
    else if (value === 'CANCELLED') classes += 'bg-rose-500/15 text-rose-300 ring-rose-500/30';
    else classes += 'bg-slate-500/15 text-slate-300 ring-slate-500/30';
    return '<span class="' + classes + '">' + escapeHtml(value) + '</span>';
  }

  function streamBadge(stream) {
    return '<span class="inline-flex rounded-full bg-indigo-500/15 px-2.5 py-1 text-[11px] font-bold text-indigo-300 ring-1 ring-inset ring-indigo-500/30">' + escapeHtml(stream) + '</span>';
  }

  function emptyState(icon, title, text) {
    return (
      '<div class="flex flex-col items-center justify-center px-6 py-10 text-center">' +
      '<div class="text-2xl" aria-hidden="true">' + icon + '</div>' +
      '<p class="mt-2 text-sm font-semibold text-slate-200">' + escapeHtml(title) + '</p>' +
      '<p class="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">' + escapeHtml(text) + '</p>' +
      '</div>'
    );
  }

  var toastTimer = null;
  function showToast(message, kind) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.className =
      'pointer-events-none fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border px-4 py-3 text-sm shadow-xl ' +
      (kind === 'error'
        ? 'border-rose-500/40 bg-rose-950 text-rose-100'
        : 'border-emerald-500/40 bg-emerald-950 text-emerald-100');
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, 4000);
  }

  function setGlobalError(message) {
    if (!globalError) return;
    if (message) {
      globalError.textContent = message;
      globalError.hidden = false;
    } else {
      globalError.textContent = '';
      globalError.hidden = true;
    }
  }

  // ---------------------------------------------------------------------------
  // API
  // ---------------------------------------------------------------------------

  async function apiRequest(path, options) {
    options = options || {};
    var headers = { accept: 'application/json', 'X-Admin-Secret': state.token };
    if (options.body !== undefined) headers['content-type'] = 'application/json';

    var response = await fetch(API_BASE + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: timeoutSignal(15000),
    });

    var text = await response.text();
    var data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (error) {
      data = null;
    }

    if (!response.ok) {
      var message =
        (data && (data.error || (Array.isArray(data.details) && data.details.join(' ')))) ||
        'Request failed (HTTP ' + response.status + ').';
      var apiError = new Error(message);
      apiError.status = response.status;
      throw apiError;
    }
    return data;
  }

  // ---------------------------------------------------------------------------
  // Demo data (used only when API_BASE is empty)
  // ---------------------------------------------------------------------------

  function makeDemoData() {
    var now = Date.now();
    function ago(minutes) {
      return new Date(now - minutes * 60000).toISOString();
    }

    var agents = [
      { agent_id: '01_scout', status: 'GREEN', last_heartbeat: ago(1), error_count: 0, circuit_state: 'CLOSED', last_error: null },
      { agent_id: '02_compliance_filter', status: 'GREEN', last_heartbeat: ago(2), error_count: 0, circuit_state: 'CLOSED', last_error: null },
      { agent_id: '03_content_drafter', status: 'YELLOW', last_heartbeat: ago(4), error_count: 1, circuit_state: 'CLOSED', last_error: 'Draft request timed out. Retrying.' },
      { agent_id: '04_deal_arbitrage', status: 'GREEN', last_heartbeat: ago(3), error_count: 0, circuit_state: 'CLOSED', last_error: null },
      { agent_id: '05_quote_drafter', status: 'RED', last_heartbeat: ago(22), error_count: 3, circuit_state: 'OPEN', last_error: 'Quote service returned HTTP 500.' },
      { agent_id: '06_watchdog_radar', status: 'GREEN', last_heartbeat: ago(1), error_count: 0, circuit_state: 'CLOSED', last_error: null },
    ];

    var approvals = [
      {
        id: 'demo-post-1',
        type: 'POST',
        title: 'Instagram post: 3 workspace deals under $250',
        payload: {
          platform: 'instagram',
          caption: 'Three workspace upgrades under $250. Prices checked today.',
          flags: { hasPrivacyPolicyLink: true, hasTermsLink: true },
        },
        compliance_status: 'PASSED',
        status: 'PENDING',
        created_at: ago(12),
        decided_at: null,
      },
      {
        id: 'demo-deal-1',
        type: 'DEAL',
        title: 'Deal: 27-inch 4K USB-C monitor at $279',
        payload: {
          product_name: '27-inch 4K USB-C Monitor',
          cheapest_price: 279,
          avg_price: 349,
          source_name: 'Trusted Electronics Retailer',
          affiliate_url: 'https://example.com/deals/4k-monitor',
        },
        compliance_status: 'PASSED',
        status: 'PENDING',
        created_at: ago(25),
        decided_at: null,
      },
      {
        id: 'demo-quote-1',
        type: 'QUOTE',
        title: 'Quote: B2B automation for a 5-person agency',
        payload: {
          customer_name: 'Maya Chen',
          service_type: 'B2B Automation',
          quote_amount: 1200,
          currency: 'USD',
          scope: 'Lead intake form to CRM sync',
        },
        compliance_status: 'PASSED',
        status: 'PENDING',
        created_at: ago(48),
        decided_at: null,
      },
      {
        id: 'demo-reply-1',
        type: 'REPLY',
        title: 'Reply to lead: custom tote bag order',
        payload: {
          channel: 'email',
          to: 'sam@example.com',
          body: 'Thanks for your request. Here are the options and next steps.',
        },
        compliance_status: 'PASSED',
        status: 'PENDING',
        created_at: ago(70),
        decided_at: null,
      },
    ];

    var orders = [
      {
        id: 'demo-order-1',
        customer_name: 'Maya Chen',
        contact: 'maya@example.com',
        service_type: 'B2B Automation',
        request_details: 'Connect our lead intake form to the CRM and send a weekly summary.',
        quote_amount: 1200,
        supplier_cost: 150,
        status: 'QUOTED',
      },
      {
        id: 'demo-order-2',
        customer_name: 'Sam Rivera',
        contact: '@samrivera',
        service_type: 'Print-on-Demand & Custom Order',
        request_details: '50 custom tote bags with a one-color logo for a local event.',
        quote_amount: null,
        supplier_cost: null,
        status: 'NEW',
      },
      {
        id: 'demo-order-3',
        customer_name: 'Lee Park',
        contact: 'lee@example.com',
        service_type: 'Design & Content',
        request_details: 'Six social graphics and captions for a product launch.',
        quote_amount: 450,
        supplier_cost: 60,
        status: 'APPROVED',
      },
    ];

    var deadLetters = [
      {
        id: 'demo-dlq-1',
        agent_id: '05_quote_drafter',
        task_payload_json: '{"order_id":"demo-order-2","action":"draft_quote"}',
        error_reason: 'Quote service returned HTTP 500.',
        retry_count: 0,
        created_at: ago(22),
      },
      {
        id: 'demo-dlq-2',
        agent_id: '03_content_drafter',
        task_payload_json: '{"approval_id":"demo-post-1","action":"draft_caption"}',
        error_reason: 'Draft request timed out.',
        retry_count: 1,
        created_at: ago(35),
      },
    ];

    var ledgerEntries = [
      { id: 'demo-ledger-1', stream: 'AFFILIATE', amount: 184.2, currency: 'USD', notes: 'Affiliate payout - October', logged_at: ago(60 * 24 * 12) },
      { id: 'demo-ledger-2', stream: 'AFFILIATE', amount: 92.5, currency: 'USD', notes: 'Affiliate payout - November', logged_at: ago(60 * 24 * 3) },
      { id: 'demo-ledger-3', stream: 'CONTENT', amount: 450, currency: 'USD', notes: 'Sponsored post - workspace guide', logged_at: ago(60 * 24 * 5) },
      { id: 'demo-ledger-4', stream: 'B2B', amount: 1200, currency: 'USD', notes: 'Automation setup - milestone 1', logged_at: ago(60 * 24 * 2) },
      { id: 'demo-ledger-5', stream: 'B2B', amount: -150, currency: 'USD', notes: 'Payout: automation tool licence', logged_at: ago(60 * 24) },
      { id: 'demo-ledger-6', stream: 'POD', amount: 320, currency: 'USD', notes: 'Custom tote batch - deposit', logged_at: ago(60 * 30) },
      { id: 'demo-ledger-7', stream: 'ARBITRAGE', amount: 75, currency: 'USD', notes: 'Price difference flip - desk lamp', logged_at: ago(60 * 20) },
    ];

    return {
      agents: agents,
      approvals: approvals,
      orders: orders,
      deadLetters: deadLetters,
      ledgerEntries: ledgerEntries,
    };
  }

  function computeTotals(entries) {
    var map = {};
    entries.forEach(function (entry) {
      var key = entry.stream + '|' + entry.currency;
      if (!map[key]) {
        map[key] = { stream: entry.stream, currency: entry.currency, total: 0, entry_count: 0 };
      }
      map[key].total += Number(entry.amount) || 0;
      map[key].entry_count += 1;
    });
    return Object.keys(map).map(function (key) {
      var row = map[key];
      row.total = Math.round(row.total * 100) / 100;
      return row;
    });
  }

  // ---------------------------------------------------------------------------
  // Login / lock
  // ---------------------------------------------------------------------------

  function showLoginError(message) {
    if (!loginError) return;
    if (message) {
      loginError.textContent = message;
      loginError.hidden = false;
    } else {
      loginError.textContent = '';
      loginError.hidden = true;
    }
  }

  function setLoginBusy(isBusy) {
    if (loginSubmit) loginSubmit.disabled = isBusy;
    if (loginSubmitLabel) loginSubmitLabel.textContent = isBusy ? 'Checking\u2026' : 'Unlock HQ';
  }

  function unlock(token) {
    state.token = token;
    if (secretInput) secretInput.value = '';
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch (error) {
      // sessionStorage can be blocked. The dashboard still works for this page load.
    }
    showLoginError('');
    if (loginView) loginView.classList.add('hidden');
    if (appView) appView.classList.remove('hidden');
    if (demoBadge) demoBadge.classList.toggle('hidden', !DEMO);
    loadAll();
  }

  function lock(message) {
    state.token = '';
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch (error) {
      // Ignore storage errors.
    }
    if (appView) appView.classList.add('hidden');
    if (loginView) loginView.classList.remove('hidden');
    if (secretInput) {
      secretInput.value = '';
      secretInput.focus();
    }
    showLoginError(message || '');
  }

  if (loginForm) {
    loginForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      showLoginError('');
      var token = secretInput ? secretInput.value.trim() : '';
      if (!token) {
        showLoginError('Enter the admin secret.');
        return;
      }
      if (DEMO) {
        unlock(token);
        return;
      }
      setLoginBusy(true);
      state.token = token;
      try {
        await apiRequest('/api/hq/approvals?limit=1');
        unlock(token);
      } catch (error) {
        state.token = '';
        showLoginError(
          error.status === 401
            ? 'Wrong admin secret. Try again.'
            : 'Could not reach the API. ' + error.message,
        );
      } finally {
        setLoginBusy(false);
      }
    });
  }

  if (lockButton) {
    lockButton.addEventListener('click', function () {
      lock('');
    });
  }

  if (refreshButton) {
    refreshButton.addEventListener('click', async function () {
      refreshButton.disabled = true;
      await loadAll();
      refreshButton.disabled = false;
    });
  }

  if (runDealScan) {
    runDealScan.addEventListener('click', async function () {
      if (DEMO) {
        showToast('Demo mode: connect the API to run the deal agent.', 'error');
        return;
      }
      runDealScan.disabled = true;
      if (runDealScanLabel) runDealScanLabel.textContent = 'Running scan\u2026';
      try {
        var data = await apiRequest('/api/hq/agents/deal-arbitrage/run', { method: 'POST' });
        var result = (data && data.result) || {};
        var feed = (data && data.feed) || {};
        var message =
          'Deal scan (' +
          (feed.source === 'live' ? 'live feed' : 'sample feed') +
          '): ' +
          (result.pending_count || 0) +
          ' queued, ' +
          (result.blocked_count || 0) +
          ' blocked, ' +
          (result.failed_count || 0) +
          ' failed.';
        await loadAll();
        showToast(message, (result.failed_count || 0) > 0 ? 'error' : 'success');
      } catch (error) {
        if (error.status === 401) {
          lock('Your session is locked. Enter the admin secret again.');
          return;
        }
        showToast('Deal scan failed: ' + error.message, 'error');
      } finally {
        runDealScan.disabled = false;
        if (runDealScanLabel) runDealScanLabel.textContent = 'Run deal scan';
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Tabs
  // ---------------------------------------------------------------------------

  function setActiveTab(tab) {
    state.activeTab = tab;
    tabButtons.forEach(function (button) {
      button.setAttribute('aria-selected', String(button.getAttribute('data-tab') === tab));
    });
    panels.forEach(function (panel) {
      panel.hidden = panel.id !== 'panel-' + tab;
    });
  }

  tabButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      setActiveTab(button.getAttribute('data-tab'));
    });
  });

  if (tabNav) {
    tabNav.addEventListener('keydown', function (event) {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      var currentIndex = tabButtons.findIndex(function (button) {
        return button.getAttribute('data-tab') === state.activeTab;
      });
      if (currentIndex === -1) return;
      event.preventDefault();
      var nextIndex =
        event.key === 'ArrowRight'
          ? (currentIndex + 1) % tabButtons.length
          : (currentIndex - 1 + tabButtons.length) % tabButtons.length;
      var nextButton = tabButtons[nextIndex];
      nextButton.focus();
      setActiveTab(nextButton.getAttribute('data-tab'));
    });
  }

  // ---------------------------------------------------------------------------
  // Load data
  // ---------------------------------------------------------------------------

  function updateUpdatedAt() {
    if (!updatedAtEl) return;
    if (!state.updatedAt) {
      updatedAtEl.classList.add('hidden');
      return;
    }
    updatedAtEl.textContent = 'Updated ' + formatDateTime(state.updatedAt);
    updatedAtEl.classList.remove('hidden');
  }

  async function loadAll() {
    setGlobalError('');
    if (DEMO) {
      var demo = makeDemoData();
      state.agents = demo.agents;
      state.approvals = demo.approvals;
      state.orders = demo.orders;
      state.deadLetters = demo.deadLetters;
      state.ledgerEntries = demo.ledgerEntries;
      state.ledgerTotals = computeTotals(demo.ledgerEntries);
      state.updatedAt = new Date().toISOString();
      renderAll();
      return;
    }

    try {
      var results = await Promise.all([
        apiRequest('/api/hq/health'),
        apiRequest('/api/hq/approvals?status=PENDING&limit=100'),
        apiRequest('/api/hq/orders?limit=100'),
        apiRequest('/api/hq/dead-letters?limit=100'),
        apiRequest('/api/hq/ledger?limit=100'),
        apiRequest('/api/hq/briefing'),
        apiRequest('/api/hq/approvals?status=APPROVED&limit=20'),
        apiRequest('/api/hq/insights'),
        apiRequest('/api/hq/experiments'),
      ]);
      var report = results[7];
      report.experiments = results[8].experiments;
      document.getElementById('recommendation').textContent = report.recommendation;
      document.getElementById('insights').innerHTML = [
        ['categories','Attributed clicks and commissions'],['manual','Manual ledger by stream'],
        ['delivery','Delivery outcomes'],['reviews','Review outcomes'],['experiments','CTR comparisons'],
        ['security','Recent private bot actions']
      ].map(function (section) {
        var rows = report[section[0]];
        return '<section><h4 class="font-semibold text-white">' + section[1] + '</h4>' +
          (rows.length ? rows.map(function (row) {
            return '<p class="mt-1 break-words">' + Object.keys(row).map(function (key) {
              var value = row[key];
              return escapeHtml(key.replace(/_/g,' ') + ' ' + (value == null ? 'not measured yet' : value));
            }).join(' | ') + '</p>';
          }).join('') : '<p>Not measured yet</p>') + '</section>';
      }).join('');
      state.healthStatus = results[0].status;
      var brief = results[5];
      document.getElementById('briefing').textContent = (brief.testOnly ? 'Test data | ' : '') +
        brief.period + ' | Views ' + brief.views + ' | Unique clicks ' + brief.unique_clicks +
        ' | CTR ' + (brief.ctr === null ? 'not measured yet' : (brief.ctr * 100).toFixed(1) + '%') +
        ' | Pending reviews ' + brief.backlog + ' | Delivery issues ' + brief.failures;
      document.getElementById('commissions').textContent = 'All-time commissions | ' +
        (brief.balances.map(function (b) {
          return b.currency + ' confirmed ' + (b.confirmed/100).toFixed(2) + ', pending ' + (b.pending/100).toFixed(2);
        }).join(' | ') || 'not measured yet');
      document.getElementById('receipts').innerHTML = results[6].approvals.map(function (a) {
        return '<li>' + escapeHtml([a.title,a.target,a.decision_source,a.decided_at,a.delivery || 'No receipt'].join(' | ')) + '</li>';
      }).join('') || '<li>No approvals recorded.</li>';
      var registry = results[0].registry;
      if (registry) document.getElementById('engine-status').textContent = registry.engines.map(function (e) {
        return e.id + (e.enabled ? ' enabled (' + e.runs + '/' + e.cap + ' scans today)' : ' disabled');
      }).join(' | ');
      state.agents = (results[0] && results[0].agents) || [];
      state.missions = results[0].missions;
      state.approvals = (results[1] && results[1].approvals) || [];
      state.orders = (results[2] && results[2].orders) || [];
      state.deadLetters = (results[3] && results[3].dead_letters) || [];
      state.ledgerEntries = (results[4] && results[4].entries) || [];
      state.ledgerTotals = (results[4] && results[4].totals) || [];
      state.updatedAt = new Date().toISOString();
      renderAll();
    } catch (error) {
      if (error.status === 401) {
        lock('Your session is locked. Enter the admin secret again.');
        return;
      }
      setGlobalError('Could not load HQ data: ' + error.message);
    }
  }

  function renderAll() {
    renderHealth();
    renderApprovals();
    renderOrders();
    renderDeadLetters();
    renderLedger();
    updateUpdatedAt();
  }

  // ---------------------------------------------------------------------------
  // Tab 1: Radar & Agent Health
  // ---------------------------------------------------------------------------

  function renderHealth() {
    if (!healthSummary || !agentsGrid) return;
    var panel = document.getElementById('mission-summary');
    var report = state.missions;
    panel.hidden = !report;
    if (report) {
      var rows = document.getElementById('mission-rows');
      rows.replaceChildren();
      Object.keys(report.plans).forEach(function (key) {
        var engine = 'prep:' + key;
        var task = report.recent.find(function (row) { return row.engine === engine; });
        var usage = report.usage.find(function (row) { return row.engine === engine; });
        var row = document.createElement('details');
        var title = document.createElement('summary');
        title.textContent = key + ' · ' + (task ? task.state : 'Waiting') + ' · ' +
          (usage ? usage.runs : 0) + '/' + report.plans[key].cap + ' daily attempts';
        row.append(title);
        var details = document.createElement('p');
        details.className = 'break-all text-slate-400';
        details.textContent = task ? task.id + ' · ' + (task.outcome || 'No output yet') : 'No scheduled run yet';
        row.append(details);
        rows.append(row);
      });
    }
    var agents = state.agents;
    var counts = { GREEN: 0, YELLOW: 0, RED: 0, open: 0 };
    agents.forEach(function (agent) {
      if (agent.status === 'GREEN') counts.GREEN += 1;
      else if (agent.status === 'YELLOW') counts.YELLOW += 1;
      else counts.RED += 1;
      if (agent.circuit_state === 'OPEN') counts.open += 1;
    });

    var overall = 'UNKNOWN';
    if (agents.length > 0) {
      if (counts.RED > 0 || counts.open > 0) overall = 'RED';
      else if (counts.YELLOW > 0) overall = 'YELLOW';
      else overall = 'GREEN';
    }

    if (state.healthStatus) overall = state.healthStatus;
    healthSummary.innerHTML =
      '<div class="rounded-2xl border border-slate-800 bg-slate-900 p-4">' +
      '<p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Overall status</p>' +
      '<div class="mt-2">' + statusPill(overall) + '</div>' +
      '</div>' +
      '<div class="rounded-2xl border border-slate-800 bg-slate-900 p-4">' +
      '<p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Healthy agents</p>' +
      '<p class="mt-1 text-2xl font-extrabold tracking-tight text-emerald-300">' + counts.GREEN + '<span class="text-base font-semibold text-slate-500"> / ' + agents.length + '</span></p>' +
      '</div>' +
      '<div class="rounded-2xl border border-slate-800 bg-slate-900 p-4">' +
      '<p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Needs attention</p>' +
      '<p class="mt-1 text-2xl font-extrabold tracking-tight ' + (counts.YELLOW > 0 ? 'text-amber-300' : 'text-slate-100') + '">' + counts.YELLOW + '<span class="text-base font-semibold text-slate-500"> yellow &middot; ' + counts.RED + ' red</span></p>' +
      '</div>' +
      '<div class="rounded-2xl border border-slate-800 bg-slate-900 p-4">' +
      '<p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Open circuits</p>' +
      '<p class="mt-1 text-2xl font-extrabold tracking-tight ' + (counts.open > 0 ? 'text-rose-300' : 'text-slate-100') + '">' + counts.open + '</p>' +
      '</div>';

    if (agents.length === 0) {
      agentsGrid.innerHTML = emptyState('\uD83D\uDCE1', 'No agents reporting yet', 'Agents appear here after their first heartbeat is written to agents_health.');
      return;
    }

    agentsGrid.innerHTML = agents.map(agentCardHtml).join('');
  }

  function agentCardHtml(agent) {
    var status = String(agent.status || 'RED');
    var circuit = String(agent.circuit_state || 'CLOSED');
    var errorCount = Number(agent.error_count) || 0;
    var canReset = !(status === 'GREEN' && circuit === 'CLOSED' && errorCount === 0);
    var canPause = circuit !== 'OPEN';
    var agentId = escapeHtml(agent.agent_id);

    return (
      '<article class="rounded-2xl border border-slate-800 bg-slate-900 p-5">' +
      '<div class="flex items-start justify-between gap-3">' +
      '<div class="min-w-0">' +
      '<p class="truncate font-mono text-sm font-semibold text-slate-100">' + agentId + '</p>' +
      '<p class="mt-1 text-xs text-slate-500">Heartbeat ' + escapeHtml(relativeTime(agent.last_heartbeat)) + ' &middot; ' + escapeHtml(formatDateTime(agent.last_heartbeat)) + '</p>' +
      '</div>' +
      statusPill(status) +
      '</div>' +
      '<dl class="mt-4 grid grid-cols-2 gap-3 text-sm">' +
      '<div class="rounded-xl bg-slate-950/60 px-3 py-2">' +
      '<dt class="text-xs text-slate-500">Circuit</dt>' +
      '<dd class="mt-0.5 font-semibold ' + (circuit === 'OPEN' ? 'text-rose-300' : 'text-emerald-300') + '">' + escapeHtml(circuit) + '</dd>' +
      '</div>' +
      '<div class="rounded-xl bg-slate-950/60 px-3 py-2">' +
      '<dt class="text-xs text-slate-500">Errors</dt>' +
      '<dd class="mt-0.5 font-semibold text-slate-100">' + escapeHtml(errorCount) + '</dd>' +
      '</div>' +
      '</dl>' +
      (agent.last_error
        ? '<p class="mt-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs leading-relaxed text-slate-400"><span class="font-semibold text-slate-300">Last error:</span> ' + escapeHtml(agent.last_error) + '</p>'
        : '') +
      '<div class="mt-4 flex gap-2">' +
      '<button type="button" data-agent-action="reset" data-agent-id="' + agentId + '"' + (canReset ? '' : ' disabled') + ' class="flex-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:cursor-not-allowed disabled:opacity-40">Reset</button>' +
      '<button type="button" data-agent-action="pause" data-agent-id="' + agentId + '"' + (canPause ? '' : ' disabled') + ' class="flex-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 disabled:cursor-not-allowed disabled:opacity-40">Pause</button>' +
      '</div>' +
      '</article>'
    );
  }

  if (agentsGrid) {
    agentsGrid.addEventListener('click', function (event) {
      var button = event.target.closest('button[data-agent-action]');
      if (!button || button.disabled) return;
      handleAgentAction(button.getAttribute('data-agent-id'), button.getAttribute('data-agent-action'), button);
    });
  }

  async function handleAgentAction(agentId, action, button) {
    if (
      action === 'pause' &&
      !window.confirm('Pause agent ' + agentId + '? Its circuit opens and tasks stop until you reset it.')
    ) {
      return;
    }
    button.disabled = true;
    try {
      if (DEMO) {
        var agent = state.agents.find(function (item) {
          return item.agent_id === agentId;
        });
        if (!agent) throw new Error('Agent not found.');
        var now = new Date().toISOString();
        if (action === 'reset') {
          agent.status = 'GREEN';
          agent.circuit_state = 'CLOSED';
          agent.error_count = 0;
          agent.last_error = null;
          agent.last_heartbeat = now;
        } else {
          agent.status = 'RED';
          agent.circuit_state = 'OPEN';
          agent.last_error = 'Paused by owner via Admin HQ';
          agent.last_heartbeat = now;
        }
      } else {
        var data = await apiRequest(
          '/api/hq/agents/' + encodeURIComponent(agentId) + '/' + action,
          { method: 'POST' },
        );
        if (data && data.agent) {
          state.agents = state.agents.map(function (item) {
            return item.agent_id === agentId ? data.agent : item;
          });
        }
      }
      state.updatedAt = new Date().toISOString();
      renderHealth();
      updateUpdatedAt();
      showToast(
        action === 'reset' ? 'Agent ' + agentId + ' reset to GREEN.' : 'Agent ' + agentId + ' paused.',
        'success',
      );
    } catch (error) {
      if (error.status === 401) {
        lock('Your session is locked. Enter the admin secret again.');
        return;
      }
      showToast('Action failed: ' + error.message, 'error');
      renderHealth();
    }
  }

  // ---------------------------------------------------------------------------
  // Tab 2: Approval Queue
  // ---------------------------------------------------------------------------

  function renderApprovals() {
    if (approvalsBadge) approvalsBadge.textContent = String(state.approvals.length);
    if (!approvalsList) return;
    if (state.approvals.length === 0) {
      approvalsList.innerHTML = emptyState('\u2705', 'No pending approvals', 'You are all caught up. New posts, deals, quotes, and replies will appear here for review.');
      return;
    }
    approvalsList.innerHTML = state.approvals.map(approvalCardHtml).join('');
  }

  function approvalCardHtml(item) {
    var payload = item.payload;
    if (payload === undefined) {
      try {
        payload = JSON.parse(item.payload_json);
      } catch (error) {
        payload = item.payload_json;
      }
    }
    var pretty = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
    var id = escapeHtml(item.id);

    return (
      '<article class="flex flex-col rounded-2xl border border-slate-800 bg-slate-900 p-5" data-approval-id="' + id + '">' +
      '<div class="flex flex-wrap items-center justify-between gap-2">' +
      '<span class="rounded-full bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold tracking-wide text-sky-300 ring-1 ring-inset ring-sky-500/30">' + escapeHtml(item.type) + '</span>' +
      '<span class="text-xs text-slate-500">' + escapeHtml(relativeTime(item.created_at)) + '</span>' +
      '</div>' +
      '<h3 class="mt-3 text-base font-semibold leading-snug text-slate-100">' + escapeHtml(item.title) + '</h3>' +
      '<p class="mt-1 text-xs text-slate-500">Target ' + escapeHtml(item.target || 'Internal review') + ' &middot; ' + escapeHtml(item.expires_at || '') + ' &middot; Compliance: ' + escapeHtml(item.compliance_status) + ' &middot; ID: <span class="font-mono">' + id + '</span></p>' +
      '<pre class="mt-3 max-h-48 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-slate-800 bg-slate-950/70 p-3 font-mono text-xs leading-relaxed text-slate-300">' + escapeHtml(pretty) + '</pre>' +
      '<div class="mt-4 flex gap-2">' +
      '<button type="button" ' + (!DEMO && (item.compliance_status !== 'PASSED' || (item.target !== 'STOREFRONT' && item.type !== 'POST' && item.type !== 'QUOTE')) ? 'disabled ' : '') + 'data-decide="APPROVE" data-approval-id="' + id + '" class="flex-1 rounded-xl bg-emerald-500 px-3 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-50">Approve</button>' +
      '<button type="button" data-decide="REJECT" data-approval-id="' + id + '" class="flex-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-sm font-bold text-rose-200 transition hover:bg-rose-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 disabled:cursor-not-allowed disabled:opacity-50">Reject</button>' +
      '</div>' +
      '</article>'
    );
  }

  if (approvalsList) {
    approvalsList.addEventListener('click', function (event) {
      var button = event.target.closest('button[data-decide]');
      if (!button || button.disabled) return;
      handleDecision(button.getAttribute('data-approval-id'), button.getAttribute('data-decide'), button);
    });
  }

  async function handleDecision(id, decision, button) {
    var card = button.closest('[data-approval-id]');
    var buttons = card ? Array.prototype.slice.call(card.querySelectorAll('button[data-decide]')) : [];
    buttons.forEach(function (item) {
      item.disabled = true;
    });

    try {
      if (!DEMO) {
        await apiRequest('/api/hq/approvals/' + encodeURIComponent(id) + '/decide', {
          method: 'POST',
          body: { decision: decision },
        });
      }
      state.approvals = state.approvals.filter(function (item) {
        return item.id !== id;
      });
      state.updatedAt = new Date().toISOString();
      renderApprovals();
      updateUpdatedAt();
      if (!DEMO) await loadAll();
        var approvalMessage = id.startsWith('editorial:') ? 'Editorial review recorded. Nothing published.' : 'Approved. See delivery status in HQ.';
        showToast(decision === 'APPROVE' ? (DEMO ? 'Demo approval.' : approvalMessage) : 'Rejected.', 'success');
    } catch (error) {
      if (error.status === 401) {
        lock('Your session is locked. Enter the admin secret again.');
        return;
      }
      showToast('Decision failed: ' + error.message, 'error');
      if (error.status === 409) {
        await loadAll();
        return;
      }
      buttons.forEach(function (item) {
        item.disabled = false;
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Tab 3: Orders, Leads & Dead-Letter Queue
  // ---------------------------------------------------------------------------

  function renderOrders() {
    if (ordersCount) ordersCount.textContent = String(state.orders.length);
    if (!ordersTableWrap) return;
    if (state.orders.length === 0) {
      ordersTableWrap.innerHTML = emptyState('\uD83D\uDCCB', 'No orders or leads yet', 'New requests from the Public Portal order form appear here.');
      return;
    }

    var rows = state.orders
      .map(function (order) {
        var quote =
          order.quote_amount === null || order.quote_amount === undefined
            ? '\u2014'
            : escapeHtml(formatMoney(order.quote_amount, 'USD'));
        var cost =
          order.supplier_cost === null || order.supplier_cost === undefined
            ? '\u2014'
            : escapeHtml(formatMoney(order.supplier_cost, 'USD'));
        return (
          '<tr class="border-t border-slate-800 align-top">' +
          '<td class="px-4 py-3"><p class="font-semibold text-slate-100">' + escapeHtml(order.customer_name) + '</p><p class="mt-0.5 text-xs text-slate-500">' + escapeHtml(order.contact) + '</p></td>' +
          '<td class="px-4 py-3 text-slate-300">' + escapeHtml(order.service_type) + '</td>' +
          '<td class="max-w-xs px-4 py-3 text-xs leading-relaxed text-slate-400">' + escapeHtml(order.request_details || '\u2014') + '</td>' +
          '<td class="px-4 py-3 text-right font-mono text-xs text-slate-300">' + quote + '</td>' +
          '<td class="px-4 py-3 text-right font-mono text-xs text-slate-400">' + cost + '</td>' +
          '<td class="px-4 py-3">' + orderStatusPill(order.status) + '</td>' +
          '</tr>'
        );
      })
      .join('');

    ordersTableWrap.innerHTML =
      '<table class="w-full min-w-[820px] text-left text-sm">' +
      '<thead class="bg-slate-950/60 text-xs uppercase tracking-wide text-slate-500">' +
      '<tr>' +
      '<th class="px-4 py-3 font-semibold">Customer</th>' +
      '<th class="px-4 py-3 font-semibold">Service</th>' +
      '<th class="px-4 py-3 font-semibold">Details</th>' +
      '<th class="px-4 py-3 text-right font-semibold">Quote</th>' +
      '<th class="px-4 py-3 text-right font-semibold">Supplier cost</th>' +
      '<th class="px-4 py-3 font-semibold">Status</th>' +
      '</tr>' +
      '</thead>' +
      '<tbody>' + rows + '</tbody>' +
      '</table>';
  }

  function renderDeadLetters() {
    if (dlqCount) dlqCount.textContent = String(state.deadLetters.length);
    if (!dlqTableWrap) return;
    if (state.deadLetters.length === 0) {
      dlqTableWrap.innerHTML = emptyState('\u2705', 'Dead-letter queue is clear', 'No failed tasks are waiting for retry.');
      return;
    }

    var rows = state.deadLetters
      .map(function (item) {
        var payload = String(item.task_payload_json || '');
        var shortPayload = payload.length > 240 ? payload.slice(0, 240) + '\u2026' : payload;
        return (
          '<tr class="border-t border-slate-800 align-top">' +
          '<td class="px-4 py-3 font-mono text-xs text-slate-200">' + escapeHtml(item.agent_id) + '</td>' +
          '<td class="max-w-xs px-4 py-3 text-xs leading-relaxed text-rose-200">' + escapeHtml(item.error_reason) + '</td>' +
          '<td class="px-4 py-3 text-center font-mono text-xs text-slate-300">' + escapeHtml(item.retry_count) + '</td>' +
          '<td class="whitespace-nowrap px-4 py-3 text-xs text-slate-400">' + escapeHtml(formatDateTime(item.created_at)) + '</td>' +
          '<td class="max-w-xs px-4 py-3"><pre class="max-h-24 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950/70 p-2 font-mono text-[11px] leading-relaxed text-slate-400">' + escapeHtml(shortPayload) + '</pre></td>' +
          '</tr>'
        );
      })
      .join('');

    dlqTableWrap.innerHTML =
      '<table class="w-full min-w-[820px] text-left text-sm">' +
      '<thead class="bg-slate-950/60 text-xs uppercase tracking-wide text-slate-500">' +
      '<tr>' +
      '<th class="px-4 py-3 font-semibold">Agent</th>' +
      '<th class="px-4 py-3 font-semibold">Error reason</th>' +
      '<th class="px-4 py-3 text-center font-semibold">Retries</th>' +
      '<th class="px-4 py-3 font-semibold">Created</th>' +
      '<th class="px-4 py-3 font-semibold">Task payload</th>' +
      '</tr>' +
      '</thead>' +
      '<tbody>' + rows + '</tbody>' +
      '</table>';
  }

  // ---------------------------------------------------------------------------
  // Tab 4: Revenue Ledger & Summary
  // ---------------------------------------------------------------------------

  function renderLedger() {
    if (ledgerCards) {
      ledgerCards.innerHTML = STREAMS.map(function (stream) {
        var meta = STREAM_META[stream];
        var totals = state.ledgerTotals.filter(function (row) {
          return row.stream === stream;
        });
        var totalHtml = totals.length
          ? totals
              .map(function (row) {
                var negative = Number(row.total) < 0;
                return (
                  '<p class="mt-1 text-xl font-extrabold tracking-tight ' + (negative ? 'text-rose-300' : 'text-slate-100') + '">' + escapeHtml(formatMoney(row.total, row.currency)) + '</p>' +
                  '<p class="text-xs text-slate-500">' + escapeHtml(row.entry_count) + ' ' + (Number(row.entry_count) === 1 ? 'entry' : 'entries') + ' &middot; ' + escapeHtml(row.currency) + '</p>'
                );
              })
              .join('')
          : '<p class="mt-1 text-xl font-extrabold tracking-tight text-slate-600">' + escapeHtml(formatMoney(0, 'USD')) + '</p><p class="text-xs text-slate-500">No entries yet</p>';

        return (
          '<article class="rounded-2xl border border-slate-800 bg-slate-900 p-4">' +
          '<div class="flex items-center gap-2">' +
          '<span class="text-lg" aria-hidden="true">' + meta.icon + '</span>' +
          '<h3 class="text-sm font-semibold text-slate-200">' + escapeHtml(meta.label) + '</h3>' +
          '</div>' +
          totalHtml +
          '</article>'
        );
      }).join('');
    }

    if (ledgerCount) ledgerCount.textContent = String(state.ledgerEntries.length);
    if (!ledgerTableWrap) return;
    if (state.ledgerEntries.length === 0) {
      ledgerTableWrap.innerHTML = emptyState('\uD83D\uDCB0', 'No ledger entries yet', 'Use the form to log your first income or payout.');
      return;
    }

    var rows = state.ledgerEntries
      .map(function (entry) {
        var amount = Number(entry.amount) || 0;
        var amountText = (amount > 0 ? '+' : '') + formatMoney(amount, entry.currency);
        var amountClass = amount < 0 ? 'text-rose-300' : 'text-emerald-300';
        return (
          '<tr class="border-t border-slate-800 align-top">' +
          '<td class="whitespace-nowrap px-4 py-3 text-xs text-slate-400">' + escapeHtml(formatDateTime(entry.logged_at)) + '</td>' +
          '<td class="px-4 py-3">' + streamBadge(entry.stream) + '</td>' +
          '<td class="whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-semibold ' + amountClass + '">' + escapeHtml(amountText) + '</td>' +
          '<td class="px-4 py-3 text-xs leading-relaxed text-slate-400">' + escapeHtml(entry.notes || '\u2014') + '</td>' +
          '</tr>'
        );
      })
      .join('');

    ledgerTableWrap.innerHTML =
      '<table class="w-full min-w-[560px] text-left text-sm">' +
      '<thead class="bg-slate-950/60 text-xs uppercase tracking-wide text-slate-500">' +
      '<tr>' +
      '<th class="px-4 py-3 font-semibold">Date</th>' +
      '<th class="px-4 py-3 font-semibold">Stream</th>' +
      '<th class="px-4 py-3 text-right font-semibold">Amount</th>' +
      '<th class="px-4 py-3 font-semibold">Notes</th>' +
      '</tr>' +
      '</thead>' +
      '<tbody>' + rows + '</tbody>' +
      '</table>';
  }

  function showLedgerError(message) {
    if (!ledgerError) return;
    if (message) {
      ledgerError.textContent = message;
      ledgerError.hidden = false;
    } else {
      ledgerError.textContent = '';
      ledgerError.hidden = true;
    }
  }

  function setLedgerBusy(isBusy) {
    if (ledgerSubmit) ledgerSubmit.disabled = isBusy;
    if (ledgerSubmitLabel) ledgerSubmitLabel.textContent = isBusy ? 'Saving\u2026' : 'Log entry';
  }

  if (ledgerForm) {
    ledgerForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      showLedgerError('');

      var stream = document.getElementById('ledger-stream').value;
      var direction = document.getElementById('ledger-direction').value;
      var currency = document.getElementById('ledger-currency').value;
      var amountValue = Number(document.getElementById('ledger-amount').value);
      var notes = document.getElementById('ledger-notes').value.trim();

      var errors = [];
      if (STREAMS.indexOf(stream) === -1) errors.push('Choose an earning stream.');
      if (!Number.isFinite(amountValue) || amountValue <= 0) {
        errors.push('Enter an amount greater than 0.');
      } else if (amountValue > 1000000000) {
        errors.push('Amount is too large.');
      }
      if (notes.length > 500) errors.push('Notes must be 500 characters or fewer.');
      if (errors.length > 0) {
        showLedgerError(errors.join(' '));
        return;
      }

      var rounded = Math.round(amountValue * 100) / 100;
      var signedAmount = direction === 'out' ? -rounded : rounded;

      setLedgerBusy(true);
      try {
        if (DEMO) {
          state.ledgerEntries.unshift({
            id: 'demo-' + Date.now(),
            stream: stream,
            amount: signedAmount,
            currency: currency,
            notes: notes || null,
            logged_at: new Date().toISOString(),
          });
          state.ledgerTotals = computeTotals(state.ledgerEntries);
        } else {
          await apiRequest('/api/hq/ledger', {
            method: 'POST',
            body: {
              stream: stream,
              amount: signedAmount,
              currency: currency,
              notes: notes || null,
            },
          });
          var ledgerData = await apiRequest('/api/hq/ledger?limit=100');
          state.ledgerEntries = (ledgerData && ledgerData.entries) || [];
          state.ledgerTotals = (ledgerData && ledgerData.totals) || [];
        }
        ledgerForm.reset();
        state.updatedAt = new Date().toISOString();
        renderLedger();
        updateUpdatedAt();
        showToast(direction === 'out' ? 'Payout logged.' : 'Income logged.', 'success');
      } catch (error) {
        if (error.status === 401) {
          lock('Your session is locked. Enter the admin secret again.');
          return;
        }
        showLedgerError('Could not save the entry: ' + error.message);
      } finally {
        setLedgerBusy(false);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Auto-refresh the Radar tab every 30 seconds while it is visible
  // ---------------------------------------------------------------------------

  setInterval(function () {
    if (!state.token || state.activeTab !== 'radar' || document.hidden || DEMO) return;
    apiRequest('/api/hq/health')
      .then(function (data) {
        state.healthStatus = data.status;
        state.agents = (data && data.agents) || [];
          state.missions = data.missions;
        state.updatedAt = new Date().toISOString();
        renderHealth();
        updateUpdatedAt();
      })
      .catch(function () {
        // Keep the current view on a failed background refresh.
      });
  }, 30000);

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------

  async function init() {
    if (DEMO && demoBanner) demoBanner.classList.remove('hidden');

    if (secretInput) secretInput.focus();
  }

  init();
})();
