/* ==========================================================================
   LGS Gelişim Takip — giriş ekranı
   • Öğrenci/veli: tek görüntüleme kodu (e-posta/şifre yok)
   • Eğitimci: e-posta + şifre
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
    bindCodeForm();
    bindStaffForm();
    bindForgot();

    resumeSession();
  }

  /* Oturum zaten varsa doğru sayfaya gönder */
  async function resumeSession() {
    try {
      var session = await L.auth.session();
      if (!session) return;

      var me = await L.auth.me();
      if (me && h.isStaff(me.role)) {
        location.replace('panel.html');
        return;
      }

      var access = await L.db.from('viewer_access').select('student_id').limit(1);
      if (!access.error && access.data && access.data.length) {
        location.replace('panel.html');
      }
    } catch (err) {
      /* giriş ekranında kal */
    }
  }

  function bindTabs() {
    h.$$('#auth-tabs [data-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-mode');
        h.$$('#auth-tabs [data-mode]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        h.$('#code-form').hidden = mode !== 'code';
        h.$('#login-form').hidden = mode !== 'staff';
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

  /* ------------------------------------------------------- kod ile giriş */
  function bindCodeForm() {
    var form = h.$('#code-form');
    var input = h.$('#code-input');

    input.addEventListener('input', function () {
      input.value = input.value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 8);
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      hideMessages();

      var code = String(input.value || '').trim().toUpperCase();
      if (code.length !== 8) {
        showError('Kod 8 karakter olmalı. Öğretmeninizin verdiği kodu kontrol edin.');
        return;
      }

      var btn = form.querySelector('[type=submit]');
      btn.disabled = true;

      try {
        var session = await L.auth.session();
        if (!session) await L.auth.signInAnonymously();
        await L.data.redeemCode(code);
        location.replace('panel.html');
      } catch (err) {
        btn.disabled = false;
        showError(L.humanError(err));
      }
    });
  }

  /* ---------------------------------------------------- eğitimci girişi */
  function bindStaffForm() {
    var form = h.$('#login-form');
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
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

  /* --------------------------------------------------- şifre sıfırlama */
  function bindForgot() {
    var link = h.$('#forgot-link');
    if (!link) return;

    link.addEventListener('click', function (event) {
      event.preventDefault();
      hideMessages();

      var currentEmail = (h.$('#login-email') || {}).value || '';
      var box = L.modal(
        '<h2>Şifre sıfırlama</h2>' +
        '<p class="card-sub">Eğitimci hesabınızın e-posta adresini girin. Sıfırlama bağlantısı gönderilir.</p>' +
        '<div class="field"><label>E-posta</label>' +
        '<input class="input" name="email" type="email" autocomplete="email" required value="' + h.esc(currentEmail) + '" /></div>' +
        '<div class="form-error" id="reset-error" hidden></div>' +
        '<div class="modal-actions"><button class="btn" data-close>Vazgeç</button>' +
        '<button class="btn btn-primary" id="reset-send">Bağlantı gönder</button></div>'
      );

      box.querySelector('[data-close]').addEventListener('click', L.closeModal);

      box.querySelector('#reset-send').addEventListener('click', async function () {
        var btn = this;
        var errorBox2 = box.querySelector('#reset-error');
        var email = box.querySelector('[name=email]').value.trim();

        errorBox2.hidden = true;
        if (!email) {
          errorBox2.hidden = false;
          errorBox2.textContent = 'E-posta adresini girin.';
          return;
        }

        btn.disabled = true;
        try {
          await L.auth.resetPassword(email);
          L.closeModal();
          showInfo('Sıfırlama bağlantısı gönderildi. Gelen kutunuzu ve spam klasörünü kontrol edin.');
        } catch (err) {
          btn.disabled = false;
          errorBox2.hidden = false;
          errorBox2.textContent = L.humanError(err);
        }
      });
    });
  }
})();
