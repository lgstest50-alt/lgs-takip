# LGS Gelişim Takip Sistemi — Geçmiş Konuşma Kaydı

> Telefondaki oturumdan aktarılmıştır. **Not:** Bu kayıttaki uzun SQL/HTML kodları
> özetlenmişti; gerçek kodlar bu depoda `supabase/schema.sql` ve `assets/` altında
> yeniden üretildi. Bu dosya yalnızca kararların ve gerekçelerin kaydıdır.

---

## 👤 KULLANICI — Mesaj 1

Bir ortaokulda 8.sınıf LGS sınavına hazırlanan öğrencilerin gelişim takibi için gerekebilecek tüm verileri, analiz yöntemlerini, grafik gibi görselleri, deneme sonuçlarını PDF üzerinden okuyabilen ve öğrenci için kullanışlı bir veriye dönüştüren modern görünümü olan bir web sitesi ya da uygulama tasarlayabilir misin

---

## 🤖 ASİSTAN — Mesaj 1

# LGS Gelişim Takip Sistemi - Tasarım Önerisi

Modern, kullanışlı bir LGS takip sistemi tasarımı: kavramsal tasarım + çalışan HTML/CSS/JS prototipi.

### 🎯 1. Sistem Mimarisi ve Veri Modeli

**Toplanması Gereken Veriler:**

| Kategori | Veriler |
|----------|---------|
| Öğrenci Profili | Ad, soyad, sınıf, okul, hedef lise, veli iletişim |
| Deneme Sınavları | Tarih, yayın adı, sınav türü, puan, sıralama |
| Ders Bazlı | Türkçe, Matematik, Fen, İnkılap, Din, İngilizce (doğru/yanlış/boş) |
| Konu Takibi | İşlenen konular, eksik konular, tekrar durumu |
| Soru Çözümü | Günlük soru sayısı, ders dağılımı, süre |
| Motivasyon | Hedef puan, günlük hedefler, streak |
| Davranışsal | Çalışma süresi, mola düzeni, uyku |

**Analiz Yöntemleri:**
- Net hesaplama (Doğru - Yanlış/4)  ← *sonradan düzeltildi: LGS'de 3 yanlış 1 doğruyu götürür, bkz. schema.sql*
- Puan tahmini (LGS katsayılarına göre)
- Trend analizi (lineer regresyon)
- Ders bazlı radar grafiği
- Konu bazlı ısı haritası
- Sıralama projeksiyonu (percentile)
- PDF'ten veri çıkarma (OCR + tablo parse)

### 🎨 2. Ekran Yapısı (Wireframe)

```
┌─────────────────────────────────────────────────┐
│  🎓 LGS Takip    [Öğrenci ▾]  [Bildirim] [⚙️]   │
├──────────┬──────────────────────────────────────┤
│ 📊 Panel │  ┌─────────┐ ┌─────────┐ ┌─────────┐ │
│ 📝 Deneme│  │ Son Net │ │ Trend   │ │ Hedef   │ │
│ 📚 Konu  │  │  78.5   │ │  ↗ +6   │ │ %72     │ │
│ 📈 Analiz│  └─────────┘ └─────────┘ └─────────┘ │
│ 📄 PDF   │  ┌─────────────────────────────────┐ │
│ 🎯 Hedef │  │   Net Gelişim Grafiği (Line)    │ │
│          │  └─────────────────────────────────┘ │
│          │  ┌────────────┐ ┌────────────────┐  │
│          │  │Ders Radar  │ │Zayıf Konular   │  │
│          │  └────────────┘ └────────────────┘  │
└──────────┴──────────────────────────────────────┘
```

### 🚀 4. PDF'ten Veri Okuma

- **Yaklaşım A — Tarayıcı Tarafı:** pdfjs-dist + Tesseract.js
- **Yaklaşım B — Backend:** Python + FastAPI + pdfplumber + Tesseract
- Kütüphaneler: pdfplumber, pytesseract, camelot-py, Tabula

### 🛠️ 6. Teknoloji Yığını

- Frontend: React/Next.js + TailwindCSS + Chart.js
- Backend: Node.js veya Python (FastAPI)
- Veritabanı: PostgreSQL + Supabase
- PDF: pdfplumber + Tesseract
- Deploy: Vercel + Railway

---

## 👤 KULLANICI — Mesaj 2

Bu sistemde öğrenci veya veli tarafı sadece izleme görüntüleme yapsın, öğretmen ve rehber öğretmen ya da eğitim koçu öğrenci profili oluşturarak takip bilgilerini girebilsin, bunu web sitesi üzerinden kontrol edilecek şekilde tasarla, aynı zamanda mobil cihazlardan girişte de uygulama gibi çalışsın

---

## 🤖 ASİSTAN — Mesaj 2

### 🎭 1. Rol ve Yetki Matrisi

