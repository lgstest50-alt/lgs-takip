/* ==========================================================================
   LGS Gelişim Takip — sınıf karşılaştırma (yalnızca öğretmen/koç/yönetici)
   Öğrencilerin son netleri, tahmini puanları, ders bazlı sınıf ortalaması.
   ========================================================================== */
(function () {
  'use strict';

  var L = window.LGS;
  var h = L.h;

  var content = h.$('#compare-content');
  var me = null;
  var ref = null;
  var rows = [];
  var sortKey = 'net';
  var sortDir = -1;
  var filter = '';

  boot();

  async function boot() {
    if (!L.configured) {
      L.setupBanner();
      content.innerHTML = '<div class="card"><div class="empty"><div class="big">🔧</div>' +
        '<h2>Yapılandırma bekleniyor</h2><p><code>assets/config.js</code> dosyasını doldurun.</p></div></div>';
      return;
    }

    try {
      me = await L.auth.require('index.html');
    } catch (err) {
      content.innerHTML = '<div class="card"><div class="form-error">' + h.esc(L.humanError(err)) + '</div></div>';
      return;
    }
    if (!me) return;

    if (!h.isStaff(me.role)) {
      location.replace('panel.html');
      return;
    }

    paintIdentity();

    try {
      await load();
    } catch (err) {
      content.innerHTML = '<div class="card"><div class="form-error">' + h.esc(L.humanError(err)) + '</div></div>';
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
      L.data.students(),
      L.db.from('exams')
        .select('student_id, exam_date, total_net, estimated_score, exam_results(subject_code, net)')
        .order('exam_date', { ascending: false }),
      L.db.from('goals').select('*').eq('is_active', true)
    ]);

    if (results[1].error) throw results[1].error;
    if (results[2].error) throw results[2].error;

    var students = results[0] || [];
    var exams = results[1].data || [];
    var goals = results[2].data || [];

    var byStudent = {};
    exams.forEach(function (e) {
      (byStudent[e.student_id] = byStudent[e.student_id] || []).push(e);
    });
    // Sorgu tarihe göre yeniden eskiye
    Object.keys(byStudent).forEach(function (id) {
      byStudent[id].sort(function (a, b) { return String(b.exam_date).localeCompare(String(a.exam_date)); });
    });

    var goalByStudent = {};
    goals.forEach(function (g) { goalByStudent[g.student_id] = g; });

    rows = students.map(function (s) {
      var list = byStudent[s.id] || [];
      var last = list[0] || null;
      var prev = list[1] || null;
      var last5 = list.slice(0, 5);
      var avg5 = last5.length
        ? last5.reduce(function (a, e) { return a + Number(e.total_net); }, 0) / last5.length
        : null;

      return {
        id: s.id,
        name: s.full_name,
        school: s.school || '',
        last: last,
        avg5: avg5,
        delta: last && prev ? Number(last.total_net) - Number(prev.total_net) : null,
        count: list.length,
        goal: goalByStudent[s.id] || null
      };
    });
  }

  function netOf(row) { return row.last ? Number(row.last.total_net) : null; }
  function scoreOf(row) { return row.last ? Number(row.last.estimated_score) : null; }

  function classStats() {
    var withExam = rows.filter(function (r) { return r.last; });
    var nets = withExam.map(netOf);
    var avg = nets.length ? nets.reduce(function (a, b) { return a + b; }, 0) / nets.length : null;
    return {
      total: rows.length,
      withExam: withExam.length,
      avg: avg,
      max: nets.length ? Math.max.apply(null, nets) : null,
      min: nets.length ? Math.min.apply(null, nets) : null
    };
  }

  /* Ders bazlı sınıf ortalaması: her öğrencinin SON denemesi */
  function subjectAverages() {
    var sums = {};
    var counts = {};
    rows.forEach(function (r) {
      if (!r.last) return;
      (r.last.exam_results || []).forEach(function (res) {
        sums[res.subject_code] = (sums[res.subject_code] || 0) + Number(res.net);
        counts[res.subject_code] = (counts[res.subject_code] || 0) + 1;
      });
    });
    return ref.subjects
      .filter(function (s) { return counts[s.code]; })
      .map(function (s) {
        return { name: s.name.split(' ')[0], value: sums[s.code] / counts[s.code] };
      });
  }

  function render() {
    var st = classStats();

    if (!rows.length) {
      content.innerHTML = '<div class="card"><div class="empty"><div class="big">👥</div>' +
        '<h2>Henüz öğrenci yok</h2><p>Panele dönüp ilk öğrenciyi ekleyin.</p>' +
        '<a class="btn btn-primary" href="panel.html">Panele dön</a></div></div>';
      return;
    }

    var html = '<div class="grid grid-4">' +
      stat('Öğrenci', h.fmtInt(st.total), h.fmtInt(st.withExam) + ' tanesinin denemesi var') +
      stat('Sınıf ortalaması', st.avg === null ? '—' : h.fmtNet(st.avg), 'son denemeler') +
      stat('En yüksek', st.max === null ? '—' : h.fmtNet(st.max), 'net') +
      stat('En düşük', st.min === null ? '—' : h.fmtNet(st.min), 'net') +
      '</div>';

    if (st.withExam) {
      html += '<div class="grid grid-2" style="margin-top:16px">' +
        '<div class="card"><div class="card-head"><h2>Öğrenci netleri</h2>' +
          '<span class="card-sub">son deneme</span></div>' +
          '<div class="chart-wrap" id="nets-wrap"><canvas id="c-students"></canvas></div></div>' +
        '<div class="card"><div class="card-head"><h2>Ders bazlı ortalama</h2>' +
          '<span class="card-sub">son denemeler</span></div>' +
          '<div class="chart-wrap"><canvas id="c-subjects"></canvas></div></div>' +
        '</div>';
    }

    html += '<div class="card" style="margin-top:16px">' +
      '<div class="card-head"><h2>Tablo</h2>' +
      '<div class="spacer"></div>' +
      '<input class="input" id="compare-search" placeholder="Öğrenci ara…" style="max-width:220px" />' +
      '</div>' +
      '<div id="compare-table"></div></div>';

    content.innerHTML = html;

    if (st.withExam) {
      var withExam = rows.filter(function (r) { return r.last; });
      var wrap = h.$('#nets-wrap');
      if (wrap) wrap.style.height = Math.max(240, withExam.length * 26 + 40) + 'px';

      window.LGSCharts.studentNets(h.$('#c-students'), withExam.map(function (r) {
        return { name: r.name, net: netOf(r) };
      }));

      var subs = subjectAverages();
      window.LGSCharts.classSubjects(
        h.$('#c-subjects'),
        subs.map(function (s) { return s.name; }),
        subs.map(function (s) { return Math.round(s.value * 100) / 100; })
      );
    }

    var search = h.$('#compare-search');
    if (search) {
      search.addEventListener('input', function (e) {
        filter = e.target.value;
        renderTable();
      });
    }

    renderTable();
  }

  function sortValue(row, key) {
    if (key === 'name') return row.name;
    if (key === 'net') return netOf(row);
    if (key === 'score') return scoreOf(row);
    if (key === 'avg5') return row.avg5;
    if (key === 'delta') return row.delta;
    if (key === 'count') return row.count;
    if (key === 'goal') return row.goal && row.goal.target_score ? Number(row.goal.target_score) : null;
    return null;
  }

  function renderTable() {
    var q = String(filter || '').toLocaleLowerCase('tr');
    var list = rows.filter(function (r) {
      return !q || r.name.toLocaleLowerCase('tr').indexOf(q) >= 0 ||
             r.school.toLocaleLowerCase('tr').indexOf(q) >= 0;
    });

    list.sort(function (a, b) {
      var av = sortValue(a, sortKey);
      var bv = sortValue(b, sortKey);
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === 'string') return av.localeCompare(bv, 'tr') * sortDir;
      return (av - bv) * sortDir;
    });

    var head = [
      ['name', 'Öğrenci', ''],
      ['net', 'Son net', 'right'],
      ['score', 'Puan', 'right'],
      ['avg5', '5 ort.', 'right'],
      ['delta', 'Değişim', 'right'],
      ['count', 'Deneme', 'right'],
      ['goal', 'Hedef', 'right']
    ].map(function (col) {
      var marker = col[0] === sortKey ? (sortDir < 0 ? ' ▾' : ' ▴') : '';
      return '<th class="' + col[2] + '" data-sort="' + col[0] + '" style="cursor:pointer;white-space:nowrap">' +
        h.esc(col[1]) + marker + '</th>';
    }).join('');

    var body = list.map(function (r) {
      var delta = r.delta;
      return '<tr>' +
        '<td><a href="student-detail.html?id=' + encodeURIComponent(r.id) + '"><strong>' + h.esc(r.name) + '</strong></a>' +
          (r.school ? '<div class="card-sub">' + h.esc(r.school) + '</div>' : '') + '</td>' +
        '<td class="right num">' + (r.last ? h.fmtNet(r.last.total_net) : '—') + '</td>' +
        '<td class="right num">' + (r.last ? h.fmtNet(r.last.estimated_score) : '—') + '</td>' +
        '<td class="right num">' + (r.avg5 === null ? '—' : h.fmtNet(r.avg5)) + '</td>' +
        '<td class="right num">' + (delta === null ? '—' :
          '<span class="' + (delta >= 0 ? 'up' : 'down') + '">' + (delta >= 0 ? '+' : '') + h.fmtNet(delta) + '</span>') + '</td>' +
        '<td class="right num">' + h.fmtInt(r.count) + '</td>' +
        '<td class="right num">' + (r.goal && r.goal.target_score ? h.fmtNet(r.goal.target_score) : '—') + '</td>' +
        '</tr>';
    }).join('');

    h.$('#compare-table').innerHTML = list.length
      ? '<table class="table"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>'
      : '<div class="empty"><p>Aramanıza uyan öğrenci yok.</p></div>';

    h.$$('[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-sort');
        if (key === sortKey) sortDir = -sortDir;
        else { sortKey = key; sortDir = key === 'name' ? 1 : -1; }
        renderTable();
      });
    });
  }

  function stat(label, value, hint) {
    return '<div class="stat"><div class="stat-label">' + h.esc(label) + '</div>' +
      '<div class="stat-value">' + h.esc(String(value)) + '</div>' +
      '<div class="stat-hint">' + h.esc(hint || '') + '</div></div>';
  }
})();
