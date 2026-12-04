/*
 * Owner dashboard: overview KPIs, open requests, reviews, mock WhatsApp
 * alerts, order management, menu prices & stock, table QR links, sales report.
 */
(function () {
  var S = window.SQR;
  var app = document.getElementById('dash');
  var toastWrap = document.getElementById('toasts');
  var SAMPLE_STAFF = 12;            // placeholder: this prototype has no staff module
  var STATUSES = ['new', 'preparing', 'ready', 'served'];
  var NAV = [['overview', 'Overview'], ['orders', 'Orders'], ['menu', 'Menu & Prices'], ['tables', 'Tables & QR'], ['sales', 'Sales']];
  var sec = 'overview';
  var authed = false;
  var baseUrl = location.href.replace(/[^/]*$/, '');
  var lastAlertId = (S.get().alerts[0] || {}).id;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function ago(ts) {
    var m = Math.floor((Date.now() - ts) / 60000);
    return m < 1 ? 'just now' : m + ' min ago';
  }
  function orderTotal(o) { return S.totals(o.items).total; }
  function card(title, body, extra) {
    return '<div class="card"><div class="row" style="margin-bottom:8px"><h3 style="margin:0">' + title + '</h3>' + (extra || '') + '</div>' + body + '</div>';
  }
  function kpi(label, value, dark) {
    return '<div class="kpi' + (dark ? ' dark' : '') + '"><div class="num">' + value + '</div><div class="lbl">' + label + '</div></div>';
  }
  function toast(kind, text) {
    var el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<div class="wa">' + esc(kind) + '</div>' + esc(text);
    toastWrap.appendChild(el);
    setTimeout(function () { el.remove(); }, 4000);
  }

  // ---------- sections ----------

  function overview() {
    var st = S.get();
    var openOrders = st.orders.filter(function (o) { return o.status !== 'served'; }).length;
    var occupied = {};
    st.orders.forEach(function (o) { if (!o.paid) occupied[o.table] = true; });
    var available = st.menu.filter(function (m) { return m.available && m.stock > 0; }).length;
    var kpis = '<div class="kpis">' +
      kpi('Open orders', openOrders, true) +
      kpi('Tables occupied', Object.keys(occupied).length + ' / ' + st.tables.length) +
      kpi('Staff on shift', SAMPLE_STAFF + ' <small style="font-size:11px">sample</small>') +
      kpi('Menu items live', available + ' / ' + st.menu.length) +
      '</div>';

    var open = st.requests.filter(function (r) { return !r.done; });
    var reqs = open.length ? open.map(function (r) {
      return '<div class="row" style="padding:8px 0;border-bottom:1px solid #dbe4f0"><span>' +
        (r.type === 'bill' ? '🧾 Bill' : '🔔 Waiter') + ' · Table ' + pad(r.table) + ' <span class="muted">' + ago(r.createdAt) + '</span></span>' +
        '<button class="btn ghost" data-act="done" data-id="' + r.id + '">Done</button></div>';
    }).join('') : '<p class="muted">No open requests.</p>';

    var revs = st.reviews.slice(0, 5).map(function (r) {
      return '<div style="padding:8px 0;border-bottom:1px solid #dbe4f0"><span style="color:#f59e0b">' +
        '★'.repeat(r.stars) + '</span><span style="color:#cbd5e1">' + '★'.repeat(5 - r.stars) + '</span> ' +
        '<span class="muted">Table ' + pad(r.table) + '</span><div>' + (r.text ? esc(r.text) : '<span class="muted">No comment</span>') + '</div></div>';
    }).join('') || '<p class="muted">No reviews yet.</p>';

    var alerts = st.alerts.slice(0, 8).map(function (a) {
      return '<div class="row" style="padding:10px 0;border-bottom:1px solid #dbe4f0;align-items:flex-start">' +
        '<div><span class="pill ' + (a.kind === 'lowstock' ? 'warn' : 'ok') + '">' + (a.kind === 'lowstock' ? 'Low stock' : 'WhatsApp') + '</span>' +
        '<div style="margin-top:6px;font-size:14px">' + esc(a.text) + '</div></div>' +
        '<button class="btn ghost" data-act="dismiss" data-id="' + a.id + '">✕</button></div>';
    }).join('') || '<p class="muted">No alerts.</p>';

    return kpis +
      '<div class="ov-grid">' +
        '<div>' + card('Open requests', reqs) + card('Recent reviews', revs) + '</div>' +
        '<div>' + card('Alerts', alerts, '<span class="pill light">Mock WhatsApp feed</span>') + '</div>' +
      '</div>';
  }

  function orders() {
    var list = S.get().orders.slice(0, 50);
    if (!list.length) return card('Orders', '<p class="muted">No orders yet. Place one from the customer page.</p>');
    var rows = list.map(function (o) {
      var sel = '<select data-act="status" data-id="' + o.id + '">' + STATUSES.map(function (s) {
        return '<option value="' + s + '"' + (s === o.status ? ' selected' : '') + '>' + s + '</option>';
      }).join('') + '</select>';
      var pay = o.paid
        ? '<span class="pill ok">Paid · ' + (o.payment || '') + '</span>'
        : (o.payment ? '<span class="pill warn">' + o.payment + ' · pending</span> ' : '<span class="muted">Unpaid</span> ') +
          '<button class="btn ghost" data-act="paid" data-id="' + o.id + '">Mark paid</button>';
      return '<tr><td>#' + o.id + '</td><td>T' + pad(o.table) + '</td><td class="muted">' +
        esc(o.items.map(function (i) { return i.qty + '× ' + i.name; }).join(', ')) + '</td><td>' +
        S.money(orderTotal(o)) + '</td><td>' + sel + '</td><td>' + pay + '</td></tr>';
    }).join('');
    return card('Orders', '<div style="overflow-x:auto"><table class="simple"><thead><tr><th>#</th><th>Table</th><th>Items</th><th>Total</th><th>Status</th><th>Payment</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>');
  }

  function menu() {
    var rows = S.get().menu.map(function (m) {
      return '<tr><td><b>' + esc(m.name) + '</b></td><td class="muted">' + m.category + '</td>' +
        '<td><input type="number" min="0" step="10" value="' + m.price + '" data-field="price" data-id="' + m.id + '"></td>' +
        '<td><input type="number" min="0" value="' + m.stock + '" data-field="stock" data-id="' + m.id + '"></td>' +
        '<td><input type="checkbox" data-field="available" data-id="' + m.id + '"' + (m.available ? ' checked' : '') + '></td></tr>';
    }).join('');
    return card('Menu & Prices', '<p class="muted" style="margin-top:0">Edit a value and tab out to save. Stock at or below ' + S.LOW_STOCK +
      ' triggers a low-stock alert.</p><div style="overflow-x:auto"><table class="simple"><thead><tr><th>Item</th><th>Category</th><th>Price (Rs)</th><th>Stock</th><th>On menu</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>');
  }

  function tables() {
    var st = S.get();
    var tiles = st.tables.map(function (t) {
      var occ = st.orders.some(function (o) { return o.table === t.id && !o.paid; });
      var url = baseUrl + 'order.html?table=' + t.id;
      return '<div class="card" style="margin:0"><div class="row"><b>Table ' + pad(t.id) + '</b>' +
        '<span class="pill ' + (occ ? 'warn' : 'ok') + '">' + (occ ? 'Occupied' : 'Free') + '</span></div>' +
        '<div id="qr-' + t.id + '" style="margin:10px auto;width:110px;height:110px"></div>' +
        '<div class="muted" style="word-break:break-all;font-size:11px">' + esc(url) + '</div>' +
        '<div class="row" style="margin-top:8px;gap:8px"><a class="btn ghost" href="' + esc(url) + '" target="_blank" rel="noopener">Open</a>' +
        '<button class="btn ghost" data-act="copy" data-url="' + esc(url) + '">Copy link</button></div></div>';
    }).join('');
    return card('Tables & QR codes', '<p class="muted" style="margin-top:0">Print each table\'s code. Guests scan it to open the menu for that table.</p>' +
      '<div class="grid-2" style="grid-template-columns:repeat(auto-fill,minmax(200px,1fr))">' + tiles + '</div>');
  }

  function sales() {
    var st = S.get();
    var paid = st.orders.filter(function (o) { return o.paid; });
    var total = paid.reduce(function (s, o) { return s + orderTotal(o); }, 0);
    var avg = paid.length ? Math.round(total / paid.length) : 0;
    var recent = st.orders.slice(0, 7).reverse();
    var max = Math.max.apply(null, recent.map(orderTotal).concat([1]));
    var bars = recent.map(function (o, i) {
      var h = Math.max(4, Math.round(orderTotal(o) / max * 100));
      return '<div class="' + (i === recent.length - 1 ? 'top' : '') + '" style="height:' + h + '%" title="#' + o.id + ' ' + S.money(orderTotal(o)) + '"></div>';
    }).join('');
    var report = '<div class="row"><span class="muted">Total sales (paid)</span><span class="pill light">Generated automatically</span></div>' +
      '<div style="font-size:30px;font-weight:800;margin:6px 0">' + S.money(total) + '</div>' +
      '<div class="bars">' + (bars || '<span class="muted">No orders yet</span>') + '</div>' +
      '<p class="muted" style="margin:8px 0 0">Bars: totals of the last 7 orders, oldest to newest.</p>' +
      '<button class="btn secondary" style="margin-top:12px" data-act="csv">Download CSV</button>';
    return '<div class="kpis">' + kpi('Total sales', S.money(total), true) + kpi('Paid orders', paid.length) +
      kpi('Avg order', S.money(avg)) + kpi('Unpaid orders', st.orders.length - paid.length) + '</div>' +
      '<div style="margin-top:12px">' + card('Daily Sales Report', report) + '</div>';
  }

  var views = { overview: overview, orders: orders, menu: menu, tables: tables, sales: sales };

  // ---------- render ----------

  function render() {
    if (!authed) return;
    var nav = NAV.map(function (n) {
      return '<a href="#" data-act="sec" data-s="' + n[0] + '" class="' + (n[0] === sec ? 'on' : '') + '">' + n[1] + '</a>';
    }).join('');
    app.innerHTML =
      '<div class="topbar"><div class="brand"><div class="brand-mark">📊</div><div>' + esc(S.get().restaurant.name) + '</div></div>' +
      '<div class="row" style="gap:12px"><span class="pill">Owner Dashboard</span><span class="live">Live</span>' +
      '<button class="btn ghost" data-act="logout">Log out</button><button class="btn ghost" data-act="reset">Reset demo</button></div></div>' +
      '<div class="dash"><aside class="sidebar">' + nav + '</aside><section>' + views[sec]() + '</section></div>';
    renderQRs();
    checkNewAlert();
  }

  function renderQRs() {
    if (typeof QRCode === 'undefined' || sec !== 'tables') return;
    S.get().tables.forEach(function (t) {
      var el = document.getElementById('qr-' + t.id);
      if (!el) return;
      el.innerHTML = '';
      new QRCode(el, { text: baseUrl + 'order.html?table=' + t.id, width: 110, height: 110 });
    });
  }

  function checkNewAlert() {
    var top = S.get().alerts[0];
    if (top && top.id !== lastAlertId) {
      lastAlertId = top.id;
      toast(top.kind === 'lowstock' ? 'Low stock' : 'WhatsApp', top.text);
    }
  }

  function downloadCsv() {
    var head = ['order', 'table', 'items', 'total', 'status', 'payment', 'paid'];
    var rows = S.get().orders.map(function (o) {
      return [o.id, o.table, o.items.map(function (i) { return i.qty + 'x ' + i.name; }).join('; '),
        orderTotal(o), o.status, o.payment || '', o.paid ? 'yes' : 'no'];
    });
    var csv = [head].concat(rows).map(function (r) {
      return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'sales-report.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }

  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var a = t.getAttribute('data-act');
    if (a === 'sec') { e.preventDefault(); sec = t.getAttribute('data-s'); return render(); }
    if (a === 'done') { S.resolveRequest(Number(t.getAttribute('data-id'))); return; }
    if (a === 'dismiss') { S.dismissAlert(Number(t.getAttribute('data-id'))); return; }
    if (a === 'paid') { S.markPaid(Number(t.getAttribute('data-id'))); toast('Payment', 'Order marked paid'); return; }
    if (a === 'copy') {
      var url = t.getAttribute('data-url');
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast('Link', 'Copied table link'); });
      return;
    }
    if (a === 'csv') return downloadCsv();
    if (a === 'logout') return SQRAuth.logout();
    if (a === 'reset') {
      if (confirm('Reset all demo orders, requests, reviews and menu changes?')) { S.reset(); toast('Demo', 'Data reset'); }
    }
  });

  app.addEventListener('change', function (e) {
    var t = e.target;
    if (t.matches('select[data-act="status"]')) {
      S.setOrderStatus(Number(t.getAttribute('data-id')), t.value);
      return;
    }
    var field = t.getAttribute('data-field');
    if (!field) return;
    var id = t.getAttribute('data-id');
    var patch = {};
    if (field === 'price') patch.price = Math.max(0, parseInt(t.value, 10) || 0);
    if (field === 'stock') patch.stock = Math.max(0, parseInt(t.value, 10) || 0);
    if (field === 'available') patch.available = t.checked;
    S.updateMenuItem(id, patch);
  });

  window.addEventListener('sqr:error', function (e) { toast('Error', e.detail); });
  window.addEventListener('sqr:change', render);
  SQRAuth.gate(app, function () { authed = true; S.load(); render(); });
})();
