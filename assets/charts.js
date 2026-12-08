/* ==========================================================================
   LGS Gelişim Takip — grafikler (Chart.js)
   Her canvas tek bir grafik taşır; yeniden çizimde eski örnek yok edilir.
   ========================================================================== */
(function () {
  'use strict';

  var charts = new WeakMap();

  function brandColor() {
    return getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || '#4f46e5';
  }

  function destroy(canvas) {
    var old = charts.get(canvas);
    if (old) { old.destroy(); charts.delete(canvas); }
  }

  function fontDefaults() {
    if (!window.Chart) return;
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.font.size = 12;
    Chart.defaults.color = '#6b7280';
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
    Chart.defaults.plugins.legend.labels.boxWidth = 8;
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.cornerRadius = 8;
  }

  function withAlpha(hex, alpha) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return hex;
    var n = parseInt(m[1], 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  function examsChronological(exams) {
    return exams.slice().sort(function (a, b) {
      return String(a.exam_date).localeCompare(String(b.exam_date));
    });
  }

  function shortDate(value) {
    var d = new Date(String(value) + 'T00:00:00');
    return isNaN(d) ? value : d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' });
  }

  /* Net gelişim çizgisi */
  function netTrend(canvas, exams) {
    if (!window.Chart || !canvas) return null;
    fontDefaults();
    destroy(canvas);
    var rows = examsChronological(exams);
    if (!rows.length) return null;

    var brand = brandColor();
    var instance = new Chart(canvas, {
      type: 'line',
      data: {
        labels: rows.map(function (e) { return shortDate(e.exam_date); }),
        datasets: [{
          label: 'Toplam net',
          data: rows.map(function (e) { return Number(e.total_net); }),
          borderColor: brand,
          backgroundColor: withAlpha(brand, 0.12),
          fill: true,
          tension: 0.35,
          borderWidth: 2.5,
          pointRadius: 3,
          pointHoverRadius: 5
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false } },
        scales: {
          y: {
            beginAtZero: false,
            grid: { color: '#eef0f6' },
            border: { display: false },
            ticks: { maxTicksLimit: 6 }
          },
          x: { grid: { display: false }, border: { display: false } }
        }
      }
    });
    charts.set(canvas, instance);
    return instance;
  }

  /* Tahmini puan gelişimi */
  function scoreTrend(canvas, exams) {
    if (!window.Chart || !canvas) return null;
    fontDefaults();
    destroy(canvas);
    var rows = examsChronological(exams);
    if (!rows.length) return null;

    var instance = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: rows.map(function (e) { return shortDate(e.exam_date); }),
        datasets: [{
          label: 'Tahmini puan',
          data: rows.map(function (e) { return Number(e.estimated_score); }),
          backgroundColor: withAlpha(brandColor(), 0.55),
          borderRadius: 6,
          maxBarThickness: 34
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { min: 100, max: 500, grid: { color: '#eef0f6' }, border: { display: false } },
          x: { grid: { display: false }, border: { display: false } }
        }
      }
    });
    charts.set(canvas, instance);
    return instance;
  }

  /* Ders bazlı radar (son deneme) */
  function subjectRadar(canvas, results, subjects) {
    if (!window.Chart || !canvas) return null;
    fontDefaults();
    destroy(canvas);

    var byCode = {};
    results.forEach(function (r) { byCode[r.subject_code] = r; });

    var labels = [];
    var values = [];
    subjects.forEach(function (s) {
      var row = byCode[s.code];
      if (!row) return;
      labels.push(s.name.split(' ')[0]);
      // Normalize: net / soru sayısı × 100
      var maxNet = s.question_count;
      values.push(Math.max(0, Math.round((Number(row.net) / maxNet) * 1000) / 10));
    });

    if (!labels.length) return null;

    var brand = brandColor();
    var instance = new Chart(canvas, {
      type: 'radar',
      data: {
        labels: labels,
        datasets: [{
          label: 'Başarı %',
          data: values,
          borderColor: brand,
          backgroundColor: withAlpha(brand, 0.18),
          pointBackgroundColor: brand,
          borderWidth: 2,
          pointRadius: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          r: {
            beginAtZero: true,
            max: 100,
            ticks: { stepSize: 25, backdropColor: 'transparent', showLabelBackdrop: false },
            grid: { color: '#e7e9f2' },
            angleLines: { color: '#e7e9f2' },
            pointLabels: { font: { size: 11 } }
          }
        }
      }
    });
    charts.set(canvas, instance);
    return instance;
  }

  /* Son 14 günün soru sayısı */
  function studyBars(canvas, logs) {
    if (!window.Chart || !canvas) return null;
    fontDefaults();
    destroy(canvas);
    if (!logs.length) return null;

    var days = [];
    for (var i = 13; i >= 0; i--) {
      var d = new Date();
      d.setDate(d.getDate() - i);
      days.push(d.toISOString().slice(0, 10));
    }
    var map = {};
    logs.forEach(function (l) { map[l.log_date] = l; });

    var instance = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: days.map(shortDate),
        datasets: [{
          label: 'Soru',
          data: days.map(function (d) { return map[d] ? map[d].question_count : 0; }),
          backgroundColor: withAlpha(brandColor(), 0.5),
          borderRadius: 5,
          maxBarThickness: 20
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, grid: { color: '#eef0f6' }, border: { display: false } },
          x: { grid: { display: false }, border: { display: false }, ticks: { maxTicksLimit: 7 } }
        }
      }
    });
    charts.set(canvas, instance);
    return instance;
  }

  /* Konu durumu donut */
  function topicDonut(canvas, counts) {
    if (!window.Chart || !canvas) return null;
    fontDefaults();
    destroy(canvas);

    var total = counts.not_started + counts.in_progress + counts.completed + counts.needs_review;
    if (!total) return null;

    var instance = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: ['Başlanmadı', 'Devam ediyor', 'Tamamlandı', 'Tekrar gerekli'],
        datasets: [{
          data: [counts.not_started, counts.in_progress, counts.completed, counts.needs_review],
          backgroundColor: ['#d1d5db', '#f59e0b', '#16a34a', '#dc2626'],
          borderWidth: 0,
          cutout: '68%'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { padding: 14, font: { size: 11 } } }
        }
      }
    });
    charts.set(canvas, instance);
    return instance;
  }

  /* Sınıf karşılaştırma — öğrencilerin son netleri (yatay çubuk) */
  function studentNets(canvas, rows) {
    if (!window.Chart || !canvas || !rows.length) return null;
    fontDefaults();
    destroy(canvas);

    var brand = brandColor();
    var sorted = rows.slice().sort(function (a, b) { return b.net - a.net; });
    var colors = sorted.map(function (r, i) {
      return i < 3 ? withAlpha(brand, 0.85) : withAlpha(brand, 0.35);
    });

    var instance = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: sorted.map(function (r) { return r.name; }),
        datasets: [{
          label: 'Son net',
          data: sorted.map(function (r) { return r.net; }),
          backgroundColor: colors,
          borderRadius: 5,
          maxBarThickness: 20
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, grid: { color: '#eef0f6' }, border: { display: false } },
          y: { grid: { display: false }, border: { display: false }, ticks: { font: { size: 11 } } }
        }
      }
    });
    charts.set(canvas, instance);
    return instance;
  }

  /* Sınıf karşılaştırma — ders bazlı ortalama net */
  function classSubjects(canvas, labels, values) {
    if (!window.Chart || !canvas || !labels.length) return null;
    fontDefaults();
    destroy(canvas);

    var brand = brandColor();
    var instance = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          label: 'Ortalama net',
          data: values,
          backgroundColor: withAlpha(brand, 0.6),
          borderRadius: 6,
          maxBarThickness: 42
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, grid: { color: '#eef0f6' }, border: { display: false } },
          x: { grid: { display: false }, border: { display: false }, ticks: { font: { size: 11 } } }
        }
      }
    });
    charts.set(canvas, instance);
    return instance;
  }

  window.LGSCharts = {
    netTrend: netTrend,
    scoreTrend: scoreTrend,
    subjectRadar: subjectRadar,
    studyBars: studyBars,
    topicDonut: topicDonut,
    studentNets: studentNets,
    classSubjects: classSubjects
  };
})();
