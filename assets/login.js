/* ==========================================================================
   LGS Gelişim Takip — giriş / kayıt ekranı
   ========================================================================== */
(function () {
  'use strict';

  var L = window.LGS;
  var h = L.h;

  var errorBox = h.$('#auth-error');
  var infoBox = h.$('#auth-info');

  boot();

  function boot() {
    if (!L.configured) {
      L.setupBanner();
      h.$$('form button[type=submit]').forEach(function (b) {
        b.disabled = true;
        b.title = 'Önce assets/config.js dosyasını doldurun';
      });
      return;
    }

    bindTabs();
    bindLogin();
    bindRegister();

    // Zaten oturum varsa panele geç
    L.auth.session().then(function (session) {
      if (session) location.replace('panel.html');
    }).catch(function () { /* sessiz: giriş ekranında kal */ });
  }

  function bindTabs() {
    h.$$('#auth-tabs [data-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-mode');
        h.$$('#auth-tabs [data-mode]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        h.$('#login-form').hidden = mode !== 'login';
        h.$('#register-form').hidden = mode !== 'register';
        hideMessages();
      });
    });
  }

  function hideMessages() {
    errorBox.hidden = true;
    infoBox.hidden = true;
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
    infoBox.hidden = true;
  }

  function showInfo(message) {
    infoBox.textContent = message;
    infoBox.hidden = false;
    errorBox.hidden = true;
  }

  function bindLogin() {
    var form = h.$('#login-form');
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      hideMessages();
      var btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      var data = new FormData(form);
      try {
        await L.auth.signIn(String(data.get('email') || ''), String(data.get('password') || ''));
        location.replace('panel.html');
      } catch (err) {
        btn.disabled = false;
        showError(L.humanError(err));
      }
    });
  }

  function bindRegister() {
    var form = h.$('#register-form');

    // Rol seçimine göre davet kodu ipucunu güncelle
    function syncCodeHint() {
      var checked = form.querySelector('input[name="role"]:checked');
      var role = checked ? checked.value : 'student';
      var hint = h.$('#reg-code-hint');
      if (hint) {
        hint.innerHTML = role === 'parent'
          ? 'Öğretmeninizin verdiği <strong>veli</strong> kodu. Kodunuz yoksa boş bırakın.'
          : 'Öğretmeninizin verdiği <strong>öğrenci</strong> kodu. Kodunuz yoksa boş bırakın.';
      }
    }
    form.querySelectorAll('input[name="role"]').forEach(function (r) {
      r.addEventListener('change', syncCodeHint);
    });
    syncCodeHint();

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      hideMessages();
      var btn = form.querySelector('[type=submit]');
      var data = new FormData(form);

      var password = String(data.get('password') || '');
      if (password.length < 6) {
        showError('Şifre en az 6 karakter olmalı.');
        return;
      }

      btn.disabled = true;
      var role = String(data.get('role') || 'student');
      var code = String(data.get('invite_code') || '').trim();

      try {
        var result = await L.auth.signUp({
          email: String(data.get('email') || ''),
          password: password,
          fullName: String(data.get('full_name') || ''),
          role: role
        });

        if (result.session) {
          if (!code) {
            location.replace('panel.html');
            return;
          }

          // Kod verildiyse hesabı hemen öğrenciye bağla
          try {
            if (role === 'parent') await L.data.linkParent(code);
            else await L.data.linkStudent(code);
            L.toast('Hesap açıldı ve öğrenciye bağlandı.', 'ok');
          } catch (linkErr) {
            L.toast('Hesap açıldı; kod bağlanamadı: ' + L.humanError(linkErr), 'err');
          }
          setTimeout(function () { location.replace('panel.html'); }, 1300);
        } else {
          btn.disabled = false;
          showInfo('Hesap oluşturuldu. E-posta adresinize gönderilen doğrulama bağlantısına tıklayıp giriş yapın.');
          form.hidden = true;
          h.$('#login-form').hidden = false;
          h.$$('#auth-tabs [data-mode]').forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-mode') === 'login');
          });
        }
      } catch (err) {
        btn.disabled = false;
        showError(L.humanError(err));
      }
    });
  }
})();
