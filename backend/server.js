/*
 * Smart QR restaurant backend.
 *  - Serves the four frontend pages and their CSS/JS (only those folders, not data/).
 *  - REST API under /api for menu, orders, payments, service requests, reviews and alerts.
 *  - Socket.IO pushes the full state to every open page after each change, so
 *    the kitchen, dashboard and customer phones stay in sync.
 */
const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const db = require('./db');

const ROOT = path.join(__dirname, '..');        // repo root with the HTML/CSS/JS
const PORT = process.env.PORT || 3000;
const TAX_RATE = 0.05;
const LOW_STOCK = 4;
const PAYMENTS = ['online', 'cash', 'counter'];
const STATUSES = ['new', 'preparing', 'ready', 'served'];

const app = express();
app.use(express.json({ limit: '100kb' }));
app.set('trust proxy', 1);   // Render sits behind a proxy, so req.secure works

// ---------- owner / staff login ----------
// Password comes from OWNER_PASSWORD. If it is not set, a random one is printed in the logs.
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || crypto.randomBytes(9).toString('base64url');
if (!process.env.OWNER_PASSWORD) console.log('OWNER_PASSWORD not set. Temporary password: ' + OWNER_PASSWORD);
const SECRET = crypto.randomBytes(32);       // signs login tokens; changes on every restart
const SESSION_MS = 12 * 60 * 60 * 1000;
const COOKIE = 'owner_session';
const attempts = {};                          // ip -> { count, until }

function sha(s) { return crypto.createHash('sha256').update(String(s)).digest(); }
function sign(payload) { return crypto.createHmac('sha256', SECRET).update(payload).digest('hex'); }
function makeToken() { const exp = String(Date.now() + SESSION_MS); return exp + '.' + sign(exp); }
function validToken(t) {
  const parts = String(t || '').split('.');
  if (parts.length !== 2) return false;
  const exp = parts[0];
  const sig = parts[1];
  const good = sign(exp);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return false;
  return Number(exp) > Date.now();
}
function readCookie(req, name) {
  const found = (req.headers.cookie || '').split(';').map(function (s) { return s.trim(); })
    .find(function (s) { return s.startsWith(name + '='); });
  return found ? decodeURIComponent(found.slice(name.length + 1)) : '';
}
function requireOwner(req, res, next) {
  if (validToken(readCookie(req, COOKIE))) return next();
  res.status(401).json({ error: 'Owner login required' });
}

const server = http.createServer(app);
const io = new Server(server);

// ---------- helpers ----------

function st() { return db.get(); }

