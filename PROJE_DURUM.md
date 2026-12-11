# Proje Durumu — LGS Gelişim Takip

> **Bu dosya cihaz değişince bağlamı taşır.** Yeni bir oturuma (telefon/masaüstü)
> başlarken bu dosya + `docs/gecmis-konusma.md` okunur.
> Son güncelleme: 2026-12-06 · Sürüm: 0.1.0

---

## 1. Amaç

8. sınıf LGS hazırlığındaki öğrenciler için:

- Deneme sonuçlarının ders bazlı takibi (doğru/yanlış/boş → net)
- Konu bazlı ilerleme (başlanmadı / devam ediyor / tamamlandı / tekrar gerekli)
- Hedef takibi (puan, net, hedef lise)
- Görsel analiz (net trendi, tahmini puan, ders dengesi radarı, konu dağılımı)
- Rol bazlı erişim: **öğrenci ve veli salt okunur**, **öğretmen/koç veri girer**

---

## 2. Alınan kararlar

| # | Karar | Gerekçe | Durum |
|---|---|---|---|
| K1 | Web uygulaması, PWA ile telefonda "uygulama gibi" | Tek kod tabanı, mağaza onayı yok | ✅ |
| K2 | Supabase (Postgres + Auth + RLS) | Yönetilen altyapı, RLS ile satır güvenliği | ✅ |
| K3 | Vercel'de **statik** yayın (build yok) | Basit, hızlı, ücretsiz plan yeterli | ✅ |
| K4 | Vanilla JS + Chart.js (framework yok) | Kurulum/derleme derdi yok, kolay bakım | ✅ |
| K5 | PDF okuma **tarayıcı tarafı** (pdf.js) | Secret yok, sunucu maliyeti yok | ✅ |
| K6 | OCR kapsam dışı (v1) | Vercel'de ağır; taranmış PDF'te elle giriş | ⏳ v2 |
| K7 | Öğretmen/koç hesabı **kendi kendine açılamaz** | Yetki yükseltmesini engeller | ✅ |
| K8 | Öğrenci + veli için **tek görüntüleme kodu** (e-posta/şifre yok) | Aile için sıfır sürtünme; yazma yetkisi eğitimcide kalır | ✅ |
| K11 | Kodla girişte **anonim oturum + `viewer_access`** | RLS korunur, tarayıcıda secret yok | ✅ |
| K12 | Kod 8 hane + 5 yanlışta 15 dk kilit + "kodu yenile" | Kaba kuvvet ve kod sızmasına karşı | ✅ |
| K13 | Eğitimci hesapları **davet koduyla** açılır (koç davet eder) | service_role anahtarı tarayıcıya girmeden hesap açılışı | ✅ |
| K14 | **Branş öğretmeni** yalnızca kendi dersinin konuları + ödev/soru hedefi | Öğretmen yanlışlıkla/istemeden geniş yetki kullanmasın | ✅ |
| K9 | Net formülü **doğru − yanlış/3** | LGS'de 3 yanlış 1 doğruyu götürür (önceki tasarımdaki /4 yanlıştı) | ✅ |
| K10 | Tahmini puan = 100 + 400 × (ağırlıklı net / 270) | Resmî formül standart puana dayanır; bu bir **tahmindir** | ✅ |

**Puan ağırlıkları:** Türkçe 4, Matematik 4, Fen 4, İnkılap 1, Din 1, İngilizce 1
→ ağırlıklı soru toplamı 20·4 + 20·4 + 20·4 + 10 + 10 + 10 = **270**.

---

## 3. Açık sorular (kullanıcıdan beklenen)

| # | Soru | Neden önemli | Varsayılan |
|---|---|---|---|
| S1 | Supabase proje URL + anon key | Kurulumun son adımı | — |
| S2 | Site adı ve renk | Marka | "LGS Takip", `#4f46e5` |
| S3 | PDF: v1'de manuel mi, PDF okuma mı? | Kod hazır; ürün kararı | PDF okuma var (metin katmanlı) |
| S4 | Vercel proje adı | Adres | `lgs-takip` |
| S5 | GitHub reposu açılacak mı? | Yedek + Vercel otomatik deploy | — |
| S6 | Tek okul mu, çok okul mu? | RLS şu an: her eğitimci tüm öğrencileri görür | Tek kurum |

---

## 4. Yol haritası

