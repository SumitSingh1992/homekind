(() => {
  const $ = (id) => document.getElementById(id);
  const state = { base: '', key: '' };
  const safe = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const status = (message, kind = '') => { const el=$('connection-status');el.textContent=message;el.className=`notice ${kind}`; };
  async function api(path, options = {}) {
    const response = await fetch(`${state.base}${path}`, { ...options, headers: { 'Content-Type':'application/json', 'x-admin-key':state.key, ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  }
  const money = (value) => `₹${Number(value).toLocaleString('en-IN')}`;
  function renderListings(rows) {
    $('listing-count').textContent=rows.length;
    $('listings-content').innerHTML=rows.length?rows.map((item)=>{
      const person=item.advertiser||{};
      return `<article class="card"><div><span class="pill">${safe(item.kind)} · ${safe(item.status)}</span><h3>${safe(item.title)}</h3><div class="detail"><strong>${safe(item.propertyType)}</strong> · ${safe(item.city)}, ${safe(item.locality)}<br>${money(item.price)} · ${safe(item.beds)} beds · ${safe(item.area)}<br>${safe(item.description||'No description supplied')}<br><strong>Advertiser:</strong> ${safe(person.name||'Name not provided')} · ${safe(person.phone)} · ${safe(person.role)}<br><strong>Phone OTP:</strong> ${person.phoneVerifiedAt?'Verified':'Not verified'}<br><strong>Submitted:</strong> ${safe(new Date(item.createdAt).toLocaleString())}</div></div><div class="actions"><button class="approve" data-action="approve" data-id="${safe(item.id)}">Approve</button><button class="reject" data-action="reject" data-id="${safe(item.id)}">Reject</button></div></article>`;
    }).join(''):'<div class="empty">No advertisements are waiting for review.</div>';
  }
  async function loadListings() { $('listings-content').innerHTML='<div class="empty">Loading advertisements…</div>';try{const result=await api('/api/admin/listings?status=PENDING');renderListings(result.listings||[])}catch(e){$('listings-content').innerHTML=`<div class="empty">${safe(e.message)}</div>`;throw e} }
  $('connect-form').addEventListener('submit',async(event)=>{event.preventDefault();state.base=$('api-url').value.trim().replace(/\/+$/,'');state.key=$('admin-key').value.trim();if(!state.base)state.base=location.origin;try{await loadListings();status('Connected. Review listing evidence before taking action.','success')}catch(e){status(e.message,'error')}});
  $('refresh-listings').addEventListener('click',()=>loadListings().then(()=>status('Advertisement queue refreshed.','success')).catch(e=>status(e.message,'error')));
  document.addEventListener('click',async(event)=>{const button=event.target.closest('button[data-action]');if(!button)return;button.disabled=true;try{if(button.dataset.action==='approve'){await api(`/api/admin/listings/${encodeURIComponent(button.dataset.id)}/review`,{method:'PATCH',body:JSON.stringify({status:'ACTIVE'})});status('Advertisement approved.','success');await loadListings()}else if(button.dataset.action==='reject'){const reason=prompt('Reason for rejection (shown to the advertiser):','Please update your listing details.');if(reason===null){button.disabled=false;return}await api(`/api/admin/listings/${encodeURIComponent(button.dataset.id)}/review`,{method:'PATCH',body:JSON.stringify({status:'REJECTED',reason})});status('Advertisement rejected.','success');await loadListings()}}catch(e){status(e.message,'error')}finally{button.disabled=false}});
})();
