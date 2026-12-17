// ClearDeal Hub — Public Portal script.
// Plain JavaScript. No build step and no external libraries.
// Deals come from GET /api/deals. If the API is not reachable, mock deals are shown.

(function () {
  'use strict';

  var DEFAULT_DISCLOSURE =
    'Disclosure: This page contains affiliate links. We may earn a commission if you buy through them, at no extra cost to you.';

  // Sample deals for local preview when the API is not reachable.
  var MOCK_DEALS = [
    {
      id: 'sample-1',
      product_name: 'Noise-Cancelling Wireless Headphones',
      category: 'Audio',
      cheapest_price: 149.99,
      avg_price: 199.99,
      affiliate_url: 'https://example.com/deals/wireless-headphones',
      source_name: 'Official Partner Store',
      disclosure_text: DEFAULT_DISCLOSURE,
      is_published: 1,
    },
    {
      id: 'sample-2',
      product_name: '27-inch 4K USB-C Monitor',
      category: 'Home Office',
      cheapest_price: 279.0,
      avg_price: 349.0,
      affiliate_url: 'https://example.com/deals/4k-monitor',
      source_name: 'Trusted Electronics Retailer',
      disclosure_text: DEFAULT_DISCLOSURE,
      is_published: 1,
    },
    {
      id: 'sample-3',
      product_name: 'Robot Vacuum with Self-Empty Dock',
      category: 'Smart Home',
      cheapest_price: 319.99,
      avg_price: 429.99,
      affiliate_url: 'https://example.com/deals/robot-vacuum',
      source_name: 'Partner Marketplace',
      disclosure_text: DEFAULT_DISCLOSURE,
      is_published: 1,
    },
    {
      id: 'sample-4',
      product_name: 'Electric Standing Desk (140 cm)',
      category: 'Workspace',
      cheapest_price: 239.0,
      avg_price: 299.0,
      affiliate_url: 'https://example.com/deals/standing-desk',
      source_name: 'Official Store',
      disclosure_text: DEFAULT_DISCLOSURE,
      is_published: 1,
    },
    {
      id: 'sample-5',
      product_name: 'GPS Fitness Smartwatch',
      category: 'Fitness',
      cheapest_price: 129.5,
      avg_price: 179.5,
      affiliate_url: 'https://example.com/deals/fitness-smartwatch',
      source_name: 'Authorized Reseller',
      disclosure_text: DEFAULT_DISCLOSURE,
      is_published: 1,
    },
    {
      id: 'sample-6',
      product_name: 'Ergonomic Mesh Office Chair',
      category: 'Workspace',
      cheapest_price: 184.0,
      avg_price: 229.0,
      affiliate_url: 'https://example.com/deals/office-chair',
      source_name: 'Partner Store',
      disclosure_text: DEFAULT_DISCLOSURE,
      is_published: 1,
    },
  ];

  var config = window.HITL_CONFIG || {};
  var API_BASE = typeof config.API_BASE === 'string' ? config.API_BASE.replace(/\/+$/, '') : '';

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

  function formatPrice(value) {
    var amount = Number(value);
    if (!Number.isFinite(amount)) return '\u2014';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
  }

  function safeUrl(value) {
    try {
      var url = new URL(String(value));
      if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
    } catch (error) {
      // Fall through to the safe default.
    }
    return '#';
  }

  function categoryIcon(category) {
    var key = String(category || '').toLowerCase();
    if (key.indexOf('audio') !== -1) return '\uD83C\uDFA7';
    if (key.indexOf('office') !== -1 || key.indexOf('workspace') !== -1) return '\uD83D\uDDA5\uFE0F';
    if (key.indexOf('smart') !== -1 || key.indexOf('home') !== -1) return '\uD83C\uDFE0';
    if (key.indexOf('fitness') !== -1 || key.indexOf('sport') !== -1) return '\u231A';
    if (key.indexOf('fashion') !== -1 || key.indexOf('apparel') !== -1) return '\uD83D\uDC55';
    return '\uD83C\uDFF7\uFE0F';
  }

  function timeoutSignal(ms) {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      return AbortSignal.timeout(ms);
    }
    return undefined;
  }

  // ---------------------------------------------------------------------------
  // Mobile menu
  // ---------------------------------------------------------------------------

  var menuButton = document.getElementById('menu-toggle');
  var mobileMenu = document.getElementById('mobile-menu');
  if (menuButton && mobileMenu) {
    menuButton.addEventListener('click', function () {
      var isOpen = menuButton.getAttribute('aria-expanded') === 'true';
      menuButton.setAttribute('aria-expanded', String(!isOpen));
      mobileMenu.classList.toggle('hidden', isOpen);
    });
    mobileMenu.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        menuButton.setAttribute('aria-expanded', 'false');
        mobileMenu.classList.add('hidden');
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Deals
  // ---------------------------------------------------------------------------

  var dealsGrid = document.getElementById('deals-grid');
  var dealsNote = document.getElementById('deals-note');

  function setDealsNote(text) {
    if (!dealsNote) return;
    if (text) {
      dealsNote.textContent = text;
      dealsNote.hidden = false;
    } else {
      dealsNote.textContent = '';
      dealsNote.hidden = true;
    }
  }

  function dealCardHtml(deal) {
    var cheapest = Number(deal.cheapest_price);
    var average = Number(deal.avg_price);
    var hasCheapest = Number.isFinite(cheapest);
    var hasAverage = Number.isFinite(average) && average > 0;
    var saving = hasCheapest && hasAverage ? Math.max(average - cheapest, 0) : 0;
    var savingPct = hasAverage && saving > 0 ? Math.round((saving / average) * 100) : 0;
    var category = deal.category ? String(deal.category) : 'Deal';
    var icon = categoryIcon(category);
    var source = deal.source_name
      ? 'Source: ' + escapeHtml(deal.source_name)
      : 'Source: partner store';
    var url = safeUrl(deal.affiliate_url);
    var disclosure = deal.disclosure_text ? String(deal.disclosure_text) : DEFAULT_DISCLOSURE;

    var averageLine = hasAverage
      ? '<p class="mt-0.5 text-xs text-slate-500">Avg. price <span class="line-through">' +
        formatPrice(average) +
        '</span>' +
        (saving > 0 ? ' &middot; save ' + formatPrice(saving) : '') +
        '</p>'
      : '';

    var savingBadge =
      savingPct > 0
        ? '<span class="inline-flex items-center rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">Save ' +
          savingPct +
          '%</span>'
        : '';

    return (
      '<article class="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md">' +
      '<div class="flex items-start justify-between gap-3">' +
      '<span class="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">' +
      '<span aria-hidden="true">' +
      icon +
      '</span>' +
      escapeHtml(category) +
      '</span>' +
      savingBadge +
      '</div>' +
      '<div class="mt-4 flex h-24 items-center justify-center rounded-xl bg-linear-to-br from-emerald-50 via-sky-50 to-indigo-50 text-5xl" aria-hidden="true">' +
      icon +
      '</div>' +
      '<h3 class="mt-4 text-base font-semibold leading-snug text-slate-900">' +
      escapeHtml(deal.product_name) +
      '</h3>' +
      '<p class="mt-1 text-xs font-medium uppercase tracking-wide text-slate-500">' +
      source +
      '</p>' +
      '<div class="mt-4 flex-1 border-t border-slate-100 pt-4">' +
      '<p class="text-xs text-slate-500">Cheapest price</p>' +
      '<p class="text-2xl font-extrabold tracking-tight text-slate-900">' +
      formatPrice(cheapest) +
      '</p>' +
      averageLine +
      '</div>' +
      '<a href="' +
      escapeHtml(url) +
      '" target="_blank" rel="sponsored nofollow noopener" class="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2">View deal <span aria-hidden="true">&rarr;</span></a>' +
      '<p class="mt-3 text-[11px] leading-relaxed text-slate-500">' +
      escapeHtml(disclosure) +
      '</p>' +
      '</article>'
    );
  }

  function renderDeals(deals) {
    if (!dealsGrid) return;
    dealsGrid.innerHTML = deals.map(dealCardHtml).join('');
  }

  async function loadDeals() {
    var deals = [];
    var usedFallback = false;

    try {
      var response = await fetch(API_BASE + '/api/deals', {
        headers: { accept: 'application/json' },
        signal: timeoutSignal(6000),
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      var data = await response.json();
      if (!data || !Array.isArray(data.deals) || data.deals.length === 0) {
        throw new Error('No live deals');
      }
      deals = data.deals;
    } catch (error) {
      usedFallback = true;
      deals = MOCK_DEALS;
    }

    renderDeals(deals);
    setDealsNote(
      usedFallback
        ? 'Live deals are not available right now. Showing sample deals for preview. Prices and links are examples.'
        : '',
    );
  }

  // ---------------------------------------------------------------------------
  // Order form
  // ---------------------------------------------------------------------------

  var form = document.getElementById('order-form');
  if (form) {
    var submitButton = document.getElementById('order-submit');
    var submitLabel = document.getElementById('order-submit-label');
    var statusBox = document.getElementById('order-status');
    var successBox = document.getElementById('order-success');
    var successMessage = document.getElementById('order-success-message');
    var successRef = document.getElementById('order-success-ref');

    var hideStatus = function () {
      if (!statusBox) return;
      statusBox.hidden = true;
      statusBox.textContent = '';
    };

    var showErrors = function (messages, titleText) {
      if (!statusBox) return;
      statusBox.textContent = '';
      var title = document.createElement('p');
      title.className = 'font-semibold';
      title.textContent = titleText || 'Please check these details:';
      statusBox.appendChild(title);
      var list = document.createElement('ul');
      list.className = 'mt-1 list-disc space-y-0.5 pl-5';
      messages.forEach(function (message) {
        var item = document.createElement('li');
        item.textContent = message;
        list.appendChild(item);
      });
      statusBox.appendChild(list);
      statusBox.hidden = false;
    };

    var setSubmitting = function (isSubmitting) {
      if (submitButton) submitButton.disabled = isSubmitting;
      if (submitLabel) submitLabel.textContent = isSubmitting ? 'Sending\u2026' : 'Send request';
    };

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      hideStatus();
      if (successBox) successBox.hidden = true;

      var customerName = form.customer_name.value.trim();
      var contact = form.contact.value.trim();
      var serviceType = form.service_type.value.trim();
      var requestDetails = form.request_details.value.trim();
      var consent = form.consent.checked;

      var errors = [];
      if (!customerName) errors.push('Please enter your name.');
      else if (customerName.length > 120) errors.push('Name must be 120 characters or fewer.');

      if (!contact) errors.push('Please enter a contact detail.');
      else if (contact.length > 200) errors.push('Contact must be 200 characters or fewer.');

      if (!serviceType) errors.push('Please choose a service.');

      if (requestDetails.length > 4000) errors.push('Details must be 4000 characters or fewer.');

      if (!consent) errors.push('Please accept the Privacy Policy so we can reply to your request.');

      if (errors.length > 0) {
        showErrors(errors);
        return;
      }

      setSubmitting(true);
      try {
        var response = await fetch(API_BASE + '/api/orders', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({
            customer_name: customerName,
            contact: contact,
            service_type: serviceType,
            request_details: requestDetails || null,
          }),
          signal: timeoutSignal(15000),
        });

        var data = null;
        try {
          data = await response.json();
        } catch (error) {
          data = null;
        }

        if (response.status === 201 && data) {
          var reference =
            (data.order && data.order.id) || (data.approval && data.approval.id) || '';
          if (successMessage) {
            successMessage.textContent =
              'Thank you, ' +
              customerName +
              '. Your request for ' +
              serviceType +
              ' is received. We will review it and reply at ' +
              contact +
              '. No payment is taken now.';
          }
          if (successRef) {
            successRef.textContent = reference ? 'Reference: ' + reference : '';
          }
          form.reset();
          if (successBox) {
            successBox.hidden = false;
            successBox.focus();
          }
        } else if (response.status === 400 && data) {
          var details =
            Array.isArray(data.details) && data.details.length > 0
              ? data.details
              : [data.error || 'Please check the form and try again.'];
          showErrors(details);
        } else {
          showErrors(
            ['The order service is not available right now. Please try again later.'],
            'We could not send your request:',
          );
        }
      } catch (error) {
        showErrors(
          ['We could not reach the order service. Check your connection and try again.'],
          'We could not send your request:',
        );
      } finally {
        setSubmitting(false);
      }
    });
  }

  loadDeals();
})();
