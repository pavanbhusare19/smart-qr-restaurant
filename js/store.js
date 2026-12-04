/*
 * Frontend data layer, backed by the Node server.
 *  - Staff pages (window.SQR_MODE = 'staff') load everything from /api/staff/state (login needed).
 *  - Customer pages load the menu from /api/state and only their own table from /api/table/:n/state.
 *  - When anything changes the server sends 'changed', and every page reloads its own data.
 *  - Writes return a promise (the saved object, or null on error). Errors fire 'sqr:error'.
 */
(function () {
  var TAX_RATE = 0.05;
  var LOW_STOCK = 4;
  var LATE_AFTER_MS = 3 * 60 * 1000;
  var STAFF = window.SQR_MODE === 'staff';
  var TABLE = (function () {
    var n = parseInt(new URLSearchParams(location.search).get('table'), 10);
    return n >= 1 && n <= 12 ? n : 5;
  })();
  var EMPTY = {
    restaurant: { name: '' }, wifi: { name: '', password: '' },
    tables: [], menu: [], orders: [], requests: [], reviews: [], alerts: []
  };

  var state = EMPTY;
  var lastJson = '';

  function notify() { window.dispatchEvent(new CustomEvent('sqr:change')); }
  function fail(msg) { window.dispatchEvent(new CustomEvent('sqr:error', { detail: msg })); }

  // Accept new data only if it changed, so pages don't re-render needlessly.
  function setState(s) {
    var json = JSON.stringify(s);
    if (json === lastJson) return;
    lastJson = json;
    state = s;
    notify();
  }

  function request(method, url, body) {
    var opts = { method: method, headers: {} };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch(url, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) throw new Error(data.error || 'Request failed (' + r.status + ')');
        return data;
      });
    });
  }

  function load() {
    var p = STAFF
      ? request('GET', '/api/staff/state')
      : Promise.all([request('GET', '/api/state'), request('GET', '/api/table/' + TABLE + '/state')])
          .then(function (r) { return Object.assign({ reviews: [], alerts: [] }, r[0], r[1]); });
    return p.then(setState).catch(function () { /* offline or not logged in: keep what we have */ });
  }

  // Run a write, reload afterwards, and turn errors into 'sqr:error' events.
  function write(method, url, body) {
    return request(method, url, body).then(function (data) {
      load();
      return data;
    }).catch(function (err) {
      fail(err.message || 'Something went wrong');
      return null;
    });
  }

  function totals(items) {
    var subtotal = items.reduce(function (s, it) { return s + it.price * it.qty; }, 0);
    var tax = Math.round(subtotal * TAX_RATE);
    return { subtotal: subtotal, tax: tax, total: subtotal + tax };
  }

  window.SQR = {
    TAX_RATE: TAX_RATE,
    LOW_STOCK: LOW_STOCK,
    LATE_AFTER_MS: LATE_AFTER_MS,
    get: function () { return state; },
    load: load,
    totals: totals,
    money: function (n) { return 'Rs ' + Number(n).toLocaleString('en-IN'); },
    openOrdersFor: function (table) {
      return state.orders.filter(function (o) { return o.table === table && !o.paid; });
    },

    // Writes
    placeOrder: function (table, cart) {
      return write('POST', '/api/orders', { table: table, items: cart });
    },
    setOrderStatus: function (id, status) {
      return write('PATCH', '/api/orders/' + id, { status: status });
    },
    markPaid: function (id) {
      return write('POST', '/api/orders/' + id + '/paid');
    },
    payTable: function (table, method) {
      return write('POST', '/api/tables/' + table + '/pay', { method: method });
    },
    request: function (table, type) {
      return write('POST', '/api/requests', { table: table, type: type });
    },
    resolveRequest: function (id) {
      return write('PATCH', '/api/requests/' + id, { done: true });
    },
    addReview: function (table, stars, text) {
      return write('POST', '/api/reviews', { table: table, stars: stars, text: text });
    },
    updateMenuItem: function (id, patch) {
      return write('PATCH', '/api/menu/' + id, patch);
    },
    dismissAlert: function (id) {
      return write('DELETE', '/api/alerts/' + id);
    },
    reset: function () {
      return write('POST', '/api/admin/reset');
    }
  };

  // Live signal from the server: something changed, so reload our own data.
  if (typeof io === 'function') {
    var socket = io();
    socket.on('changed', load);
    socket.on('connect', load);   // catch up after a dropped connection
  }
  setInterval(load, 10000);       // fallback poll
  load();
})();
