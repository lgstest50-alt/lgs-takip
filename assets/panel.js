/* ==========================================================================
   LGS Gelişim Takip — panel (dashboard)
   Öğretmen/koç: öğrenci listesi, hızlı istatistik, öğrenci oluşturma
   Öğrenci/veli : salt okunur özet + grafikler + davet kodu ile bağlanma
   ========================================================================== */
(function () {
  'use strict';

  var L = window.LGS;
  var h = L.h;

  var me = null;
  var content = h.$('#panel-content');

  boot();

  async function boot() {
    if (!L.configured) {
      L.setupBanner();
      content.innerHTML =
        '<div class="card"><div class="empty"><div class="big">🔧</div>' +
        '<h2>Yapılandırma bekleniyor</h2>' +
        '<p><code>assets/config.js</code> dosyasına Supabase URL ve anon key girilmeli.</p>' +
        '<p class="card-sub">Adım adım yönerge: <code>KURULUM.md</code></p></div></div>';
      return;
    }

    try {
      me = await L.auth.require('index.html');
    } catch (err) {
      content.innerHTML = errorCard(L.humanError(err));
      return;
    }
    if (!me) return;

    paintIdentity();

    if (h.isStaff(me.role)) {
      await staffView();
    } else {
      await viewerView();
    }
  }

  /* ------------------------------------------------------------- ortak */
  function paintIdentity() {
    h.$$('[data-user-name]').forEach(function (n) { n.textContent = me.full_name || me.email || 'Kullanıcı'; });
    h.$$('[data-user-role]').forEach(function (n) { n.textContent = h.roleLabel(me.role); });
    h.$$('[data-user-initials]').forEach(function (n) { n.textContent = h.initials(me.full_name || me.email); });
    h.$$('[data-staff-only]').forEach(function (n) { n.hidden = !h.isStaff(me.role); });
    h.$$('[data-viewer-only]').forEach(function (n) { n.hidden = h.isStaff(me.role); });

    var out = h.$('[data-signout]');
    if (out) out.addEventListener('click', function () { L.auth.signOut(); });
  }

  function errorCard(message) {
    return '<div class="card"><div class="form-error">' + h.esc(message) + '</div>' +
           '<button class="btn" onclick="location.reload()">Yeniden dene</button></div>';
  }

  function skeleton() {
    return '<div class="grid grid-4">' + new Array(4).fill(
      '<div class="stat"><div class="stat-label">yükleniyor</div><div class="stat-value">…</div></div>'
    ).join('') + '</div>';
  }

  function scoreBadge(score) {
    if (!score) return '<span class="badge">—</span>';
    var n = Number(score);
    var cls = n >= 450 ? 'badge-ok' : n >= 380 ? 'badge-brand' : n >= 300 ? 'badge-warn' : 'badge-bad';
    return '<span class="badge ' + cls + ' num">' + h.fmtNet(n) + '</span>';
  }

  /* ---------------------------------------------------- öğretmen / koç */
  async function staffView() {
    content.innerHTML = skeleton();

    var students, exams;
    try {
      students = await L.data.students();
      exams = await allExams();
    } catch (err) {
      content.innerHTML = errorCard(L.humanError(err));
      return;
    }

    var byStudent = {};
    exams.forEach(function (e) {
      (byStudent[e.student_id] = byStudent[e.student_id] || []).push(e);
    });
    // exams zaten tarihe göre yeniden eskiye
    Object.keys(byStudent).forEach(function (id) {
      byStudent[id].sort(function (a, b) {
        return String(b.exam_date).localeCompare(String(a.exam_date));
      });
    });

    var withExam = students.filter(function (s) { return byStudent[s.id]; });
    var avgNet = withExam.length
      ? withExam.reduce(function (acc, s) { return acc + Number(byStudent[s.id][0].total_net); }, 0) / withExam.length
      : 0;

    var weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    var weekCount = exams.filter(function (e) { return new Date(e.exam_date) >= weekAgo; }).length;

    var declining = withExam.filter(function (s) {
      var list = byStudent[s.id];
      return list.length > 1 && Number(list[0].total_net) < Number(list[1].total_net);
    }).length;

    var html = '';

    html += '<div class="grid grid-4">' +
      '<div class="stat"><div class="stat-label">Öğrenci</div><div class="stat-value">' + h.fmtInt(students.length) + '</div>' +
        '<div class="stat-hint">aktif takip</div></div>' +
      '<div class="stat"><div class="stat-label">Bu hafta deneme</div><div class="stat-value">' + h.fmtInt(weekCount) + '</div>' +
        '<div class="stat-hint">son 7 gün</div></div>' +
      '<div class="stat"><div class="stat-label">Ortalama net</div><div class="stat-value">' + h.fmtNet(avgNet) + '</div>' +
        '<div class="stat-hint">son denemeler</div></div>' +
      '<div class="stat"><div class="stat-label">Düşüşte</div><div class="stat-value ' + (declining ? 'down' : '') + '">' + h.fmtInt(declining) + '</div>' +
        '<div class="stat-hint">son deneme öncekinden düşük</div></div>' +
      '</div>';

    html += '<div class="card" id="ogrenciler" style="margin-top:16px">' +
      '<div class="card-head"><h2>Öğrenciler</h2><div class="spacer"></div>' +
      '<input class="input" id="student-search" placeholder="Öğrenci ara…" style="max-width:220px" />' +
      '<button class="btn btn-primary" id="add-student">+ Öğrenci ekle</button></div>' +
      '<div id="students-table"></div></div>';

    content.innerHTML = html;

    function renderTable(filter) {
      var q = String(filter || '').toLowerCase();
      var rows = students.filter(function (s) {
        return !q || (s.full_name || '').toLowerCase().indexOf(q) >= 0 ||
               (s.school || '').toLowerCase().indexOf(q) >= 0;
      });

      if (!rows.length) {
        h.$('#students-table').innerHTML =
          '<div class="empty"><div class="big">👥</div><p>Henüz öğrenci yok.</p>' +
          '<button class="btn btn-primary" id="add-student-empty">İlk öğrenciyi ekle</button></div>';
        var b = h.$('#add-student-empty');
        if (b) b.addEventListener('click', openStudentModal);
        return;
      }

      var table = '<table class="table"><thead><tr>' +
        '<th>Öğrenci</th><th>Okul</th><th class="right">Son net</th>' +
        '<th class="right">Tahmini puan</th><th class="right">Değişim</th><th></th>' +
        '</tr></thead><tbody>';

      rows.forEach(function (s) {
        var list = byStudent[s.id] || [];
        var last = list[0];
        var prev = list[1];
        var delta = last && prev ? Number(last.total_net) - Number(prev.total_net) : null;

        table += '<tr>' +
          '<td><a href="student-detail.html?id=' + encodeURIComponent(s.id) + '"><strong>' + h.esc(s.full_name) + '</strong></a>' +
            (s.grade ? '<div class="card-sub">' + h.esc(s.grade) + '. sınıf</div>' : '') + '</td>' +
          '<td>' + h.esc(s.school || '—') + '</td>' +
          '<td class="right num">' + (last ? h.fmtNet(last.total_net) : '—') + '</td>' +
          '<td class="right">' + scoreBadge(last && last.estimated_score) + '</td>' +
          '<td class="right num">' + (delta === null ? '—' :
            '<span class="' + (delta >= 0 ? 'up' : 'down') + '">' + (delta >= 0 ? '+' : '') + h.fmtNet(delta) + '</span>') + '</td>' +
          '<td class="right"><button class="btn btn-sm" data-codes="' + h.esc(s.id) + '">Kodlar</button></td>' +
          '</tr>';
      });

      table += '</tbody></table>';
      h.$('#students-table').innerHTML = table;

      h.$$('[data-codes]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var s = students.find(function (x) { return x.id === btn.getAttribute('data-codes'); });
          if (s) openCodesModal(s);
        });
      });
    }

    renderTable('');

    var search = h.$('#student-search');
    if (search) search.addEventListener('input', function (e) { renderTable(e.target.value); });

    var addBtn = h.$('#add-student');
    if (addBtn) addBtn.addEventListener('click', openStudentModal);

    function openStudentModal() {
      var box = L.modal(
        '<h2>Yeni öğrenci</h2>' +
        '<form id="student-form">' +
        '<div class="field"><label>Ad soyad *</label><input class="input" name="full_name" required maxlength="120" /></div>' +
        '<div class="row">' +
          '<div class="field"><label>Okul</label><input class="input" name="school" maxlength="160" /></div>' +
          '<div class="field"><label>Sınıf</label><input class="input" name="grade" type="number" min="5" max="12" value="8" /></div>' +
        '</div>' +
        '<div class="row">' +
          '<div class="field"><label>Hedef lise</label><input class="input" name="target_school" maxlength="160" /></div>' +
          '<div class="field"><label>LGS yılı</label><input class="input" name="exam_year" type="number" min="2025" max="2100" value="' + (new Date().getFullYear()) + '" /></div>' +
        '</div>' +
        '<p class="card-sub">Kayıttan sonra öğrenci ve veli için davet kodları oluşturulur.</p>' +
        '<div class="modal-actions"><button type="button" class="btn" data-close>Vazgeç</button>' +
        '<button class="btn btn-primary" type="submit">Oluştur</button></div>' +
        '</form>'
      );

      box.querySelector('[data-close]').addEventListener('click', L.closeModal);

      box.querySelector('#student-form').addEventListener('submit', async function (e) {
        e.preventDefault();
        var fd = new FormData(e.target);
        var submit = e.target.querySelector('[type=submit]');
        submit.disabled = true;
        try {
          var created = await L.data.createStudent({
            full_name: String(fd.get('full_name') || '').trim(),
            school: String(fd.get('school') || '').trim(),
            grade: Number(fd.get('grade')) || 8,
            target_school: String(fd.get('target_school') || '').trim(),
            exam_year: Number(fd.get('exam_year')) || null
          }, me.id);
          L.closeModal();
          L.toast('Öğrenci oluşturuldu.', 'ok');
          await staffView();
          openCodesModal(created);
        } catch (err) {
          submit.disabled = false;
          L.toast(L.humanError(err), 'err');
        }
      });
    }
  }

  function openCodesModal(student) {
    L.modal(
      '<h2>Davet kodları</h2>' +
      '<p class="card-sub">' + h.esc(student.full_name) + ' için bağlantı kodları.</p>' +
      '<div class="field"><label>Veli kodu</label>' +
        '<input class="input num" readonly value="' + h.esc(student.parent_invite_code) + '" style="font-size:20px;letter-spacing:3px;text-align:center" />' +
        '<span class="hint">Veli, kendi hesabıyla giriş yapıp bu kodu girer.</span></div>' +
      '<div class="field"><label>Öğrenci kodu</label>' +
        '<input class="input num" readonly value="' + h.esc(student.student_invite_code) + '" style="font-size:20px;letter-spacing:3px;text-align:center" />' +
        '<span class="hint">Öğrenci, kendi hesabıyla giriş yapıp bu kodu girer.</span></div>' +
      '<div class="modal-actions"><button class="btn btn-primary" data-close>Tamam</button></div>'
    ).querySelector('[data-close]').addEventListener('click', L.closeModal);
  }

  async function allExams() {
    var res = await L.db.from('exams')
      .select('student_id, exam_date, total_net, estimated_score, weighted_net')
      .order('exam_date', { ascending: false });
    if (res.error) throw res.error;
    return res.data || [];
  }

  /* ------------------------------------------------ öğrenci / veli */
  async function viewerView() {
    var students;
    try {
      students = await L.data.students();
    } catch (err) {
      content.innerHTML = errorCard(L.humanError(err));
      return;
    }

    if (!students.length) {
      renderLinkScreen();
      return;
    }

    var student = students[0];
    var ref, exams, goal, state, notes;
    try {
      var results = await Promise.all([
        L.data.reference(),
        L.data.exams(student.id),
        L.data.goal(student.id),
        L.data.topicState(student.id),
        L.data.notes(student.id)
      ]);
      ref = results[0]; exams = results[1]; goal = results[2]; state = results[3]; notes = results[4];
    } catch (err) {
      content.innerHTML = errorCard(L.humanError(err));
      return;
    }

    var last = exams[0];
    var prev = exams[1];
    var delta = last && prev ? Number(last.total_net) - Number(prev.total_net) : null;
    var goalPct = goal && goal.target_score && last
      ? Math.max(0, Math.min(100, Math.round((Number(last.estimated_score) - 100) / (Number(goal.target_score) - 100) * 100)))
      : null;

    var counts = { not_started: 0, in_progress: 0, completed: 0, needs_review: 0 };
    ref.topics.forEach(function (t) {
      counts[state[t.id] || 'not_started']++;
    });

    var focus = ref.topics.filter(function (t) {
      var s = state[t.id];
      return s === 'needs_review' || s === 'in_progress';
    }).slice(0, 6);

    var html = '';

    html += '<div class="card" style="margin-bottom:16px"><div class="card-head" style="margin-bottom:0">' +
      '<div class="avatar" style="width:42px;height:42px;font-size:15px">' + h.esc(h.initials(student.full_name)) + '</div>' +
      '<div><h2 style="margin:0">' + h.esc(student.full_name) + '</h2>' +
      '<div class="card-sub">' +
        h.esc(student.school || 'Okul belirtilmedi') +
        (student.target_school ? ' · hedef: ' + h.esc(student.target_school) : '') +
      '</div></div>' +
      '<div class="spacer"></div>' +
      '<a class="btn" href="student-detail.html?id=' + encodeURIComponent(student.id) + '">Detay →</a>' +
      '</div></div>';

    if (students.length > 1) {
      html += '<div class="card" style="margin-bottom:16px"><div class="card-head"><h3>Öğrenciler</h3></div><div class="row">' +
        students.map(function (s) {
          return '<a class="btn' + (s.id === student.id ? ' btn-primary' : '') + '" href="student-detail.html?id=' +
            encodeURIComponent(s.id) + '">' + h.esc(s.full_name) + '</a>';
        }).join('') + '</div></div>';
    }

    html += '<div class="grid grid-4">' +
      '<div class="stat"><div class="stat-label">Son net</div><div class="stat-value">' +
        (last ? h.fmtNet(last.total_net) : '—') + '</div>' +
        '<div class="stat-hint">' + (delta === null ? 'karşılaştırma yok' :
          '<span class="' + (delta >= 0 ? 'up' : 'down') + '">' + (delta >= 0 ? '▲ +' : '▼ ') + h.fmtNet(delta) + '</span> önceki denemeye göre') + '</div></div>' +
      '<div class="stat"><div class="stat-label">Tahmini puan</div><div class="stat-value">' +
        (last ? h.fmtNet(last.estimated_score) : '—') + '</div>' +
        '<div class="stat-hint">100–500 ölçeğinde tahmin</div></div>' +
      '<div class="stat"><div class="stat-label">Hedef</div><div class="stat-value">' +
        (goal && goal.target_score ? h.fmtNet(goal.target_score) : '—') + '</div>' +
        '<div class="stat-hint">' + (goalPct === null ? 'hedef belirlenmedi' : 'hedefin %' + goalPct + ' yolundasınız') + '</div></div>' +
      '<div class="stat"><div class="stat-label">Tekrar gerekli</div><div class="stat-value">' + h.fmtInt(counts.needs_review) + '</div>' +
        '<div class="stat-hint">konu</div></div>' +
      '</div>';

    html += '<div class="grid grid-2" style="margin-top:16px">' +
      '<div class="card"><div class="card-head"><h2>Net gelişimi</h2></div>' +
        '<div class="chart-wrap">' + (exams.length ? '<canvas id="chart-net"></canvas>' :
        '<div class="empty"><div class="big">📈</div><p>Henüz deneme girilmemiş.</p></div>') + '</div></div>' +
      '<div class="card"><div class="card-head"><h2>Ders dengesi</h2><span class="card-sub">son deneme</span></div>' +
        '<div class="chart-wrap">' + (last ? '<canvas id="chart-radar"></canvas>' :
        '<div class="empty"><p>Veri yok.</p></div>') + '</div></div>' +
      '</div>';

    html += '<div class="grid grid-2" style="margin-top:16px">' +
      '<div class="card"><div class="card-head"><h2>Odaklanılacak konular</h2></div>' +
        (focus.length
          ? '<div class="topic-list">' + focus.map(function (t) {
              var st = state[t.id];
              return '<div class="topic-row"><span class="topic-dot dot-' + st + '"></span>' +
                '<span class="topic-name">' + h.esc(t.name) + '</span>' +
                '<span class="badge">' + h.esc(subjectName(ref, t.subject_code)) + '</span></div>';
            }).join('') + '</div>'
          : '<div class="empty"><p>İşaretlenmiş konu yok. 👍</p></div>') + '</div>' +
      '<div class="card"><div class="card-head"><h2>Son notlar</h2></div>' +
        (notes.length
          ? notes.slice(0, 4).map(function (n) {
              return '<div style="padding:10px 0;border-bottom:1px solid #f1f2f7">' +
                '<div class="card-sub">' + h.fmtDate(n.created_at.slice(0, 10)) +
                (n.author && n.author.full_name ? ' · ' + h.esc(n.author.full_name) : '') + '</div>' +
                '<div>' + h.esc(n.content) + '</div></div>';
            }).join('')
          : '<div class="empty"><p>Not yok.</p></div>') +
        '<div class="modal-actions"><a class="btn" href="student-detail.html?id=' + encodeURIComponent(student.id) + '">Tüm detaylar →</a></div>' +
      '</div></div>';

    content.innerHTML = html;

    if (exams.length) window.LGSCharts.netTrend(h.$('#chart-net'), exams);
    if (last) window.LGSCharts.subjectRadar(h.$('#chart-radar'), last.exam_results || [], ref.subjects);
  }

  function subjectName(ref, code) {
    var s = ref.subjectByCode[code];
    return s ? s.name.split(' ')[0] : code;
  }

  /* Bağlantı ekranı: henüz öğrenci/veli eşleşmesi yok */
  function renderLinkScreen() {
    var isParent = me.role === 'parent';
    content.innerHTML =
      '<div class="card" style="max-width:560px;margin:40px auto">' +
      '<div class="empty" style="padding-top:8px"><div class="big">🔗</div>' +
      '<h2>Hesabınızı bağlayın</h2>' +
      '<p>' + (isParent
        ? 'Öğretmeninizin verdiği <strong>veli davet kodunu</strong> girin.'
        : 'Öğretmeninizin verdiği <strong>öğrenci davet kodunu</strong> girin.') + '</p></div>' +
      '<form id="link-form">' +
      '<div class="field"><label>Davet kodu</label>' +
      '<input class="input num" name="code" maxlength="8" placeholder="ÖRN: A1B2C3" autocomplete="off" ' +
      'style="text-align:center;font-size:22px;letter-spacing:5px;text-transform:uppercase" required /></div>' +
      '<button class="btn btn-primary" type="submit" style="width:100%">Bağlan</button>' +
      '</form></div>';

    h.$('#link-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var code = String(new FormData(e.target).get('code') || '').trim();
      var btn = e.target.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        if (isParent) await L.data.linkParent(code);
        else await L.data.linkStudent(code);
        L.toast('Hesabınız bağlandı.', 'ok');
        await viewerView();
      } catch (err) {
        btn.disabled = false;
        L.toast(L.humanError(err), 'err');
      }
    });
  }
})();
