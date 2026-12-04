/*
 * Kitchen display: New -> Preparing -> Ready -> Served.
 * Each status change is written to shared state, so the customer's
 * status steps update on their phone.
 */
(function () {
  var S = window.SQR;
  var board = document.getElementById('board');
  var servedEl = document.getElementById('served');
  var LATE_MS = 15 * 60 * 1000;
  var authed = false;

  // [status, column title, button label, next status]
  var COLS = [
    ['new', 'New', 'Start preparing', 'preparing'],
    ['preparing', 'Preparing', 'Mark ready', 'ready'],
    ['ready', 'Ready', 'Served', 'served']
  ];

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

  function ticket(o, col) {
    var items = o.items.map(function (i) { return '<li>' + i.qty + '× ' + esc(i.name) + '</li>'; }).join('');
    return '<article class="ticket">' +
      '<div class="top"><b>#' + o.id + '</b><span class="pill light">Table ' + pad(o.table) + '</span></div>' +
      '<div class="row" style="margin-top:6px"><span class="muted">' + (o.paid ? 'Paid' : 'Unpaid') + '</span>' +
      '<span class="timer" data-since="' + o.createdAt + '">00:00</span></div>' +
      '<ul>' + items + '</ul>' +
      '<button class="btn" data-id="' + o.id + '" data-next="' + col[3] + '">' + col[2] + '</button>' +
      '</article>';
  }

  function render() {
    if (!authed) return;
    var all = S.get().orders;
    var active = all.filter(function (o) { return o.status !== 'served'; })
      .sort(function (a, b) { return a.createdAt - b.createdAt; });
    board.innerHTML = COLS.map(function (col) {
      var list = active.filter(function (o) { return o.status === col[0]; });
      return '<section class="kds-col"><h3><span>' + col[1] + '</span><span class="pill">' + list.length + '</span></h3>' +
        (list.length ? list.map(function (o) { return ticket(o, col); }).join('')
          : '<p style="opacity:.6;font-size:14px">No tickets</p>') +
        '</section>';
    }).join('');
    servedEl.textContent = 'Served: ' + all.filter(function (o) { return o.status === 'served'; }).length;
    tick();
  }

  function tick() {
    document.querySelectorAll('.timer[data-since]').forEach(function (el) {
      var ms = Date.now() - Number(el.getAttribute('data-since'));
      el.textContent = mmss(ms);
      el.style.color = ms > LATE_MS ? '#b91c1c' : '';
    });
  }

  board.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-next]');
    if (!btn) return;
    S.setOrderStatus(Number(btn.getAttribute('data-id')), btn.getAttribute('data-next'));
  });

  window.addEventListener('sqr:error', function (e) { alert(e.detail); });
  window.addEventListener('sqr:change', render);
  setInterval(tick, 1000);
  document.getElementById('logout').addEventListener('click', function () { SQRAuth.logout(); });
  SQRAuth.gate(board, function () { authed = true; S.load(); render(); });
})();
