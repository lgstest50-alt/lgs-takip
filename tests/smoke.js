/* LGS Takip — jsdom duman testi
   Çalıştırma:  npm install && npm test

   Gerçek Supabase'e bağlanmaz; PostgREST benzeri küçük bir sahte istemci kullanır.
   Amaç: sayfaların yüklenmesinde çalışma zamanı hatası olmadığını ve
   beklenen içeriğin çizildiğini doğrulamak. */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const SUBJECTS = [
  { code: 'turkce', name: 'Türkçe', question_count: 20, weight: 4, sort_order: 1 },
  { code: 'matematik', name: 'Matematik', question_count: 20, weight: 4, sort_order: 2 },
  { code: 'fen', name: 'Fen Bilimleri', question_count: 20, weight: 4, sort_order: 3 },
  { code: 'inkilap', name: 'T.C. İnkılap Tarihi ve Atatürkçülük', question_count: 10, weight: 1, sort_order: 4 },
  { code: 'din', name: 'Din Kültürü ve Ahlak Bilgisi', question_count: 10, weight: 1, sort_order: 5 },
  { code: 'ingilizce', name: 'Yabancı Dil (İngilizce)', question_count: 10, weight: 1, sort_order: 6 }
];

const TOPICS = [];
SUBJECTS.forEach((s, si) => {
  TOPICS.push({ id: si * 2 + 1, subject_code: s.code, name: s.name + ' Konu 1', sort_order: 1 });
  TOPICS.push({ id: si * 2 + 2, subject_code: s.code, name: s.name + ' Konu 2', sort_order: 2 });
});

const STUDENT = {
  id: 's1', full_name: 'Elif Yılmaz', school: 'Atatürk Ortaokulu', grade: 8,
  target_school: 'Fen Lisesi', profile_id: null, parent_profile_id: 'u1',
  coach_profile_id: 'c1', parent_invite_code: 'ABC123', student_invite_code: 'XYZ789',
  exam_year: 2026, is_active: true, viewer_code: 'TEST1234'
};

const EXAM = {
  id: 'e1', student_id: 's1', exam_date: '2026-11-20', publisher: 'Bilfen',
  exam_type: 'deneme', name: null, total_net: 61.33, weighted_net: 180.67,
  estimated_score: 367.66, notes: null,
  exam_results: [
    { subject_code: 'turkce', correct: 15, wrong: 3, blank: 2, net: 14 },
    { subject_code: 'matematik', correct: 12, wrong: 6, blank: 2, net: 10 },
    { subject_code: 'fen', correct: 13, wrong: 4, blank: 3, net: 11.67 }
  ]
};

function makeDb(opts) {
  const optsDefault = Object.assign({ role: 'coach', students: [STUDENT], exams: [EXAM], notes: [], goals: [], logs: [] }, opts);
  const tables = {
    subjects: SUBJECTS,
    topics: TOPICS,
    students: optsDefault.students,
    exams: optsDefault.exams,
    student_topics: [],
    notes: optsDefault.notes,
    goals: optsDefault.goals,
    study_logs: optsDefault.logs,
    viewer_access: [],
    assignments: optsDefault.assignments || [],
    student_teachers: [
      { student_id: 's1', teacher_id: 'u1', is_owner: true, teacher: { full_name: 'Veli Kişi', role: 'coach' } },
      { student_id: 's1', teacher_id: 'c1', is_owner: false, teacher: { full_name: 'Koç Kişi', role: 'coach' } }
    ],
    profiles: [
      { id: 'u1', role: optsDefault.role, full_name: 'Veli Kişi', email: 'v@x.com',
        subject_code: optsDefault.subject || 'matematik' },
      { id: 'c1', role: 'coach', full_name: 'Koç Kişi', email: 'k@x.com' },
      { id: 'c2', role: 'teacher', full_name: 'İkinci Eğitimci', email: 'k2@x.com' }
    ]
  };

  function rowsFor(table) {
    const base = tables[table] || [];
    if (table === 'profiles') return base;
    return base;
  }

  function builder(table) {
    const state = { filters: [], single: false, maybe: false };
    const api = {
      select() { return api; },
      eq(col, val) { state.filters.push((r) => r[col] === val); return api; },
      in(col, vals) { state.filters.push((r) => vals.indexOf(r[col]) >= 0); return api; },
      gte(col, val) { state.filters.push((r) => String(r[col]) >= String(val)); return api; },
      order() { return api; },
      limit() { return api; },
      insert(payload) {
        const row = Object.assign({ id: 'new-' + table }, payload);
        (tables[table] = tables[table] || []).push(row);
        return { select() { return { single: async () => ({ data: row, error: null }) }; }, then: (d) => Promise.resolve({ data: [row], error: null }).then(d) };
      },
      upsert(payload) {
        const rows = (tables[table] = tables[table] || []);
        const same = (r) => table === 'study_logs'
          ? (r.student_id === payload.student_id && r.log_date === payload.log_date)
          : (r.id === payload.id);
        const idx = rows.findIndex(same);
        if (idx >= 0) rows[idx] = Object.assign({}, rows[idx], payload);
        else rows.push(Object.assign({ id: 'upsert-' + rows.length }, payload));
        return {
          select() { return { single: async () => ({ data: rows[idx >= 0 ? idx : rows.length - 1], error: null }) }; },
          then: (d) => Promise.resolve({ data: rows, error: null }).then(d)
        };
      },
      update() { return api; },
      delete() { return api; },
      maybeSingle() { state.maybe = true; return resolve(); },
      single() { state.single = true; return resolve(); },
      then(onFulfilled, onRejected) { return resolve().then(onFulfilled, onRejected); }
    };

    function resolve() {
      let rows = rowsFor(table).slice();
      state.filters.forEach((f) => { rows = rows.filter(f); });
      if (state.maybe) {
        return Promise.resolve(rows.length ? { data: rows[0], error: null } : { data: null, error: null });
      }
      if (state.single) {
        if (!rows.length) return Promise.resolve({ data: null, error: { message: 'no rows' } });
        return Promise.resolve({ data: rows[0], error: null });
      }
      // profiles tek satır dönmeli (eq id)
      return Promise.resolve({ data: rows, error: null });
    }

    return api;
  }

  const client = {
    from(table) { return builder(table); },
    rpc(name, args) {
      client.__calls = client.__calls || [];
      client.__calls.push({ name, args });
      if (name === 'redeem_student_code') return Promise.resolve({ data: 's1', error: null });
      if (name === 'rotate_viewer_code') return Promise.resolve({ data: 'ZZZZ9999', error: null });
      if (name === 'create_teacher_invite') return Promise.resolve({ data: 'INVITE1234', error: null });
      if (name === 'redeem_teacher_invite') return Promise.resolve({ data: 'teacher', error: null });
      return Promise.resolve({ data: 'x', error: null });
    },
    auth: {
      getSession: async () => ({
        data: { session: optsDefault.noSession ? null : { user: { id: 'u1', email: 'v@x.com' } } },
        error: null
      }),
      signInWithPassword: async () => ({ data: {}, error: null }),
      signInAnonymously: async () => {
        (client.__calls = client.__calls || []).push({ name: 'signInAnonymously', args: {} });
        return { data: { user: { id: 'anon-1' }, session: {} }, error: null };
      },
      signUp: async (opts) => {
        (client.__calls = client.__calls || []).push({ name: 'signUp', args: opts });
        return { data: { session: {} }, error: null };
      },
      signOut: async (opts) => {
        (client.__calls = client.__calls || []).push({ name: 'signOut', args: opts || {} });
        return { error: null };
      },
      resetPasswordForEmail: async (email, options) => {
        (client.__calls = client.__calls || []).push({ name: 'resetPasswordForEmail', args: { email, options } });
        return { data: {}, error: null };
      },
      updateUser: async (attrs) => {
        (client.__calls = client.__calls || []).push({ name: 'updateUser', args: attrs });
        return { data: { user: { id: 'u1' } }, error: null };
      },
      onAuthStateChange: (cb) => {
        client.__authCb = cb;
        return { data: { subscription: { unsubscribe() {} } } };
      }
    },
    channel() { return { on() { return this; }, subscribe() { return this; } }; }
  };
  client.__tables = tables;
  return client;
}

