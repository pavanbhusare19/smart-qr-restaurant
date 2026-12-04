/*
 * Staff login gate for the kitchen and owner pages.
 *  SQRAuth.gate(root, onReady): shows a password form inside `root` until the
 *  server confirms the login, then calls onReady().
 *  SQRAuth.logout(): ends the session and reloads the page.
 */
(function () {
  function showLogin(root, onReady) {
    root.innerHTML =
      '<div class="card" style="max-width:360px;margin:48px auto">' +
        '<h3>Staff login</h3>' +
        '<p class="muted">Enter the staff password to continue.</p>' +
        '<form id="login-form">' +
          '<input type="password" id="login-pw" placeholder="Password" autocomplete="current-password" required>' +
          '<div style="height:10px"></div>' +
          '<button class="btn" type="submit">Log in</button>' +
          '<p class="muted" id="login-err" style="color:#b91c1c;min-height:18px"></p>' +
        '</form>' +
      '</div>';
    document.getElementById('login-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var pw = document.getElementById('login-pw').value;
      var err = document.getElementById('login-err');
      err.textContent = '';
      fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pw })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) throw new Error(d.error || 'Login failed');
          return d;
        });
      }).then(function () {
        onReady();
      }).catch(function (e2) {
        err.textContent = e2.message;
      });
    });
  }

  window.SQRAuth = {
    gate: function (root, onReady) {
      fetch('/api/auth/me').then(function (r) {
        if (r.ok) onReady();
        else showLogin(root, onReady);
      }).catch(function () {
        showLogin(root, onReady);
      });
    },
    logout: function () {
      return fetch('/api/auth/logout', { method: 'POST' }).then(function () {
        location.reload();
      });
    }
  };
})();
