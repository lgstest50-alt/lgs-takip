/* ==========================================================================
   LGS Gelişim Takip — veli/öğrenci için yazdırılabilir gelişim raporu
   rapor.html?id=<studentId>
   Tarayıcının "Yazdır → PDF olarak kaydet" özelliğiyle PDF üretilir;
   ek kütüphane veya sunucu gerekmez.
   ========================================================================== */
(function () {
  'use strict';

  var L = window.LGS;
  var h = L.h;

  var studentId = new URLSearchParams(location.search).get('id');
  var root = h.$('#report');
  var me = null;
  var student = null;
  var ref = null;
  var exams = [];
  var topicState = {};
  var notes = [];
  var goal = null;

  boot();

  async function boot() {
    if (!L.configured) {
      L.setupBanner();
      root.innerHTML = '<div class="card"><div class="empty"><p>Kurulum tamamlanmadı.</p></div></div>';
      return;
    }
    if (!studentId) { location.replace('panel.html'); return; }

    try {
      me = await L.auth.require('index.html');
    } catch (err) {
      root.innerHTML = '<div class="card"><div class="form-error">' + h.esc(L.humanError(err)) + '</div></div>';
      return;
    }
    if (!me) return;

    paintIdentity();
    h.$('#print-btn').addEventListener('click', function () { window.print(); });

    try {
      await load();
    } catch (err) {
      root.innerHTML = '<div class="card"><div class="form-error">' + h.esc(L.humanError(err)) + '</div></div>';
      return;
    }
    render();
  }

  function paintIdentity() {
    h.$$('[data-user-name]').forEach(function (n) { n.textContent = me.full_name || me.email || ''; });
    h.$$('[data-user-role]').forEach(function (n) { n.textContent = h.roleLabel(me.role); });
    h.$$('[data-user-initials]').forEach(function (n) { n.textContent = h.initials(me.full_name || me.email); });
  }

  async function load() {
    ref = await L.data.reference();
    var results = await Promise.all([
      L.data.student(studentId),
      L.data.exams(studentId),
      L.data.topicState(studentId),
      L.data.notes(studentId),
      L.data.goal(studentId)
    ]);
    student = results[0];
    exams = results[1];
    topicState = results[2];
    notes = results[3];
    goal = results[4];
  }

  function subjectName(code) {
    var s = ref.subjectByCode[code];
    return s ? s.name : code;
  }

  function num(v) { return Number(v) || 0; }

  function render() {
    if (!student) {
      root.innerHTML = '<div class="card"><div class="empty"><div class="big">🔍</div>' +
        '<h2>Öğrenci bulunamadı</h2><p>Kayıt silinmiş olabilir veya erişim yetkiniz yok.</p>' +
        '<a class="btn no-print" href="panel.html">Panele dön</a></div></div>';
      return;
    }

    var siteName = L.cfg.SITE_NAME || 'LGS Takip';
    var last = exams[0] || null;
    var first = exams.length ? exams[exams.length - 1] : null;
    var last5 = exams.slice(0, 5);
    var avg5 = last5.length
      ? last5.reduce(function (a, e) { return a + num(e.total_net); }, 0) / last5.length
      : null;
    var best = exams.reduce(function (acc, e) {
      return !acc || num(e.total_net) > num(acc.total_net) ? e : acc;
    }, null);
    var delta = last && first && exams.length > 1 ? num(last.total_net) - num(first.total_net) : null;

    var counts = { not_started: 0, in_progress: 0, completed: 0, needs_review: 0 };
    ref.topics.forEach(function (t) { counts[topicState[t.id] || 'not_started']++; });
    var needsReview = ref.topics.filter(function (t) { return topicState[t.id] === 'needs_review'; });

    // Ders bazlı ortalama (son 5 deneme)
    var agg = {};
    last5.forEach(function (e) {
      (e.exam_results || []).forEach(function (r) {
        var a = agg[r.subject_code] || (agg[r.subject_code] = { c: 0, w: 0, b: 0, net: 0, n: 0 });
        a.c += num(r.correct); a.w += num(r.wrong); a.b += num(r.blank); a.net += num(r.net); a.n += 1;
      });
    });

    var today = new Date();
    var period = first ? h.fmtDate(first.exam_date) + ' – ' + h.fmtDate(last.exam_date) : 'deneme yok';

    var html = '';

    html += '<div class="report-head">' +
      '<div>' +
        '<h1>Gelişim Raporu</h1>' +
        '<div style="font-size:17px;font-weight:650">' + h.esc(student.full_name) + '</div>' +
        '<div class="report-meta">' +
          (student.grade ? student.grade + '. sınıf' : '') +
          (student.school ? ' · ' + h.esc(student.school) : '') +
          (student.target_school ? ' · hedef: ' + h.esc(student.target_school) : '') +
        '</div>' +
        '<div class="report-meta">Dönem: ' + h.esc(period) + '</div>' +
      '</div>' +
      '<div class="report-brand">' +
        '<div class="brand-name">' + h.esc(siteName) + '</div>' +
        '<div class="report-meta">Rapor: ' + h.fmtDate(today.toISOString().slice(0, 10)) + '</div>' +
      '</div>' +
    '</div>';

    html += '<div class="grid grid-4">' +
      stat('Deneme', h.fmtInt(exams.length), 'kayıt') +
      stat('Son net', last ? h.fmtNet(last.total_net) : '—', last ? h.fmtDate(last.exam_date) : '') +
      stat('İlkden bu yana', delta === null ? '—' : (delta >= 0 ? '+' : '') + h.fmtNet(delta), exams.length > 1 ? 'net değişimi' : '') +
      stat('Tahmini puan', last ? h.fmtNet(last.estimated_score) : '—', '100–500 tahmini') +
      '</div>';

    html += '<div class="grid grid-3" style="margin-top:16px">' +
      stat('Son 5 ortalama', avg5 === null ? '—' : h.fmtNet(avg5), 'net') +
      stat('En iyi net', best ? h.fmtNet(best.total_net) : '—', best ? h.fmtDate(best.exam_date) : '') +
      stat('Hedef puan', goal && goal.target_score ? h.fmtNet(goal.target_score) : '—', goal && goal.target_school ? h.esc(goal.target_school) : '') +
      '</div>';

    if (exams.length) {
      html += '<section class="report-section"><h2>Net gelişimi</h2>' +
        '<div class="card"><div class="chart-wrap"><canvas id="r-net"></canvas></div></div></section>';
    }

    // Ders bazlı ortalama
    if (Object.keys(agg).length) {
      html += '<section class="report-section"><h2>Ders bazlı ortalama (son ' + last5.length + ' deneme)</h2>' +
        '<table class="table"><thead><tr><th>Ders</th><th class="right">Doğru</th><th class="right">Yanlış</th>' +
        '<th class="right">Boş</th><th class="right">Net</th></tr></thead><tbody>' +
        ref.subjects.map(function (s) {
          var a = agg[s.code];
          if (!a) return '';
          return '<tr><td>' + h.esc(s.name) + '</td>' +
            '<td class="right num">' + h.fmtNet(a.c / a.n) + '</td>' +
            '<td class="right num">' + h.fmtNet(a.w / a.n) + '</td>' +
            '<td class="right num">' + h.fmtNet(a.b / a.n) + '</td>' +
            '<td class="right num"><strong>' + h.fmtNet(a.net / a.n) + '</strong></td></tr>';
        }).join('') +
        '</tbody></table></section>';
    }

    // Son deneme dökümü
    if (last) {
      var byCode = {};
      (last.exam_results || []).forEach(function (r) { byCode[r.subject_code] = r; });
      html += '<section class="report-section"><h2>Son deneme · ' + h.fmtDate(last.exam_date) +
        (last.publisher ? ' · ' + h.esc(last.publisher) : '') + '</h2>' +
        '<table class="table"><thead><tr><th>Ders</th><th class="right">D</th><th class="right">Y</th>' +
        '<th class="right">B</th><th class="right">Net</th></tr></thead><tbody>' +
        ref.subjects.map(function (s) {
          var r = byCode[s.code];
          if (!r) return '';
          return '<tr><td>' + h.esc(s.name) + '</td>' +
            '<td class="right num">' + r.correct + '</td>' +
            '<td class="right num">' + r.wrong + '</td>' +
            '<td class="right num">' + r.blank + '</td>' +
            '<td class="right num"><strong>' + h.fmtNet(r.net) + '</strong></td></tr>';
        }).join('') +
        '<tr><td><strong>Toplam</strong></td><td colspan="3"></td>' +
        '<td class="right num"><strong>' + h.fmtNet(last.total_net) + '</strong></td></tr>' +
        '</tbody></table></section>';
    }

    // Konu durumu
    html += '<section class="report-section"><h2>Konu durumu</h2>' +
      '<div class="grid grid-4">' +
        stat('Tamamlandı', h.fmtInt(counts.completed), 'konu') +
        stat('Devam ediyor', h.fmtInt(counts.in_progress), 'konu') +
        stat('Tekrar gerekli', h.fmtInt(counts.needs_review), 'konu') +
        stat('Başlanmadı', h.fmtInt(counts.not_started), 'konu') +
      '</div>' +
      (needsReview.length
        ? '<div style="margin-top:12px"><strong>Tekrar edilecek konular:</strong> ' +
          needsReview.slice(0, 12).map(function (t) {
            return h.esc(t.name) + ' <span class="report-meta">(' + h.esc(subjectName(t.subject_code)) + ')</span>';
          }).join(' · ') + '</div>'
        : '') +
      '</section>';

    // Notlar
    if (notes.length) {
      html += '<section class="report-section"><h2>Eğitimci notları</h2>';
      notes.slice(0, 5).forEach(function (n) {
        html += '<div style="padding:8px 0;border-bottom:1px solid #eef0f6">' +
          '<div class="report-meta">' + h.fmtDate(String(n.created_at).slice(0, 10)) +
          (n.author && n.author.full_name ? ' · ' + h.esc(n.author.full_name) : '') + '</div>' +
          '<div>' + h.esc(n.content) + '</div></div>';
      });
      html += '</section>';
    }

    html += '<div class="report-foot">' +
      'Bu rapor ' + h.esc(siteName) + ' tarafından ' + h.fmtDate(today.toISOString().slice(0, 10)) +
      ' tarihinde oluşturuldu. Net = doğru − yanlış/3. Tahmini puan 100–500 ölçeğinde bir tahmindir; ' +
      'resmî LGS puanı standart puana göre hesaplanır.' +
      '</div>';

    root.innerHTML = html;

    if (exams.length) window.LGSCharts.netTrend(h.$('#r-net'), exams);
  }

  function stat(label, value, hint) {
    return '<div class="stat"><div class="stat-label">' + h.esc(label) + '</div>' +
      '<div class="stat-value">' + h.esc(String(value)) + '</div>' +
      '<div class="stat-hint">' + h.esc(hint || '') + '</div></div>';
  }
})();
