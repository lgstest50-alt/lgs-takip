/* ==========================================================================
   LGS Gelişim Takip — çekirdek: Supabase istemcisi, kimlik, veri erişimi, UI
   Bağımlılık: config.js, Supabase JS (UMD, CDN)
   ========================================================================== */
(function () {
  'use strict';

  var cfg = window.LGS_CONFIG || {};

  function isPlaceholder(value) {
    return !value || /YOUR[-_]/i.test(value) || /buraya/i.test(value) || /xxx/i.test(value);
  }

  var configured = !isPlaceholder(cfg.SUPABASE_URL) &&
                   !isPlaceholder(cfg.SUPABASE_ANON_KEY) &&
                   typeof window.supabase !== 'undefined' &&
                   typeof window.supabase.createClient === 'function';

  var db = null;
  if (configured) {
    db = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }

  /* ---------------------------------------------------------------- DOM */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function el(html) {
    var t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  /* ------------------------------------------------------------- biçim */
  var dateFmt = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });

  function fmtDate(value) {
    if (!value) return '—';
    var d = new Date(value + (String(value).length === 10 ? 'T00:00:00' : ''));
    return isNaN(d) ? '—' : dateFmt.format(d);
  }

  function fmtNet(value) {
    var n = Number(value);
    if (!isFinite(n)) return '—';
    return n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtInt(value) {
    var n = Number(value);
    return isFinite(n) ? n.toLocaleString('tr-TR') : '—';
  }

  var ROLE_LABEL = {
    student: 'Öğrenci',
    parent: 'Veli',
    teacher: 'Öğretmen',
    coach: 'Rehber / Koç',
    admin: 'Yönetici'
  };

  var SUBJECT_SHORT = {
    turkce: 'Türkçe',
    matematik: 'Matematik',
    fen: 'Fen',
    inkilap: 'İnkılap',
    din: 'Din',
    ingilizce: 'İngilizce'
  };

  function roleLabel(role) { return ROLE_LABEL[role] || role || '—'; }

  function isStaff(role) { return role === 'teacher' || role === 'coach' || role === 'admin'; }

  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  /* ------------------------------------------------------------ bildirim */
  function toastHost() {
    var host = $('.toast-host');
    if (!host) {
      host = el('<div class="toast-host" aria-live="polite"></div>');
      document.body.appendChild(host);
    }
    return host;
  }

  function toast(message, kind) {
    var node = el('<div class="toast ' + (kind || '') + '"></div>');
    node.textContent = message;
    toastHost().appendChild(node);
    setTimeout(function () {
      node.style.opacity = '0';
      node.style.transition = 'opacity .2s';
      setTimeout(function () { node.remove(); }, 220);
    }, 3600);
  }

  /* --------------------------------------------------------------- modal */
  var openModal = null;

  function modal(html) {
    closeModal();
    var backdrop = el('<div class="modal-backdrop" role="dialog" aria-modal="true"></div>');
    var box = el('<div class="modal"></div>');
    box.innerHTML = html;
    backdrop.appendChild(box);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) closeModal();
    });
    document.body.appendChild(backdrop);
    document.body.style.overflow = 'hidden';
    openModal = backdrop;
    var focusable = box.querySelector('input, select, textarea, button');
    if (focusable) focusable.focus();
    return box;
  }

  function closeModal() {
    if (!openModal) return;
    openModal.remove();
    openModal = null;
    document.body.style.overflow = '';
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeModal();
  });

  /* ---------------------------------------------------------------- hata */
  function humanError(err) {
    var msg = (err && (err.message || err.error_description || err.msg)) || String(err || '');
    if (/Invalid login credentials/i.test(msg)) return 'E-posta veya şifre hatalı.';
    if (/Email not confirmed/i.test(msg)) return 'E-posta adresi doğrulanmamış. Gelen kutunuzu kontrol edin.';
    if (/User already registered/i.test(msg)) return 'Bu e-posta adresi zaten kayıtlı.';
    if (/Password should be at least/i.test(msg)) return 'Şifre en az 6 karakter olmalı.';
    if (/invalid_code/i.test(msg)) return 'Kod geçersiz. Kontrol edip yeniden deneyin.';
    if (/invalid_invite/i.test(msg)) return 'Davet kodu geçersiz, kullanılmış veya süresi dolmuş.';
    if (/subject_required/i.test(msg)) return 'Öğretmen daveti için branş seçmelisiniz.';
    if (/forbidden_owner_change/i.test(msg)) return 'Öğrencinin sorumlu koçu yalnızca yönetici tarafından değiştirilebilir.';
    if (/too_many_attempts/i.test(msg)) return 'Çok fazla yanlış deneme. 15 dakika sonra tekrar deneyin.';
    if (/not_authenticated/i.test(msg)) return 'Oturum bulunamadı, sayfayı yenileyip tekrar deneyin.';
    if (/anonymous/i.test(msg)) return 'Kod ile giriş şu an kapalı: yöneticinin Supabase\'de "Anonymous sign-ins" ayarını açması gerekiyor.';
    if (/PGRST202|Could not find the function/i.test(msg)) return 'Sunucu güncellemesi eksik: SQL Editor\'de son migration çalıştırılmalı.';
    if (/forbidden/i.test(msg)) return 'Bu işlem için yetkiniz yok.';
    if (/too_many_questions/i.test(msg)) return 'Doğru + yanlış + boş toplamı, dersin soru sayısını aşıyor.';
    if (/invalid_exam_type/i.test(msg)) return 'Geçersiz sınav türü.';
    if (/row-level security/i.test(msg)) return 'Bu kayda erişim yetkiniz yok.';
    if (/JWT expired|invalid JWT/i.test(msg)) return 'Oturumunuz sona erdi, yeniden giriş yapın.';
    if (/Failed to fetch|NetworkError/i.test(msg)) return 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.';
    return msg || 'Beklenmeyen bir hata oluştu.';
  }

  /* --------------------------------------------------------------- kimlik */
  var cache = { me: undefined };

  var auth = {
    session: async function () {
      if (!db) return null;
      var res = await db.auth.getSession();
      if (res.error) throw res.error;
      return res.data.session;
    },

    me: async function (force) {
      if (!db) return null;
      if (!force && cache.me !== undefined) return cache.me;
      var session = await auth.session();
      if (!session) { cache.me = null; return null; }

      var prof = await db.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
      if (prof.error) throw prof.error;

      var row = prof.data;
      if (!row) {
        // handle_new_user trigger'ı çalışmamışsa profili istemci oluşturur.
        var created = await db.from('profiles')
          .insert({ id: session.user.id, full_name: (session.user.email || '').split('@')[0] })
          .select('*').single();
        if (created.error) throw created.error;
        row = created.data;
      }

      row.email = session.user.email;
      cache.me = row;
      return row;
    },

    signIn: async function (email, password) {
      var res = await db.auth.signInWithPassword({ email: email.trim(), password: password });
      if (res.error) throw res.error;
      cache.me = undefined;
      return res.data;
    },

    signInAnonymously: async function () {
      if (!db) throw new Error('setup-required');
      var res = await db.auth.signInAnonymously();
      if (res.error) throw res.error;
      cache.me = undefined;
      return res.data;
    },

    signUp: async function (opts) {
      var res = await db.auth.signUp({
        email: opts.email.trim(),
        password: opts.password,
        options: { data: { full_name: opts.fullName.trim(), role: opts.role } }
      });
      if (res.error) throw res.error;
      cache.me = undefined;
      return res.data;
    },

    resetPassword: async function (email) {
      if (!db) throw new Error('setup-required');
      var res = await db.auth.resetPasswordForEmail(String(email).trim(), {
        redirectTo: new URL('sifre-yenile.html', location.href).href
      });
      if (res.error) throw res.error;
    },

    updatePassword: async function (password) {
      if (!db) throw new Error('setup-required');
      var res = await db.auth.updateUser({ password: password });
      if (res.error) throw res.error;
      cache.me = undefined;
      return res.data;
    },

    signOut: async function () {
      cache.me = undefined;

      // Önce YEREL oturumu sil: ağ isteğine bağlı değil, anında etkili.
      // (Varsayılan 'global' çıkış, sunucu yanıt vermezse oturumu silmez ve
      //  giriş ekranı hemen ardından otomatik geri yönlendirme yapıyordu.)
      try {
        if (db) await db.auth.signOut({ scope: 'local' });
      } catch (err) {
        console.warn('[lgs] signOut:', err && err.message);
      }

      // Emniyet: kalan oturum anahtarlarını temizle
      try {
        Object.keys(window.localStorage || {}).forEach(function (key) {
          if (key.indexOf('sb-') === 0 && key.indexOf('-auth-token') >= 0) {
            window.localStorage.removeItem(key);
          }
        });
      } catch (err) { /* özel mod */ }

      // Giriş ekranı bir kez otomatik yönlendirme yapmasın
      try { window.sessionStorage.setItem('lgs_just_logged_out', '1'); } catch (err) {}

      location.replace('index.html');
    },

    /* Giriş yoksa index.html'e gönderir; varsa profili döndürür. */
    require: async function (redirectTo) {
      if (!configured) {
        throw new Error('setup-required');
      }
      var session = await auth.session();
      if (!session) {
        location.replace(redirectTo || 'index.html');
        return null;
      }
      return auth.me();
    }
  };

  /* ----------------------------------------------------------------- veri */
  var refCache = null;

  var data = {
    reference: async function () {
      if (refCache) return refCache;
      var results = await Promise.all([
        db.from('subjects').select('*').order('sort_order'),
        db.from('topics').select('*').order('subject_code').order('sort_order')
      ]);
      if (results[0].error) throw results[0].error;
      if (results[1].error) throw results[1].error;
      refCache = {
        subjects: results[0].data || [],
        topics: results[1].data || [],
        subjectByCode: {},
        topicsBySubject: {}
      };
      refCache.subjects.forEach(function (s) { refCache.subjectByCode[s.code] = s; });
      refCache.topics.forEach(function (t) {
        (refCache.topicsBySubject[t.subject_code] = refCache.topicsBySubject[t.subject_code] || []).push(t);
      });
      return refCache;
    },

    students: async function () {
      var res = await db.from('students').select('*').eq('is_active', true).order('full_name');
      if (res.error) throw res.error;
      return res.data || [];
    },

    teachers: async function () {
      var res = await db.from('profiles')
        .select('id, full_name, role')
        .in('role', ['teacher', 'coach', 'admin'])
        .order('full_name');
      if (res.error) throw res.error;
      return res.data || [];
    },

    studentTeachers: async function (studentId) {
      var res = await db.from('student_teachers')
        .select('*, teacher:profiles(full_name, role)')
        .eq('student_id', studentId);

      // Şema güncellemesi (student_teachers) henüz çalıştırılmadıysa
      // sayfayı bozmamak için boş liste dön.
      if (res.error) {
        console.warn('[lgs] ekip listesi okunamadı:', res.error.message);
        return [];
      }
      return res.data || [];
    },

    addTeacher: async function (studentId, teacherId) {
      var res = await db.from('student_teachers')
        .insert({ student_id: studentId, teacher_id: teacherId })
        .select('*').single();
      if (res.error) throw res.error;
      return res.data;
    },

    removeTeacher: async function (studentId, teacherId) {
      var res = await db.from('student_teachers')
        .delete()
        .eq('student_id', studentId)
        .eq('teacher_id', teacherId);
      if (res.error) throw res.error;
    },

    student: async function (id) {
      var res = await db.from('students').select('*').eq('id', id).maybeSingle();
      if (res.error) throw res.error;
      return res.data;
    },

    exams: async function (studentId) {
      var res = await db.from('exams')
        .select('*, exam_results(subject_code, correct, wrong, blank, net)')
        .eq('student_id', studentId)
        .order('exam_date', { ascending: false })
        .order('created_at', { ascending: false });
      if (res.error) throw res.error;
      return res.data || [];
    },

    topicState: async function (studentId) {
      var res = await db.from('student_topics').select('*').eq('student_id', studentId);
      if (res.error) throw res.error;
      var map = {};
      (res.data || []).forEach(function (row) { map[row.topic_id] = row.status; });
      return map;
    },

    notes: async function (studentId) {
      var res = await db.from('notes')
        .select('*, author:profiles(full_name, role)')
        .eq('student_id', studentId)
        .order('created_at', { ascending: false });
      if (res.error) throw res.error;
      return res.data || [];
    },

    goal: async function (studentId) {
      var res = await db.from('goals').select('*').eq('student_id', studentId).eq('is_active', true).maybeSingle();
      if (res.error) throw res.error;
      return res.data;
    },

    studyLogs: async function (studentId, days) {
      var since = new Date();
      since.setDate(since.getDate() - (days || 30));
      var res = await db.from('study_logs')
        .select('*')
        .eq('student_id', studentId)
        .gte('log_date', since.toISOString().slice(0, 10))
        .order('log_date', { ascending: true });
      if (res.error) throw res.error;
      return res.data || [];
    },

    createStudent: async function (payload, coachId) {
      var res = await db.from('students').insert({
        full_name: payload.full_name,
        school: payload.school || null,
        grade: payload.grade || 8,
        target_school: payload.target_school || null,
        exam_year: payload.exam_year || null,
        coach_profile_id: coachId
      }).select('*').single();
      if (res.error) throw res.error;
      return res.data;
    },

    updateStudent: async function (id, patch) {
      var res = await db.from('students').update(patch).eq('id', id).select('*').single();
      if (res.error) throw res.error;
      return res.data;
    },

    saveExam: async function (exam) {
      var res = await db.rpc('save_exam', {
        p_student: exam.studentId,
        p_exam_date: exam.examDate,
        p_publisher: exam.publisher || null,
        p_exam_type: exam.examType || 'deneme',
        p_name: exam.name || null,
        p_notes: exam.notes || null,
        p_results: exam.results,
        p_exam_id: exam.examId || null
      });
      if (res.error) throw res.error;
      return res.data;
    },

    deleteExam: async function (id) {
      var res = await db.from('exams').delete().eq('id', id);
      if (res.error) throw res.error;
    },

    setTopicStatus: async function (studentId, topicId, status) {
      var res = await db.from('student_topics')
        .upsert({ student_id: studentId, topic_id: topicId, status: status, updated_at: new Date().toISOString() },
                { onConflict: 'student_id,topic_id' });
      if (res.error) throw res.error;
    },

    addNote: async function (studentId, content, audience) {
      var res = await db.from('notes')
        .insert({ student_id: studentId, content: content, audience: audience || 'staff' })
        .select('*').single();
      if (res.error) throw res.error;
      return res.data;
    },

    saveGoal: async function (studentId, goal) {
      var current = await data.goal(studentId);
      if (current) {
        var upd = await db.from('goals').update({
          target_net: goal.target_net || null,
          target_score: goal.target_score || null,
          target_school: goal.target_school || null,
          deadline: goal.deadline || null
        }).eq('id', current.id).select('*').single();
        if (upd.error) throw upd.error;
        return upd.data;
      }
      var ins = await db.from('goals').insert({
        student_id: studentId,
        target_net: goal.target_net || null,
        target_score: goal.target_score || null,
        target_school: goal.target_school || null,
        deadline: goal.deadline || null
      }).select('*').single();
      if (ins.error) throw ins.error;
      return ins.data;
    },

    addStudyLog: async function (studentId, payload) {
      var res = await db.from('study_logs').upsert({
        student_id: studentId,
        log_date: payload.log_date,
        question_count: payload.question_count || 0,
        study_minutes: payload.study_minutes || 0,
        note: payload.note || null
      }, { onConflict: 'student_id,log_date' }).select('*').single();
      if (res.error) throw res.error;
      return res.data;
    },

    redeemCode: async function (code) {
      var res = await db.rpc('redeem_student_code', { p_code: code });
      if (res.error) throw res.error;
      return res.data;
    },

    assignments: async function (studentId) {
      var res = await db.from('assignments')
        .select('*, creator:profiles(full_name)')
        .eq('student_id', studentId)
        .order('created_at', { ascending: false });

      if (res.error) {
        console.warn('[lgs] ödevler okunamadı:', res.error.message);
        return [];
      }
      return res.data || [];
    },

    openAssignments: async function () {
      var res = await db.from('assignments')
        .select('id, student_id, subject_code, title, question_target, due_date, status')
        .eq('status', 'assigned')
        .order('due_date', { ascending: true });
      if (res.error) {
        console.warn('[lgs] açık ödevler okunamadı:', res.error.message);
        return [];
      }
      return res.data || [];
    },

    addAssignment: async function (studentId, payload) {
      var res = await db.from('assignments').insert({
        student_id: studentId,
        subject_code: payload.subject_code,
        title: payload.title,
        description: payload.description || null,
        question_target: payload.question_target || 0,
        due_date: payload.due_date || null
      }).select('*').single();
      if (res.error) throw res.error;
      return res.data;
    },

    setAssignmentStatus: async function (id, status) {
      var res = await db.from('assignments').update({ status: status }).eq('id', id);
      if (res.error) throw res.error;
    },

    deleteAssignment: async function (id) {
      var res = await db.from('assignments').delete().eq('id', id);
      if (res.error) throw res.error;
    },

    createTeacherInvite: async function (role, subject) {
      var res = await db.rpc('create_teacher_invite', {
        p_role: role || 'teacher',
        p_subject: subject || null
      });
      if (res.error) throw res.error;
      return res.data;
    },

    redeemTeacherInvite: async function (code) {
      var res = await db.rpc('redeem_teacher_invite', { p_code: code });
      if (res.error) throw res.error;
      return res.data;
    },

    rotateViewerCode: async function (studentId) {
      var res = await db.rpc('rotate_viewer_code', { p_student: studentId });
      if (res.error) throw res.error;
      return res.data;
    },

    linkParent: async function (code) {
      var res = await db.rpc('link_parent_by_code', { p_code: code });
      if (res.error) throw res.error;
      return res.data;
    },

    linkStudent: async function (code) {
      var res = await db.rpc('link_student_by_code', { p_code: code });
      if (res.error) throw res.error;
      return res.data;
    }
  };

  /* ------------------------------------------------------------- kurulum */
  function setupBanner(message) {
    var target = $('[data-setup-banner]');
    if (!target) return;
    target.innerHTML =
      '<div class="setup-banner"><strong>Kurulum tamamlanmadı.</strong> ' +
      esc(message || 'assets/config.js içindeki SUPABASE_URL ve SUPABASE_ANON_KEY alanlarını doldurun.') +
      ' Ayrıntılar için <code>KURULUM.md</code>.</div>';
  }

  function applyBrand() {
    if (cfg.BRAND_COLOR) {
      document.documentElement.style.setProperty('--brand', cfg.BRAND_COLOR);
    }
    var name = cfg.SITE_NAME || 'LGS Takip';
    $$('[data-site-name]').forEach(function (n) { n.textContent = name; });
    if (name !== 'LGS Takip') document.title = document.title.replace(/LGS Takip/g, name);

    // Sürüm etiketi: bayat önbellek sorunlarını ayırt etmeyi kolaylaştırır
    if (cfg.APP_VERSION) {
      var text = 'Sürüm ' + cfg.APP_VERSION;
      var slots = document.querySelectorAll('[data-app-version]');
      if (slots.length) {
        Array.prototype.forEach.call(slots, function (n) { n.textContent = text; });
      } else {
        var nav = document.querySelector('.sidebar .nav');
        if (nav) {
          var label = document.createElement('div');
          label.className = 'nav-label';
          label.setAttribute('data-app-version', '');
          label.textContent = text;
          nav.appendChild(label);
        }
      }
    }
    if (window.console && cfg.APP_VERSION) console.info('[lgs] sürüm', cfg.APP_VERSION);
  }

  applyBrand();

  // Tüm çıkış bağlantıları (yan menü + alt menü) tek yerden bağlanır.
  document.addEventListener('click', function (event) {
    var el = event.target.closest ? event.target.closest('[data-signout]') : null;
    if (!el) return;
    event.preventDefault();
    auth.signOut();
  });

  window.LGS = {
    cfg: cfg,
    configured: configured,
    db: db,
    h: {
      $: $, $$: $$, esc: esc, el: el,
      fmtDate: fmtDate, fmtNet: fmtNet, fmtInt: fmtInt,
      roleLabel: roleLabel, isStaff: isStaff, initials: initials,
      SUBJECT_SHORT: SUBJECT_SHORT
    },
    toast: toast,
    modal: modal,
    closeModal: closeModal,
    humanError: humanError,
    auth: auth,
    data: data,
    setupBanner: setupBanner
  };
})();
