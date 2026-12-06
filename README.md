# LGS Gelişim Takip

8. sınıf LGS hazırlığındaki öğrenciler için deneme, konu ve hedef takibi.
Statik site — **Supabase** (veritabanı + kimlik + RLS) ve **Vercel** (yayın) üzerinde çalışır.

- Öğrenci / veli: **salt okunur** görüntüleme
- Öğretmen / koç: öğrenci oluşturma, deneme ve konu girişi, not, hedef
- Telefonda "ana ekrana ekle" ile uygulama gibi (PWA)

## Hızlı başlangıç

```bash
# 1) Supabase'de şemayı çalıştır:  supabase/schema.sql
# 2) Anahtarları gir:              assets/config.js
# 3) Yerelde çalıştır:             npm run dev   → http://localhost:5173
# 4) Yayına al:                   npx vercel --prod
```

Ayrıntılı, sırayla yapılacak adımlar: **[KURULUM.md](KURULUM.md)**

## Dokümanlar

| Dosya | İçerik |
|---|---|
| [KURULUM.md](KURULUM.md) | Supabase + Vercel kurulumu, güvenlik testleri, sorun giderme |
| [PROJE_DURUM.md](PROJE_DURUM.md) | Kararlar, açık sorular, yol haritası, veri modeli |
| [docs/gecmis-konusma.md](docs/gecmis-konusma.md) | Projenin başlangıç konuşmasının kaydı |

## Testler

```bash
npm install     # yalnızca test bağımlılığı (jsdom); canlı site için gerekmez
npm test        # 12 duman testi: sayfa yükleme, rol görünürlüğü, deneme formu
```

## Önemli notlar

- Net formülü **doğru − yanlış/3** (LGS'de 3 yanlış 1 doğruyu götürür).
- `assets/config.js` yalnızca **anon (public)** key içerir — tarayıcıya inmek üzere
  tasarlanmıştır. **`service_role` key'i asla buraya konmaz.**
- Puan gösterimi bir **tahmindir**; resmî LGS puanı standart puana dayanır.

## Lisans

Tüm hakları saklıdır (özel proje).
