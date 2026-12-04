/*
 * Customer view: opened from the table QR code, e.g. index.html?table=5
 * Views: home, menu, cart, status, bill, services, review
 */
(function () {
  var S = window.SQR;
  var app = document.getElementById('app');

  var params = new URLSearchParams(location.search);
  var table = parseInt(params.get('table'), 10);
  if (!table || table < 1 || table > S.get().tables.length) table = 5;

  var view = 'home';
  var category = null;
  var cart = {};                 // menu id -> qty (this device only)
  var lastOrderId = readLastOrder();
  var payOpen = false;
  var review = { stars: 0, text: '', sent: false };
  var copied = false;
  var placing = false;

  function readLastOrder() {
    try { return JSON.parse(localStorage.getItem('sqr:last:' + table)) || null; } catch (e) { return null; }
  }
  function writeLastOrder(id) {
    try { localStorage.setItem('sqr:last:' + table, JSON.stringify(id)); } catch (e) { /* storage blocked */ }
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function mmss(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    return pad(Math.floor(s / 60)) + ':' + pad(s % 60);
  }
  function go(v) { view = v; if (v !== 'bill') payOpen = false; render(); window.scrollTo(0, 0); }
  function cartCount() { return Object.keys(cart).reduce(function (n, k) { return n + cart[k]; }, 0); }
  function cartItems() {
    return Object.keys(cart).filter(function (k) { return cart[k] > 0; })
      .map(function (k) { return { id: k, qty: cart[k] }; });
  }
  function menuItem(id) { return S.get().menu.find(function (m) { return m.id === id; }); }
  function toast(kind, text) {
    var wrap = document.getElementById('toasts');
    var el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<div class="wa">' + esc(kind) + '</div>' + esc(text);
    wrap.appendChild(el);
    setTimeout(function () { el.remove(); }, 4000);
  }

  function header() {
    var back = view !== 'home'
      ? '<button class="btn ghost" data-act="go" data-to="home">← Home</button>'
      : '';
    return '<div class="topbar">' +
      '<div class="brand"><div class="brand-mark">🍴</div><div>' + esc(S.get().restaurant.name) + '</div></div>' +
      '<div class="row" style="gap:8px">' + back + '<span class="pill">Table ' + pad(table) + '</span></div>' +
      '</div>';
  }

  // ---------- views ----------

  function viewHome() {
    var myOrder = lastOrderId ? S.get().orders.find(function (o) { return o.id === lastOrderId; }) : null;
    var track = myOrder && !myOrder.paid
      ? '<div class="card"><div class="row"><div><b>Order #' + myOrder.id + '</b><div class="muted">' +
        statusLabel(myOrder.status) + '</div></div>' +
        '<button class="btn small" data-act="go" data-to="status">Track</button></div></div>'
      : '';
    return '<div class="hero"><span class="pill light">Table ' + pad(table) + '</span>' +
      '<h2 style="margin-top:10px">Order from your table</h2>' +
      '<p>Browse the menu, order and pay without waiting in line.</p></div>' +
      '<button class="btn" data-act="go" data-to="menu">View Menu →</button>' +
      '<div class="grid-2" style="margin-top:12px">' +
        tile('🔔', 'Request Waiter', 'One tap to call', 'services') +
        tile('📶', 'Free WiFi', 'Network & password', 'services') +
        tile('🧾', 'Request Bill', 'Pay your way', 'bill') +
        tile('⭐', 'Reviews', 'Rate your meal', 'review') +
      '</div>' + track;
  }
  function tile(ico, title, sub, to) {
    return '<button class="tile" data-act="go" data-to="' + to + '"><span class="ico">' + ico +
      '</span><b>' + title + '</b><small>' + sub + '</small></button>';
  }

  function viewMenu() {
    var menu = S.get().menu;
    var cats = [];
    menu.forEach(function (m) { if (cats.indexOf(m.category) < 0) cats.push(m.category); });
    if (!category || cats.indexOf(category) < 0) category = cats[0];
    var tabs = '<div class="tabs">' + cats.map(function (c) {
      return '<button class="tab' + (c === category ? ' on' : '') + '" data-act="cat" data-c="' + esc(c) + '">' + esc(c) + '</button>';
    }).join('') + '</div>';
    var items = menu.filter(function (m) { return m.category === category; }).map(function (m) {
      var q = cart[m.id] || 0;
      var ctrl;
      if (!m.available || m.stock <= 0) ctrl = '<span class="pill light">Sold out</span>';
      else if (q > 0) ctrl = '<span class="qty"><button data-act="dec" data-id="' + m.id + '">−</button><b>' + q +
        '</b><button class="add" data-act="inc" data-id="' + m.id + '">+</button></span>';
      else ctrl = '<button class="btn small" data-act="inc" data-id="' + m.id + '">Add</button>';
      var low = m.available && m.stock > 0 && m.stock <= S.LOW_STOCK ? '<div class="muted" style="color:#b45309">Only ' + m.stock + ' left</div>' : '';
      return '<div class="menu-item"><div class="thumb">' + thumbFor(m.category) + '</div>' +
        '<div class="info"><div class="name">' + esc(m.name) + '</div><div class="muted">' + esc(m.desc) + '</div>' +
        '<div class="price">' + S.money(m.price) + '</div>' + low + '</div>' + ctrl + '</div>';
    }).join('');
    var bar = cartCount() > 0
      ? '<div class="cart-bar"><span>' + cartCount() + ' item' + (cartCount() > 1 ? 's' : '') + ' · ' +
        S.money(S.totals(cartItems().map(function (c) { return { price: menuItem(c.id).price, qty: c.qty }; })).subtotal) +
        '</span><button data-act="go" data-to="cart">View cart →</button></div>'
      : '';
    return '<h2 style="margin:4px 0 12px">Digital Menu</h2>' + tabs + '<div class="card">' + items + '</div>' + bar;
  }
  function thumbFor(c) {
    return { Starters: '🥗', Mains: '🍽️', Drinks: '🥤', Desserts: '🍮' }[c] || '🍴';
  }

  function viewCart() {
    var items = cartItems();
    if (!items.length) {
      return '<div class="card"><h3>Your cart is empty</h3><p class="muted">Add something from the menu.</p>' +
        '<button class="btn" data-act="go" data-to="menu">Go to menu</button></div>';
    }
    var lines = items.map(function (c) {
      var m = menuItem(c.id);
      return '<div class="line"><span>' + c.qty + ' × ' + esc(m.name) + '</span><span>' + S.money(m.price * c.qty) + '</span></div>';
    }).join('');
    var t = S.totals(items.map(function (c) { return { price: menuItem(c.id).price, qty: c.qty }; }));
    return '<h2 style="margin:4px 0 12px">Your order</h2><div class="card">' + lines +
      '<div class="line"><span>Subtotal</span><span>' + S.money(t.subtotal) + '</span></div>' +
      '<div class="line"><span>Tax (' + Math.round(S.TAX_RATE * 100) + '%)</span><span>' + S.money(t.tax) + '</span></div>' +
      '<div class="line total"><span>Total</span><span>' + S.money(t.total) + '</span></div></div>' +
      '<button class="btn" style="margin-top:12px" data-act="place">Place order</button>' +
      '<button class="btn secondary" style="margin-top:8px" data-act="go" data-to="menu">Add more</button>';
  }

  function statusLabel(s) {
    return { new: 'Order received', preparing: 'Preparing', ready: 'Ready to serve', served: 'Served' }[s] || s;
  }

  function viewStatus() {
    var o = lastOrderId ? S.get().orders.find(function (x) { return x.id === lastOrderId; }) : null;
    if (!o) return '<div class="card"><h3>No active order</h3><button class="btn" data-act="go" data-to="menu">View menu</button></div>';
    var rank = { new: 1, preparing: 2, ready: 3, served: 4 }[o.status];
    var steps = [['Order received', 1], ['Preparing', 2], ['Ready', 3], ['Served', 4]].map(function (s) {
      var cls = s[1] < rank ? 'done' : s[1] === rank ? 'now' : '';
      if (o.status === 'served') cls = 'done';
      return '<div class="step ' + cls + '"><span class="dot"></span>' + s[0] + '</div>';
    }).join('');
    return '<div class="card" style="text-align:center"><div class="brand-mark" style="margin:0 auto 10px;background:#15803d">✓</div>' +
      '<h3 style="font-size:18px">Order Confirmed</h3><span class="pill light">#' + o.id + ' · Table ' + pad(table) + '</span>' +
      '<p class="muted" style="margin-top:10px">Usually 15–20 min</p></div>' +
      '<div class="card"><div class="status-steps">' + steps + '</div></div>' +
      '<div class="grid-2" style="margin-top:12px"><button class="btn secondary" data-act="go" data-to="menu">Order more</button>' +
      '<button class="btn" data-act="go" data-to="bill">View bill</button></div>';
  }

  function openBill() {
    var open = S.openOrdersFor(table);
    var agg = {};
    open.forEach(function (o) {
      o.items.forEach(function (it) {
        agg[it.id] = agg[it.id] || { name: it.name, price: it.price, qty: 0 };
        agg[it.id].qty += it.qty;
      });
    });
    return { open: open, lines: Object.keys(agg).map(function (k) { return agg[k]; }) };
  }

  function viewBill() {
    var b = openBill();
    if (!b.open.length) {
      var paid = lastOrderId && S.get().orders.some(function (o) { return o.id === lastOrderId && o.paid; });
      return '<div class="card" style="text-align:center"><div class="brand-mark" style="margin:0 auto 10px;background:#15803d">✓</div>' +
        '<h3>' + (paid ? 'Paid. Thank you!' : 'No open bill') + '</h3>' +
        '<p class="muted">' + (paid ? 'Hope you enjoyed your meal.' : 'Place an order to see your bill here.') + '</p>' +
        (paid ? '<button class="btn" data-act="go" data-to="review">Rate your meal</button>' :
          '<button class="btn" data-act="go" data-to="menu">View menu</button>') + '</div>';
    }
    var t = S.totals(b.lines);
    var rows = b.lines.map(function (l) {
      return '<div class="line"><span>' + l.qty + ' × ' + esc(l.name) + '</span><span>' + S.money(l.price * l.qty) + '</span></div>';
    }).join('');
    var waiting = b.open.some(function (o) { return o.payment === 'cash' || o.payment === 'counter'; });
    var state = waiting
      ? '<span class="pill warn">Waiting for staff to confirm</span>'
      : '<span class="pill light">Payment pending</span>';
    return '<h2 style="margin:4px 0 12px">Your bill</h2><div class="card">' + state + '<div style="margin-top:10px">' + rows +
      '<div class="line"><span>Subtotal</span><span>' + S.money(t.subtotal) + '</span></div>' +
      '<div class="line"><span>Tax (' + Math.round(S.TAX_RATE * 100) + '%)</span><span>' + S.money(t.tax) + '</span></div>' +
      '<div class="line total"><span>Total</span><span>' + S.money(t.total) + '</span></div></div></div>' +
      (waiting ? '' : '<button class="btn" style="margin-top:12px" data-act="pay:open">Pay bill</button>');
  }

  function paySheet() {
    if (!payOpen) return '';
    var opt = function (m, title, sub, ico) {
      return '<button class="pay-opt" data-act="pay:method" data-m="' + m + '"><span><b>' + title + '</b><small>' + sub +
        '</small></span><span style="font-size:20px">' + ico + '</span></button>';
    };
    return '<div class="sheet-backdrop" data-act="pay:close"><div class="sheet">' +
      '<h3>Choose payment</h3>' +
      opt('online', 'Online Payment', 'Card or wallet (demo: no real charge)', '💳') +
      opt('cash', 'Cash at Table', 'Pay your waiter', '💵') +
      opt('counter', 'Pay at Counter', 'Pay on your way out', '🏪') +
      '</div></div>';
  }

  function viewServices() {
    var pending = S.get().requests.find(function (r) { return r.table === table && r.type === 'waiter' && !r.done; });
    var waiter = pending
      ? '<div class="row"><b>Waiter called</b><span class="pill" data-since="' + pending.createdAt + '" data-kind="waiter">Waiting 00:00</span></div>' +
        '<p class="muted">A team member is on the way.</p>'
      : '<p class="muted">Need a waiter? One tap to call.</p>' +
        '<button class="btn" data-act="waiter">🔔 Request Waiter</button>';
    return '<h2 style="margin:4px 0 12px">Services</h2>' +
      '<div class="card"><h3>Request Waiter</h3>' + waiter + '</div>' +
      '<div class="card"><h3>Free WiFi</h3><p class="muted">' + esc(S.get().wifi.name) + '</p>' +
      '<div class="row" style="gap:8px"><input type="text" readonly value="' + esc(S.get().wifi.password) + '" aria-label="WiFi password">' +
      '<button class="btn small" data-act="copy">Copy</button></div>' +
      (copied ? '<span class="pill light" style="margin-top:8px">Copied to clipboard</span>' : '') + '</div>';
  }

  function viewReview() {
    if (review.sent) {
      var g = review.stars === 5 && S.get().restaurant.googleReviewUrl
        ? '<a class="btn secondary" style="margin-top:12px" target="_blank" rel="noopener" href="' +
          esc(S.get().restaurant.googleReviewUrl) + '">📍 Review on Google</a>'
        : '';
      return '<div class="card" style="text-align:center"><h3>Thank you!</h3><div class="stars">' + stars(review.stars, false) +
        '</div>' + g + '</div>';
    }
    return '<h2 style="margin:4px 0 12px">How was your meal?</h2><div class="card">' +
      '<div class="stars">' + stars(review.stars, true) + '</div>' +
      '<textarea id="rtext" rows="4" placeholder="Tell us more (optional)">' + esc(review.text) + '</textarea>' +
      '<button class="btn" style="margin-top:12px" data-act="review:send"' + (review.stars ? '' : ' disabled') + '>Submit Review</button></div>';
  }
  function stars(n, interactive) {
    var out = '';
    for (var i = 1; i <= 5; i++) {
      out += interactive
        ? '<button class="' + (i <= n ? 'on' : '') + '" data-act="stars" data-n="' + i + '" aria-label="' + i + ' stars">★</button>'
        : '<span style="font-size:28px;color:' + (i <= n ? '#f59e0b' : '#cbd5e1') + '">★</span>';
    }
    return out;
  }

  // ---------- render ----------

  var views = { home: viewHome, menu: viewMenu, cart: viewCart, status: viewStatus, bill: viewBill, services: viewServices, review: viewReview };

  function render() {
    app.innerHTML = header() + (views[view] ? views[view]() : viewHome()) + paySheet();
    var t = document.getElementById('rtext');
    if (t) t.addEventListener('input', function (e) { review.text = e.target.value; });
    tick();
  }

  // Live timers for waiter requests (Waiting -> Late after 3 minutes)
  function tick() {
    document.querySelectorAll('[data-since]').forEach(function (el) {
      var ms = Date.now() - Number(el.getAttribute('data-since'));
      var late = ms > S.LATE_AFTER_MS;
      el.className = 'pill ' + (late ? 'late' : '');
      el.textContent = (late ? 'Late ' : 'Waiting ') + mmss(ms);
    });
  }

  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t || t.disabled) return;
    var a = t.getAttribute('data-act');
    if (a === 'go') return go(t.getAttribute('data-to'));
    if (a === 'cat') { category = t.getAttribute('data-c'); return render(); }
    if (a === 'inc') { var id = t.getAttribute('data-id'); cart[id] = (cart[id] || 0) + 1; return render(); }
    if (a === 'dec') { var d = t.getAttribute('data-id'); cart[d] = (cart[d] || 0) - 1; if (cart[d] <= 0) delete cart[d]; return render(); }
    if (a === 'place') {
      var items = cartItems();
      if (!items.length || placing) return;
      placing = true;
      return S.placeOrder(table, items).then(function (order) {
        placing = false;
        if (!order) return;   // error already shown via sqr:error
        lastOrderId = order.id; writeLastOrder(order.id);
        cart = {};
        toast('Kitchen', 'Order #' + order.id + ' sent to the kitchen');
        go('status');
      });
    }
    if (a === 'waiter') { S.request(table, 'waiter'); return; }
    if (a === 'copy') {
      var pw = S.get().wifi.password;
      var done = function () { copied = true; render(); setTimeout(function () { copied = false; render(); }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(pw).then(done, done); else done();
      return;
    }
    if (a === 'pay:open') { payOpen = true; return render(); }
    if (a === 'pay:close') { if (e.target === t) { payOpen = false; render(); } return; }
    if (a === 'pay:method') {
      var m = t.getAttribute('data-m');
      return S.payTable(table, m).then(function (res) {
        if (!res) return;
        payOpen = false;
        toast('Bill', m === 'online' ? 'Payment received. Thank you!' : 'Bill requested. Staff will confirm.');
        render();
      });
    }
    if (a === 'stars') { review.stars = Number(t.getAttribute('data-n')); return render(); }
    if (a === 'review:send') {
      return S.addReview(table, review.stars, review.text.trim()).then(function (rv) {
        if (!rv) return;
        review.sent = true;
        render();
      });
    }
  });

  // Re-render when kitchen/owner pages change shared state.
  window.addEventListener('sqr:change', function () {
    if (view === 'review' && review.sent) return render();
    render();
  });
  window.addEventListener('sqr:error', function (e) { toast('Error', e.detail); });
  setInterval(tick, 1000);

  render();
})();
