/*
 * Simple JSON-file storage for the prototype.
 * The whole state lives in memory and is written to data/db.json after every change
 * (written to a temp file first, then renamed, so a crash cannot leave half a file).
 * Swap this module for SQLite or PostgreSQL later without touching server.js routes.
 */
const fs = require('fs');
const path = require('path');

const FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'db.json');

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

function readFile() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (e) {
    return null; // missing or corrupt: start fresh
  }
}

function persist() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, FILE);
}

let state = readFile() || seed();
persist();

module.exports = {
  get: function () { return state; },
  save: persist,
  reset: function () { state = seed(); persist(); return state; },
  newId: function () { state.nextId += 1; return state.nextId; }
};
