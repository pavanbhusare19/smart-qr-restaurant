/*
 * Storage for the restaurant state.
 *  - DATABASE_URL set: the whole state is kept as one JSONB document in PostgreSQL
 *    (table app_state, row id = 1). Saves are queued, so the latest state always wins.
 *  - DATABASE_URL not set: the state is kept in backend/data/db.json (local development).
 * Later, the state can be split into proper tables without changing server.js routes.
 */
const fs = require('fs');
const path = require('path');

const FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'db.json');
const DB_URL = process.env.DATABASE_URL || '';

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
    nextOrderNo: 128,
    nextId: 1
  };
}

let state = null;
let pool = null;
let chain = Promise.resolve();   // saves run one after another

function writeFile() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, FILE);
}

function writeDb() {
  return pool.query('UPDATE app_state SET data = $1::jsonb, updated_at = now() WHERE id = 1', [JSON.stringify(state)]);
}

async function init() {
  if (DB_URL) {
    const { Pool } = require('pg');
    const local = /localhost|127\.0\.0\.1/.test(DB_URL);
    pool = new Pool({ connectionString: DB_URL, ssl: local ? false : { rejectUnauthorized: false } });
    await pool.query('CREATE TABLE IF NOT EXISTS app_state (id INT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())');
    const r = await pool.query('SELECT data FROM app_state WHERE id = 1');
    if (r.rows.length) {
      state = r.rows[0].data;
    } else {
      state = seed();
      await pool.query('INSERT INTO app_state (id, data) VALUES (1, $1::jsonb)', [JSON.stringify(state)]);
    }
    console.log('Storage: PostgreSQL');
  } else {
    try {
      state = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    } catch (e) {
      state = seed();
    }
    writeFile();
    console.log('Storage: JSON file at ' + FILE);
  }
}

// Queue a save. Each save writes the state as it is when it runs, so the newest state is stored last.
function save() {
  chain = chain.catch(function () { /* keep the queue alive after a failed write */ }).then(function () {
    return pool ? writeDb() : Promise.resolve(writeFile());
  });
  return chain;
}

module.exports = {
  init: init,
  get: function () { return state; },
  save: save,
  reset: function () { state = seed(); return save(); },
  newId: function () { state.nextId += 1; return state.nextId; }
};
