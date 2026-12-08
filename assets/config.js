/* ==========================================================================
   LGS Gelişim Takip — yapılandırma
   Supabase Dashboard → Project Settings → API ekranındaki değerleri girin.
   Bu dosya tarayıcıya inen tek yapılandırma dosyasıdır: buraya SADECE
   anon (public) key yazılır — service_role key ASLA.
   ========================================================================== */
window.LGS_CONFIG = {
  SUPABASE_URL: 'https://twdfdlnkjetseawdhdhr.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_-JxvQg8ak2DZfZ9Z1ei7zQ_sspLyzuS',

  // Sürüm — her yayında artırın; arayüzde ve konsolda görünür
  APP_VERSION: '2026-12-08.2',

  // Marka
  SITE_NAME: 'LGS Takip',
  BRAND_COLOR: '#4f46e5',

  // LGS puan tahmini: 100 + 400 × (ağırlıklı net / 270)
  // 270 = Σ (ders soru sayısı × ağırlık). Şema değişirse güncelleyin.
  WEIGHTED_MAX: 270
};