| Yetki | Öğrenci | Veli | Öğretmen | Rehber/Koç | Yönetici |
|-------|:-------:|:----:|:--------:|:----------:|:--------:|
| Kendi verisini görüntüle | ✅ | ✅ (çocuğu) | — | — | ✅ |
| Öğrenci profili oluştur | ❌ | ❌ | ✅ | ✅ | ✅ |
| Deneme sonucu gir | ❌ | ❌ | ✅ | ✅ | ✅ |
| Konu takibi işaretle | ❌ | ❌ | ✅ | ✅ | ✅ |
| PDF yükle | ❌ | ❌ | ✅ | ✅ | ✅ |
| Not / yorum ekle | ❌ | ❌ | ✅ | ✅ | ✅ |
| Hedef belirle | ❌ | ❌ | ✅ | ✅ | ✅ |
| Veli raporu oluştur | ❌ | ❌ | ✅ | ✅ | ✅ |
| Kullanıcı yönetimi | ❌ | ❌ | ❌ | ❌ | ✅ |
| **Salt okunur** | ✅ | ✅ | — | — | — |

🔑 Kural: Öğrenci/Veli = read-only viewer. Tüm veri girişi öğretmen/koç tarafından.

### 📱 3. Mobil "Uygulama Gibi" Çalışma

PWA + manifest + service worker + bottom navigation + responsive + push + 44px dokunma hedefi.

### 🔐 5. Güvenlik Katmanı

- Kimlik: Supabase Auth
- Yetkilendirme: JWT + rol claim + **RLS**
- Veri sahipliği: parent_id eşleşmesi
- Audit log
- PDF güvenliği

### 🗄️ 7. Veritabanı Şeması

Tablolar: profiles, students, exams, exam_details, topics, notes
RLS örnekleri: student_read_own, parent_read_child, teacher_edit

---

## 👤 KULLANICI — Mesaj 3

Supabase ve vercel hesabım var gerekli veritabanını ve html dosyalarını oluşturup bana sistemi kurabilir misin bunun için hangi bilgileri istersin

---

## 🤖 ASİSTAN — Mesaj 3

### 📋 1. İhtiyacım Olan Bilgiler

Zorunlu (Supabase): Project URL, anon/public key, proje bölgesi.
Tercihe bağlı: site adı/marka, renk teması (mor #4f46e5), kullanıcı sayısı, veli-öğrenci eşleştirme (öneri: davet kodu), PDF MVP'de olsun mu?
Vercel: proje adı, GitHub repo var mı?

### 📁 4. Dosya Yapısı

```
lgs-takip/
├── index.html              → Giriş
├── panel.html              → Dashboard
├── student-detail.html     → Detay
├── assets/
│   ├── app.js
│   ├── auth.js
│   ├── charts.js
│   └── style.css
├── api/
│   └── parse-pdf.js
├── vercel.json
└── package.json
```

### 🎯 5. İki Seçenek

A) Bilgileri verin → Ben hazırlayayım
B) Birlikte adım adım ilerleyelim

Not: service_role key'i bana yazmayın — Vercel paneline gireceğiz.

---

## 👤 KULLANICI — Mesaj 4

Bilgisayarıma uygulamanı kurdum ama bu sohbeti oradan göremiyorum bilgisayardan devam edebilir miyiz

---

## 🤖 ASİSTAN — Mesaj 4

Sohbetin bilgisayardaki uygulamada görünmeyeceği, aynı hesapla giriş yapıp geçmişten aramanın denendiği, bulunamazsa yeni sohbet + özet önerildiği mesaj.

---

## 👤 KULLANICI — Mesaj 5

Bu konuşmayı Md dosyası olarak ver bu şekilde ilerleyebilir miyiz

---

## 🤖 ASİSTAN — Mesaj 5

Markdown olarak devam edilebileceği; 2 = tam konuşma, 1 = özet seçenekleri sunuldu.

---

## 👤 KULLANICI — Mesaj 6

2

---

## 🤖 ASİSTAN — Mesaj 6

Tam konuşma Markdown'ı + "sıradaki adım" talimatı + proje durumu tablosu.

**O mesajdaki proje durumu:**

✅ Tamamlanan: kavramsal tasarım, rol/yetki matrisi, veritabanı şeması (SQL hazır),
RLS politikaları, PWA stratejisi, prototip, güvenlik planı.

⏳ Bekleyen: Supabase URL + anon key, site adı + renk, PDF kararı, Vercel proje adı, GitHub repo durumu.

🎯 Sıradaki: Aşama 2 — Supabase kurulumu (SQL Editor'de şema, Auth ayarları, test kullanıcıları, frontend, Vercel deploy).

---

*Bu dosya 2026-12-06 tarihinde Masaüstü oturumuna aktarıldı.*
