(() => {
  const $ = (id) => document.getElementById(id);
  const state = {
    base: location.origin,
    key: '',
    section: 'queue',
    records: [],
    nextOffset: null,
    total: 0,
  };
  const sectionTitles = {
    users: 'Users and owners',
    listings: 'Properties',
    enquiries: 'Enquiries',
    access_payments: 'Access payments',
    subscriptions: 'Subscriptions',
    listing_views: 'Listing views',
    listing_reviews: 'Review history',
  };
  const safe = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[char]);
  const status = (message, kind = '') => {
    const el = $('connection-status');
    el.textContent = message;
    el.className = `notice ${kind}`;
  };
  const date = (value) => (value ? safe(new Date(value).toLocaleString()) : '—');
  const details = (rows) =>
    rows.map(([label, value]) => `<strong>${safe(label)}:</strong> ${safe(value ?? '—')}`).join('<br>');
  const person = (value) => value?.name || value?.email || value?.phone || 'Unknown user';
  const money = (amount, currency = 'INR') =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(amount));

  async function api(path, options = {}) {
    const response = await fetch(`${state.base}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'x-admin-key': state.key,
        ...(options.headers || {}),
      },
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      throw new Error(
        'Admin key rejected or not configured. Copy the ADMIN_API_KEY value from this same Render service; do not enter its variable name.',
      );
    }
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  }

  function renderListings(rows) {
    $('listing-count').textContent = rows.length;
    $('listings-content').innerHTML = rows.length
      ? rows.map((item) => {
          const advertiser = item.advertiser || {};
          return `<article class="card"><div><span class="pill">${safe(item.kind)} · ${safe(item.status)}</span><h3>${safe(item.title)}</h3><div class="detail"><strong>${safe(item.propertyType)}</strong> · ${safe(item.city)}, ${safe(item.locality)}<br>${safe(item.priceLabel)} · ${safe(item.beds)} beds · ${safe(item.baths)} baths · ${safe(item.area)}<br>${safe(item.description || 'No description supplied')}<br><strong>Advertiser:</strong> ${safe(advertiser.name || 'Name not provided')} · ${safe(advertiser.phone)} · ${safe(advertiser.email)} · ${safe(advertiser.role)}<br><strong>Phone OTP:</strong> ${advertiser.phoneVerifiedAt ? 'Verified' : 'Not verified'}<br><strong>Submitted:</strong> ${date(item.createdAt)}</div></div><div class="actions"><button class="approve" data-action="approve" data-id="${safe(item.id)}">Approve</button><button class="reject" data-action="reject" data-id="${safe(item.id)}">Reject</button></div></article>`;
        }).join('')
      : '<div class="empty">No advertisements are waiting for review.</div>';
  }

  async function loadListings() {
    $('listings-content').innerHTML = '<div class="empty">Loading advertisements…</div>';
    try {
      const result = await api('/api/admin/listings?status=PENDING');
      renderListings(result.listings || []);
    } catch (error) {
      $('listings-content').innerHTML = `<div class="empty">${safe(error.message)}</div>`;
      throw error;
    }
  }

  function recordCard(section, row) {
    let title = '';
    let badge = '';
    let rows = [];
    switch (section) {
      case 'users':
        title = row.name || 'Unnamed account';
        badge = `${row.role} · ${row.isActive ? 'Active' : 'Deactivated'} · ${row.phoneVerifiedAt ? 'Phone verified' : 'Phone unverified'} · ${row.emailVerifiedAt ? 'Email verified' : 'Email unverified'}`;
        rows = [
          ['Phone', row.phone],
          ['Email', row.email],
          ['Account', row.isActive ? 'Active' : 'Deactivated'],
          ['Joined', date(row.createdAt)],
          ['Last updated', date(row.updatedAt)],
          ['Listings / enquiries', `${row._count.listings} / ${row._count.enquiries}`],
          ['Payments / subscriptions', `${row._count.accessPayments} / ${row._count.subscriptions}`],
          ['User ID', row.id],
        ];
        break;
      case 'listings':
        title = row.title;
        badge = `${row.kind} · ${row.status}`;
        rows = [
          ['Property', `${row.propertyType} · ${row.city}, ${row.locality}`],
          ['Price', row.priceLabel],
          ['Details', `${row.beds} beds · ${row.baths} baths · ${row.area} · ${row.balconies} balconies`],
          ['Additional details', `Plot ${row.plotAreaSqft || '—'} sq ft · floor ${row.floorNumber ?? '—'} of ${row.totalFloors ?? '—'} · ${row.propertyAge || 'age not set'} · ${row.ownershipType || 'ownership not set'}`],
          ['Features', `Facing: ${row.facing || '—'} · Overlooking: ${row.overlooking || '—'} · Flooring: ${row.flooring || '—'} · Furnishing: ${row.furnishing || '—'} · Parking: ${row.parkingSpaces ?? '—'}`],
          ['Terms', `Deposit: ${row.securityDeposit ?? '—'} · Maintenance: ${row.maintenance ?? '—'} · Available: ${date(row.availableFrom)} · Lease: ${row.leaseMonths ?? '—'} months · Tenant preference: ${row.tenantPreference || '—'}`],
          ['Advertiser', `${person(row.advertiser)} · ${row.advertiser?.phone || '—'} · ${row.advertiser?.email || '—'}`],
          ['Description', row.description],
          ['Amenities', row.amenities?.join(', ')],
          ['Media', `${row.imageUrls?.length || 0} images / ${row.videoUrls?.length || 0} videos`],
          ['Submitted / updated / confirmed', `${date(row.createdAt)} / ${date(row.updatedAt)} / ${date(row.lastConfirmedAt)}`],
          ['Enquiries / saves / unique viewers', `${row.enquiryCount} / ${row.savedCount} / ${row.viewCount}`],
          ['Listing ID', row.id],
        ];
        break;
      case 'enquiries':
        title = row.listing?.title || 'Listing unavailable';
        badge = `Enquiry · ${row.listing?.status || '—'}`;
        rows = [
          ['From', `${person(row.user)} · ${row.user?.phone || '—'} · ${row.user?.email || '—'}`],
          ['Property', `${row.listing?.city || '—'}, ${row.listing?.locality || '—'}`],
          ['Message', row.message],
          ['Submitted', date(row.createdAt)],
          ['Enquiry ID', row.id],
        ];
        break;
      case 'access_payments':
        title = person(row.user);
        badge = `${row.planCode} · ${row.status}`;
        rows = [
          ['Contact', `${row.user?.phone || '—'} · ${row.user?.email || '—'}`],
          ['Amount', money(row.amount / 100, row.currency)],
          ['Access through', date(row.currentPeriodEndsAt)],
          ['Created', date(row.createdAt)],
          ['Razorpay order / payment', `${row.razorpayOrderId} / ${row.razorpayPaymentId || '—'}`],
          ['Payment record ID', row.id],
        ];
        break;
      case 'subscriptions':
        title = person(row.user);
        badge = `${row.planCode} · ${row.status}`;
        rows = [
          ['Contact', `${row.user?.phone || '—'} · ${row.user?.email || '—'}`],
          ['Cancel at period end', row.cancelAtPeriodEnd ? 'Yes' : 'No'],
          ['Current period ends', date(row.currentPeriodEndsAt)],
          ['Created', date(row.createdAt)],
          ['Razorpay subscription', row.razorpaySubscriptionId],
          ['Subscription record ID', row.id],
        ];
        break;
      case 'listing_views':
        title = row.listing?.title || 'Listing unavailable';
        badge = `${row.visitCount} visit${row.visitCount === 1 ? '' : 's'}`;
        rows = [
          ['Viewer', `${person(row.user)} · ${row.user?.phone || '—'} · ${row.user?.email || '—'}`],
          ['Property', `${row.listing?.city || '—'}, ${row.listing?.locality || '—'}`],
          ['Last viewed', date(row.lastViewedAt)],
        ];
        break;
      case 'listing_reviews':
        title = row.listing?.title || 'Listing unavailable';
        badge = `Review · ${row.status}`;
        rows = [
          ['Owner', `${person(row.listing?.owner)} · ${row.listing?.owner?.phone || '—'} · ${row.listing?.owner?.email || '—'}`],
          ['Property', `${row.listing?.city || '—'}, ${row.listing?.locality || '—'}`],
          ['Reason', row.reason],
          ['Reviewed', date(row.createdAt)],
          ['Listing ID', row.listingId],
          ['Review ID', row.id],
        ];
        break;
    }
    const actions = section === 'users'
      ? `<div class="actions"><button class="${row.isActive ? 'reject' : 'approve'}" data-action="set-user-active" data-active="${!row.isActive}" data-name="${safe(title)}" data-id="${safe(row.id)}">${row.isActive ? 'Deactivate' : 'Reactivate'}</button></div>`
      : '';
    return `<article class="card"><div><span class="pill">${safe(badge)}</span><h3>${safe(title)}</h3><div class="detail">${details(rows)}</div></div>${actions}</article>`;
  }

  function renderRecords() {
    $('records-title').textContent = sectionTitles[state.section];
    $('records-count').textContent = `(${state.records.length} of ${state.total})`;
    $('records-content').innerHTML = state.records.length
      ? state.records.map((row) => recordCard(state.section, row)).join('')
      : '<div class="empty">No records found.</div>';
    $('load-more-records').classList.toggle('hidden', state.nextOffset === null);
  }

  async function loadRecords(section, append = false) {
    const offset = append ? state.nextOffset : 0;
    if (offset === null) return;
    if (!append) {
      state.records = [];
      $('records-content').innerHTML = '<div class="empty">Loading records…</div>';
    }
    try {
      const result = await api(`/api/admin/records/${encodeURIComponent(section)}?limit=50&offset=${offset}`);
      if (state.section !== section) return;
      state.records = append ? state.records.concat(result.records) : result.records;
      state.total = result.total;
      state.nextOffset = result.nextOffset;
      renderRecords();
    } catch (error) {
      $('records-content').innerHTML = `<div class="empty">${safe(error.message)}</div>`;
      throw error;
    }
  }

  $('connect-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    state.base = location.origin;
    state.key = $('admin-key').value.trim();
    try {
      await loadListings();
      $('admin-tabs').classList.remove('hidden');
      status('Connected. The admin key stays in this browser tab.', 'success');
    } catch (error) {
      status(error.message, 'error');
    }
  });
  $('api-address').textContent = state.base;

  $('refresh-listings').addEventListener('click', () =>
    loadListings()
      .then(() => status('Advertisement queue refreshed.', 'success'))
      .catch((error) => status(error.message, 'error')),
  );
  $('refresh-records').addEventListener('click', () =>
    loadRecords(state.section)
      .then(() => status('Records refreshed.', 'success'))
      .catch((error) => status(error.message, 'error')),
  );
  $('load-more-records').addEventListener('click', () =>
    loadRecords(state.section, true).catch((error) => status(error.message, 'error')),
  );
  $('create-user-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    const values = Object.fromEntries(new FormData(form));
    submit.disabled = true;
    try {
      await api('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      form.reset();
      status('User created. Phone and email verification are still required.', 'success');
      try {
        await loadRecords('users');
      } catch (error) {
        status(`User created, but the list could not refresh: ${error.message}`, 'error');
      }
    } catch (error) {
      status(error.message, 'error');
    } finally {
      submit.disabled = false;
    }
  });
  $('admin-tabs').addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-view]');
    if (!button) return;
    state.section = button.dataset.view;
    $('admin-tabs').querySelectorAll('.tab').forEach((tab) =>
      tab.classList.toggle('active', tab === button),
    );
    const isQueue = state.section === 'queue';
    $('listings-queue').classList.toggle('hidden', !isQueue);
    $('records-panel').classList.toggle('hidden', isQueue);
    $('user-admin').classList.toggle('hidden', state.section !== 'users');
    if (!isQueue) {
      $('records-eyebrow').textContent =
        state.section === 'users' ? 'USER MANAGEMENT' : 'DATABASE · READ ONLY';
      try {
        await loadRecords(state.section);
      } catch (error) {
        status(error.message, 'error');
      }
    }
  });
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    button.disabled = true;
    try {
      if (button.dataset.action === 'approve') {
        await api(`/api/admin/listings/${encodeURIComponent(button.dataset.id)}/review`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'ACTIVE' }),
        });
        status('Advertisement approved.', 'success');
        await loadListings();
      } else if (button.dataset.action === 'reject') {
        const reason = prompt('Reason for rejection (shown to the advertiser):', 'Please update your listing details.');
        if (reason === null) return;
        await api(`/api/admin/listings/${encodeURIComponent(button.dataset.id)}/review`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'REJECTED', reason }),
        });
        status('Advertisement rejected.', 'success');
        await loadListings();
      } else if (button.dataset.action === 'set-user-active') {
        const isActive = button.dataset.active === 'true';
        const name = button.dataset.name || 'this user';
        const prompt = isActive
          ? `Reactivate ${name}? The user will be able to sign in again.`
          : `Deactivate ${name}? This blocks sign-in and hides active properties, but preserves all records.`;
        if (!window.confirm(prompt)) return;
        await api(`/api/admin/users/${encodeURIComponent(button.dataset.id)}/active`, {
          method: 'PATCH',
          body: JSON.stringify({ isActive }),
        });
        status(`User ${isActive ? 'reactivated' : 'deactivated'}.`, 'success');
        await loadRecords('users');
      }
    } catch (error) {
      status(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  });
})();
