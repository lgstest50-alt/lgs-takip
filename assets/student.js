/* ==========================================================================
   LGS Gelişim Takip — öğrenci detay sayfası
   Sekmeler: Genel · Denemeler · Konular · Notlar · Hedef
   Öğrenci/veli salt okunur; öğretmen/koç yazabilir (RLS + UI).
   ========================================================================== */
(function () {
  'use strict';

  var L = window.LGS;
  var h = L.h;

  var studentId = new URLSearchParams(location.search).get('id');
  var me = null;
  var student = null;
  var ref = null;
  var exams = [];
  var topicState = {};
  var notes = [];
  var goal = null;
  var logs = [];
  var team = [];
  var assignments = [];
  var canManage = false;      // admin veya öğrencinin koçu
  var isTeacher = false;      // branş öğretmeni
  var teacherSubject = null;  // öğretmenin branşı
  var currentTab = 'genel';

  var content = h.$('#detail-content');
  var tabsEl = h.$('#tabs');

  boot();

  async function boot() {
    if (!L.configured) {
      L.setupBanner();
      content.innerHTML = '<div class="card"><div class="empty"><div class="big">🔧</div>' +
        '<h2>Yapılandırma bekleniyor</h2><p><code>assets/config.js</code> dosyasını doldurun.</p></div></div>';
      return;
    }
    if (!studentId) {
      location.replace('panel.html');
      return;
    }

    try {
      me = await L.auth.require('index.html');
    } catch (err) {
      content.innerHTML = '<div class="card"><div class="form-error">' + h.esc(L.humanError(err)) + '</div></div>';
      return;
    }
    if (!me) return;

    paintIdentity();
    await loadAll();
    bindTabs();

    var hash = (location.hash || '').replace('#', '');
    renderTab(TAB_IDS.indexOf(hash) >= 0 ? hash : 'genel');
  }

  function paintIdentity() {
    h.$$('[data-user-name]').forEach(function (n) { n.textContent = me.full_name || me.email || 'Kullanıcı'; });
    h.$$('[data-user-role]').forEach(function (n) { n.textContent = h.roleLabel(me.role); });
    h.$$('[data-user-initials]').forEach(function (n) { n.textContent = h.initials(me.full_name || me.email); });
    h.$$('[data-staff-only]').forEach(function (n) {
      n.hidden = !(me.role === 'admin' || me.role === 'coach');
    });
  }

  async function loadAll() {
    try {
      ref = await L.data.reference();
      var results = await Promise.all([
        L.data.student(studentId),
        L.data.exams(studentId),
        L.data.topicState(studentId),
        L.data.notes(studentId),
        L.data.goal(studentId),
        L.data.studyLogs(studentId, 30),
        L.data.studentTeachers(studentId),
        L.data.assignments(studentId)
      ]);
      student = results[0];
      exams = results[1];
      topicState = results[2];
      notes = results[3];
      goal = results[4];
      logs = results[5];
      team = results[6];
      assignments = results[7] || [];

      isTeacher = me.role === 'teacher';
      teacherSubject = me.subject_code || null;
      canManage = me.role === 'admin' ||
        (me.role === 'coach' && team.some(function (t) { return t.teacher_id === me.id; }));
    } catch (err) {
      content.innerHTML = '<div class="card"><div class="form-error">' + h.esc(L.humanError(err)) + '</div></div>';
      throw err;
    }

    if (!student) {
      content.innerHTML = '<div class="card"><div class="empty"><div class="big">🔍</div>' +
        '<h2>Öğrenci bulunamadı</h2><p>Kayıt silinmiş veya erişim yetkiniz yok (RLS).</p>' +
        '<a class="btn" href="panel.html">Panele dön</a></div></div>';
      throw new Error('student-not-found');
    }

    h.$$('[data-student-name]').forEach(function (n) { n.textContent = student.full_name; });

    var reportLink = h.$('#open-report');
    if (reportLink) reportLink.href = 'rapor.html?id=' + encodeURIComponent(student.id);
    document.title = student.full_name + ' · ' + (L.cfg.SITE_NAME || 'LGS Takip');
  }

  var TAB_IDS = ['genel', 'denemeler', 'konular', 'odev', 'notlar', 'hedef'];

  function bindTabs() {
    tabsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-tab]');
      if (!btn) return;
      renderTab(btn.getAttribute('data-tab'));
    });

    // Yan menü / alt menü bağlantıları hash üretir; buradan yakalanır.
    window.addEventListener('hashchange', function () {
      var hash = (location.hash || '').replace('#', '');
      if (TAB_IDS.indexOf(hash) >= 0) renderTab(hash);
    });
  }

  function renderTab(tab) {
    currentTab = tab;
    history.replaceState(null, '', '#' + tab);

    h.$$('[data-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    h.$$('[data-tab-nav]').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-tab-nav') === tab);
    });

    if (tab === 'genel') renderGenel();
    else if (tab === 'denemeler') renderDenemeler();
    else if (tab === 'konular') renderKonular();
    else if (tab === 'odev') renderOdev();
    else if (tab === 'notlar') renderNotlar();
    else if (tab === 'hedef') renderHedef();
  }

  /* ------------------------------------------------------------- GENEL */
  function renderGenel() {
    var last = exams[0];
    var best = exams.reduce(function (acc, e) {
      return !acc || Number(e.total_net) > Number(acc.total_net) ? e : acc;
    }, null);
    var last5 = exams.slice(0, 5);
    var avg5 = last5.length
      ? last5.reduce(function (a, e) { return a + Number(e.total_net); }, 0) / last5.length
      : null;

    var counts = { not_started: 0, in_progress: 0, completed: 0, needs_review: 0 };
    ref.topics.forEach(function (t) { counts[topicState[t.id] || 'not_started']++; });

    var focus = ref.topics.filter(function (t) {
      var s = topicState[t.id];
      return s === 'needs_review' || s === 'in_progress';
    });

    var html = '<div class="grid grid-4">' +
      stat('Son net', last ? h.fmtNet(last.total_net) : '—', last ? h.fmtDate(last.exam_date) : 'deneme yok') +
      stat('En iyi net', best ? h.fmtNet(best.total_net) : '—', best ? h.fmtDate(best.exam_date) : '') +
      stat('Son 5 ortalama', avg5 === null ? '—' : h.fmtNet(avg5), last5.length + ' deneme') +
      stat('Tahmini puan', last ? h.fmtNet(last.estimated_score) : '—', 'son deneme') +
      '</div>';

    html += '<div class="grid grid-2" style="margin-top:16px">' +
      '<div class="card"><div class="card-head"><h2>Net gelişimi</h2></div>' +
      '<div class="chart-wrap">' + (exams.length ? '<canvas id="c-net"></canvas>' : emptyBox('Henüz deneme yok')) + '</div></div>' +
      '<div class="card"><div class="card-head"><h2>Tahmini puan</h2></div>' +
      '<div class="chart-wrap">' + (exams.length ? '<canvas id="c-score"></canvas>' : emptyBox('Henüz deneme yok')) + '</div></div>' +
      '</div>';

    html += '<div class="grid grid-3" style="margin-top:16px">' +
      '<div class="card"><div class="card-head"><h2>Ders dengesi</h2></div>' +
      '<div class="chart-wrap sm">' + (last ? '<canvas id="c-radar"></canvas>' : emptyBox('Veri yok')) + '</div></div>' +
      '<div class="card"><div class="card-head"><h2>Konu durumu</h2></div>' +
      '<div class="chart-wrap sm">' + (counts.not_started + counts.in_progress + counts.completed + counts.needs_review
        ? '<canvas id="c-donut"></canvas>' : emptyBox('Konu yok')) + '</div></div>' +
      '<div class="card"><div class="card-head"><h2>Günlük soru</h2>' +
        (canManage ? '<span class="card-sub">son 14 gün</span>' : '') + '</div>' +
      '<div class="chart-wrap sm">' + (logs.length ? '<canvas id="c-study"></canvas>' : emptyBox('Kayıt yok')) + '</div>' +
      (canManage ? quickLogForm() : '') + '</div>' +
      '</div>';

    html += assignmentsSummaryCard();

    html += '<div class="card" style="margin-top:16px"><div class="card-head"><h2>Odaklanılacak konular</h2>' +
      '<span class="card-sub">' + focus.length + ' konu</span></div>' +
      (focus.length ? focusListHtml(focus) : '<div class="empty"><p>Tekrar gerektiren konu işaretlenmemiş.</p></div>') +
      '</div>';

    html += teamCard();
    html += viewerCodeCard();

    content.innerHTML = html;

    if (exams.length) {
      window.LGSCharts.netTrend(h.$('#c-net'), exams);
      window.LGSCharts.scoreTrend(h.$('#c-score'), exams);
    }
    if (last) window.LGSCharts.subjectRadar(h.$('#c-radar'), last.exam_results || [], ref.subjects);
    window.LGSCharts.topicDonut(h.$('#c-donut'), counts);
    if (logs.length) window.LGSCharts.studyBars(h.$('#c-study'), logs);
    bindQuickLog();
    bindTeamCard();
    bindViewerCode();
  }

  /* Görüntüleme kodu (öğrenci + veli tek kod) */
  function viewerCodeCard() {
    if (!canManage) return '';
    var code = student.viewer_code || '—';

    return '<div class="card" style="margin-top:16px">' +
      '<div class="card-head"><h2>Görüntüleme kodu</h2>' +
      '<span class="card-sub">öğrenci ve veli aynı kodu kullanır</span>' +
      '<div class="spacer"></div>' +
      '<button class="btn btn-sm" id="copy-viewer-code">Kopyala</button>' +
      '<button class="btn btn-sm btn-danger" id="rotate-viewer-code">Kodu yenile</button></div>' +
      '<code class="num" style="font-size:26px;letter-spacing:8px;font-weight:700">' +
      h.esc(code) + '</code>' +
      '<p class="card-sub" style="margin-top:10px">Kodu bilen herkes bu öğrencinin verilerini görüntüleyebilir. ' +
      'Kodu yenilerseniz eski cihazların erişimi düşer.</p>' +
      '</div>';
  }

  function bindViewerCode() {
    var copyBtn = h.$('#copy-viewer-code');
    if (copyBtn) {
      copyBtn.addEventListener('click', async function () {
        try {
          await navigator.clipboard.writeText(student.viewer_code || '');
          L.toast('Kod kopyalandı.', 'ok');
        } catch (err) {
          L.toast('Kopyalanamadı; kodu elle seçin.', 'err');
        }
      });
    }

    var rotateBtn = h.$('#rotate-viewer-code');
    if (rotateBtn) {
      rotateBtn.addEventListener('click', async function () {
        if (!confirm('Kod yenilensin mi?\n\nEski kodla giren cihazların erişimi düşer; yeni kodu aileye iletmeniz gerekir.')) return;
        rotateBtn.disabled = true;
        try {
          var code = await L.data.rotateViewerCode(studentId);
          student.viewer_code = code;
          L.toast('Yeni kod: ' + code, 'ok');
          await reload();
        } catch (err) {
          rotateBtn.disabled = false;
          L.toast(L.humanError(err), 'err');
        }
      });
    }
  }

  /* ------------------------------------------------------------- ödevler */
  function assignmentsSummaryCard() {
    var today = new Date().toISOString().slice(0, 10);
    var open = assignments.filter(function (a) { return a.status === 'assigned'; });
    var overdue = open.filter(function (a) { return a.due_date && a.due_date < today; }).length;

    var sorted = open.slice().sort(function (a, b) {
      return String(a.due_date || '9999-12-31').localeCompare(String(b.due_date || '9999-12-31'));
    }).slice(0, 5);

    var rows = sorted.map(function (a) {
      var late = a.due_date && a.due_date < today;
      var subject = h.SUBJECT_SHORT[a.subject_code] || subjectName(a.subject_code);
      return '<div class="topic-row">' +
        '<span class="badge">' + h.esc(subject) + '</span>' +
        '<span class="topic-name">' + h.esc(a.title) +
          (a.question_target ? ' <span class="card-sub">(' + h.fmtInt(a.question_target) + ' soru)</span>' : '') +
        '</span>' +
        '<span class="badge' + (late ? ' badge-bad' : '') + '">' +
          (a.due_date ? h.fmtDate(a.due_date) : '—') + '</span>' +
        '</div>';
    }).join('');

    return '<div class="card" style="margin-top:16px">' +
      '<div class="card-head"><h2>Ödevler</h2>' +
      '<span class="card-sub">' + open.length + ' açık' +
      (overdue ? ' · ' + overdue + ' geciken' : '') + '</span>' +
      '<div class="spacer"></div>' +
      '<a class="btn btn-sm" href="#odev">Tümü →</a></div>' +
      (sorted.length
        ? '<div class="topic-list">' + rows + '</div>'
        : '<div class="empty"><p>Açık ödev yok.</p></div>') +
      '</div>';
  }

  /* ------------------------------------------------------- eğitim ekibi */
  function teamCard() {
    var rows = team.map(function (member) {
      var name = (member.teacher && member.teacher.full_name) || 'İsimsiz eğitimci';
      var role = member.teacher && member.teacher.role;
      return '<div class="topic-row">' +
        '<div class="avatar" style="width:28px;height:28px;font-size:12px">' + h.esc(h.initials(name)) + '</div>' +
        '<span class="topic-name">' + h.esc(name) + '</span>' +
        (member.is_owner ? '<span class="badge badge-brand">Kurucu</span>' : '') +
        '<span class="badge">' + h.esc(h.roleLabel(role)) + '</span>' +
        (canManage
          ? '<button class="btn btn-sm btn-danger" data-remove-teacher="' + h.esc(member.teacher_id) + '">Çıkar</button>'
          : '') +
        '</div>';
    }).join('');

    return '<div class="card" style="margin-top:16px">' +
      '<div class="card-head"><h2>Eğitim ekibi</h2>' +
      '<span class="card-sub">' + team.length + ' eğitimci</span>' +
      '<div class="spacer"></div>' +
      (canManage ? '<button class="btn btn-sm btn-primary" id="add-teacher">+ Eğitimci ekle</button>' : '') +
      '</div>' +
      (team.length
        ? '<div class="topic-list">' + rows + '</div>'
        : '<div class="empty"><p>Bu öğrenciye henüz eğitimci atanmamış.</p></div>') +
      '</div>';
  }

  function bindTeamCard() {
    var addBtn = h.$('#add-teacher');
    if (addBtn) addBtn.addEventListener('click', openAddTeacher);

    h.$$('[data-remove-teacher]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var teacherId = btn.getAttribute('data-remove-teacher');
        var member = team.find(function (t) { return t.teacher_id === teacherId; });
        var name = (member && member.teacher && member.teacher.full_name) || 'Bu eğitimci';

        if (!confirm(name + ' bu öğrencinin ekibinden çıkarılsın mı?\n\nDaha önce girdiği veriler silinmez.')) return;

        btn.disabled = true;
        try {
          await L.data.removeTeacher(studentId, teacherId);
          L.toast('Eğitimci çıkarıldı.', 'ok');
          await reload();
        } catch (err) {
          btn.disabled = false;
          L.toast(L.humanError(err), 'err');
        }
      });
    });
  }

  async function openAddTeacher() {
    var all;
    try {
      all = await L.data.teachers();
    } catch (err) {
      L.toast(L.humanError(err), 'err');
      return;
    }

    var assigned = {};
    team.forEach(function (t) { assigned[t.teacher_id] = true; });
    var options = all.filter(function (p) { return !assigned[p.id]; });

    if (!options.length) {
      L.toast('Eklenebilecek başka eğitimci yok. Yeni eğitimci hesabı yönetici tarafından açılır.', 'err');
      return;
    }

    var box = L.modal(
      '<h2>Eğitimci ekle</h2>' +
      '<div class="field"><label>Eğitimci</label><select name="teacher">' +
      options.map(function (p) {
        return '<option value="' + h.esc(p.id) + '">' + h.esc(p.full_name || 'İsimsiz') +
          ' — ' + h.esc(h.roleLabel(p.role)) + '</option>';
      }).join('') + '</select></div>' +
      '<p class="card-sub">Eklenen eğitimci deneme girebilir, konu işaretleyebilir, not ve hedef ekleyebilir.</p>' +
      '<div class="modal-actions"><button class="btn" data-close>Vazgeç</button>' +
      '<button class="btn btn-primary" id="add-teacher-save">Ekle</button></div>'
    );

    box.querySelector('[data-close]').addEventListener('click', L.closeModal);

    box.querySelector('#add-teacher-save').addEventListener('click', async function () {
      var btn = this;
      btn.disabled = true;
      try {
        await L.data.addTeacher(studentId, box.querySelector('[name=teacher]').value);
        L.closeModal();
        L.toast('Eğitimci eklendi.', 'ok');
        await reload();
      } catch (err) {
        btn.disabled = false;
        L.toast(L.humanError(err), 'err');
      }
    });
  }

  /* Öğretmen/koç için günlük soru kaydı */
  function quickLogForm() {
    var today = new Date().toISOString().slice(0, 10);
    return '<div class="row" style="margin-top:12px">' +
      '<input class="input" type="date" id="log-date" value="' + today + '" aria-label="Tarih" />' +
      '<input class="input num" type="number" min="0" max="5000" id="log-q" placeholder="Soru" aria-label="Soru sayısı" />' +
      '<input class="input num" type="number" min="0" max="1440" id="log-min" placeholder="Dakika" aria-label="Dakika" />' +
      '<button class="btn btn-primary" id="log-save">Kaydet</button>' +
      '</div>';
  }

  function bindQuickLog() {
    var btn = h.$('#log-save');
    if (!btn) return;
    btn.addEventListener('click', async function () {
      var date = (h.$('#log-date') && h.$('#log-date').value) || new Date().toISOString().slice(0, 10);
      var q = Number((h.$('#log-q') || {}).value || 0);
      var m = Number((h.$('#log-min') || {}).value || 0);

      if (!q && !m) { L.toast('Soru sayısı veya dakika girin.', 'err'); return; }

      btn.disabled = true;
      try {
        await L.data.addStudyLog(studentId, {
          log_date: date,
          question_count: q,
          study_minutes: m
        });
        L.toast('Günlük kayıt eklendi.', 'ok');
        await reload();
      } catch (err) {
        btn.disabled = false;
        L.toast(L.humanError(err), 'err');
      }
    });
  }

  function stat(label, value, hint) {
    return '<div class="stat"><div class="stat-label">' + h.esc(label) + '</div>' +
      '<div class="stat-value">' + h.esc(value) + '</div>' +
      '<div class="stat-hint">' + h.esc(hint || '') + '</div></div>';
  }

  function emptyBox(text) {
    return '<div class="empty"><p>' + h.esc(text) + '</p></div>';
  }

  function focusListHtml(list) {
    return '<div class="topic-list">' + list.map(function (t) {
      var st = topicState[t.id];
      return '<div class="topic-row"><span class="topic-dot dot-' + st + '"></span>' +
        '<span class="topic-name">' + h.esc(t.name) + '</span>' +
        '<span class="badge">' + h.esc(subjectName(t.subject_code)) + '</span></div>';
    }).join('') + '</div>';
  }

  function subjectName(code) {
    var s = ref.subjectByCode[code];
    return s ? s.name.split(' ')[0] : code;
  }

  /* --------------------------------------------------------- DENEMELER */
  function renderDenemeler() {
    var html = '';

    if (canManage) {
      html += '<div class="card"><div class="card-head"><h2>Deneme ekle</h2><div class="spacer"></div>' +
        '<button class="btn" id="pdf-btn">📄 PDF\'ten yükle</button>' +
        '<button class="btn btn-primary" id="add-exam">+ Yeni deneme</button></div>' +
        '<p class="card-sub">PDF yükleme yalnızca metin katmanı olan dosyalarda çalışır; sonuçları her zaman kontrol edip kaydedin.</p></div>';
    }

    html += '<div class="card"><div class="card-head"><h2>Deneme geçmişi</h2>' +
      '<span class="card-sub">' + exams.length + ' kayıt</span></div>' +
      (exams.length ? examsTable() : '<div class="empty"><div class="big">📝</div><p>Henüz deneme girilmemiş.</p></div>') +
      '</div>';

    content.innerHTML = html;

    var add = h.$('#add-exam');
    if (add) add.addEventListener('click', function () { openExamModal(); });

    var pdfBtn = h.$('#pdf-btn');
    if (pdfBtn) pdfBtn.addEventListener('click', openPdf);

    h.$$('[data-exam-detail]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var exam = exams.find(function (e) { return e.id === btn.getAttribute('data-exam-detail'); });
        if (exam) openExamDetail(exam);
      });
    });

    h.$$('[data-exam-delete]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        if (!confirm('Bu deneme ve ders sonuçları silinsin mi?')) return;
        try {
          await L.data.deleteExam(btn.getAttribute('data-exam-delete'));
          L.toast('Deneme silindi.', 'ok');
          await reload();
        } catch (err) {
          L.toast(L.humanError(err), 'err');
        }
      });
    });
  }

  function examsTable() {
    var html = '<table class="table"><thead><tr>' +
      '<th>Tarih</th><th>Yayın</th><th>Tür</th>' +
      '<th class="right">Net</th><th class="right">Tahmini puan</th><th></th>' +
      '</tr></thead><tbody>';

    exams.forEach(function (e) {
      html += '<tr>' +
        '<td class="num">' + h.fmtDate(e.exam_date) + '</td>' +
        '<td>' + h.esc(e.publisher || e.name || '—') + '</td>' +
        '<td><span class="badge">' + h.esc(examTypeLabel(e.exam_type)) + '</span></td>' +
        '<td class="right num"><strong>' + h.fmtNet(e.total_net) + '</strong></td>' +
        '<td class="right num">' + h.fmtNet(e.estimated_score) + '</td>' +
        '<td class="right"><button class="btn btn-sm" data-exam-detail="' + h.esc(e.id) + '">Detay</button>' +
        (canManage
          ? ' <button class="btn btn-sm btn-danger" data-exam-delete="' + h.esc(e.id) + '">Sil</button>'
          : '') + '</td>' +
        '</tr>';
    });

    return html + '</tbody></table>';
  }

  function examTypeLabel(type) {
    return { deneme: 'Deneme', bursluluk: 'Bursluluk', tarama: 'Tarama', diger: 'Diğer' }[type] || type;
  }

  function openExamDetail(exam) {
    var rows = exam.exam_results || [];
    var byCode = {};
    rows.forEach(function (r) { byCode[r.subject_code] = r; });

    var body = ref.subjects.map(function (s) {
      var r = byCode[s.code];
      return '<tr><td>' + h.esc(s.name) + '</td>' +
        '<td class="right num">' + (r ? r.correct : '—') + '</td>' +
        '<td class="right num">' + (r ? r.wrong : '—') + '</td>' +
        '<td class="right num">' + (r ? r.blank : '—') + '</td>' +
        '<td class="right num"><strong>' + (r ? h.fmtNet(r.net) : '—') + '</strong></td></tr>';
    }).join('');

    var box = L.modal(
      '<h2>' + h.esc(exam.publisher || exam.name || 'Deneme') + '</h2>' +
      '<p class="card-sub">' + h.fmtDate(exam.exam_date) + ' · ' + h.esc(examTypeLabel(exam.exam_type)) + '</p>' +
      '<table class="table"><thead><tr><th>Ders</th><th class="right">D</th><th class="right">Y</th>' +
      '<th class="right">B</th><th class="right">Net</th></tr></thead><tbody>' + body + '</tbody></table>' +
      '<div class="row" style="margin-top:16px">' +
      '<div class="stat"><div class="stat-label">Toplam net</div><div class="stat-value">' + h.fmtNet(exam.total_net) + '</div></div>' +
      '<div class="stat"><div class="stat-label">Ağırlıklı net</div><div class="stat-value">' + h.fmtNet(exam.weighted_net) + '</div></div>' +
      '<div class="stat"><div class="stat-label">Tahmini puan</div><div class="stat-value">' + h.fmtNet(exam.estimated_score) + '</div></div>' +
      '</div>' +
      (exam.notes ? '<p style="margin-top:14px"><strong>Not:</strong> ' + h.esc(exam.notes) + '</p>' : '') +
      '<div class="modal-actions">' +
      (canManage ? '<button class="btn" data-edit>Düzenle</button>' : '') +
      '<button class="btn btn-primary" data-close>Kapat</button></div>'
    );

    box.querySelector('[data-close]').addEventListener('click', L.closeModal);

    var editBtn = box.querySelector('[data-edit]');
    if (editBtn) {
      editBtn.addEventListener('click', function () {
        L.closeModal();
        openExamModal(null, exam);
      });
    }
  }

  /* Deneme giriş formu */
  function openExamModal(prefill, exam) {
    var editing = exam || null;
    var rows = prefill || (editing ? (editing.exam_results || []) : []);
    var byCode = {};
    rows.forEach(function (r) { byCode[r.subject_code] = r; });

    var body = ref.subjects.map(function (s) {
      var r = byCode[s.code] || {};
      return '<tr data-subject="' + s.code + '">' +
        '<td><strong>' + h.esc(s.name) + '</strong><div class="card-sub">' + s.question_count + ' soru</div></td>' +
        '<td><input class="input num" type="number" min="0" max="' + s.question_count + '" value="' + (r.correct ?? '') + '" name="c_' + s.code + '" /></td>' +
        '<td><input class="input num" type="number" min="0" max="' + s.question_count + '" value="' + (r.wrong ?? '') + '" name="w_' + s.code + '" /></td>' +
        '<td><input class="input num" type="number" min="0" max="' + s.question_count + '" value="' + (r.blank ?? '') + '" name="b_' + s.code + '" /></td>' +
        '<td class="right num" data-net="' + s.code + '">0,00</td></tr>';
    }).join('');

    var dateValue = editing ? String(editing.exam_date) : new Date().toISOString().slice(0, 10);
    var publisherValue = editing ? (editing.publisher || '') : '';
    var nameValue = editing ? (editing.name || '') : '';
    var typeValue = editing ? (editing.exam_type || 'deneme') : 'deneme';

    function typeOption(value, label) {
      return '<option value="' + value + '"' + (value === typeValue ? ' selected' : '') + '>' + label + '</option>';
    }

    var box = L.modal(
      '<h2>' + (editing ? 'Denemeyi düzenle' : 'Yeni deneme') + '</h2>' +
      '<div class="row">' +
      '<div class="field"><label>Tarih *</label><input class="input" type="date" name="exam_date" value="' +
        dateValue + '" required /></div>' +
      '<div class="field"><label>Yayın</label><input class="input" name="publisher" placeholder="Örn: Bilfen" value="' +
        h.esc(publisherValue) + '" /></div>' +
      '</div>' +
      '<div class="row">' +
      '<div class="field"><label>Tür</label><select name="exam_type">' +
        typeOption('deneme', 'Deneme') + typeOption('bursluluk', 'Bursluluk') +
        typeOption('tarama', 'Tarama') + typeOption('diger', 'Diğer') + '</select></div>' +
      '<div class="field"><label>Ad / not</label><input class="input" name="name" placeholder="Örn: 3. genel deneme" value="' +
        h.esc(nameValue) + '" /></div>' +
      '</div>' +
      '<table class="table" id="exam-rows"><thead><tr><th>Ders</th><th>Doğru</th><th>Yanlış</th><th>Boş</th>' +
      '<th class="right">Net</th></tr></thead><tbody>' + body + '</tbody></table>' +
      '<div class="form-error" id="exam-error" hidden></div>' +
      '<div class="modal-actions"><span class="card-sub" id="exam-total">Toplam net: 0,00</span>' +
      '<span class="spacer"></span>' +
      '<button type="button" class="btn" data-close>Vazgeç</button>' +
      '<button class="btn btn-primary" id="exam-save">' + (editing ? 'Güncelle' : 'Kaydet') + '</button></div>'
    );

    box.querySelector('[data-close]').addEventListener('click', L.closeModal);

    function recalc() {
      var total = 0;
      ref.subjects.forEach(function (s) {
        var c = num(box, 'c_' + s.code);
        var w = num(box, 'w_' + s.code);
        var net = c - w / 3;
        total += net;
        var cell = box.querySelector('[data-net="' + s.code + '"]');
        if (cell) cell.textContent = h.fmtNet(net);
      });
      var t = box.querySelector('#exam-total');
      if (t) t.textContent = 'Toplam net: ' + h.fmtNet(total);
    }

    box.addEventListener('input', recalc);
    recalc();

    box.querySelector('#exam-save').addEventListener('click', async function () {
      var err = box.querySelector('#exam-error');
      var payloadRows = [];
      var problem = null;

      ref.subjects.forEach(function (s) {
        var c = num(box, 'c_' + s.code);
        var w = num(box, 'w_' + s.code);
        var b = num(box, 'b_' + s.code);
        if (c + w + b > s.question_count) {
          problem = s.name + ': doğru + yanlış + boş ' + s.question_count + ' soruyu aşıyor.';
        }
        if (c || w || b) payloadRows.push({ subject_code: s.code, correct: c, wrong: w, blank: b });
      });

      if (problem) { err.hidden = false; err.textContent = problem; return; }
      if (!payloadRows.length) { err.hidden = false; err.textContent = 'En az bir ders için değer girin.'; return; }
      err.hidden = true;

      var btn = box.querySelector('#exam-save');
      btn.disabled = true;
      try {
        await L.data.saveExam({
          studentId: studentId,
          examDate: box.querySelector('[name=exam_date]').value,
          publisher: box.querySelector('[name=publisher]').value,
          examType: box.querySelector('[name=exam_type]').value,
          name: box.querySelector('[name=name]').value,
          notes: editing ? editing.notes : null,
          examId: editing ? editing.id : null,
          results: payloadRows
        });
        L.closeModal();
        L.toast(editing ? 'Deneme güncellendi.' : 'Deneme kaydedildi.', 'ok');
        await reload();
      } catch (e2) {
        btn.disabled = false;
        err.hidden = false;
        err.textContent = L.humanError(e2);
      }
    });
  }

  function num(scope, name) {
    var input = scope.querySelector('[name="' + name + '"]');
    var v = Number(input && input.value ? input.value : 0);
    return isFinite(v) && v > 0 ? Math.round(v) : 0;
  }

  /* PDF okuma */
  async function openPdf() {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf,.pdf';
    input.addEventListener('change', async function () {
      var file = input.files && input.files[0];
      if (!file) return;

      L.toast('PDF okunuyor…');
      var result;
      try {
        result = await window.LGSPdf.readFile(file);
      } catch (err) {
        L.toast('PDF okunamadı: ' + L.humanError(err), 'err');
        return;
      }

      if (!result.ok) {
        offerOcr(file, result);
        return;
      }

      L.toast(result.rows.length + ' ders satırı bulundu, kontrol edin.', 'ok');
      openExamModal(result.rows);
    });
    input.click();
  }

  /* Metin katmanı yoksa/okunamadıysa OCR öner */
  function offerOcr(file, result) {
    var reason = result.reason === 'no-text-layer'
      ? 'Bu PDF taranmış görüntü içeriyor; seçilebilir metin yok.'
      : 'PDF\'te LGS deneme tablosu tanınamadı. Dosya farklı bir sınıf seviyesine (5–7) ' +
        'ya da farklı bir tablo düzenine ait olabilir.';

    var box = L.modal(
      '<h2>PDF okunamadı</h2>' +
      '<p>' + h.esc(reason) + '</p>' +
      '<p class="card-sub">OCR ile okumayı deneyebilirsiniz. İlk denemede yaklaşık 7 MB model indirilir; ' +
      'telefonda 20–60 saniye sürebilir. Sonuçlar mutlaka kontrol edilmeli.</p>' +
      '<div class="modal-actions">' +
      '<button class="btn" data-close>Vazgeç</button>' +
      '<button class="btn" data-manual>Elle gir</button>' +
      '<button class="btn btn-primary" data-ocr>OCR ile dene</button>' +
      '</div>'
    );

    box.querySelector('[data-close]').addEventListener('click', L.closeModal);

    box.querySelector('[data-manual]').addEventListener('click', function () {
      L.closeModal();
      openExamModal();
    });

    box.querySelector('[data-ocr]').addEventListener('click', function () {
      L.closeModal();
      runOcr(file);
    });
  }

  async function runOcr(file) {
    var box = L.modal(
      '<h2>OCR çalışıyor…</h2>' +
      '<p class="card-sub" id="ocr-status">Hazırlanıyor…</p>' +
      '<div style="height:8px;background:#eef0f6;border-radius:999px;overflow:hidden;margin-top:12px">' +
      '<div id="ocr-bar" style="height:100%;width:0;background:var(--brand);transition:width .2s"></div></div>' +
      '<p class="card-sub" style="margin-top:12px">Bu pencereyi kapatmayın.</p>'
    );

    var status = box.querySelector('#ocr-status');
    var bar = box.querySelector('#ocr-bar');

    function onProgress(p) {
      var pct = Math.round(Math.max(0, Math.min(1, p.progress || 0)) * 100);
      bar.style.width = pct + '%';
      status.textContent = p.stage === 'ocr'
        ? 'Sayfa ' + p.page + '/' + p.pages + ' okunuyor… %' + (p.detail || pct)
        : 'Sayfa ' + p.page + '/' + p.pages + ' hazırlanıyor…';
    }

    try {
      var result = await window.LGSPdf.ocr(file, onProgress);
      L.closeModal();

      if (result.ok) {
        L.toast(result.rows.length + ' ders satırı bulundu, kontrol edin.', 'ok');
        openExamModal(result.rows);
        return;
      }

      var fail = L.modal(
        '<h2>OCR tabloyu tanıyamadı</h2>' +
        '<p>Daha net bir tarama deneyin (düz, iyi ışıklı, tüm sayfa görünür) ya da verileri elle girin.</p>' +
        '<div class="modal-actions"><button class="btn" data-manual>Elle gir</button>' +
        '<button class="btn btn-primary" data-close>Tamam</button></div>'
      );
      fail.querySelector('[data-close]').addEventListener('click', L.closeModal);
      fail.querySelector('[data-manual]').addEventListener('click', function () {
        L.closeModal();
        openExamModal();
      });
    } catch (err) {
      L.closeModal();
      L.toast('OCR başarısız: ' + L.humanError(err), 'err');
    }
  }

  /* ------------------------------------------------------------ KONULAR */
  function renderKonular() {
    var html = '<div class="card"><div class="card-head"><h2>Konu takibi</h2>' +
      '<span class="card-sub">' + ((canManage || isTeacher) ? 'Durumu değiştirmek için tıklayın' : 'Salt okunur') + '</span></div>';

    if (isTeacher && !teacherSubject) {
      content.innerHTML = '<div class="card"><div class="empty"><p>Hesabınıza branş atanmamış. ' +
        'Yöneticiden branş tanımlamasını isteyin.</p></div></div>';
      return;
    }

    ref.subjects.forEach(function (s) {
      // Branş öğretmeni yalnızca kendi dersini görür
      if (isTeacher && teacherSubject !== s.code) return;
      var topics = ref.topicsBySubject[s.code] || [];
      var done = topics.filter(function (t) { return topicState[t.id] === 'completed'; }).length;

      html += '<div class="subject-block"><div class="subject-head"><h3>' + h.esc(s.name) + '</h3>' +
        '<span class="badge">' + done + '/' + topics.length + '</span></div>';

      topics.forEach(function (t) {
        var st = topicState[t.id] || 'not_started';
        html += '<div class="topic-row">' +
          '<span class="topic-dot dot-' + st + '"></span>' +
          '<span class="topic-name">' + h.esc(t.name) + '</span>' +
          ((canManage || (isTeacher && teacherSubject === s.code))
            ? '<select class="input" style="width:auto;min-height:34px;padding:4px 8px;font-size:12px" data-topic="' + t.id + '">' +
              statusOptions(st) + '</select>'
            : '<span class="badge">' + statusLabel(st) + '</span>') +
          '</div>';
      });

      html += '</div>';
    });

    content.innerHTML = html + '</div>';

    h.$$('[data-topic]').forEach(function (select) {
      select.addEventListener('change', async function () {
        var topicId = Number(select.getAttribute('data-topic'));
        try {
          await L.data.setTopicStatus(studentId, topicId, select.value);
          topicState[topicId] = select.value;
          var row = select.closest('.topic-row');
          var dot = row.querySelector('.topic-dot');
          dot.className = 'topic-dot dot-' + select.value;
        } catch (err) {
          L.toast(L.humanError(err), 'err');
        }
      });
    });
  }

  function statusOptions(current) {
    return [['not_started', 'Başlanmadı'], ['in_progress', 'Devam ediyor'],
            ['completed', 'Tamamlandı'], ['needs_review', 'Tekrar gerekli']]
      .map(function (pair) {
        return '<option value="' + pair[0] + '"' + (pair[0] === current ? ' selected' : '') + '>' + pair[1] + '</option>';
      }).join('');
  }

  function statusLabel(st) {
    return { not_started: 'Başlanmadı', in_progress: 'Devam ediyor', completed: 'Tamamlandı', needs_review: 'Tekrar gerekli' }[st];
  }

  /* --------------------------------------------------------------- ÖDEV */
  function assignmentStatusLabel(status) {
    return { assigned: 'Verildi', done: 'Tamamlandı', missed: 'Yapılmadı' }[status] || status;
  }

  function assignmentBadgeClass(status) {
    return { assigned: 'badge', done: 'badge badge-ok', missed: 'badge badge-bad' }[status] || 'badge';
  }

  function canEditSubject(code) {
    return canManage || (isTeacher && teacherSubject === code);
  }

  function renderOdev() {
    if (isTeacher && !teacherSubject) {
      content.innerHTML = '<div class="card"><div class="empty"><p>Hesabınıza branş atanmamış.</p></div></div>';
      return;
    }

    var canAdd = canManage || (isTeacher && teacherSubject);

    var html = '<div class="card"><div class="card-head"><h2>Ödev ve soru hedefi</h2>' +
      '<span class="card-sub">' + assignments.length + ' kayıt</span>' +
      '<div class="spacer"></div>' +
      (canAdd ? '<button class="btn btn-primary" id="add-assignment">+ Ödev ekle</button>' : '') +
      '</div>';

    if (!assignments.length) {
      html += '<div class="empty"><div class="big">📚</div><p>Henüz ödev girilmemiş.</p></div>';
    } else {
      html += '<table class="table"><thead><tr><th>Ders</th><th>Ödev</th>' +
        '<th class="right">Soru hedefi</th><th class="right">Teslim</th><th>Durum</th><th></th>' +
        '</tr></thead><tbody>';

      assignments.forEach(function (a) {
        var editable = canEditSubject(a.subject_code);
        html += '<tr>' +
          '<td><span class="badge">' + h.esc(subjectName(a.subject_code)) + '</span></td>' +
          '<td><strong>' + h.esc(a.title) + '</strong>' +
            (a.description ? '<div class="card-sub">' + h.esc(a.description) + '</div>' : '') +
            (a.creator && a.creator.full_name ? '<div class="card-sub">' + h.esc(a.creator.full_name) + '</div>' : '') +
          '</td>' +
          '<td class="right num">' + (a.question_target ? h.fmtInt(a.question_target) : '—') + '</td>' +
          '<td class="right num">' + (a.due_date ? h.fmtDate(a.due_date) : '—') + '</td>' +
          '<td><span class="' + assignmentBadgeClass(a.status) + '">' +
            h.esc(assignmentStatusLabel(a.status)) + '</span></td>' +
          '<td class="right">' +
            (editable && a.status !== 'done'
              ? '<button class="btn btn-sm" data-assignment-done="' + h.esc(a.id) + '">Tamamlandı</button> ' : '') +
            (editable
              ? '<button class="btn btn-sm btn-danger" data-assignment-delete="' + h.esc(a.id) + '">Sil</button>' : '') +
          '</td></tr>';
      });

      html += '</tbody></table>';
    }

    // Öğretmenin kendi branşındaki toplam hedef
    if (isTeacher && teacherSubject) {
      var total = assignments
        .filter(function (a) { return a.subject_code === teacherSubject; })
        .reduce(function (acc, a) { return acc + (Number(a.question_target) || 0); }, 0);
      html += '<p class="card-sub" style="margin-top:12px">Bu branşta toplam soru hedefi: <strong>' +
        h.fmtInt(total) + '</strong></p>';
    }

    content.innerHTML = html + '</div>';

    var addBtn = h.$('#add-assignment');
    if (addBtn) addBtn.addEventListener('click', openAssignmentModal);

    h.$$('[data-assignment-done]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        btn.disabled = true;
        try {
          await L.data.setAssignmentStatus(btn.getAttribute('data-assignment-done'), 'done');
          L.toast('Ödev tamamlandı olarak işaretlendi.', 'ok');
          await reload();
        } catch (err) {
          btn.disabled = false;
          L.toast(L.humanError(err), 'err');
        }
      });
    });

    h.$$('[data-assignment-delete]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        if (!confirm('Bu ödev silinsin mi?')) return;
        try {
          await L.data.deleteAssignment(btn.getAttribute('data-assignment-delete'));
          L.toast('Ödev silindi.', 'ok');
          await reload();
        } catch (err) {
          L.toast(L.humanError(err), 'err');
        }
      });
    });
  }

  function openAssignmentModal() {
    var subjects = ref.subjects.filter(function (s) {
      return canManage || s.code === teacherSubject;
    });

    var subjectField = isTeacher
      ? '<div class="field"><label>Ders</label><input class="input" readonly value="' +
        h.esc(subjectName(teacherSubject)) + '" /></div>'
      : '<div class="field"><label>Ders</label><select name="subject_code">' +
        subjects.map(function (s) {
          return '<option value="' + h.esc(s.code) + '">' + h.esc(s.name) + '</option>';
        }).join('') + '</select></div>';

    var box = L.modal(
      '<h2>Ödev / soru hedefi</h2>' +
      subjectField +
      '<div class="field"><label>Ödev başlığı *</label>' +
      '<input class="input" name="title" maxlength="140" placeholder="Örn: Üslü sayılar testi" required /></div>' +
      '<div class="row">' +
      '<div class="field"><label>Soru hedefi</label>' +
      '<input class="input num" type="number" name="question_target" min="0" max="2000" value="0" /></div>' +
      '<div class="field"><label>Teslim tarihi</label>' +
      '<input class="input" type="date" name="due_date" /></div>' +
      '</div>' +
      '<div class="field"><label>Açıklama</label>' +
      '<textarea name="description" maxlength="500" placeholder="İsteğe bağlı"></textarea></div>' +
      '<div class="form-error" id="assignment-error" hidden></div>' +
      '<div class="modal-actions"><button class="btn" data-close>Vazgeç</button>' +
      '<button class="btn btn-primary" id="assignment-save">Kaydet</button></div>'
    );

    box.querySelector('[data-close]').addEventListener('click', L.closeModal);

    box.querySelector('#assignment-save').addEventListener('click', async function () {
      var btn = this;
      var err = box.querySelector('#assignment-error');
      var title = box.querySelector('[name=title]').value.trim();
      var subject = isTeacher ? teacherSubject : box.querySelector('[name=subject_code]').value;

      err.hidden = true;
      if (!title) { err.hidden = false; err.textContent = 'Ödev başlığı girin.'; return; }
      if (!subject) { err.hidden = false; err.textContent = 'Ders seçin.'; return; }

      btn.disabled = true;
      try {
        await L.data.addAssignment(studentId, {
          subject_code: subject,
          title: title,
          description: box.querySelector('[name=description]').value.trim(),
          question_target: Number(box.querySelector('[name=question_target]').value || 0),
          due_date: box.querySelector('[name=due_date]').value || null
        });
        L.closeModal();
        L.toast('Ödev eklendi.', 'ok');
        await reload();
      } catch (e2) {
        btn.disabled = false;
        err.hidden = false;
        err.textContent = L.humanError(e2);
      }
    });
  }

  /* ------------------------------------------------------------- NOTLAR */
  function renderNotlar() {
    var html = '<div class="card"><div class="card-head"><h2>Notlar</h2><div class="spacer"></div>' +
      (canManage ? '<button class="btn btn-primary" id="add-note">+ Not ekle</button>' : '') +
      '</div>';

    if (!notes.length) {
      html += '<div class="empty"><p>Henüz not yok.</p></div>';
    } else {
      notes.forEach(function (n) {
        html += '<div style="padding:12px 0;border-bottom:1px solid #f1f2f7">' +
          '<div class="card-sub">' + h.fmtDate(String(n.created_at).slice(0, 10)) +
          (n.author && n.author.full_name ? ' · ' + h.esc(n.author.full_name) : '') +
          ' · <span class="badge">' + audienceLabel(n.audience) + '</span></div>' +
          '<div style="margin-top:4px;white-space:pre-wrap">' + h.esc(n.content) + '</div></div>';
      });
    }

    content.innerHTML = html + '</div>';

    var btn = h.$('#add-note');
    if (btn) btn.addEventListener('click', openNoteModal);
  }

  function audienceLabel(a) {
    return { staff: 'Sadece eğitimci', student: 'Öğrenci', parent: 'Veli', everyone: 'Herkes' }[a] || a;
  }

  function openNoteModal() {
    var box = L.modal(
      '<h2>Not ekle</h2>' +
      '<div class="field"><label>Not</label><textarea name="content" maxlength="2000" required></textarea></div>' +
      '<div class="field"><label>Kimler görebilir?</label><select name="audience">' +
      '<option value="staff">Sadece eğitimciler</option>' +
      '<option value="student">Öğrenci</option>' +
      '<option value="parent">Veli</option>' +
      '<option value="everyone">Herkes</option></select></div>' +
      '<div class="modal-actions"><button class="btn" data-close>Vazgeç</button>' +
      '<button class="btn btn-primary" id="note-save">Kaydet</button></div>'
    );

    box.querySelector('[data-close]').addEventListener('click', L.closeModal);

    box.querySelector('#note-save').addEventListener('click', async function () {
      var text = box.querySelector('[name=content]').value.trim();
      if (!text) { L.toast('Not boş olamaz.', 'err'); return; }
      var btn = this;
      btn.disabled = true;
      try {
        await L.data.addNote(studentId, text, box.querySelector('[name=audience]').value);
        L.closeModal();
        L.toast('Not eklendi.', 'ok');
        await reload();
      } catch (err) {
        btn.disabled = false;
        L.toast(L.humanError(err), 'err');
      }
    });
  }

  /* -------------------------------------------------------------- HEDEF */
  function renderHedef() {
    var last = exams[0];
    var pct = goal && goal.target_score && last
      ? Math.max(0, Math.min(100, Math.round((Number(last.estimated_score) - 100) / (Number(goal.target_score) - 100) * 100)))
      : null;

    var html = '<div class="card"><div class="card-head"><h2>Hedef</h2><div class="spacer"></div>' +
      (canManage ? '<button class="btn" id="edit-goal">' + (goal ? 'Düzenle' : 'Hedef belirle') + '</button>' : '') +
      '</div>';

    if (!goal) {
      html += '<div class="empty"><div class="big">🎯</div><p>Henüz hedef belirlenmemiş.</p></div>';
    } else {
      html += '<div class="grid grid-3">' +
        stat('Hedef puan', goal.target_score ? h.fmtNet(goal.target_score) : '—', '') +
        stat('Hedef net', goal.target_net ? h.fmtNet(goal.target_net) : '—', '') +
        stat('Hedef lise', goal.target_school || '—', goal.deadline ? 'son tarih ' + h.fmtDate(goal.deadline) : '') +
        '</div>';
      if (pct !== null) {
        html += '<div style="margin-top:16px"><div class="card-sub">Son tahmini puan hedefin %' + pct + ' seviyesinde</div>' +
          '<div style="height:10px;background:#eef0f6;border-radius:999px;margin-top:8px;overflow:hidden">' +
          '<div style="height:100%;width:' + pct + '%;background:var(--brand);border-radius:999px"></div></div></div>';
      }
    }

    content.innerHTML = html + '</div>';

    var btn = h.$('#edit-goal');
    if (btn) btn.addEventListener('click', openGoalModal);
  }

  function openGoalModal() {
    var g = goal || {};
    var box = L.modal(
      '<h2>Hedef belirle</h2>' +
      '<div class="row">' +
      '<div class="field"><label>Hedef puan (100–500)</label><input class="input num" type="number" min="100" max="500" step="0.01" name="target_score" value="' + (g.target_score || '') + '" /></div>' +
      '<div class="field"><label>Hedef net</label><input class="input num" type="number" min="0" step="0.01" name="target_net" value="' + (g.target_net || '') + '" /></div>' +
      '</div>' +
      '<div class="field"><label>Hedef lise</label><input class="input" name="target_school" maxlength="160" value="' + h.esc(g.target_school || '') + '" /></div>' +
      '<div class="field"><label>Son tarih</label><input class="input" type="date" name="deadline" value="' + (g.deadline || '') + '" /></div>' +
      '<div class="modal-actions"><button class="btn" data-close>Vazgeç</button>' +
      '<button class="btn btn-primary" id="goal-save">Kaydet</button></div>'
    );

    box.querySelector('[data-close]').addEventListener('click', L.closeModal);

    box.querySelector('#goal-save').addEventListener('click', async function () {
      var btn = this;
      btn.disabled = true;
      try {
        await L.data.saveGoal(studentId, {
          target_score: box.querySelector('[name=target_score]').value,
          target_net: box.querySelector('[name=target_net]').value,
          target_school: box.querySelector('[name=target_school]').value.trim(),
          deadline: box.querySelector('[name=deadline]').value || null
        });
        L.closeModal();
        L.toast('Hedef kaydedildi.', 'ok');
        await reload();
      } catch (err) {
        btn.disabled = false;
        L.toast(L.humanError(err), 'err');
      }
    });
  }

  /* ------------------------------------------------------------ yenile */
  async function reload() {
    await loadAll();
    renderTab(currentTab);
  }
})();