### Tamamlanan (v0.1.0)
- [x] Şema + RLS + RPC (`supabase/schema.sql`, 54 konu, 6 ders)
- [x] Giriş / kayıt ekranı (öğrenci + veli rolleri)
- [x] Panel: koç için öğrenci listesi, istatistik, öğrenci oluşturma, davet kodları
- [x] Panel: öğrenci/veli için salt okunur özet + grafikler
- [x] Detay: Genel / Denemeler / Konular / Notlar / Hedef sekmeleri
- [x] Deneme girişi (atomik RPC), PDF'ten ön doldurma, silme
- [x] Deneme düzenleme (atomik güncelleme — `supabase/migrations/` ile)
- [x] Konu durumu, notlar (görünürlük kapsamlı), hedef
- [x] Günlük soru/süre girişi (koç) + 14 günlük grafik
- [x] Gelişim raporu (`rapor.html`) — yazdır/PDF, grafik + tablolar + notlar
- [x] Sınıf karşılaştırma (`karsilastirma.html`) — sıralanabilir tablo + iki grafik
- [x] Şifre sıfırlama — `Şifremi unuttum` → e-posta → `sifre-yenile.html`
- [x] OCR — taranmış PDF'ler için Tesseract.js (tarayıcıda, ~2 MB model)
- [x] PDF ayrıştırıcı sağlamlaştırma — soru sayısı sütunu, birleşik satırlar, Türkçe büyük İ
- [x] Çoklu eğitimci — `student_teachers` ekibi, kurucu/üye ayrımı
- [x] Kod ile giriş — öğrenci/veli tek kod, eğitimci e-posta+şifre
- [x] Kodu yenileme — eski cihazların erişimini düşürür
- [x] Eğitimci daveti — koç 7 günlük tek kullanımlık kod üretir, eğitimci kendi şifresini belirler
- [x] Ödev + soru hedefi modülü (branş kısıtlı)
- [x] Öğretmen yetkileri daraltıldı; koç/öğrenci değiştirme açığı kapatıldı
- [x] PWA (manifest + service worker + ikonlar), mobil alt menü
- [x] Vercel yapılandırması + güvenlik başlıkları
- [x] Kurulum dokümanı

### Bekleyen

- [ ] **5–7. sınıf desteği** — kullanıcı kararıyla ertelendi. Kapsam: `subjects`'e
      Sosyal Bilgiler, sınav başına soru sayısı, "Soru/D/Y/Net" düzeni, puanın kapatılması.
      Şu an uygulama yalnızca LGS 8. sınıf ders setini (6 ders, 20/10 soru) destekler.
- [ ] S1–S6 cevapları ve canlıya alma
- [ ] Sıralama / yüzdelik projeksiyonu (yayın bazlı karşılaştırma)
- [ ] Push bildirimi (yeni deneme / not)
- [ ] Audit log (kim, ne zaman, hangi kaydı değiştirdi)

---

## 5. Dosya haritası

```
lgs-takip/
├── index.html               Giriş / kayıt
├── panel.html               Dashboard (rol bazlı)
├── student-detail.html      Öğrenci detayı (5 sekme)
├── manifest.json            PWA manifest
├── service-worker.js        Önbellek stratejisi
├── vercel.json              Başlıklar + statik yayın
├── package.json
├── assets/
│   ├── config.js            Supabase URL + anon key  ← DOLDURULACAK
│   ├── core.js              İstemci, kimlik, veri katmanı, UI yardımcıları
│   ├── login.js             Giriş/kayıt mantığı
│   ├── panel.js             Dashboard görünümleri
│   ├── student.js           Detay sekmeleri + formlar
│   ├── charts.js            Chart.js sarmalayıcıları
│   ├── pdf.js               PDF metin çıkarma + tablo tahmini
│   └── style.css
├── supabase/schema.sql      Şema + RLS + RPC (tek dosya)
├── tests/smoke.js           jsdom duman testleri (12 test)
├── icons/                   PWA ikonları (192/512/maskable/apple)
├── KURULUM.md               Adım adım kurulum
└── docs/gecmis-konusma.md   Telefondaki oturumun kaydı
```

---

## 6. Veri modeli özeti

| Tablo | Amaç | Yazma yetkisi |
|---|---|---|
| `profiles` | Kullanıcı + rol + **branş** | Kendi adı/telefonu; rol/branş değiştirilemez |
| `students` | Öğrenci kaydı, davet kodları | Ekip üyesi, admin |
| `student_teachers` | Öğrencinin eğitim ekibi (kurucu + üyeler) | Kurucu ekler/çıkarır |
| `viewer_access` | Hangi cihaz hangi öğrenciyi görüyor | Yalnızca RPC (kod) ile |
| `teacher_invites` | Eğitimci davet kodları (7 gün, tek kullanım) | Koç/öğretmen oluşturur, eğitimci kullanır |
| `assignments` | Ödev + soru hedefi | Koç (tüm dersler), öğretmen (kendi branşı) |
| `subjects` / `topics` | Ders ve konu referansı | Yalnızca şema (seed) |
| `exams` / `exam_results` | Deneme + ders sonuçları | Koç, admin |
| `student_topics` | Konu durumu | Koç, admin |
| `study_logs` | Günlük soru/süre | Koç, admin |
| `notes` | Notlar (görünürlük kapsamlı) | Koç, admin |
| `goals` | Hedef (öğrenci başına 1 aktif) | Koç, admin |

Otomatik hesaplar: `exam_results.net` (generated), `exams.total_net / weighted_net /
estimated_score` (trigger).

---

## 7. Güvenlik notları

- RLS tüm tablolarda açık; `anon` rolünün tablo yetkisi yok.
- `profiles.role` istemciden **değiştirilemez** (kolon yetkisi + `WITH CHECK`).
- Kayıt sırasında `raw_user_meta_data.role` yalnızca `student`/`parent` kabul eder.
- `SECURITY DEFINER` fonksiyonlarda `search_path` sabitlenmiş.
- `service_role` anahtarı hiçbir dosyada yok; statik sitede gerekmiyor.
- Notlar `audience` alanıyla öğrenci/veli/eğitimci olarak filtrelenir.
