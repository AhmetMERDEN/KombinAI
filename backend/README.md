# KombinAI backend

[Yerel kurulum ve mobil bağlantı](../README.md#yerel-supabase-ve-mailpit)

- `supabase/config.jsonc` yerel PostgreSQL, Auth ve Mailpit ayarlarını içerir.
- `supabase/templates/email-otp.html` kayıt ve giriş için ortak kod şablonudur.
- `tests/*.test.mjs` yerel entegrasyon testlerini içerir. Servisler açıkken
  bu dizinde `npm test` çalıştırın.

Mobil uygulamanın Supabase istemcisi `frontend/` altında kalır.
Sunucuya özel anahtarlar mobil uygulamaya eklenmez.
