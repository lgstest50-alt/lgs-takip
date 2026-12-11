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
    var displayName = me.full_name || me.email || 'Görüntüleyici';
    h.$$('[data-user-name]').forEach(function (n) { n.textContent = displayName; });
    h.$$('[data-user-role]').forEach(function (n) {
      n.textContent = h.isStaff(me.role) ? h.roleLabel(me.role) : 'Görüntüleyici';
    });
    h.$$('[data-user-initials]').forEach(function (n) { n.textContent = h.initials(me.full_name || me.email); });
    h.$$('[data-staff-only]').forEach(function (n) { n.hidden = !h.isStaff(me.role); });
    h.$$('[data-viewer-only]').forEach(function (n) { n.hidden = h.isStaff(me.role); });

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
    var canManage = me.role === 'admin' || me.role === 'coach';

    var students, exams, staff, openAssignments;
    try {
      students = await L.data.students();
      exams = await allExams();
      staff = await L.data.teachers().catch(function () { return []; });
      openAssignments = await L.data.openAssignments().catch(function () { return []; });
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
      '<div class="stat"><div class="stat-label">Açık ödev</div><div class="stat-value">' + h.fmtInt(openAssignments.length) + '</div>' +
        '<div class="stat-hint">' + (overdueAssignments(openAssignments) ? overdueAssignments(openAssignments) + ' geciken' : 'geciken yok') + '</div></div>' +
      '</div>';

    html += '<div class="card" style="margin-top:16px">' +
      '<div class="card-head"><h2>Öğrenciler</h2><div class="spacer"></div>' +
      '<input class="input" id="student-search" placeholder="Öğrenci ara…" style="max-width:220px" />' +
      (canManage ? '<button class="btn btn-primary" id="add-student">+ Öğrenci ekle</button>' : '') + '</div>' +
      '<div id="students-table"></div></div>';

    html += assignmentsCard(openAssignments, students, true);

    html += '<div class="card" id="egitimciler" style="margin-top:16px">' +
      '<div class="card-head"><h2>Eğitimciler</h2>' +
      '<span class="card-sub">' + staff.length + ' kişi</span>' +
      '<div class="spacer"></div>' +
      '<button class="btn btn-primary" id="invite-teacher">+ Davet oluştur</button></div>' +
      (staff.length
        ? '<table class="table"><thead><tr><th>Ad</th><th>Rol</th></tr></thead><tbody>' +
          staff.map(function (p) {
            return '<tr><td>' + h.esc(p.full_name || '—') + '</td>' +
              '<td><span class="badge">' + h.esc(h.roleLabel(p.role)) + '</span></td></tr>';
          }).join('') + '</tbody></table>'
        : '<div class="empty"><p>Henüz eğitimci yok.</p></div>') +
      '<p class="card-sub" style="margin-top:10px">Yeni eğitimci kendi kaydolur, davet koduyla rol alır.</p>' +
      '</div>';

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
          '<td class="right">' + (canManage
            ? '<button class="btn btn-sm" data-codes="' + h.esc(s.id) + '">Kodlar</button>'
            : '') + '</td>' +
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

    var inviteBtn = h.$('#invite-teacher');
    if (inviteBtn) inviteBtn.addEventListener('click', openInviteModal);

    function openInviteModal() {
      var box = L.modal(
        '<h2>Eğitimci daveti</h2>' +
        '<p class="card-sub">Davet kodu 7 gün geçerlidir ve yalnızca bir kez kullanılabilir.</p>' +
        '<div class="field"><label>Rol</label><select name="role">' +
        '<option value="teacher">Öğretmen</option>' +
        '<option value="coach">Rehber / Koç</option></select></div>' +
        '<div class="field" id="invite-subject-field"><label>Branş</label>' +
        '<select name="subject">' +
        ['turkce', 'matematik', 'fen', 'inkilap', 'din', 'ingilizce'].map(function (code) {
          var label = { turkce: 'Türkçe', matematik: 'Matematik', fen: 'Fen Bilimleri',
                        inkilap: 'İnkılap Tarihi', din: 'Din Kültürü', ingilizce: 'İngilizce' }[code];
          return '<option value="' + code + '">' + label + '</option>';
        }).join('') + '</select>' +
        '<span class="hint">Öğretmen yalnızca bu branşın konularını ve ödevlerini yönetebilir.</span></div>' +
        '<div class="form-error" id="invite-error" hidden></div>' +
        '<div class="modal-actions"><button class="btn" data-close>Vazgeç</button>' +
        '<button class="btn btn-primary" id="invite-create">Davet oluştur</button></div>'
      );

      box.querySelector('[data-close]').addEventListener('click', L.closeModal);

      var roleSelect = box.querySelector('[name=role]');
      var subjectField = box.querySelector('#invite-subject-field');
      roleSelect.addEventListener('change', function () {
        subjectField.hidden = roleSelect.value !== 'teacher';
      });

      box.querySelector('#invite-create').addEventListener('click', async function () {
        var btn = this;
        var err = box.querySelector('#invite-error');
        err.hidden = true;
        btn.disabled = true;
        try {
          var role = roleSelect.value;
          var code = await L.data.createTeacherInvite(
            role,
            role === 'teacher' ? box.querySelector('[name=subject]').value : null
          );
          L.closeModal();

          var done = L.modal(
            '<h2>Davet hazır</h2>' +
            '<p class="card-sub">Bu kodu eğitimciye iletin. Kendi hesabını oluştururken girecek.</p>' +
            '<div class="field"><input class="input num" readonly value="' + h.esc(code) + '" ' +
            'style="text-align:center;font-size:22px;letter-spacing:4px" /></div>' +
            '<div class="modal-actions"><button class="btn" data-copy>Kopyala</button>' +
            '<button class="btn btn-primary" data-close>Tamam</button></div>'
          );
          done.querySelector('[data-close]').addEventListener('click', L.closeModal);
          done.querySelector('[data-copy]').addEventListener('click', async function () {
            try {
              await navigator.clipboard.writeText(code);
              L.toast('Kod kopyalandı.', 'ok');
            } catch (e2) {
              L.toast('Kopyalanamadı; kodu elle seçin.', 'err');
            }
          });
        } catch (err2) {
          btn.disabled = false;
          err.hidden = false;
          err.textContent = L.humanError(err2);
        }
      });
    }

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
    var code = student.viewer_code || '—';
    var box = L.modal(
      '<h2>Görüntüleme kodu</h2>' +
      '<p class="card-sub">' + h.esc(student.full_name) + ' için tek kod. Öğrenci ve veli aynı kodu kullanır.</p>' +
      '<div class="field"><label>Kod</label>' +
      '<input class="input num" readonly value="' + h.esc(code) + '" ' +
      'style="text-align:center;font-size:24px;letter-spacing:6px" /></div>' +
      '<p class="card-sub">Kodu bilen herkes bu öğrencinin verilerini görüntüleyebilir. ' +
      'Kodu yenilerseniz eski cihazların erişimi düşer.</p>' +
      '<div class="modal-actions">' +
      '<button class="btn" data-copy>Kopyala</button>' +
      '<button class="btn btn-primary" data-close>Tamam</button></div>'
    );

    box.querySelector('[data-close]').addEventListener('click', L.closeModal);

    box.querySelector('[data-copy]').addEventListener('click', async function () {
      try {
        await navigator.clipboard.writeText(code);
        L.toast('Kod kopyalandı.', 'ok');
      } catch (err) {
        L.toast('Kopyalanamadı; kodu elle seçin.', 'err');
      }
    });
  }

  function overdueAssignments(list) {
    var today = new Date().toISOString().slice(0, 10);
    return list.filter(function (a) { return a.due_date && a.due_date < today; }).length;
  }

  function assignmentsCard(list, students, showStudent) {
    var byId = {};
    (students || []).forEach(function (s) { byId[s.id] = s; });
    var today = new Date().toISOString().slice(0, 10);

    var sorted = list.slice().sort(function (a, b) {
      return String(a.due_date || '9999-12-31').localeCompare(String(b.due_date || '9999-12-31'));
    }).slice(0, 8);

    var rows = sorted.map(function (a) {
      var overdue = a.due_date && a.due_date < today;
      var student = byId[a.student_id];
      return '<div class="topic-row">' +
        '<span class="badge">' + h.esc(h.SUBJECT_SHORT[a.subject_code] || a.subject_code) + '</span>' +
        '<span class="topic-name">' +
          (showStudent && student
            ? '<a href="student-detail.html?id=' + encodeURIComponent(student.id) + '">' +
              h.esc(student.full_name) + '</a> · '
            : '') +
          h.esc(a.title) +
          (a.question_target ? ' <span class="card-sub">(' + h.fmtInt(a.question_target) + ' soru)</span>' : '') +
        '</span>' +
        '<span class="badge' + (overdue ? ' badge-bad' : '') + '">' +
          (a.due_date ? h.fmtDate(a.due_date) : 'tarih yok') + '</span>' +
        '</div>';
    }).join('');

    var overdue = overdueAssignments(list);

    return '<div class="card" style="margin-top:16px">' +
      '<div class="card-head"><h2>Ödevler</h2>' +
      '<span class="card-sub">' + list.length + ' açık</span>' +
      (overdue ? '<span class="badge badge-bad">' + overdue + ' geciken</span>' : '') +
      '</div>' +
      (list.length
        ? '<div class="topic-list">' + rows + '</div>'
        : '<div class="empty"><p>Açık ödev yok.</p></div>') +
      '</div>';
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
        L.data.notes(student.id),
        L.data.openAssignments()
      ]);
      ref = results[0]; exams = results[1]; goal = results[2]; state = results[3]; notes = results[4];
      var viewerAssignments = results[5] || [];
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

    html += assignmentsCard(viewerAssignments, students, false);

    content.innerHTML = html;

    if (exams.length) window.LGSCharts.netTrend(h.$('#chart-net'), exams);
    if (last) window.LGSCharts.subjectRadar(h.$('#chart-radar'), last.exam_results || [], ref.subjects);
  }

  function subjectName(ref, code) {
    var s = ref.subjectByCode[code];
    return s ? s.name.split(' ')[0] : code;
  }

  /* Erişimi olmayan (ya da kodu yenilenmiş) görüntüleyici */
  function renderLinkScreen() {
    content.innerHTML =
      '<div class="card" style="max-width:520px;margin:40px auto">' +
      '<div class="empty" style="padding-top:8px"><div class="big">🔑</div>' +
      '<h2>Görüntüleme kodu gerekli</h2>' +
      '<p class="card-sub">Bu cihazın bir öğrenciye erişimi yok. ' +
      'Öğretmeninizin verdiği 8 haneli kodu girin.</p>' +
      '<a class="btn btn-primary" href="index.html">Kod gir</a>' +
      '</div></div>';
  }
})();
