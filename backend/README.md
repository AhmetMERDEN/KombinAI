# KombinAI backend

[Yerel kurulum ve mobil bağlantı](../README.md#yerel-supabase-ve-mailpit)

- `supabase/config.jsonc` yerel PostgreSQL, Auth ve Mailpit ayarlarını içerir.
- `supabase/templates/email-otp.html` kayıt ve giriş için ortak kod şablonudur.
- `supabase/migrations/` PostgreSQL şemasını ve satır bazlı erişim kurallarını içerir.
  Yerel servisler açıkken bu dizinde `npm run db:migrate` ve `npm run db:lint` çalıştırın.
- `supabase/tests/*.test.sql` pgTAP testlerini içerir. `npm run test:db` ile çalıştırın.
  Her test dosyası kendi verilerini işlem sonunda geri alır.
- [domain.ts](supabase/functions/_shared/domain.ts) mobil uygulama ve Edge Functions
  için ortak kategori, renk, türe göre etiket ve dolap türlerini tanımlar.
- `tests/*.test.mjs` yerel entegrasyon testlerini içerir. Servisler açıkken
  bu dizinde `npm test` çalıştırın.

Mobil uygulamanın Supabase istemcisi `frontend/` altında kalır.
Sunucuya özel anahtarlar mobil uygulamaya eklenmez.

## Dolap ve favorilerin sahipliği

Migration mevcut Auth kullanıcılarına hesap açar. Yeni kullanıcılar için aynı işi
`auth.users` tetikleyicisi yapar. Yalnızca aktif hesabın sahibi kendi satırlarını
okuyabilir. Hesap durumu `deleting` olduğunda mevcut oturumun da erişimi kesilir.

İstemci parçada yalnızca `name`, `category`, `color` ve `subtype` alanlarını
güncelleyebilir. Bilinmeyen renk `unknown`, bilinmeyen tür `null` olur.
Fotoğraf yollarını, kayıt oluşturmayı, favori işlemlerini ve silmeyi sunucu yönetir.
Sunucu satır politikalarını atlayabildiği için taslak ve favori bağlantılarının
yabancı anahtarları `account_id` içerir. Böylece farklı hesaplar birbirinin
parçalarına bağlanamaz. Bir parçayı silmeden önce ilgili favoriler kaldırılmalıdır.

Eklenen, güncellenen veya silinen her parça kendi hesabının `wardrobe_version`
sayacını bir artırır. Favori değişiklikleri sayacı etkilemez.
