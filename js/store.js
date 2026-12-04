/*
 * Frontend data layer, backed by the Node server (see backend/server.js).
 *  - Reads come from a local copy of the state (SQR.get()), kept fresh by Socket.IO
 *    with a slow poll as a fallback.
 *  - Writes are REST calls. They return a promise (the new object, or null on error).
 *    Errors are also broadcast as 'sqr:error' so pages can show a message.
 */
(function () {
  var TAX_RATE = 0.05;
  var LOW_STOCK = 4;
  var LATE_AFTER_MS = 3 * 60 * 1000;
  var EMPTY = {
    restaurant: { name: '' }, wifi: { name: '', password: '' },
    tables: [], menu: [], orders: [], requests: [], reviews: [], alerts: []
  };

  var state = EMPTY;
  var lastJson = '';

  function notify() { window.dispatchEvent(new CustomEvent('sqr:change')); }
  function fail(msg) { window.dispatchEvent(new CustomEvent('sqr:error', { detail: msg })); }

  // Accept new state only if it actually changed, so pages don't re-render needlessly.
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

  // Run a write, refresh state afterwards, and turn errors into 'sqr:error' events.
  function write(method, url, body) {
    return request(method, url, body).then(function (data) {
      load();
      return data;
    }).catch(function (err) {
      fail(err.message || 'Something went wrong');
      return null;
    });
  }

  function load() {
    return request('GET', '/api/state').then(setState).catch(function () { /* offline: keep last state */ });
  }

  function totals(items) {
    var subtotal = items.reduce(function (s, it) { return s + it.price * it.qty; }, 0);
    var tax = Math.round(subtotal * TAX_RATE);
    return { subtotal: subtotal, tax: tax, total: subtotal + tax };
  }

  var api = {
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

  window.SQR = api;

  // Live updates: the server pushes the full state after every change.
  if (typeof io === 'function') {
    var socket = io();
    socket.on('state', setState);
  }
  // Fallback poll, in case the socket drops (for example when the server restarts).
  setInterval(load, 10000);
  load();
})();
