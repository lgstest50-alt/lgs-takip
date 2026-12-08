/* ==========================================================================
   LGS Gelişim Takip — şifre sıfırlama bağlantısı ile yeni şifre belirleme
   Supabase sıfırlama e-postasındaki bağlantı buraya döner
   (#access_token=… içeren URL). supabase-js bunu otomatik işler
   (detectSessionInUrl: true) ve kurtarma oturumu kurar.
   ========================================================================== */
(function () {
  'use strict';

  var L = window.LGS;
  var h = L.h;

  var loading = h.$('#pw-loading');
  var form = h.$('#pw-form');
  var invalid = h.$('#pw-invalid');
  var done = h.$('#pw-done');
  var errorBox = h.$('#pw-error');

  var settled = false;

  boot();

  function boot() {
    if (!L.configured || !L.db) {
      showInvalid('Sistem yapılandırılmamış. Site yöneticisine başvurun.');
      return;
    }

    // Bağlantı hatası parametreleri (süresi dolmuş / kullanılmış)
    var query = new URLSearchParams(location.search);
    var hash = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
    var errCode = query.get('error_code') || hash.get('error_code') ||
                  query.get('error') || hash.get('error');
    if (errCode) {
      showInvalid('Bağlantının süresi dolmuş veya daha önce kullanılmış. ' +
        'Giriş ekranından yeni bir sıfırlama bağlantısı isteyebilirsiniz.');
      return;
    }

    try {
      L.db.auth.onAuthStateChange(function (event, session) {
        if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) showForm();
      });
    } catch (err) {
      /* eski tarayıcıda desteklenmezse aşağıdaki yoklama devreye girer */
    }

    bindForm();

    // supabase-js URL'deki tokenı işleyene kadar kısa süre yokla
    var tries = 0;
    (function poll() {
      if (settled) return;
      L.auth.session().then(function (session) {
        if (settled) return;
        if (session) { showForm(); return; }
        if (++tries > 25) { showInvalid(); return; }
        setTimeout(poll, 200);
      }).catch(function () {
        showInvalid();
      });
    })();
  }

  function clearHash() {
    if (location.hash) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (err) {}
    }
  }

  function showForm() {
    if (settled) return;
    settled = true;
    clearHash();
    loading.hidden = true;
    invalid.hidden = true;
    form.hidden = false;
    h.$('#pw1').focus();
  }

  function showInvalid(message) {
    if (settled) return;
    settled = true;
    loading.hidden = true;
    form.hidden = true;
    invalid.hidden = false;
    if (message) h.$('#pw-invalid-msg').textContent = message;
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function bindForm() {
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      errorBox.hidden = true;

      var p1 = form.querySelector('[name=password]').value;
      var p2 = form.querySelector('[name=password2]').value;

      if (p1.length < 6) { showError('Şifre en az 6 karakter olmalı.'); return; }
      if (p1 !== p2) { showError('İki şifre birbiriyle eşleşmiyor.'); return; }

      var btn = form.querySelector('[type=submit]');
      btn.disabled = true;

      try {
        await L.auth.updatePassword(p1);
        form.hidden = true;
        done.hidden = false;
        setTimeout(function () { location.replace('panel.html'); }, 1500);
      } catch (err) {
        btn.disabled = false;
        showError(L.humanError(err));
      }
    });
  }
})();