async function run(name, { page, url, role, dbOpts, skipConfigure, ignoreNavigation }, check) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
  vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

  const html = read(page).replace(/<script[\s\S]*?<\/script>/g, '');
  const dom = new JSDOM(html, {
    url: 'http://localhost/' + url,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: vc
  });
  const w = dom.window;
  w.addEventListener('error', (e) => errors.push('window.error: ' + (e.message || e.error)));
  w.addEventListener('unhandledrejection', (e) => errors.push('unhandledrejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));

  const fakeDb = makeDb(Object.assign({ role }, dbOpts));
  w.supabase = { createClient: () => fakeDb, __db: fakeDb };
  w.eval(read('assets/config.js'));
  if (skipConfigure) {
    // Gerçek anahtarlar config.js'te olabilir; bu senaryo kurulum-öncesi hâli taklit eder.
    w.LGS_CONFIG.SUPABASE_URL = 'https://YOUR-PROJECT.supabase.co';
    w.LGS_CONFIG.SUPABASE_ANON_KEY = 'YOUR-ANON-KEY';
  } else {
    w.LGS_CONFIG.SUPABASE_URL = 'https://test.supabase.co';
    w.LGS_CONFIG.SUPABASE_ANON_KEY = 'test-anon-key';
  }
  w.eval(read('assets/core.js'));
  w.eval(read('assets/charts.js'));
  if (page !== 'index.html') w.eval(read('assets/pdf.js'));
  const PAGE_SCRIPT = {
    'index.html': 'assets/login.js',
    'panel.html': 'assets/panel.js',
    'student-detail.html': 'assets/student.js',
    'rapor.html': 'assets/report.js',
    'karsilastirma.html': 'assets/karsilastirma.js',
    'sifre-yenile.html': 'assets/sifre-yenile.js'
  };
  w.eval(read(PAGE_SCRIPT[page] || 'assets/student.js'));

  for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 10));

  const body = w.document.body.textContent.replace(/\s+/g, ' ');
  const result = await check(w, body);

  const relevantErrors = ignoreNavigation
    ? errors.filter((e) => !/navigation/i.test(e))
    : errors;
  const failed = (result !== true) || relevantErrors.length > 0;
  console.log((failed ? 'FAIL' : 'PASS') + '  ' + name);
  if (result !== true) {
    console.log('   içerik: ' + result);
    console.log('   body: ' + body.slice(0, 260));
  }
  if (relevantErrors.length) relevantErrors.slice(0, 5).forEach((e) => console.log('   ' + e));

  w.close();
  return !failed;
}

