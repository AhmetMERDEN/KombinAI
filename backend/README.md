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

## Fotoğraf taslağı

Mobil istemci `POST /functions/v1/photo-intake?action=analyze&draftId=<UUIDv4>`
isteğinde yayımlanabilir anahtarı ve oturumun Bearer belirtecini gönderir.
İlk isteğin gövdesi ham `image/jpeg` verisidir. İşlev
[Auth ile kullanıcıyı doğrular](https://supabase.com/docs/reference/javascript/auth-getuser)
ve JPEG'i açarak en fazla 1.600 piksel kenar ve 5 MiB sınırını denetler.
Analiz için `X-Photo-Analysis: openai` başlığı gerekir. Eski istemcilerin
başlıksız isteği yalnızca taslağı yükler ve `uploaded` döndürür.
Yanıt `{ draftId, status, expiresAt }` ve başarılı analizde ayrıca `labels` içerir.

Yalnız sunucunun çağırabildiği `photo_intake` işlemi kimliği, hesabı ve
dosya özetini aynı satırda tutar. Storage yüklemesi kesilirse aynı baytlarla
yeniden deneyin. Yükleme tamamlandıktan sonra gövdesiz istek de kabul edilir.
Tekrar denemek ilk istekte başlayan 24 saati uzatmaz.

Aynı kimlikle gövdesiz `action=discard` erişimi kapatır ve dosyayı siler.
Başarılı yanıt `{ draftId, status: "discarded" }` olur. Satır, gecikmiş
yüklemelerin taslağı yeniden açmasını engeller. Süre dolması erişimi ve
kaydı engeller. Süresi geçen dosyaların zamanlanmış temizliği ayrı bir iştir.
Geçersiz kimlik biçimi 400, oturum hatası 401, erişilemeyen taslak 404,
büyük gövde 413, geçersiz JPEG 415 ve geçici servis hatası 503 döndürür.

## Fotoğraf analizi

Yerel model denemesi için `backend/` içinde, Git'in yok saydığı
`supabase/functions/.env.local` dosyasına yalnızca sunucuda kullanılacak
`OPENAI_API_KEY` değerini ekleyin. [Supabase işlevini](https://supabase.com/docs/guides/functions/secrets)
ayrı terminalde başlatın.

```sh
npx supabase functions serve --env-file supabase/functions/.env.local
```

Bu moddaki gerçek istekler ücretli olabilir. Otomatik entegrasyon testleri için
`npx supabase functions serve` yeterlidir. `npm test` eski istemci yüklemesini
ve eşzamanlı kota denetimini gerçek modele istek göndermeden sınar.
`node --test tests/model.test.mjs` örnek model yanıtlarıyla çevrimdışı çalışır.

Sunucu yalnızca JPEG piksellerini yeniden kodlayıp [Responses API](https://developers.openai.com/api/docs/guides/images-vision)
üzerinden `gpt-5.4-mini-2026-03-17` modeline gönderir. Hesap ve taslak kimliği,
dosya yolu ve konum bilgisi modele gitmez. İstek ve yanıt gövdeleri uygulama
günlüklerine yazılmaz. `store: false` kullanılır. Pilot öncesinde sağlayıcının
[veri saklama koşullarını](https://developers.openai.com/api/docs/guides/your-data) kontrol edin.

Model çağrısı 20 saniyede zaman aşımına uğrar. PostgreSQL her hesap için
son 60 dakikada en fazla 20 denemeye izin verir. Yeniden analizler ve başarısız
denemeler de sayılır. Satır kilidi eşzamanlı isteklerin aynı hakkı kullanmasını önler.

| Durum | Sonuç |
| --- | --- |
| `ready` | [Şema](https://developers.openai.com/api/docs/guides/structured-outputs) ve ortak etiket kurallarından geçen `labels` döner. Örnek: `{"name":"Mavi gömlek","category":"top","color":"blue","subtype":"shirt"}`. |
| `needs_retake` | Tek parça veya kategori ayırt edilemedi. Daha net bir fotoğraf seçin. |
| `invalid_category` | Model izin verilmeyen bir kategori döndürdü. |
| `retryable` | Anahtar eksik, servis yanıt vermedi, isteği reddetti veya çıktı doğrulanamadı. |
| `rate_limited` | Saatlik kota doldu. İlk denemenin üzerinden bir saat geçince tekrar deneyin. |

Analiz dolaba kayıt yazmaz. Gerçek model kontrolünde tek bir mavi gömlek
fotoğrafı seçip **Analiz et** düğmesine dokunun. Elle giriş yapmadan **Üst**
ve **Mavi** görünmelidir. **Vazgeç** ile taslağı bırakın.

## Özel fotoğraflar

`npm run db:migrate` özel `wardrobe-photos` alanını oluşturur. Alan yalnızca
`image/jpeg` türünde, en fazla 5 MiB dosya kabul eder.

1. Sunucu, doğruladığı hesap kimliğiyle `photo_drafts` veya `garments` satırını
   ekler. `photo_path` göndermeden `RETURNING photo_path` ile yolu alır.
   Veritabanı `<hesap UUID>/<rastgele UUID>.jpg` yolunu üretir. Taslaktan
   oluşturulan parça aynı hesaptaki taslağın yolunu korur.
2. Yetkili sunucu dosyayı bu yola Storage API ile yükler. Mobil uygulama
   [oturumla indirme](https://supabase.com/docs/guides/storage/serving/downloads#private-buckets)
   için yayımlanabilir anahtar ve kullanıcının erişim belirtecini gönderir.
3. Satır politikası aktif hesap, klasör ve dosya yolunu denetler. Dosya
   bir parçaya veya süresi dolmamış taslağa bağlı olmalıdır.
   [İşlem filtresi](https://supabase.com/docs/guides/storage/security/permissions)
   yalnızca indirmeye izin verir. İstemci dosya listeleyemez, değiştiremez
   veya imzalı bağlantı üretemez.

`npm test` içindeki `tests/photos.test.mjs`, yerel CLI'dan aldığı sunucu
anahtarıyla geçici hesaplar ve örnek dosyalar oluşturur. Test sonunda önce
dosyaları, ardından bu hesapları kaldırır. Anahtar mobil ortama yazılmaz.
