# Kurulum — Supabase + Vercel

Toplam süre: ~15 dakika. Sırayı bozmayın; 3. adım (Auth) atlanırsa giriş çalışmaz.

---

## 0) Ön koşullar

- Supabase hesabı (ücretsiz plan yeterli)
- Vercel hesabı
- Bu klasör bilgisayarınızda

---

## 1) Supabase projesini oluşturun

1. [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**
2. **Name:** `lgs-takip`
3. **Database Password:** güçlü bir şifre — kaydedin (kaybederseniz sıfırlanır)
4. **Region:** `Europe (Frankfurt)` — Türkiye'den en düşük gecikme
5. **Create new project** → ~2 dakika kurulumu bekleyin

---

## 2) Veritabanı şemasını çalıştırın

1. Sol menü → **SQL Editor** → **New query**
2. `supabase/schema.sql` dosyasının **tamamını** kopyalayıp yapıştırın
3. **Run** (Ctrl/Cmd + Enter)

**Başarılıysa** `Success. No rows returned` görürsünüz.

Doğrulama — aynı editörde çalıştırın:

```sql
select count(*) as ders_sayisi from public.subjects;   -- 6
select count(*) as konu_sayisi from public.topics;     -- 54
select tablename, rowsecurity
  from pg_tables where schemaname = 'public' order by 1; -- hepsi true
```

> Şema tekrar çalıştırılabilir. Tablolar `IF NOT EXISTS`, politikalar
> `DROP POLICY IF EXISTS` ile yeniden oluşturulur; veriniz silinmez.

---

## 3) Auth ayarları (atlanmamalı)

### 3.1 E-posta sağlayıcısı

**Authentication → Sign In / Providers → Email**

- **Enable Email provider:** açık
- **Confirm email:** MVP için **kapatın** (kayıt sonrası doğrudan giriş).
  Kurumsal kullanımda açık bırakın; o zaman kullanıcı e-postasındaki bağlantıya tıklamalıdır.

### 3.2 Anonim giriş (kod ile giriş için ZORUNLU)

**Authentication → Sign In / Providers → Anonymous sign-ins** → **açık** → Save.

Öğrenci ve veli e-posta/şifre kullanmaz; kod girdiğinde cihazda anonim bir oturum
açılır ve yalnızca o öğrenciyi okuma yetkisi verilir. Bu ayar kapalıysa kod girişi
"Anonymous sign-ins are disabled" hatası verir.

### 3.3 URL yapılandırması

**Authentication → URL Configuration**

- **Site URL:** `https://SIZIN-SITENIZ.vercel.app` (deploy sonrası güncelleyin)
- **Redirect URLs:** `https://SIZIN-SITENIZ.vercel.app/**`

Yerelde test edecekseniz ayrıca ekleyin: `http://localhost:5173/**`

---

## 4) Anahtarları bağlayın

**Project Settings → API**

| Alan | Nereye |
|---|---|
| **Project URL** | `assets/config.js` → `SUPABASE_URL` |
| **anon public** key | `assets/config.js` → `SUPABASE_ANON_KEY` |

```js
window.LGS_CONFIG = {
  SUPABASE_URL: 'https://abcdefghijkl.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9....',
  ...
};
```

> **anon key herkese açıktır** — tarayıcıya inmek üzere tasarlanmıştır, sorun değil.
> Buradaki güvenliği **RLS** sağlar (şemada kurulu).
>
> **`service_role` key'i asla bu dosyaya, GitHub'a veya sohbete koymayın.**
> O anahtar tüm RLS'i atlar.

---

## 5) İlk eğitimci (koç) hesabını oluşturun

Sitede kayıt formu **yoktur** — hesaplar yönetici tarafından açılır.

1. Supabase → **Authentication → Users → Add user**
2. E-posta + şifre girin, **Auto Confirm User** işaretli olsun
3. **SQL Editor**'de rolünü yükseltin:

```sql
update public.profiles
   set role = 'coach',                       -- 'teacher', 'coach' veya 'admin'
       full_name = 'Adınız Soyadınız'
 where id = (select id from auth.users where email = 'siz@ornek.com');
```

4. Sitede **Eğitimci girişi** sekmesinden giriş yapın

> `handle_new_user` tetikleyicisi profil satırını otomatik oluşturur.
> Bu yol yalnızca **ilk** eğitimci/yönetici içindir.

### Sonraki eğitimciler: davet ile

1. Eğitimci paneli → **Eğitimciler** → **+ Davet oluştur** → rol seç (Öğretmen / Koç)
2. Oluşan 10 haneli kodu eğitimciye iletin (**7 gün**, tek kullanım)
3. Eğitimci sitede **Eğitimci girişi → "Davet kodum var"** formundan kendi hesabını açar
4. Kod girilince hesabı otomatik olarak öğretmen/koç rolüne yükselir

E-posta doğrulaması açıksa: kayıttan sonra bağlantıya tıklayıp giriş yaptığında
davet kodu otomatik uygulanır.

## 6) İlk akış testi

1. Eğitimci olarak giriş → **+ Öğrenci ekle**
2. Öğrenci satırındaki **Kod** düğmesi → **8 haneli görüntüleme kodu**
3. Deneme gir: öğrenci adı → **Denemeler → + Yeni deneme** (ya da PDF/OCR)
4. Gizli pencerede siteyi açın → **Kod ile giriş** → kodu girin
5. Öğrenci/veli görünümü açılır: özet, grafikler, denemeler, konular, notlar (salt okunur)
6. Aynı kodla ikinci bir cihazdan da girilebilir

**Kod yenileme:** öğrenci detayı → **Genel → Görüntüleme kodu → Kodu yenile**.
Eski kodla giren tüm cihazların erişimi düşer.

## 7) Vercel'e deploy

### Yol A — CLI (hızlı)

```bash
cd lgs-takip
vercel              # ilk seferde tarayıcıdan giriş ister
# Sorular: scope → proje adı "lgs-takip" → framework "Other" → build komutu boş
vercel --prod
```

> `vercel` CLI bu makinede zaten kurulu (`/opt/homebrew/bin/vercel`).
> `npx vercel` kullanmayın: `~/.npm` önbelleğinde root sahipli dosyalar var,
> `npx` EPERM hatası verebilir.

### Yol B — Dashboard

1. [vercel.com/new](https://vercel.com/new) → **Import** (GitHub reposu) veya **Deploy** (klasör yükle)
2. **Framework Preset:** Other
3. **Build Command:** boş bırakın — **Output Directory:** `.`
4. **Deploy**

Deploy sonrası:

- Supabase → **Authentication → URL Configuration → Site URL** alanına Vercel adresinizi yazın
- `assets/config.js` değiştiyse yeniden deploy edin (`npx vercel --prod`)

---

## 8) Telefona "uygulama" olarak ekleme (PWA)

- **Android / Chrome:** siteyi açın → ⋮ → **Ana ekrana ekle**
- **iPhone / Safari:** Paylaş → **Ana Ekrana Ekle**

Uygulama tam ekran açılır, alt menü çıkar, çevrimdışıyken son görüntülenen kabuk açılır
(veriler çevrimdışı gelmez; Supabase bağlantısı gerekir).

---

## 9) Güvenlik doğrulaması (yayına almadan önce)

Supabase SQL Editor'de:

```sql
-- Öğrenci rolündeki bir kullanıcı için deneme: (id'yi kendi kullanıcınızla değiştirin)
-- Yanıt boş dönmelidir:
select * from public.students where id not in (
  select id from public.students where profile_id = '<ogrenci-uuid>'
);

-- service_role ve anon:
select grantee, table_name, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public' and grantee = 'anon';
-- hiç satır dönmemeli (anon'un tablo yetkisi yok)
```

Uygulama içinden:

- Öğrenci hesabıyla giriş → başka bir öğrencinin `student-detail.html?id=...` adresine gitmeyi deneyin → "Öğrenci bulunamadı" görmelisiniz (RLS engeli)
- Öğrenci hesabıyla deneme eklemeyi deneyin → buton görünmez; API'den zorlanırsa RLS reddeder

---

## Veli raporu (PDF)

Öğrenci detayında sağ üstteki **📄 Rapor** → tarayıcıda rapor açılır →
**Yazdır / PDF** → hedef olarak **PDF olarak kaydet** seçin.

Rapor içeriği: dönem özeti, net trendi grafiği, ders bazlı ortalamalar,
son deneme dökümü, konu durumu, tekrar edilecek konular ve eğitimci notları.
Telefonda da çalışır (iOS: Paylaş → Yazdır → PDF olarak kaydet).

## Çoklu eğitimci

Bir öğrenciye birden fazla öğretmen/koç atanabilir:

1. Öğrenci detayı → **Genel** → **Eğitim ekibi**
2. **+ Eğitimci ekle** → listeden seç
3. Eklenen eğitimci deneme girebilir, konu işaretleyebilir, not ve hedef ekleyebilir
4. **Kurucu** (öğrenciyi oluşturan) diğer eğitimcileri ekleyip çıkarabilir; herkes kendini çıkarabilir

Yeni eğitimci hesabı: kişi kendi kaydolur (öğrenci olarak), sonra SQL ile rolü yükseltilir:

```sql
update public.profiles set role = 'teacher'
 where id = (select id from auth.users where email = 'yeni.egitimci@ornek.com');
```

## Öğretmen yetkileri ve branş

| Rol | Yapabildikleri |
|---|---|
| **admin** | Her şey |
| **coach** (rehber/koç) | Öğrenci oluşturma, deneme, not, hedef, ekip, görüntüleme kodu |
| **teacher** (branş) | Yalnızca **kendi branşının** konu durumu + **ödev / soru hedefi** |

Öğretmen; deneme giremez, not/hedef ekleyemez, ekipten kimseyi çıkaramaz,
öğrenci kaydını değiştiremez (bu yetki RLS'te de kapalıdır).

Branşı olmayan öğretmen hiçbir konu/ödev işlemi yapamaz. Atamak için:

```sql
update public.profiles set subject_code = 'matematik'
 where id = (select id from auth.users where email = 'ogretmen@ornek.com');
```

Branş kodları: `turkce`, `matematik`, `fen`, `inkilap`, `din`, `ingilizce`.

Yeni öğretmen **davetinde** branş seçilir; davet kullanıldığında profile yazılır.

## Ödev ve soru hedefi

Öğrenci detayı → **Ödev** sekmesi.

- **+ Ödev ekle**: ders, başlık, **soru hedefi**, teslim tarihi, açıklama
- Öğretmen yalnızca kendi branşında ekleyebilir; koç tüm derslerde
- **Tamamlandı** ile durum güncellenir, **Sil** ile kaldırılır
- Öğretmen sekmesinde branşındaki toplam soru hedefi görünür

## PDF / OCR ile deneme girme

Öğrenci detayı → **Denemeler → 📄 PDF'ten yükle**.

| PDF türü | Davranış |
|---|---|
| Metin katmanı olan (yayınevinin dijital PDF'i) | Anında okunur, ders satırları forma doldurulur |
| Taranmış / fotoğraf | "OCR ile dene" seçeneği çıkar |

OCR notları:
- İlk kullanımda tarayıcı ~7 MB model indirir (sonrasında önbellekten gelir)
- Telefonda 20–60 saniye sürebilir; işlem bitene kadar pencereyi kapatmayın
- Model "fast" sürümüdür; düşük çözünürlüklü veya eğik taramalarda hata yapabilir
- **Sonuçlar her zaman forma önizlenir; kaydetmeden önce kontrol edin**

Okuma testi için örnek belge: [`docs/ornek-8-sinif-lgs-sonuc.pdf`](docs/ornek-8-sinif-lgs-sonuc.pdf)
— 8. sınıf LGS düzeni, "Soru / Doğru / Yanlış / Boş / Net" tablosu, gerçek veri içermez.

## Şifre sıfırlama

1. Giriş ekranı → **Şifremi unuttum** → e-posta adresini girin
2. Gelen e-postadaki bağlantı `sifre-yenile.html` sayfasını açar
3. Yeni şifre belirlenir, oturum açılır

**Gereksinim:** Supabase → Authentication → URL Configuration → **Redirect URLs**
listesinde `https://SITENIZ/**` bulunmalı. Yoksa bağlantı Site URL'e döner ve
"süresi dolmuş" ekranı çıkar.

**E-posta gelmiyorsa:** Supabase'in varsayılan e-posta servisi saatte çok az
gönderim yapar ve genelde spam'e düşer. Kalıcı çözüm:
Authentication → Emails → **SMTP Settings** → kendi SMTP'nizi tanımlayın
(Resend, Brevo veya Gmail uygulama şifresi — hepsinin ücretsiz katmanı var).

## Şema güncellemeleri

İlk kurulumdan sonra şemada değişiklik olursa `supabase/migrations/` altındaki
dosyalar **tarih sırasıyla** bir kez çalıştırılır. Her dosya yalnızca ilgili
fonksiyonu/tabloyu değiştirir; mevcut veriler korunur.

| Dosya | Ne yapar |
|---|---|
| `2026-12-06-save-exam-edit.sql` | `save_exam` fonksiyonuna `p_exam_id` ekler (deneme düzenleme) |
| `2026-12-08-student-teachers.sql` | Çoklu eğitimci: `student_teachers` tablosu + yetki politikaları |
| `2026-12-08-viewer-codes.sql` | Kod ile giriş: `viewer_code`, `viewer_access`, deneme sayacı |
| `2026-12-09-teacher-invites.sql` | Eğitimci davetleri: `teacher_invites` + davet fonksiyonları |
| `2026-12-09-ogretmen-yetkileri.sql` | Öğretmen yetkileri, branş (`profiles.subject_code`), ödev tablosu |

Alternatif: `schema.sql` dosyasının tamamı da idempotenttir, baştan çalıştırılabilir.

> **Sıra önemli:** `viewer-codes` dosyasını çalıştırmadan önce
> **Anonymous sign-ins** ayarını açın, sonra SQL'i çalıştırın.

## 10) Sorun giderme

| Belirti | Neden / Çözüm |
|---|---|
| "Yapılandırma tamamlanmadı" bandı | `assets/config.js` hâlâ `YOUR-PROJECT` içeriyor |
| Giriş sonrası panel boş | SQL şeması çalıştırılmamış ya da Auth URL ayarı eksik |
| `new row violates row-level security policy` | Kullanıcının rolü yanlış; 5. adımı uygulayın |
| `permission denied for table` | Şema yarıda kalmış; `schema.sql`'i tümüyle yeniden çalıştırın |
| PDF yüklenince "metin katmanı yok" | Taranmış PDF; OCR bu sürümde yok — elle girin |
| Grafikler görünmüyor | Tarayıcı konsolunda CDN engeli var mı bakın (jsDelivr) |
| Deploy sonrası beyaz sayfa | Vercel'de Output Directory `.` olmalı; `vercel.json` kökte olmalı |
| `npm` komutları `EPERM ... ~/.npm/_cacache` veriyor | Önbellek root sahipli: `sudo chown -R $(id -u):$(id -g) ~/.npm` ya da `--cache /tmp/npm-cache` ekleyin |
| `npm test` "Cannot find module 'jsdom'" | Testler için `npm install` gerekir (canlı site için gerekmez) |

---

## Yerel geliştirme

```bash
cd lgs-takip
npm run dev        # http://localhost:5173
```

`file://` ile açmayın — Supabase auth ve service worker çalışmaz.
