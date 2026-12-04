/*
 * Shared data layer for the Smart QR restaurant prototype.
 * State lives in localStorage so the customer, kitchen and owner pages
 * (open in different tabs of the same browser) stay in sync.
 * All sample data (menu, prices in INR, tables, WiFi) is placeholder content.
 */
(function () {
  var KEY = 'sqr:v1';
  var TAX_RATE = 0.05;
  var LOW_STOCK = 4;
  var LATE_AFTER_MS = 3 * 60 * 1000;

  function seed() {
    return {
      restaurant: { name: 'Demo Kitchen', googleReviewUrl: 'https://www.google.com/' },
      wifi: { name: 'Restaurant_Guest', password: 'taste20' },
      tables: Array.from({ length: 12 }, function (_, i) { return { id: i + 1 }; }),
      menu: [
        { id: 'm1', name: 'Paneer Tikka', category: 'Starters', price: 390, stock: 20, available: true, desc: 'Smoky cottage cheese, mint chutney' },
        { id: 'm2', name: 'Garlic Bread', category: 'Starters', price: 250, stock: 30, available: true, desc: 'Toasted, butter and herbs' },
        { id: 'm3', name: 'Smash Burger', category: 'Mains', price: 890, stock: 12, available: true, desc: 'Beef patty, cheddar, pickles & house sauce', time: '15-20 min', spice: 'Medium spicy' },
        { id: 'm4', name: 'Margherita', category: 'Mains', price: 1290, stock: 8, available: true, desc: 'Wood-fired base, fresh mozzarella, basil', time: '15-20 min' },
        { id: 'm5', name: 'Chicken Biryani', category: 'Mains', price: 790, stock: 3, available: true, desc: 'Basmati, slow-cooked chicken, raita', time: '20-25 min', spice: 'Spicy' },
        { id: 'm6', name: 'Mint Cooler', category: 'Drinks', price: 390, stock: 25, available: true, desc: 'Fresh mint, lime, soda' },
        { id: 'm7', name: 'Sweet Lassi', category: 'Drinks', price: 250, stock: 18, available: true, desc: 'Chilled yogurt, cardamom' },
        { id: 'm8', name: 'Gulab Jamun', category: 'Desserts', price: 180, stock: 15, available: true, desc: 'Warm syrup-soaked dumplings' }
      ],
      orders: [],
      requests: [],
      reviews: [],
      alerts: [],
      nextOrderNo: 128
    };
  }

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* storage blocked or corrupt: fall through to seed */ }
    return seed();
  }

  var state = load();

  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
    window.dispatchEvent(new CustomEvent('sqr:change'));
  }

  // Pick up changes made in other tabs.
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) {
      state = load();
      window.dispatchEvent(new CustomEvent('sqr:change'));
    }
  });

  function alert_(kind, text) {
    state.alerts.unshift({ id: Date.now() + Math.random(), kind: kind, text: text, at: Date.now() });
    state.alerts = state.alerts.slice(0, 20);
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
    save: save,
    reset: function () { state = seed(); save(); },
    totals: totals,
    money: function (n) { return 'Rs ' + Number(n).toLocaleString('en-IN'); },

    placeOrder: function (table, cart) {
      var items = cart.map(function (c) {
        var m = state.menu.find(function (x) { return x.id === c.id; });
        return { id: m.id, name: m.name, price: m.price, qty: c.qty };
      });
      items.forEach(function (it) {
        var m = state.menu.find(function (x) { return x.id === it.id; });
        m.stock = Math.max(0, m.stock - it.qty);
        if (m.stock <= LOW_STOCK) alert_('lowstock', m.name + ': low stock, ' + m.stock + ' portions left');
      });
      var order = {
        id: state.nextOrderNo++,
        table: table,
        items: items,
        status: 'new',          // new -> preparing -> ready -> served
        payment: null,          // 'online' | 'cash' | 'counter'
        paid: false,
        createdAt: Date.now()
      };
      state.orders.unshift(order);
      alert_('whatsapp', 'New order #' + order.id + ' · Table ' + String(table).padStart(2, '0') + ' · ' + api.money(totals(items).total));
      save();
      return order;
    },

    setOrderStatus: function (id, status) {
      var o = state.orders.find(function (x) { return x.id === id; });
      if (o) { o.status = status; save(); }
    },

    setPayment: function (id, method) {
      var o = state.orders.find(function (x) { return x.id === id; });
      if (!o) return;
      o.payment = method;
      // Online payment is marked paid immediately in this mock; cash / counter wait for staff.
      o.paid = method === 'online';
      save();
    },

    markPaid: function (id) {
      var o = state.orders.find(function (x) { return x.id === id; });
      if (o) { o.paid = true; save(); }
    },

    request: function (table, type) {
      state.requests.unshift({ id: Date.now() + Math.random(), table: table, type: type, createdAt: Date.now(), done: false });
      if (type === 'bill') alert_('whatsapp', 'Bill requested · Table ' + String(table).padStart(2, '0'));
      else alert_('whatsapp', 'Waiter requested · Table ' + String(table).padStart(2, '0'));
      save();
    },

    resolveRequest: function (id) {
      var r = state.requests.find(function (x) { return x.id === id; });
      if (r) { r.done = true; save(); }
    },

    addReview: function (table, stars, text) {
      state.reviews.unshift({ id: Date.now(), table: table, stars: stars, text: text || '', at: Date.now() });
      save();
    },

    updateMenuItem: function (id, patch) {
      var m = state.menu.find(function (x) { return x.id === id; });
      if (m) { Object.assign(m, patch); save(); }
    },

    dismissAlert: function (id) {
      state.alerts = state.alerts.filter(function (a) { return a.id !== id; });
      save();
    },

    // Tables a customer is currently seated at (has an unpaid order).
    openOrdersFor: function (table) {
      return state.orders.filter(function (o) { return o.table === table && !o.paid; });
    }
  };

  window.SQR = api;
})();