(async () => {
  let ok = true;

  ok &= await run('index: yapılandırma eksikse uyarı gösterir', {
    page: 'index.html', url: 'index.html', role: 'coach', skipConfigure: true
  }, (w, body) => body.includes('Kurulum tamamlanmadı') || 'uyarı bandı yok');

  ok &= await run('panel: koç görünümü + boş öğrenci listesi', {
    page: 'panel.html', url: 'panel.html', role: 'coach', dbOpts: { students: [], exams: [] }
  }, (w, body) => body.includes('Öğrenci') && body.includes('Henüz öğrenci yok') || 'koç paneli çizilmedi');

  ok &= await run('panel: koç görünümü + öğrenci satırı', {
    page: 'panel.html', url: 'panel.html', role: 'coach'
  }, (w, body) => body.includes('Elif Yılmaz') && body.includes('61,33') || 'öğrenci satırı yok');

  ok &= await run('panel: veli görünümü + salt okunur özet', {
    page: 'panel.html', url: 'panel.html', role: 'parent'
  }, (w, body) => body.includes('Son net') && body.includes('Elif Yılmaz') || 'veli özeti çizilmedi');

  ok &= await run('panel: bağlantısız veli davet kodu ekranı', {
    page: 'panel.html', url: 'panel.html', role: 'parent', dbOpts: { students: [], exams: [] }
  }, (w, body) => body.includes('Görüntüleme kodu gerekli') || 'erişim yok ekranı çıkmadı');

  ok &= await run('detay: genel sekmesi', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1', role: 'coach'
  }, (w, body) => body.includes('Elif Yılmaz') && body.includes('Son net') || 'detay çizilmedi');

  ok &= await run('detay: denemeler sekmesi', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1#denemeler', role: 'coach'
  }, (w, body) => body.includes('Bilfen') && body.includes('Deneme geçmişi') || 'deneme tablosu yok');

  ok &= await run('detay: konular sekmesi', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1#konular', role: 'coach'
  }, (w, body) => body.includes('Konu takibi') && body.includes('Türkçe Konu 1') || 'konu listesi yok');

  ok &= await run('detay: veli salt okunur (seçim yok)', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1#konular', role: 'parent'
  }, (w) => (w.document.querySelectorAll('select[data-topic]').length === 0) || 'veliye düzenleme kutusu çıkmış');

  ok &= await run('deneme formu: net hesabı ve kaydetme', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1#denemeler', role: 'coach'
  }, async (w) => {
    const btn = w.document.querySelector('#add-exam');
    if (!btn) return 'Yeni deneme butonu yok';
    btn.click();
    const modal = w.document.querySelector('.modal');
    if (!modal) return 'Modal açılmadı';

    const rows = modal.querySelectorAll('#exam-rows tbody tr');
    if (rows.length !== 6) return 'Ders satırı sayısı 6 değil: ' + rows.length;

    function set(name, value) {
      const input = modal.querySelector('[name="' + name + '"]');
      input.value = String(value);
      input.dispatchEvent(new w.Event('input', { bubbles: true }));
    }
    set('c_turkce', 15); set('w_turkce', 3); set('b_turkce', 2);
    set('c_matematik', 12); set('w_matematik', 6);

    const netCell = modal.querySelector('[data-net="turkce"]');
    if (!netCell || netCell.textContent.indexOf('14,00') < 0) return 'Türkçe neti 14,00 değil: ' + (netCell && netCell.textContent);

    modal.querySelector('#exam-save').click();
    await new Promise((r) => setTimeout(r, 60));

    const calls = (w.supabase.__db.__calls || []).filter((c) => c.name === 'save_exam');
    if (!calls.length) return 'save_exam RPC çağrılmadı';
    const results = calls[0].args.p_results;
    if (results.length !== 2) return 'Beklenen 2 ders satırı, gelen: ' + results.length;
    if (results[0].subject_code !== 'turkce' || results[0].correct !== 15) return 'Türkçe satırı hatalı: ' + JSON.stringify(results[0]);
    if (calls[0].args.p_exam_id !== null) return 'Yeni kayıtta p_exam_id null olmalı: ' + JSON.stringify(calls[0].args.p_exam_id);
    return true;
  });

  ok &= await run('deneme formu: soru sayısı aşımını engeller', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1#denemeler', role: 'coach'
  }, async (w) => {
    w.document.querySelector('#add-exam').click();
    const modal = w.document.querySelector('.modal');
    function set(name, value) {
      const input = modal.querySelector('[name="' + name + '"]');
      input.value = String(value);
      input.dispatchEvent(new w.Event('input', { bubbles: true }));
    }
    set('c_turkce', 18); set('w_turkce', 5); // 23 > 20
    modal.querySelector('#exam-save').click();
    await new Promise((r) => setTimeout(r, 40));
    const err = modal.querySelector('#exam-error');
    if (err.hidden) return 'Aşım hatası gösterilmedi';
    if (err.textContent.indexOf('aşıyor') < 0) return 'Hata metni beklenmedik: ' + err.textContent;
    const calls = (w.supabase.__db.__calls || []).filter((c) => c.name === 'save_exam');
    if (calls.length) return 'Geçersiz form yine de kaydedildi';
    return true;
  });

  ok &= await run('veli: deneme ekleme butonu görünmez', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1#denemeler', role: 'parent'
  }, (w) => (w.document.querySelector('#add-exam') === null) || 'Veliye ekleme butonu gösterilmiş');

  ok &= await run('deneme düzenleme: mevcut kayıt güncellenir', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1#denemeler', role: 'coach'
  }, async (w) => {
    const tick = () => new Promise((r) => setTimeout(r, 30));

    const detailBtn = w.document.querySelector('[data-exam-detail]');
    if (!detailBtn) return 'Deneme detay butonu yok';
    detailBtn.click();
    await tick();

    const editBtn = w.document.querySelector('[data-edit]');
    if (!editBtn) return 'Düzenle butonu yok';
    editBtn.click();
    await tick();

    const c = w.document.querySelector('[name=c_turkce]');
    if (!c) return 'Düzenleme formu açılmadı';
    if (c.value !== '15') return 'Türkçe doğru ön dolu değil: ' + c.value;

    const date = w.document.querySelector('[name=exam_date]');
    if (!date || date.value !== '2026-11-20') return 'Tarih ön dolu değil: ' + (date && date.value);

    const pub = w.document.querySelector('[name=publisher]');
    if (!pub || pub.value !== 'Bilfen') return 'Yayın ön dolu değil: ' + (pub && pub.value);

    c.value = '10';
    c.dispatchEvent(new w.Event('input', { bubbles: true }));
    w.document.querySelector('#exam-save').click();
    await tick();

    const calls = (w.supabase.__db.__calls || []).filter((x) => x.name === 'save_exam');
    if (!calls.length) return 'save_exam çağrılmadı';
    const args = calls[0].args;
    if (args.p_exam_id !== 'e1') return 'p_exam_id gönderilmedi: ' + JSON.stringify(args.p_exam_id);
    if (args.p_student !== 's1') return 'p_student hatalı: ' + args.p_student;
    const row = args.p_results.find((r) => r.subject_code === 'turkce');
    if (!row || row.correct !== 10) return 'güncellenen değer gitmedi: ' + JSON.stringify(row);
    return true;
  });

  ok &= await run('rapor: koç için gelişim raporu', {
    page: 'rapor.html', url: 'rapor.html?id=s1', role: 'coach'
  }, (w, body) => {
    if (!body.includes('Gelişim Raporu')) return 'rapor başlığı yok';
    if (!body.includes('Elif Yılmaz')) return 'öğrenci adı yok';
    if (!body.includes('Ders bazlı ortalama')) return 'ders ortalamaları yok';
    if (!body.includes('Tahmini puan')) return 'puan özeti yok';
    if (!w.document.querySelector('#print-btn')) return 'yazdır butonu yok';
    return true;
  });

  ok &= await run('rapor: veli de görebilir', {
    page: 'rapor.html', url: 'rapor.html?id=s1', role: 'parent'
  }, (w, body) => body.includes('Gelişim Raporu') && body.includes('Elif Yılmaz') || 'veli raporu çizilmedi');

  ok &= await run('detay: rapor bağlantısı öğrenci id içerir', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1', role: 'coach'
  }, (w) => {
    const link = w.document.querySelector('#open-report');
    if (!link) return 'rapor bağlantısı yok';
    if (link.getAttribute('href') !== 'rapor.html?id=s1') return 'bağlantı hatalı: ' + link.getAttribute('href');
    return true;
  });

  ok &= await run('panel: menüde tekrar eden bağlantı yok + sürüm etiketi', {
    page: 'panel.html', url: 'panel.html', role: 'coach'
  }, (w) => {
    const side = w.document.querySelectorAll('.sidebar a[href="karsilastirma.html"]');
    const bottom = w.document.querySelectorAll('.bottomnav a[href="karsilastirma.html"]');
    if (side.length !== 1) return 'yan menüde karşılaştırma bağlantısı ' + side.length + ' adet';
    if (bottom.length !== 1) return 'alt menüde karşılaştırma bağlantısı ' + bottom.length + ' adet';

    if (w.document.querySelector('a[href="#ogrenciler"]')) return 'boşa giden Öğrenciler bağlantısı duruyor';

    const version = w.document.querySelector('[data-app-version]');
    if (!version) return 'sürüm etiketi yok';
    if (!/Sürüm \d{4}-/.test(version.textContent)) return 'sürüm metni beklenmedik: ' + version.textContent;
    return true;
  });

  ok &= await run('ekip: koç eğitimci listesini görür ve ekleyebilir', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1', role: 'coach'
  }, async (w, body) => {
    const tick = () => new Promise((r) => setTimeout(r, 50));

    if (!body.includes('Eğitim ekibi')) return 'ekip kartı yok';
    if (!body.includes('Koç Kişi')) return 'mevcut eğitimci listelenmedi';

    const addBtn = w.document.querySelector('#add-teacher');
    if (!addBtn) return 'eğitimci ekle butonu yok';
    addBtn.click();
    await tick();

    const modal = w.document.querySelector('.modal');
    if (!modal) return 'ekleme penceresi açılmadı';

    const select = modal.querySelector('[name=teacher]');
    if (!select) return 'eğitimci seçimi yok';
    if (select.options.length !== 1) return 'eklenebilir eğitimci sayısı 1 olmalı, gelen: ' + select.options.length;
    if (select.options[0].value !== 'c2') return 'yanlış eğitimci listelendi: ' + select.options[0].value;

    modal.querySelector('#add-teacher-save').click();
    await tick();

    const rows = w.supabase.__db.__tables.student_teachers || [];
    if (rows.length !== 3) return 'ekip satırı eklenmedi (satır: ' + rows.length + ')';
    if (!rows.some((r) => r.teacher_id === 'c2')) return 'yeni eğitimci kaydedilmedi';
    return true;
  });

  ok &= await run('ekip: veli listeyi görür, düzenleyemez', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1', role: 'parent'
  }, (w, body) => {
    if (!body.includes('Eğitim ekibi')) return 'veli ekip kartını görmüyor';
    if (w.document.querySelector('#add-teacher')) return 'veliye ekleme butonu görünmüş';
    if (w.document.querySelector('[data-remove-teacher]')) return 'veliye çıkarma butonu görünmüş';
    return true;
  });

  ok &= await run('PDF ayrıştırma: soru sayısı sütunu ve birleşik satırlar', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1', role: 'coach'
  }, (w) => {
    if (!w.LGSPdf || typeof w.LGSPdf.parseLines !== 'function') return 'LGSPdf.parseLines yok';
    if (typeof w.LGSPdf.ocr !== 'function') return 'LGSPdf.ocr yok';

    var parsed = w.LGSPdf.parseLines([
      'TÜRKÇE 20 15 3 2',
      'MATEMATİK 20 12 6 2',
      'FEN BİLİMLERİ 13 4 3',
      'T.C. İNKILAP TARİHİ VE ATATÜRKÇÜLÜK 8 1 1',
      'DİN KÜLTÜRÜ 10 9 1 0',
      'İNGİLİZCE 10 7 3 0'
    ]);

    var by = {};
    parsed.rows.forEach(function (r) { by[r.subject_code] = r; });

    var expected = {
      turkce: [15, 3, 2], matematik: [12, 6, 2], fen: [13, 4, 3],
      inkilap: [8, 1, 1], din: [9, 1, 0], ingilizce: [7, 3, 0]
    };

    for (var code in expected) {
      if (!by[code]) return code + ' bulunamadı';
      var got = [by[code].correct, by[code].wrong, by[code].blank].join(',');
      if (got !== expected[code].join(',')) {
        return code + ' hatalı: ' + got + ' (beklenen ' + expected[code].join(',') + ')';
      }
    }

    // "Soru Doğru Yanlış Boş Net" düzeni (örnek PDF'lerde olduğu gibi)
    var withSoru = w.LGSPdf.parseLines(['Türkçe 20 15 3 2 14,00']);
    if (!withSoru.rows.length || withSoru.rows[0].correct !== 15 || withSoru.rows[0].blank !== 2) {
      return 'Soru sütunlu satır hatalı: ' + JSON.stringify(withSoru.rows);
    }

    var withoutSoru = w.LGSPdf.parseLines(['Türkçe 15 3 2']);
    if (!withoutSoru.rows.length || withoutSoru.rows[0].correct !== 15) {
      return 'Soru sütunsuz satır hatalı: ' + JSON.stringify(withoutSoru.rows);
    }

    // OCR sütunları birleştirirse iki ders tek satırda gelebilir
    var merged = w.LGSPdf.parseLines(['TÜRKÇE 15 3 2 MATEMATİK 12 6 2']);
    var codes = merged.rows.map(function (r) { return r.subject_code; }).sort().join(',');
    if (codes !== 'matematik,turkce') return 'birleşik satır ayrıştırılamadı: ' + codes;

    return true;
  });

  ok &= await run('şifre sıfırlama: bağlantı isteği gönderilir', {
    page: 'index.html', url: 'index.html', role: 'parent', dbOpts: { noSession: true }
  }, async (w) => {
    const tick = () => new Promise((r) => setTimeout(r, 40));

    const link = w.document.querySelector('#forgot-link');
    if (!link) return 'Şifremi unuttum bağlantısı yok';
    link.click();
    await tick();

    const modal = w.document.querySelector('.modal');
    if (!modal) return 'sıfırlama penceresi açılmadı';

    modal.querySelector('[name=email]').value = 'veli@ornek.com';
    modal.querySelector('#reset-send').click();
    await tick();

    const calls = (w.supabase.__db.__calls || []).filter((c) => c.name === 'resetPasswordForEmail');
    if (!calls.length) return 'sıfırlama isteği gönderilmedi';
    if (calls[0].args.email !== 'veli@ornek.com') return 'e-posta hatalı: ' + calls[0].args.email;
    if (!/sifre-yenile\.html$/.test(calls[0].args.options.redirectTo)) {
      return 'redirectTo hatalı: ' + calls[0].args.options.redirectTo;
    }
    return true;
  });

  ok &= await run('şifre sıfırlama: yeni şifre formu ve doğrulama', {
    page: 'sifre-yenile.html', url: 'sifre-yenile.html', role: 'parent'
  }, async (w) => {
    const tick = () => new Promise((r) => setTimeout(r, 60));

    await tick();
    const form = w.document.querySelector('#pw-form');
    if (!form || form.hidden) return 'yeni şifre formu görünmedi';

    form.querySelector('#pw1').value = '123';
    form.querySelector('#pw2').value = '123';
    form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await tick();

    const err = w.document.querySelector('#pw-error');
    if (!err || err.hidden) return 'kısa şifre uyarısı yok';

    form.querySelector('#pw1').value = 'yeni123';
    form.querySelector('#pw2').value = 'yeni123';
    form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await tick();

    const calls = (w.supabase.__db.__calls || []).filter((c) => c.name === 'updateUser');
    if (!calls.length) return 'şifre güncelleme çağrılmadı';
    if (calls[0].args.password !== 'yeni123') return 'şifre yanlış gitti';
    return true;
  });

  ok &= await run('şifre sıfırlama: süresi dolmuş bağlantı uyarısı', {
    page: 'sifre-yenile.html', url: 'sifre-yenile.html?error_code=otp_expired', role: 'parent'
  }, (w) => {
    const invalid = w.document.querySelector('#pw-invalid');
    if (!invalid || invalid.hidden) return 'geçersiz bağlantı uyarısı görünmedi';
    const form = w.document.querySelector('#pw-form');
    if (form && !form.hidden) return 'geçersiz bağlantıda form açık kalmış';
    return true;
  });

  ok &= await run('karşılaştırma: sınıf tablosu, sıralama ve arama', {
    page: 'karsilastirma.html', url: 'karsilastirma.html', role: 'coach',
    dbOpts: {
      students: [
        STUDENT,
        Object.assign({}, STUDENT, { id: 's2', full_name: 'Mert Demir', school: 'Cumhuriyet Ortaokulu', parent_profile_id: null })
      ],
      exams: [
        EXAM,
        Object.assign({}, EXAM, {
          id: 'e2', student_id: 's2', total_net: 40.5, estimated_score: 160,
          exam_results: [{ subject_code: 'turkce', correct: 10, wrong: 5, blank: 5, net: 8.33 }]
        })
      ]
    }
  }, (w, body) => {
    if (!body.includes('Elif Yılmaz') || !body.includes('Mert Demir')) return 'öğrenciler tabloda yok';
    if (!body.includes('Sınıf ortalaması')) return 'sınıf ortalaması kartı yok';

    const table = w.document.querySelector('#compare-table');
    if (!table) return 'tablo yok';

    const firstRow = table.querySelector('tbody tr');
    if (!firstRow || firstRow.textContent.indexOf('Elif') < 0) {
      return 'varsayılan sıralama (net azalan) yok: ' + (firstRow && firstRow.textContent.trim().slice(0, 40));
    }

    const search = w.document.querySelector('#compare-search');
    search.value = 'mert';
    search.dispatchEvent(new w.Event('input', { bubbles: true }));

    const rowsAfter = w.document.querySelectorAll('#compare-table tbody tr');
    if (rowsAfter.length !== 1) return 'arama sonucu 1 satır olmalı, gelen: ' + rowsAfter.length;
    if (rowsAfter[0].textContent.indexOf('Mert') < 0) return 'arama yanlış satırı bıraktı';
    return true;
  });

  ok &= await run('günlük soru: koç kayıt ekleyebilir', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1', role: 'coach'
  }, async (w) => {
    const q = w.document.querySelector('#log-q');
    const m = w.document.querySelector('#log-min');
    const save = w.document.querySelector('#log-save');
    if (!q || !m || !save) return 'hızlı kayıt formu yok';

    q.value = '120';
    q.dispatchEvent(new w.Event('input', { bubbles: true }));
    m.value = '90';
    save.click();
    await new Promise((r) => setTimeout(r, 80));

    const rows = (w.supabase.__db.__tables.study_logs || []);
    if (rows.length !== 1) return 'study_logs kaydı oluşmadı (satır: ' + rows.length + ')';
    if (Number(rows[0].question_count) !== 120) return 'soru sayısı hatalı: ' + rows[0].question_count;
    if (Number(rows[0].study_minutes) !== 90) return 'dakika hatalı: ' + rows[0].study_minutes;
    return true;
  });

  ok &= await run('çıkış: yan menü ve alt menü bağlantıları', {
    page: 'panel.html', url: 'panel.html', role: 'parent'
  }, (w) => {
    const links = Array.from(w.document.querySelectorAll('[data-signout]'));
    if (links.length < 2) return 'çıkış bağlantısı sayısı beklenmedik: ' + links.length;

    let called = 0;
    w.LGS.auth.signOut = () => { called += 1; return Promise.resolve(); };

    links[links.length - 1].click(); // alt menü (mobil)
    if (called !== 1) return 'alt menüdeki çıkış işlemedi (çağrı: ' + called + ')';

    links[0].click(); // yan menü (masaüstü)
    if (called !== 2) return 'yan menüdeki çıkış işlemedi (çağrı: ' + called + ')';

    return true;
  });

  ok &= await run('kod ile giriş: anonim oturum + kod doğrulama', {
    page: 'index.html', url: 'index.html', role: 'parent',
    dbOpts: { noSession: true }, ignoreNavigation: true
  }, async (w) => {
    const tick = () => new Promise((r) => setTimeout(r, 60));

    const form = w.document.querySelector('#code-form');
    const input = w.document.querySelector('#code-input');
    if (!form || !input) return 'kod formu yok';

    input.value = 'abcd1234';
    form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await tick();

    const calls = w.supabase.__db.__calls || [];
    if (!calls.some((c) => c.name === 'signInAnonymously')) return 'anonim oturum açılmadı';
    const redeem = calls.filter((c) => c.name === 'redeem_student_code');
    if (!redeem.length) return 'kod doğrulanmadı';
    if (redeem[0].args.p_code !== 'ABCD1234') return 'kod büyük harfe çevrilmedi: ' + redeem[0].args.p_code;
    return true;
  });

  ok &= await run('kod ile giriş: kısa kod reddedilir', {
    page: 'index.html', url: 'index.html', role: 'parent',
    dbOpts: { noSession: true }, ignoreNavigation: true
  }, async (w) => {
    const form = w.document.querySelector('#code-form');
    w.document.querySelector('#code-input').value = 'ABC';
    form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 40));

    const calls = w.supabase.__db.__calls || [];
    if (calls.some((c) => c.name === 'redeem_student_code')) return 'kısa kod yine de gönderildi';
    const err = w.document.querySelector('#auth-error');
    if (!err || err.hidden) return 'hata mesajı gösterilmedi';
    return true;
  });

  ok &= await run('görüntüleme kodu: koç kodu görür ve yenileyebilir', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1', role: 'coach'
  }, async (w, body) => {
    const tick = () => new Promise((r) => setTimeout(r, 60));

    if (!body.includes('Görüntüleme kodu')) return 'kod kartı yok';
    if (!body.includes('TEST1234')) return 'kod gösterilmiyor';

    const rotate = w.document.querySelector('#rotate-viewer-code');
    if (!rotate) return 'kodu yenile butonu yok';

    w.confirm = () => true;
    rotate.click();
    await tick();

    const calls = (w.supabase.__db.__calls || []).filter((c) => c.name === 'rotate_viewer_code');
    if (!calls.length) return 'kodu yenile çağrılmadı';
    if (calls[0].args.p_student !== 's1') return 'yanlış öğrenci: ' + calls[0].args.p_student;
    return true;
  });

  ok &= await run('görüntüleme kodu: veliye kod kartı gösterilmez', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1', role: 'parent'
  }, (w) => (w.document.querySelector('#rotate-viewer-code') === null) || 'veliye kodu yenile butonu görünmüş');

  ok &= await run('öğretmen: yönetim düğmeleri görünmez', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1', role: 'teacher'
  }, (w) => {
    const forbidden = ['#add-exam', '#pdf-btn', '#add-teacher', '#rotate-viewer-code', '#add-note', '#edit-goal'];
    for (const sel of forbidden) {
      if (w.document.querySelector(sel)) return 'öğretmene görünmemesi gereken düğme: ' + sel;
    }
    if (w.document.querySelector('[data-exam-delete]')) return 'öğretmen deneme silebiliyor';
    if (w.document.querySelector('[data-remove-teacher]')) return 'öğretmen ekipten çıkarabiliyor';
    return true;
  });

  ok &= await run('öğretmen: konularda yalnızca kendi branşı', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1#konular', role: 'teacher'
  }, (w, body) => {
    if (!body.includes('Matematik Konu 1')) return 'matematik konuları yok';
    if (body.includes('Türkçe Konu 1')) return 'başka branşın konuları görünüyor';
    const selects = w.document.querySelectorAll('select[data-topic]');
    if (!selects.length) return 'öğretmen kendi branşını düzenleyemiyor';
    return true;
  });

  ok &= await run('öğretmen: ödev ekleyebilir', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1#odev', role: 'teacher'
  }, async (w, body) => {
    const tick = () => new Promise((r) => setTimeout(r, 60));

    if (!body.includes('Ödev ve soru hedefi')) return 'ödev sekmesi yok';
    const add = w.document.querySelector('#add-assignment');
    if (!add) return 'ödev ekle butonu yok';
    add.click();
    await tick();

    const modal = w.document.querySelector('.modal');
    if (!modal) return 'ödev penceresi açılmadı';
    modal.querySelector('[name=title]').value = 'Üslü sayılar testi';
    modal.querySelector('[name=question_target]').value = '40';
    modal.querySelector('#assignment-save').click();
    await tick();

    const rows = w.supabase.__db.__tables.assignments || [];
    if (rows.length !== 1) return 'ödev kaydedilmedi (satır: ' + rows.length + ')';
    if (rows[0].subject_code !== 'matematik') return 'branş yanlış: ' + rows[0].subject_code;
    if (Number(rows[0].question_target) !== 40) return 'soru hedefi hatalı';
    return true;
  });

  ok &= await run('koç: ödev ekleyebilir + branş seçebilir', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1#odev', role: 'coach'
  }, async (w) => {
    const tick = () => new Promise((r) => setTimeout(r, 60));
    w.document.querySelector('#add-assignment').click();
    await tick();
    const modal = w.document.querySelector('.modal');
    if (!modal.querySelector('[name=subject_code]')) return 'koça ders seçimi çıkmadı';
    return true;
  });

  ok &= await run('eğitimci daveti: koç davet oluşturabilir', {
    page: 'panel.html', url: 'panel.html', role: 'coach'
  }, async (w, body) => {
    const tick = () => new Promise((r) => setTimeout(r, 60));

    if (!body.includes('Eğitimciler')) return 'eğitimciler kartı yok';
    if (!body.includes('Davet oluştur')) return 'davet butonu yok';

    const btn = w.document.querySelector('#invite-teacher');
    if (!btn) return 'davet butonu DOM’da yok';
    btn.click();
    await tick();

    const modal = w.document.querySelector('.modal');
    if (!modal) return 'davet penceresi açılmadı';

    modal.querySelector('#invite-create').click();
    await tick();

    const calls = (w.supabase.__db.__calls || []).filter((c) => c.name === 'create_teacher_invite');
    if (!calls.length) return 'davet oluşturma çağrılmadı';
    if (calls[0].args.p_role !== 'teacher') return 'rol hatalı: ' + calls[0].args.p_role;
    if (calls[0].args.p_subject !== 'turkce') return 'branş gönderilmedi: ' + calls[0].args.p_subject;

    const done = w.document.querySelector('.modal');
    const codeInput = done && done.querySelector('input');
    if (!codeInput || codeInput.value !== 'INVITE1234') {
      return 'davet kodu gösterilmedi: ' + (codeInput ? codeInput.value : 'input yok');
    }
    return true;
  });

  ok &= await run('eğitimci daveti: kayıt + rol yükseltme', {
    page: 'index.html', url: 'index.html', role: 'coach',
    dbOpts: { noSession: true }, ignoreNavigation: true
  }, async (w) => {
    const tick = () => new Promise((r) => setTimeout(r, 80));

    const link = w.document.querySelector('#invite-link');
    if (!link) return 'davet bağlantısı yok';
    link.click();
    await tick();

    const modal = w.document.querySelector('.modal');
    if (!modal) return 'kayıt penceresi açılmadı';

    modal.querySelector('[name=code]').value = 'invite1234';
    modal.querySelector('[name=full_name]').value = 'Yeni Eğitimci';
    modal.querySelector('[name=email]').value = 'yeni@ornek.com';
    modal.querySelector('[name=password]').value = 'gizli123';
    modal.querySelector('#invite-register').click();
    await tick();

    const calls = w.supabase.__db.__calls || [];
    const signup = calls.filter((c) => c.name === 'signUp');
    if (!signup.length) return 'kayıt çağrılmadı';
    if (signup[0].args.email !== 'yeni@ornek.com') return 'e-posta hatalı';

    const redeem = calls.filter((c) => c.name === 'redeem_teacher_invite');
    if (!redeem.length) return 'davet kodu uygulanmadı';
    if (redeem[0].args.p_code !== 'INVITE1234') return 'kod büyük harfe çevrilmedi: ' + redeem[0].args.p_code;
    return true;
  });

  ok &= await run('çıkış: yerel oturum silinir ve girişe dönülür', {
    page: 'panel.html', url: 'panel.html', role: 'coach', ignoreNavigation: true
  }, async (w) => {
    const links = w.document.querySelectorAll('[data-signout]');
    if (!links.length) return 'çıkış bağlantısı yok';
    links[0].click();
    await new Promise((r) => setTimeout(r, 80));

    const calls = (w.supabase.__db.__calls || []).filter((c) => c.name === 'signOut');
    if (!calls.length) return 'signOut çağrılmadı';
    if (calls[0].args.scope !== 'local') return 'yerel kapsam kullanılmadı: ' + calls[0].args.scope;
    if (w.sessionStorage.getItem('lgs_just_logged_out') !== '1') return 'çıkış işareti konmadı';
    return true;
  });

  ok &= await run('PDF: kaydırılmış (Unicode eşlemesiz) font çözülür', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1', role: 'coach'
  }, (w) => {
    const enc = (text) => Array.from(text).map((ch) => {
      const c = ch.charCodeAt(0);
      if (c === 0x20) return ' ';
      if (c < 0x80) return String.fromCharCode(c - 0x1d);
      return String.fromCharCode(c - 0x3e);
    }).join('');

    const shifted = enc('TÜRKÇE 20 15 3 2');
    if (!w.LGSPdf.isShiftedText([shifted])) return 'kaydırılmış metin algılanmadı';

    const parsed = w.LGSPdf.parseLines([shifted]);
    if (!parsed.rows.length) return 'çözülen satır ayrıştırılamadı';
    const row = parsed.rows[0];
    if (row.subject_code !== 'turkce' || row.correct !== 15 || row.wrong !== 3) {
      return 'değerler hatalı: ' + JSON.stringify(row);
    }
    return true;
  });

  ok &= await run('detay genel: ödev özeti görünür', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1', role: 'coach',
    dbOpts: {
      assignments: [
        { id: 'a1', student_id: 's1', subject_code: 'matematik', title: 'Üslü sayılar testi',
          question_target: 40, due_date: '2026-12-12', status: 'assigned', created_at: '2026-12-10' }
      ]
    }
  }, (w, body) => {
    if (!body.includes('Ödevler')) return 'genel sekmede ödev kartı yok';
    if (!body.includes('Üslü sayılar testi')) return 'ödev listelenmedi';

    const link = w.document.querySelector('a[href="#odev"]');
    if (!link) return 'ödev sekmesine bağlantı yok';
    return true;
  });

  ok &= await run('panel: açık ödevler listelenir (koç)', {
    page: 'panel.html', url: 'panel.html', role: 'coach',
    dbOpts: {
      assignments: [
        { id: 'a1', student_id: 's1', subject_code: 'matematik', title: 'Üslü sayılar testi',
          question_target: 40, due_date: '2026-12-12', status: 'assigned' },
        { id: 'a2', student_id: 's1', subject_code: 'turkce', title: 'Paragraf denemesi',
          question_target: 20, due_date: '2026-01-01', status: 'assigned' }
      ]
    }
  }, (w, body) => {
    if (!body.includes('Açık ödev')) return 'açık ödev kartı yok';
    if (!body.includes('Üslü sayılar testi')) return 'ödev listelenmedi';
    if (!body.includes('1 geciken')) return 'geciken sayısı gösterilmiyor';
    return true;
  });

  ok &= await run('panel: veli açık ödevleri görür', {
    page: 'panel.html', url: 'panel.html', role: 'parent',
    dbOpts: {
      assignments: [
        { id: 'a1', student_id: 's1', subject_code: 'matematik', title: 'Üslü sayılar testi',
          question_target: 40, due_date: '2026-12-12', status: 'assigned' }
      ]
    }
  }, (w, body) => body.includes('Üslü sayılar testi') || 'veli ödev kartını görmüyor');

  ok &= await run('detay: mobil gezinme sadeleşti', {
    page: 'student-detail.html', url: 'student-detail.html?id=s1', role: 'coach'
  }, (w) => {
    if (w.document.querySelector('.bottomnav')) return 'detay sayfasında hâlâ alt menü var';

    const back = w.document.querySelectorAll('.topbar a[href="panel.html"]');
    if (back.length !== 1) return 'üst çubukta panel bağlantısı ' + back.length + ' adet';

    const logout = w.document.querySelector('.topbar [data-signout]');
    if (!logout) return 'mobil için çıkış düğmesi yok';

    const tabs = w.document.querySelectorAll('#tabs button[data-tab]');
    if (tabs.length !== 6) return 'sekme sayısı beklenmedik: ' + tabs.length;

    if (w.document.querySelectorAll('.sidebar [data-tab-nav]').length) {
      return 'yan menüde sekme bağlantıları hâlâ duruyor';
    }
    return true;
  });

  console.log(ok ? '\nTÜM TESTLER GEÇTİ' : '\nBAZI TESTLER BAŞARISIZ');
  process.exit(ok ? 0 : 1);
})();