function intIn(v, min, max) {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

function bad(res, msg) { return res.status(400).json({ error: msg }); }

function totals(items) {
  const subtotal = items.reduce(function (s, it) { return s + it.price * it.qty; }, 0);
  const tax = Math.round(subtotal * TAX_RATE);
  return { subtotal: subtotal, tax: tax, total: subtotal + tax };
}

function pushAlert(kind, text) {
  st().alerts.unshift({ id: db.newId(), kind: kind, text: text, at: Date.now() });
  st().alerts = st().alerts.slice(0, 20);
}

function pad(n) { return String(n).padStart(2, '0'); }

// Save, then send the full state to every connected page.
function commit(res, body) {
  return db.save().then(function () {
    io.emit('changed');   // pages reload their own data when they hear this
    res.json(body === undefined ? { ok: true } : body);
  }).catch(function (err) {
    console.error('Save failed:', err.message);
    res.status(500).json({ error: 'Could not save. Please try again.' });
  });
}

// ---------- frontend pages (explicit list, so data/ is never served) ----------

const PAGES = ['index.html', 'order.html', 'kitchen.html', 'dashboard.html'];
PAGES.forEach(function (p) {
  app.get('/' + p, function (req, res) { res.sendFile(path.join(ROOT, p)); });
});
app.get('/', function (req, res) { res.sendFile(path.join(ROOT, 'index.html')); });
app.use('/css', express.static(path.join(ROOT, 'css')));
app.use('/js', express.static(path.join(ROOT, 'js')));

// ---------- API ----------

// Login, logout and session check.
app.post('/api/auth/login', function (req, res) {
  const ip = req.ip;
  const a = attempts[ip] || { count: 0, until: 0 };
  if (a.until > Date.now()) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  const given = typeof req.body.password === 'string' ? req.body.password : '';
  if (given && crypto.timingSafeEqual(sha(given), sha(OWNER_PASSWORD))) {
    delete attempts[ip];
    const secure = req.secure ? '; Secure' : '';
    res.setHeader('Set-Cookie', COOKIE + '=' + makeToken() + '; HttpOnly; Path=/; SameSite=Lax; Max-Age=' + (SESSION_MS / 1000) + secure);
    return res.json({ ok: true });
  }
  a.count += 1;
  if (a.count >= 5) { a.count = 0; a.until = Date.now() + 15 * 60 * 1000; }
  attempts[ip] = a;
  res.status(401).json({ error: 'Wrong password' });
});

app.post('/api/auth/logout', function (req, res) {
  res.setHeader('Set-Cookie', COOKIE + '=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/auth/me', function (req, res) {
  if (validToken(readCookie(req, COOKIE))) return res.json({ ok: true });
  res.status(401).json({ error: 'Not logged in' });
});

// Public: menu, tables, WiFi and restaurant details. No customer data.
app.get('/api/state', function (req, res) {
  const s = st();
  res.json({ restaurant: s.restaurant, wifi: s.wifi, tables: s.tables, menu: s.menu });
});

// Public: orders and service requests for one table only (what that guest's phone needs).
app.get('/api/table/:table/state', function (req, res) {
  const table = intIn(req.params.table, 1, st().tables.length);
  if (!table) return res.status(404).json({ error: 'Unknown table' });
  res.json({
    orders: st().orders.filter(function (o) { return o.table === table; }),
    requests: st().requests.filter(function (r) { return r.table === table; })
  });
});

// Staff only: everything, including all tables, alerts and reviews.
app.get('/api/staff/state', requireOwner, function (req, res) { res.json(st()); });

// Create an order from a customer's cart.
app.post('/api/orders', function (req, res) {
  const table = intIn(req.body.table, 1, st().tables.length);
  if (!table) return bad(res, 'Invalid table');
  const lines = Array.isArray(req.body.items) ? req.body.items : [];
  if (!lines.length) return bad(res, 'Cart is empty');

  // Merge duplicate lines, then check every item before changing anything.
  const wanted = {};
  for (const l of lines) {
    const qty = intIn(l.qty, 1, 50);
    if (!qty || typeof l.id !== 'string') return bad(res, 'Invalid item');
    wanted[l.id] = (wanted[l.id] || 0) + qty;
  }
  const items = [];
  for (const id of Object.keys(wanted)) {
    const m = st().menu.find(function (x) { return x.id === id; });
    if (!m) return bad(res, 'Unknown menu item');
    if (!m.available || m.stock < wanted[id]) return bad(res, m.name + ' is not available in that quantity');
    items.push({ id: m.id, name: m.name, price: m.price, qty: wanted[id] });
  }

  items.forEach(function (it) {
    const m = st().menu.find(function (x) { return x.id === it.id; });
    m.stock -= it.qty;
    if (m.stock <= LOW_STOCK) pushAlert('lowstock', m.name + ': low stock, ' + m.stock + ' portions left');
  });

  const order = {
    id: st().nextOrderNo++,
    table: table,
    items: items,
    status: 'new',
    payment: null,
    paid: false,
    createdAt: Date.now()
  };
  st().orders.unshift(order);
  pushAlert('whatsapp', 'New order #' + order.id + ' · Table ' + pad(table) + ' · Rs ' + totals(items).total);
  commit(res, order);
});

// Kitchen / owner moves an order through its statuses.
app.patch('/api/orders/:id', requireOwner, function (req, res) {
  const o = st().orders.find(function (x) { return x.id === Number(req.params.id); });
  if (!o) return res.status(404).json({ error: 'Order not found' });
  if (!STATUSES.includes(req.body.status)) return bad(res, 'Invalid status');
  o.status = req.body.status;
  commit(res, o);
});

// Owner marks a single order as paid (cash or counter payments).
app.post('/api/orders/:id/paid', requireOwner, function (req, res) {
  const o = st().orders.find(function (x) { return x.id === Number(req.params.id); });
  if (!o) return res.status(404).json({ error: 'Order not found' });
  o.paid = true;
  commit(res, o);
});

// Customer pays the whole open bill of a table.
app.post('/api/tables/:table/pay', function (req, res) {
  const table = intIn(req.params.table, 1, st().tables.length);
  const method = req.body.method;
  if (!table) return bad(res, 'Invalid table');
  if (!PAYMENTS.includes(method)) return bad(res, 'Invalid payment method');
  const open = st().orders.filter(function (o) { return o.table === table && !o.paid; });
  if (!open.length) return bad(res, 'No open bill');
  open.forEach(function (o) {
    o.payment = method;
    o.paid = method === 'online'; // online is marked paid at once (mock gateway)
  });
  if (method !== 'online') {
    st().requests.unshift({ id: db.newId(), table: table, type: 'bill', createdAt: Date.now(), done: false });
    pushAlert('whatsapp', 'Bill requested · Table ' + pad(table));
  }
  commit(res, { paid: method === 'online', orders: open.length });
});

// Waiter or bill request.
app.post('/api/requests', function (req, res) {
  const table = intIn(req.body.table, 1, st().tables.length);
  if (!table) return bad(res, 'Invalid table');
  if (!['waiter', 'bill'].includes(req.body.type)) return bad(res, 'Invalid request type');
  const r = { id: db.newId(), table: table, type: req.body.type, createdAt: Date.now(), done: false };
  st().requests.unshift(r);
  pushAlert('whatsapp', (req.body.type === 'bill' ? 'Bill' : 'Waiter') + ' requested · Table ' + pad(table));
  commit(res, r);
});

app.patch('/api/requests/:id', requireOwner, function (req, res) {
  const r = st().requests.find(function (x) { return x.id === Number(req.params.id); });
  if (!r) return res.status(404).json({ error: 'Request not found' });
  r.done = true;
  commit(res, r);
});

app.post('/api/reviews', function (req, res) {
  const table = intIn(req.body.table, 1, st().tables.length);
  const stars = intIn(req.body.stars, 1, 5);
  if (!table || !stars) return bad(res, 'Invalid review');
  const text = String(req.body.text || '').trim().slice(0, 500);
  const rv = { id: db.newId(), table: table, stars: stars, text: text, at: Date.now() };
  st().reviews.unshift(rv);
  commit(res, rv);
});

// Owner edits price, stock or availability.
app.patch('/api/menu/:id', requireOwner, function (req, res) {
  const m = st().menu.find(function (x) { return x.id === req.params.id; });
  if (!m) return res.status(404).json({ error: 'Menu item not found' });
  const b = req.body;
  if (b.price !== undefined) {
    const v = intIn(b.price, 0, 100000);
    if (v === null) return bad(res, 'Invalid price');
    m.price = v;
  }
  if (b.stock !== undefined) {
    const v = intIn(b.stock, 0, 9999);
    if (v === null) return bad(res, 'Invalid stock');
    m.stock = v;
  }
  if (b.available !== undefined) {
    if (typeof b.available !== 'boolean') return bad(res, 'Invalid availability');
    m.available = b.available;
  }
  commit(res, m);
});

app.delete('/api/alerts/:id', requireOwner, function (req, res) {
  st().alerts = st().alerts.filter(function (a) { return a.id !== Number(req.params.id); });
  commit(res);
});

// Demo only: restore sample data. Remove or protect this before going live.
app.post('/api/admin/reset', requireOwner, function (req, res) {
  db.reset();
  commit(res);
});

// JSON error handler (e.g. malformed JSON body).
app.use(function (err, req, res, next) {
  res.status(err.status || 500).json({ error: err.type === 'entity.parse.failed' ? 'Bad JSON' : 'Server error' });
});

// ---------- live updates ----------

// No full state is pushed over sockets. Pages hear 'changed' and reload what they are allowed to see.

db.init().then(function () {
  server.listen(PORT, function () {
    console.log('Smart QR restaurant running at http://localhost:' + PORT);
  });
}).catch(function (err) {
  console.error('Could not start: ' + err.message);
  process.exit(1);
});
