/* ==========================================================================
   LGS Gelişim Takip — deneme PDF'inden veri çıkarma (tarayıcı tarafı)

   1) Metin katmanı olan PDF'ler: pdf.js ile doğrudan okunur (hızlı, kesin).
   2) Taranmış (görüntü) PDF'ler: Tesseract.js ile OCR (yavaş, ~7 MB model).
      OCR sonucu her zaman kullanıcı onayına sunulur.

   Dış servis/secret yok; her şey tarayıcıda çalışır.
   ========================================================================== */
(function () {
  'use strict';

  var PDFJS_VERSION = '4.7.76';
  var PDF_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + PDFJS_VERSION + '/legacy/build/';

  var TESSERACT_SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
  // "fast" modeli ~2 MB; "best" ~13 MB. Mobil için fast seçildi.
  var TESSDATA_FAST = 'https://tessdata.projectnaptha.com/4.0.0_fast';

  // Eşleştirme, Türkçe karakterler ASCII'ye indirgenmiş metin üzerinde yapılır:
  // 'İ' tek başına /i/ bayrağıyla 'i' ile eşleşmez (Unicode basit katlama).
  var SUBJECT_PATTERNS = [
    { code: 'turkce', re: /turkce/ },
    { code: 'matematik', re: /matematik|mat\.?/ },
    { code: 'fen', re: /fen\s*bilimleri|fen\b/ },
    { code: 'inkilap', re: /inkilap|t\.?\s*c\.?\s*ink/ },
    { code: 'din', re: /din\s*kultur/ },
    { code: 'ingilizce', re: /ingilizce|yabanci\s*dil/ }
  ];

  /* Bazı yayınevi PDF'leri, Unicode eşlemesi olmayan alt küme font kullanır:
     harf kodları ASCII'den 0x1D, Türkçe karakterler 0x3E kaydırılmış olur.
     Bu durumda çıkan metin okunamaz; kaydırarak geri çözeriz. */
  function isShiftedText(lines) {
    var text = (lines || []).join(' ');
    if (!text) return false;

    var control = 0;
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code < 0x20 && code !== 0x09 && code !== 0x0A && code !== 0x0D) control++;
    }
    return control > Math.max(5, text.length * 0.005);
  }

  function decodeShiftedLine(line) {
    var out = '';
    for (var i = 0; i < line.length; i++) {
      var code = line.charCodeAt(i);
      if (code === 0x20) out += ' ';
      else if (code < 0x80) out += String.fromCharCode(code + 0x1D);
      else if (code <= 0xFF) out += String.fromCharCode(code + 0x3E);
      else out += line.charAt(i);
    }
    return out;
  }

  /* Türkçe karakterleri 1:1 ASCII'ye indirger; indeksler korunur. */
  function normalizeLine(line) {
    return String(line)
      .replace(/[İIı]/g, 'i')
      .replace(/[Şş]/g, 's')
      .replace(/[Ğğ]/g, 'g')
      .replace(/[Üü]/g, 'u')
      .replace(/[Öö]/g, 'o')
      .replace(/[Çç]/g, 'c')
      .toLowerCase();
  }

  // Ders başına soru sayısı (supabase/schema.sql ile aynı olmalı)
  var QUESTION_COUNT = {
    turkce: 20, matematik: 20, fen: 20,
    inkilap: 10, din: 10, ingilizce: 10
  };

  var cachedPdfJs = null;
  var cachedTesseract = null;

  /* ------------------------------------------------------------ yardımcı */
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[data-lgs-src="' + src + '"]');
      if (existing) { resolve(); return; }

      var script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.setAttribute('data-lgs-src', src);
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error('script-load-failed')); };
      document.head.appendChild(script);
    });
  }

  async function loadPdfJs() {
    if (cachedPdfJs) return cachedPdfJs;
    var lib = await import(PDF_BASE + 'pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = PDF_BASE + 'pdf.worker.min.mjs';
    cachedPdfJs = lib;
    return lib;
  }

  async function loadTesseract() {
    if (cachedTesseract) return cachedTesseract;
    if (!window.Tesseract) await loadScript(TESSERACT_SRC);
    if (!window.Tesseract) throw new Error('ocr-unavailable');
    cachedTesseract = window.Tesseract;
    return cachedTesseract;
  }

  /* --------------------------------------------------------- metin katmanı */
  async function extractLines(file) {
    var pdfjs = await loadPdfJs();
    var buffer = await file.arrayBuffer();
    var doc = await pdfjs.getDocument({ data: buffer, disableFontFace: true }).promise;

    var lines = [];
    for (var p = 1; p <= doc.numPages; p++) {
      var page = await doc.getPage(p);
      var content = await page.getTextContent();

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

  /* --------------------------------------------------------------- OCR */
  async function ocrPdf(file, onProgress) {
    var pdfjs = await loadPdfJs();
    var buffer = await file.arrayBuffer();
    var doc = await pdfjs.getDocument({ data: buffer, disableFontFace: true }).promise;
    var Tesseract = await loadTesseract();

    var pageCount = Math.min(doc.numPages, 2);
    var lines = [];

    for (var p = 1; p <= pageCount; p++) {
      if (onProgress) onProgress({ stage: 'render', page: p, pages: pageCount, progress: (p - 1) / pageCount });

      var page = await doc.getPage(p);
      var viewport = page.getViewport({ scale: 2.2 });
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      var context = canvas.getContext('2d');
      await page.render({ canvasContext: context, viewport: viewport }).promise;

      if (onProgress) onProgress({ stage: 'ocr', page: p, pages: pageCount, progress: (p - 1) / pageCount, detail: 0 });

      var result = await Tesseract.recognize(canvas, 'eng', {
        langPath: TESSDATA_FAST,
        params: { preserve_interword_spaces: '1' },
        logger: function (m) {
          if (onProgress && m && m.status === 'recognizing text') {
            onProgress({
              stage: 'ocr', page: p, pages: pageCount,
              progress: ((p - 1) + (m.progress || 0)) / pageCount,
              detail: Math.round((m.progress || 0) * 100)
            });
          }
        }
      });

      var text = (result && result.data && result.data.text) || '';
      text.split(/\r?\n/).forEach(function (line) {
        if (line && line.trim()) lines.push(line);
      });

      // Belleği serbest bırak
      canvas.width = 0;
      canvas.height = 0;
    }

    doc.destroy();

    var parsed = parseLines(lines);
    return {
      ok: parsed.rows.length > 0,
      reason: parsed.rows.length ? null : 'not-recognized',
      rows: parsed.rows,
      unmatched: parsed.unmatched,
      lines: lines
    };
  }

  /* ------------------------------------------------------------ ayrıştırma */
  function numbersIn(text) {
    var out = [];
    var re = /(\d+(?:[.,]\d+)?)/g;
    var m;
    while ((m = re.exec(text)) !== null) out.push(Number(m[1].replace(',', '.')));
    return out;
  }

  /* Soru sayısı sütununu atlayabilmek için toplamı sığan üçlüyü arar. */
  function pickTriple(nums, maxTotal) {
    // "Soru Doğru Yanlış Boş Net" düzeni: ilk sayı dersin soru sayısıysa atla
    if (nums.length >= 4 && nums[0] === maxTotal) {
      return { correct: nums[1], wrong: nums[2], blank: nums[3] };
    }

    for (var i = 0; i + 2 < nums.length; i++) {
      var c = nums[i], w = nums[i + 1], b = nums[i + 2];
      if (c + w + b <= maxTotal) return { correct: c, wrong: w, blank: b };
    }
    if (nums.length >= 3) {
      return { correct: nums[0], wrong: nums[1], blank: nums[2] };
    }
    return null;
  }

  /* Bir satırda birden fazla ders olabilir (OCR sütunları birleştirebilir). */
  function parseLines(rawLines) {
    var found = {};
    var unmatched = [];

    var lines = (rawLines || []).slice();
    if (isShiftedText(lines)) {
      lines = lines.map(decodeShiftedLine);
    }

    lines.forEach(function (line) {
      var norm = normalizeLine(line);
      var hits = [];

      SUBJECT_PATTERNS.forEach(function (subject) {
        var re = new RegExp(subject.re.source, 'g');
        var match = re.exec(norm);
        if (match) hits.push({ code: subject.code, index: match.index });
      });

      if (!hits.length) return;

      hits.sort(function (a, b) { return a.index - b.index; });

      // Aynı ders için birden fazla eşleşme varsa ilkini tut
      var seen = {};
      hits = hits.filter(function (hit) {
        if (seen[hit.code]) return false;
        seen[hit.code] = true;
        return true;
      });

      var parsedAny = false;

      hits.forEach(function (hit, i) {
        var end = i + 1 < hits.length ? hits[i + 1].index : line.length;
        var segment = line.slice(hit.index, end);
        var nums = numbersIn(segment);
        if (nums.length < 3) return;

        var triple = pickTriple(nums, QUESTION_COUNT[hit.code] || 20);
        if (!triple) return;

        found[hit.code] = {
          subject_code: hit.code,
          correct: Math.round(triple.correct),
          wrong: Math.round(triple.wrong),
          blank: Math.round(triple.blank)
        };
        parsedAny = true;
      });

      if (!parsedAny) unmatched.push(line);
    });

    return {
      rows: Object.keys(found).map(function (k) { return found[k]; }),
      unmatched: unmatched
    };
  }

  /* --------------------------------------------------------------- akış */
  async function readFile(file) {
    var lines = await extractLines(file);
    var textLength = lines.join(' ').length;

    if (textLength < 40) {
      return { ok: false, reason: 'no-text-layer', lines: lines };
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

  window.LGSPdf = {
    readFile: readFile,
    extractLines: extractLines,
    ocr: ocrPdf,
    parseLines: parseLines,
    isShiftedText: isShiftedText,
    decodeShiftedLine: decodeShiftedLine
  };
})();
