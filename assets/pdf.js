/* ==========================================================================
   LGS Gelişim Takip — deneme PDF'inden veri çıkarma (tarayıcı tarafı)
   pdf.js CDN'den dinamik yüklenir; sunucu/secret gerekmez.
   Not: Yalnızca METİN KATMANI olan PDF'lerde çalışır. Taranmış (görüntü)
   PDF'ler için OCR gerekir — bu sürümde yok, kullanıcıya bilgi verilir.
   ========================================================================== */
(function () {
  'use strict';

  var PDFJS_VERSION = '4.7.76';
  var BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + PDFJS_VERSION + '/legacy/build/';

  var SUBJECT_PATTERNS = [
    { code: 'turkce', re: /t[üu]rk[çc]e/i },
    { code: 'matematik', re: /matematik|mat\.?/i },
    { code: 'fen', re: /fen\s*bilimleri|fen\b/i },
    { code: 'inkilap', re: /[iıİ]nk[iı]lap|t\.?\s*c\.?\s*[iıİ]nk/i },
    { code: 'din', re: /din\s*k[üu]lt[üu]r[üu]/i },
    { code: 'ingilizce', re: /[iİ]ngilizce|yabanc[ıi]\s*dil/i }
  ];

  var cachedLib = null;

  async function loadPdfJs() {
    if (cachedLib) return cachedLib;
    var lib = await import(BASE + 'pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs';
    cachedLib = lib;
    return lib;
  }

  /* PDF sayfalarını satır satır metne çevirir. */
  async function extractLines(file) {
    var pdfjs = await loadPdfJs();
    var buffer = await file.arrayBuffer();
    var doc = await pdfjs.getDocument({ data: buffer, disableFontFace: true }).promise;

    var lines = [];
    for (var p = 1; p <= doc.numPages; p++) {
      var page = await doc.getPage(p);
      var content = await page.getTextContent();

      // Aynı yükseklikteki parçaları birleştir
      var byY = {};
      content.items.forEach(function (item) {
        if (!item.str || !item.str.trim()) return;
        var y = Math.round(item.transform[5]);
        var bucket = byY[y] || (byY[y] = { y: y, parts: [] });
        bucket.parts.push({ x: item.transform[4], str: item.str });
      });

      Object.keys(byY)
        .map(function (k) { return byY[k]; })
        .sort(function (a, b) { return b.y - a.y; })
        .forEach(function (row) {
          var text = row.parts
            .sort(function (a, b) { return a.x - b.x; })
            .map(function (part) { return part.str; })
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (text) lines.push(text);
        });
    }

    doc.destroy();
    return lines;
  }

  function numbersIn(text) {
    var out = [];
    var re = /(\d+(?:[.,]\d+)?)/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      out.push(Number(m[1].replace(',', '.')));
    }
    return out;
  }

  /* Satırlardan ders sonuçlarını çıkarır. Kullanıcı önizlemede düzeltir. */
  function parseLines(lines) {
    var found = {};
    var unmatched = [];

    lines.forEach(function (line) {
      var hit = null;
      for (var i = 0; i < SUBJECT_PATTERNS.length; i++) {
        if (SUBJECT_PATTERNS[i].re.test(line)) { hit = SUBJECT_PATTERNS[i]; break; }
      }
      if (!hit) return;

      var nums = numbersIn(line);
      // Soru sayısı sütunu da yakalanabilir; en az 3 sayı aranır.
      if (nums.length < 3) { unmatched.push(line); return; }

      var correct = nums[0];
      var wrong = nums[1];
      var blank = nums[2];

      if (!isFinite(correct) || !isFinite(wrong) || !isFinite(blank)) {
        unmatched.push(line);
        return;
      }

      found[hit.code] = {
        subject_code: hit.code,
        correct: Math.round(correct),
        wrong: Math.round(wrong),
        blank: Math.round(blank)
      };
    });

    return {
      rows: Object.keys(found).map(function (k) { return found[k]; }),
      unmatched: unmatched
    };
  }

  async function readFile(file) {
    var lines = await extractLines(file);
    var textLength = lines.join(' ').length;

    if (textLength < 40) {
      return {
        ok: false,
        reason: 'no-text-layer',
        lines: lines
      };
    }

    var parsed = parseLines(lines);
    return {
      ok: parsed.rows.length > 0,
      reason: parsed.rows.length ? null : 'not-recognized',
      rows: parsed.rows,
      unmatched: parsed.unmatched,
      lines: lines
    };
  }

  window.LGSPdf = { readFile: readFile, extractLines: extractLines, parseLines: parseLines };
})();
