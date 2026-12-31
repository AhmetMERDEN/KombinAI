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

## İl merkezinde güncel hava

Aktif hesabın erişim belirteciyle `POST /functions/v1/weather` çağrısına
`application/json` biçiminde `{"provinceId":34}` gönderin. Gövde en fazla
1 KiB olabilir ve yalnızca 1–81 arasında bir tam sayı olan il kodunu içerir.
Örnek yanıt `{"tempC":7.5,"rain":true}`. GPS gerekmez. İşlev şehir geçmişi
tutmaz ve yanıtın önbelleğe alınmasını engeller. Geçersiz kod 400, geçersiz
oturum 401, etkin olmayan hesap 403 döndürür.

[İl listesi](supabase/functions/_shared/provinces.ts) için
[MEB plaka tablosundaki](https://meb.gov.tr/meb_iys_dosyalar/2020_06/21195531_2020_sozel_bolum_a.pdf#page=8)
kodlar güncel il adlarıyla eşleştirildi. Koordinatlar 27 Aralık 2026 tarihinde
[GeoNames Türkiye verisinden](https://download.geonames.org/export/dump/TR.zip)
alındı (PPLC ve PPLA). [GeoNames](https://www.geonames.org/export/) verileri
CC BY kapsamında kaynak gösterilerek ticari kullanım dahil yeniden kullanılabilir.
Hatay, Kocaeli ve Sakarya için sırasıyla Antakya, İzmit ve Adapazarı kullanılır.
Mobil liste için `provinceOptions` yalnızca `id` ve `name` sunar.

Sunucu [Open-Meteo Forecast API](https://open-meteo.com/en/docs) üzerinden
yalnızca il merkezinin enlem ve boylamıyla `current=temperature_2m,precipitation`
ve `timeformat=unixtime` ister. Hesap bilgisi göndermez. Güncel model verisinde
sıcaklık °C cinsindendir. Kar dahil toplam yağış 0 mm üzerindeyse `rain` doğrudur.
Gelecek zamanlı, iki saatten eski, eksik veya bozuk veri, sağlayıcı hatası
ve beş saniyelik süre aşımı 503 döndürür.

[Ücretsiz API](https://open-meteo.com/en/pricing) yalnızca ticari olmayan
kullanımda anahtarsız ve ücretsizdir. Sınırlar dakikada 600, saatte 5.000,
günde 10.000 ve ayda 300.000 çağrıdır. Ticari kullanım için ücretli plan,
müşteri uç noktası ve sunucu anahtarı gerekir. Hava bilgisini gösterirken
[Open-Meteo](https://open-meteo.com/) kaynağını ve
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) lisansını belirtin.
Yağış miktarının evet/hayır bilgisine dönüştürüldüğünü açıklayın.

## Hesaba özel stil tercihi

Oturum açmış istemci tercihe yalnızca RPC üzerinden erişir. İki işlev de
hesabı `auth.uid()` ile belirler. İstemci hesap kimliği göndermez.

- `set_style(value text)` bir değer döndürmez (`void`). `simple`, `sport` veya
  `classic` aynı hesaptaki tek kaydı oluşturur ya da günceller. Diğer metinler
  `22023` hatası verir ve önceki tercih korunur. `set_style(null)` satırı siler.
- `get_style()` aynı hesabın tüm oturumlarında son kaydedilen tercihi
  `text` olarak döndürür. Tercih yoksa sonuç `null` olur. Başka bir hesap
  yalnızca kendi tercihini okuyabilir veya sıfırlayabilir.
- Hesap `deleting` durumuna geçtiğinde `get_style()` artık `null` döndürür.
  `set_style` sıfırlama dahil tüm yazma isteklerini `42501` ile reddeder.
  Hesap satırı silindiğinde tercih de otomatik silinir.

## Hesap silme isteği

`POST /functions/v1/delete-account` için yayımlanabilir anahtarı ve oturumun
Bearer belirtecini gönderin. İstek gövdesi ve sorgu parametresi göndermeyin.
İşlev hesabı Auth ile doğrular. Yalnızca sunucu `request_account_deletion`
işlevini çağırabilir. İşlev hesap satırını kilitler ve aynı işlemde durumu
`deleting` yapıp `account_cleanup_jobs` tablosuna tek kayıt yazar.
Tekrarlar ilk istek zamanını korur. İstemci yanıt alamazsa isteği yineleyebilir.

HTTP 202, erişimin kapandığını ve işin kaydedildiğini bildirir. Hesap satırı
silinince ilişkili iş de silinir.

## Zamanlanmış temizlik

Sunucu `POST /functions/v1/cleanup-media` çağrısında `Authorization: Bearer <service_role JWT>`
kullanır. Anahtarı mobil uygulamaya koymayın. Parametresiz çağrı tüm kuyruğu
işler. Tek hesaba sınırlamak için `?account=<UUID>` ekleyin.

1. `prepare_media_cleanup` 24 saati dolan taslakları kilitler ve kayıtlı
   parçaya bağlı olanları korur. Kalan taslakları silerken fotoğraflarını
   aynı işlemde kuyruğa ekler. Silinmekte olan hesapların Storage klasörlerini
   de tarar. Her çağrıda en fazla 100 taslak ve 100 hesap dosyası kuyruğa girer.
2. İşlev kuyruktan en fazla 100 yolu [Storage API ile kaldırır](https://supabase.com/docs/guides/storage/management/delete-objects).
   `finish_media_cleanup` dosyanın artık bulunmadığını doğrulayıp işi siler.
3. Yalnızca klasörü ve dosya kuyruğu boş olan, silme isteği kaydedilmiş
   en fazla 10 hesap için [Auth kullanıcısını siler](https://supabase.com/docs/reference/javascript/auth-admin-deleteuser).
   Bağlı kayıtlar yabancı anahtarlarla silinir. HTTP 204 bir turun bittiğini
   belirtir. Geçici hatada HTTP 503 döner. Sonraki tur kalan işleri tekrar
   dener. Bu sırada hesap erişimi kapalı kalır.

Barındırılan ortamda migration ve işlev dağıtımından sonra Supabase Vault'a
`cleanup_project_ref` adıyla proje referansını, `cleanup_service_role`
adıyla aynı projenin `service_role` JWT'sini ekleyin. SQL Editor'da
[schedule-cleanup.sql](scripts/schedule-cleanup.sql) dosyasını çalıştırın.
[Supabase Cron](https://supabase.com/docs/guides/functions/schedule-functions)
işlevi beş dakikada bir çağırır. Yerel testler zamanlayıcı gerektirmez.
Yerel işlev sunucusu açıkken `node --test tests/cleanup-media.test.mjs`
yalnızca testin oluşturduğu hesaplarda temizlik çalıştırır.

## Dolap ve favorilerin sahipliği

Migration mevcut Auth kullanıcılarına hesap açar. Yeni kullanıcılar için aynı işi
`auth.users` tetikleyicisi yapar. Yalnızca aktif hesabın sahibi kendi satırlarını
okuyabilir. Hesap durumu `deleting` olduğunda mevcut oturumun da erişimi kesilir.

İstemci parçada yalnızca `name`, `category`, `color`, `subtype` ve `features` alanlarını
güncelleyebilir. Bilinmeyen renk `unknown`, bilinmeyen tür `null` olur.
Fotoğraf yollarını, kayıt oluşturmayı, favori işlemlerini ve silmeyi sunucu yönetir.
Sunucu satır politikalarını atlayabildiği için taslak ve favori bağlantılarının
yabancı anahtarları `account_id` içerir. Böylece farklı hesaplar birbirinin
parçalarına bağlanamaz.

### İsteğe bağlı parça özellikleri

Önce `20261226000100_garment_features.sql` geçişini uygulayın. Eski parçalar
`features: {}` döndürür. Taslak onayı, dolap sorgusu ve `take_outfit_ranking`
aynı nesneyi kullanır. Örneğin `{"pattern":"solid","seasons":["fall","winter"]}`.
Her alan isteğe bağlıdır. Bilinmeyen anahtarlar, `null` ve liste dışı kodlar reddedilir.

| Alan | İzinli kodlar |
| --- | --- |
| fabricLook | knit, denim, leather, suede, satin, woven |
| texture | smooth, textured, ribbed, fuzzy |
| pattern | solid, striped, checked, floral, dotted, graphic, animal |
| fit | slim, regular, loose, oversized |
| style | casual, classic, sport, formal, street |
| seasons | spring, summer, fall, winter |

Yalnızca `seasons` tekrarsız bir dizidir. Diğer alanlar tek kod alır.
`fit` yalnızca `top`, `bottom`, `one_piece` ve `outerwear` için geçerlidir.
Kategori değiştirirken önceki kalıbı kaldırın. Ortak `domain.ts` içindeki
`featureNames` Türkçe karşılıkları verir. `colorCode` ve `subtypeCode` bilinen
Türkçe adları eski kodlara eşler, özgül adları korur.

PATCH isteğinde `features` yoksa kayıtlı değer korunur. Gönderilirse nesnenin
tamamı değişir. Bir özelliği çıkarmak için kalanları, hepsini silmek için `{}`
gönderin. Güncellemede mevcut `updated_at` filtresini kullanın. Değişiklik
`wardrobe_version` değerini artırır ve eski sürümle sıralama reddedilir.

Aktif oturumla Supabase RPC çağrıları yapın. Hesap kimliği oturumdan alınır.

- `save_favorite(garment_ids uuid[])` sıralama servisiyle aynı sınırı kullanır.
  Dolabınızdaki 1–5 farklı parçayı tek işlemde kaydeder. Aynı parçalar farklı
  sırada gönderilse bile mevcut favorinin UUID değerini döndürür. Boş, tekrarlı
  veya başka hesaba ait kimlik içeren istekler `22023` hatası alır.
- `list_favorites()` en yeni kayıt önce gelecek şekilde `id`, `created_at` ve
  `garments` döndürür. Her parça güncel etiketlerini ve özel `wardrobe-photos`
  alanındaki `photo_path` yolunu içerir.
- `remove_favorite(favorite_id uuid)` yalnızca kendi favorinizi ve bağlantılarını
  kaldırır. Parçalar ve fotoğraflar dolapta kalır. Tekrar çağırmak güvenlidir.
- `delete_garment(garment_id uuid, confirmed_favorite_ids uuid[])` tek satırda
  `result` ve `favorites` döndürür. Önizleme için ikinci parametreyi `null`
  gönderin. `preview` yanıtındaki her favori, `id` ve parça adlarını içeren
  `names` dizisini taşır. Onayda bu kimlikleri gönderin. Boş dizi, parçanın
  hiçbir favoride yer almadığını onaylar. Kimlikler değişmişse `changed`
  güncel listeyi döndürür ve hiçbir şey silmez. Kullanıcıdan tekrar onay alın.
  Başarılı silme `deleted`, hesapta bulunmayan parça `missing` döndürür.

Favori yazma işlemleri ve parça silme aynı [hesap satırını kilitler](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS).
Böylece sunucu onayı denetledikten sonra başka bir oturum araya giremez.
Sunucu aynı işlemde ilgili favorileri, bağlantılarını ve parçayı kaldırır,
varsa taslağı kapatır ve fotoğraf yolunu `photo_cleanup_jobs` tablosuna yazar.
Taslağın kapatılması, geciken bir onayın parçayı yeniden oluşturmasını engeller.

Her yol için tek iş vardır. İstemci kuyruğa erişemez.
[Zamanlanmış temizlik](#zamanlanmış-temizlik) bu işleri de işler.

Eklenen, güncellenen veya silinen her parça kendi hesabının `wardrobe_version`
sayacını bir artırır. Favori değişiklikleri sayacı etkilemez.

## Beyaz zeminli önizleme

Kullanıcı bu işlem için onay verdiğinde `POST /functions/v1/clean-photo`
isteğine yayımlanabilir anahtarı, oturumun Bearer belirtecini ve
`X-Photo-Cleanup: white-background` başlığını ekleyin. Analiz onayı geçmez.
Gövde ham `image/jpeg` olmalıdır. Etkin hesap gerekir. Giriş ve çıkışta
her kenar en fazla 1.600 piksel, dosya en fazla 5 MiB olabilir.
Başarıda `200 image/jpeg` ve `Cache-Control: no-store` döner.
[jpeg-js 0.4.4](https://github.com/jpeg-js/jpeg-js) yalnızca pikselleri
85 kalitede yeniden kodlar. EXIF ve yorumlar aktarılmaz.

Boş gövde 400, geçersiz oturum 401, eksik onay veya etkin olmayan hesap 403,
büyük gövde 413, geçersiz biçim veya boyut 415 döndürür. Boş ya da güvenilir
olmayan maske ve büyük çıktı 422 döndürür. İşleme süresi 5 saniyeyi aşarsa
işlev ilk kontrol noktasında 504 döndürür. İptal de kontrol noktalarında
işlenir. Eşzamanlı JPEG açma ve kodlama adımları ortasında kesilemez.
Hata durumunda kullanıcı orijinal fotoğrafla devam edebilir.

### Maske seçimi ve veri kullanımı

Sentetik koyu tişörtte genel renk eşiği, zemin rengindeki göğüs baskısını
da arka plan saydı. Sol üst köşeye bağlı pikselleri seçen yerel yöntem
hem 96×96 hem 1600×96 örnekte baskıyı korudu. Her RGB kanalında en fazla
32 birim fark kabul edilir. Dört köşe aynı zemine bağlanmalı ve görüntünün
en az %1'i ön planda kalmalıdır. Düz, giysiyle kontrastlı zemin kullanın.
Desenli zeminler veya yoğun gölgeler hatalı önizleme üretebilir.

Harici maskeleme bütçesi 0 TL. Ücret üst sınırı, eğitim dahil veri kullanımı
ve silme kanıtı doğrulanmış bir dış sağlayıcı yok. Harici işlem kapalıdır.
İşlev fotoğrafı başka bir servise göndermez, taslak veya Storage nesnesi
oluşturmaz. İstek bitince geçici tamponlar çöp toplama için serbest kalır.
Bu, belleğin anında sıfırlandığı anlamına gelmez.

Yerel Supabase açıkken depo kökünde `node --test backend/tests/clean-photo.test.mjs`
çalıştırın. Testler sentetik JPEG üretir, EXIF, renk ve sınırları denetler,
ayrıca test hesabının taslak ve Storage listelerinin boş kaldığını doğrular.

## Tek karede parça tespiti

`POST /functions/v1/detect-items` için yayımlanabilir anahtar, aktif hesabın
Bearer belirteci, `Content-Type: image/jpeg` ve kullanıcının bu işlem için
verdiği onayı bildiren `X-Item-Detection: local` gerekir. Gövde ham JPEG'dir.
`photo-intake` sınırları geçerlidir (5 MiB, uzun kenar 1600 piksel, 2,56 MP,
çözme belleği 64 MiB). Oturum yoksa 401, onay veya aktif hesap yoksa 403,
boş gövdede 400, boyut aşımında 413, geçersiz JPEG veya türde 415 döner.

Başarılı yanıt en fazla beş benzersiz `{ x, y, width, height }` alanı içerir.
Sol üst köşe ve boyutlar görüntü genişliği ve yüksekliğine göre 0–1 aralığındadır.
İstemci bu alanları ayrı ayrı düzenleyebilir. Belirsiz sonuç `[]` döndürür.
Geçici işlem hatasında HTTP 503 ve `{"status":"retryable"}` döner.

Düz zeminde birbirine ve kenarlara değmeyen parçalar kullanın. Yerel işlem
sol üst piksele göre en az bir RGB kanalında 32'den fazla fark gösteren
pikselleri dört yönde birleştirir. Kenar zeminden farklıysa sonuç boş kalır.
Karenin %1'inden küçük bileşenler elenir. Ortalama renk farkı ile kutu
doluluk oranının çarpımı sıralamayı belirler. Bu yöntem kıyafet türünü
tanımaz. Gölgeler, desenli zeminler ve bitişik parçalar sonucu bozabilir.

Kaynak yalnızca istek belleğinde işlenir. Taslak, dolap kaydı veya Storage
nesnesi oluşturulmaz. Harici kopyaların 24 saat içinde silindiğine dair
kanıt bulunmadığından harici sağlayıcı kapalıdır. Harici API maliyeti sıfırdır.

Yerel Supabase ve Edge Functions çalışırken depo kökünden
`node --test backend/tests/regions.test.mjs` çalıştırın. Node 24.14.1 ile
480 × 96 sentetik JPEG'lerde tek çalıştırma ölçümü aşağıdadır. Süre JPEG
çözme ve tespiti kapsar. Ağ ve test görseli üretimi hariçtir.

| Parça | Beklenen kutu | Konumu tam eşleşen kutu | Süre (ms) |
| ---: | ---: | ---: | ---: |
| 0 | 0 | 0 | 19,62 |
| 1 | 1 | 1 | 13,85 |
| 2 | 2 | 2 | 24,80 |
| 6 | 5 | 5 | 26,09 |

## Çoklu kırpım taslağı

Mobil uygulamada **Parça ekle** altında **Tek kareden birden fazla parça ekle**
seçilir. Tespit sonuçları cihazda düzenlenir ve kırpılır. İsteğe bağlı
`clean-photo` beyaz arka plan üretir. İki işlem de yalnızca KombinAI'da
bellekte çalışır. Gemini için 24 saatlik silme kanıtı olmadığından çoklu
akışta model analizi kapalıdır. Kullanıcı etiketleri elle girer.

Her parça için farklı bir UUIDv4 ile aşağıdaki `photo-intake` işlemleri
kullanılır. Kimlik doğrulama ve JPEG sınırları tek parça ile aynıdır.

- `action=crop&draftId=<UUID>` ham JPEG alır ve `uploaded` döndürür.
  Analiz veya temizleme başlığı varsa 403 döner.
- `action=confirm-crop&draftId=<UUID>` doğrulanan JSON etiketleriyle
  kaydeder. Yanıt kaybolursa aynı UUID ile aynı işlemi tekrarlayın.
  İlk kayıt korunur. Onay beklerken görüntü ve etiketler kilitlenir.
- Atlanan veya yeniden kırpılan parça için `discard` çağrılır.
  Yeni kırpıma yeni UUID verilir.

Sunucu, yüklemeden önce süreyi en fazla 23 saate indirir. Böylece cihaz
çevrimdışıyken beş dakikalık `cleanup-media` işi için yaklaşık bir saat
kalır. Fiziksel silme zamanlayıcının ve Storage'ın çalışmasına bağlıdır.
Yerel testte `node --test backend/tests/cleanup-media.test.mjs` süreyi
ilerletip temizleyiciyi çağırır. Test barındırılan zamanlayıcıyı çalıştırmaz.

## Fotoğraf taslağı

Mobil istemci `POST /functions/v1/photo-intake?action=analyze&draftId=<UUIDv4>`
isteğinde yayımlanabilir anahtarı ve oturumun Bearer belirtecini gönderir.
İlk isteğin gövdesi ham `image/jpeg` verisidir. İşlev
[Auth ile kullanıcıyı doğrular](https://supabase.com/docs/reference/javascript/auth-getuser)
ve JPEG'i açarak en fazla 1.600 piksel kenar ve 5 MiB sınırını denetler.
Analiz için `X-Photo-Analysis: gemini` başlığı gerekir. Önceki açıklama
Google Gemini'ye gönderimi kapsamadığından başlıksız veya `openai` başlıklı
istekler yalnızca taslağı yükler ve `uploaded` döndürür.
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

Mobil istemci `X-Photo-Analysis: gemini` ve `X-Photo-Cleanup: catalog` başlıklarını
birlikte gönderir. Bu modda her analiz denemesi aynı taslak kimliğini ve ilk
JPEG'i gerektirir. Stüdyo kamerası isteğe bağlı `X-Studio-Mode` başlığında
`flat` veya `hanger` gönderir. Başlıksız galeri ve eski istemciler için sunucu
`unknown` kullanır. Diğer değerler HTTP 400 döndürür.

Sunucu oturum ve kota kontrolünden sonra EXIF içermeyen JPEG'i Gemini'ye
gönderir. Analiz hazırsa aynı JPEG'i tek seferde yerel servise iletir.
`X-Studio-Category` değerini analiz belirler. Kamera kategorisi telefonda kalır.
Kadraj kenarına değen veya kısmen örtülü kıyafetlerde geçerli maske ile
görünen kısım temizlenir ve ortalanır. Bu durumda parça hizalama uygulanmaz.
Analiz ve yerel işleme toplam 120 saniyeyi paylaşır.

Eski `segment` modu beyaz zemini korur. `catalog` modunda sunucu kesimi 3:4
açık gri bir zemine ortalar. Sunucuda `CATALOG_GENERATION_ENABLED` tanımsızsa
veya tam olarak `true` değilse görsel üretimi kapalıdır. Faz 5 bütçe kontrolü
hazır olana kadar `true` da üretim veya karşılaştırma çağrısı başlatmaz.
Özellik analizi yine Gemini anahtarı gerektirir.

Başarılı analizde Storage'a yalnızca onaya sunulan JPEG yazılır. Yanıtta aynı
baytlar base64 kodlu `preview` olarak yer alır. Temizleme 15 saniyeyi aşarsa,
servis yoksa veya maske reddedilirse sunucu `cleanup_failed` döndürür ve
orijinali kaydetmez. Önizleme yüklenmeden kayıt yapılamaz. Taslak özeti ilk yüklemenin
baytlarına bağlıdır. Hazır taslak yeniden istendiğinde sunucu kayıtlı görüntüyü
döndürür. Yeni bir model çağrısı veya ikinci bir dosya oluşturmaz.

### Yerel segmentasyon

`npm start` Supabase açıldıktan sonra [Compose](compose.yaml) ile
[segmentasyon servisini](segmenter/server.py) başlatır. Supabase zaten açıksa
`npm run segmenter` yeterlidir. `npm stop` ikisini de durdurur.
Docker imajı model ağırlıklarını derleme sırasında indirip SHA-256 özetini
doğrular. Çalışırken fotoğrafları diske yazmaz ve ana bilgisayara port açmaz.
Servis [U²-Net](https://github.com/xuebinqin/U-2-Net) ile orijinal ve
yatay çevrilmiş görüntüden iki maske çıkarır. Maskelerin ayrıştığı yerlerde
renk dağılımını kullanır. Mağaza modunda büyük farklarda üçüncü açıyla maskeyi denetler.
Benzer renkli zeminlerde, gölgelerde ve kadraj dışına taşan kollarda kesim
hataları olabilir. Kaydetmeden önce önizlemeyi kontrol edin.
Edge işlevi servise sadece özel Docker ağı üzerinden erişir. Bulut kurulumu
için aynı özel ağ erişimini ayrıca sağlamak gerekir.

`npm run test:intake:live` yerel Supabase ve anahtarla çalışan Edge işlevi
üzerinden üç IMG örneğini işler. Varsayılan akışta üç ücretli özellik analizi yapabilir.
Önizlemeyi, aynı taslağın tekrarını, çift onayı ve kaydedilen JPEG'i doğrular.

`REQUIRE_CATALOG_GENERATION=1` yerel kesimi hata sayar. Faz 5'e kadar bu seçeneği kapalı tutun.
Ayrıca her önizlemeyi hem kaynak hem farklı kıyafetle sınamak için
`$env:VERIFY_CATALOG_PAIRS='1'` ile
`node --env-file=supabase/functions/.env --test tests/intake.live.mjs`
çalıştırın. Bu seçenek altı ek model çağrısı yapabilir. Testten sonra
`Remove-Item Env:VERIFY_CATALOG_PAIRS,Env:REQUIRE_CATALOG_GENERATION -ErrorAction SilentlyContinue`
ile seçenekleri kapatın.

### Gemini yapılandırması

Yerel model denemesi için `backend/` içinde, Git'in yok saydığı
`supabase/functions/.env` dosyasına yalnızca sunucuda kullanılacak
`GEMINI_API_KEY` değerini ekleyin. [Google AI Studio anahtarını](https://ai.google.dev/gemini-api/docs/api-key)
mobil uygulamaya veya Git'e eklemeyin.

`npm run test:model:live`, [testte](tests/model.live.mjs) adları belirtilen üç
`IMG_*.jpg` dosyasını EXIF ve yorumlar olmadan yeniden kodlayıp doğrudan
Gemini'ye gönderir. İki üst ve bir alt için kategoriyi ve baskın rengin
beklenen tonlardan biri olduğunu denetler. Klasöre eklenen diğer fotoğraflar
gönderilmez. Sentetik tişört ve iki sıralama testiyle birlikte en fazla altı
istek ücretli olabilir. Docker veya kullanıcı hesabı gerekmez.
Anahtar eksikse istek göndermeden hata verir.

Mobil uygulama için `npm start` yeterlidir. [Supabase](https://supabase.com/docs/guides/functions/secrets)
başlarken `supabase/functions/.env` dosyasını okur. Eski `.env.local` dosyanızı
aynı dizinde `.env` olarak yeniden adlandırın. Zaten bir `.env` varsa üzerine
yazmadan eksik anahtarı ekleyin. Çalışan serviste değişikliği uygulamak için
`backend/` içinde şu komutları çalıştırın.

```sh
npx supabase stop
npm start
```

Gerçek istekler ücretli olabilir. `npm test` eski istemci yüklemesini
ve eşzamanlı kota denetimini gerçek modele istek göndermeden sınar.
`node --test tests/model.test.mjs` örnek model yanıtlarıyla çevrimdışı çalışır.

Sunucu JPEG piksellerini yeniden kodlar ve [generateContent](https://ai.google.dev/api/generate-content)
üzerinden [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite)
modeline gönderir. Hesap ve taslak kimliği, dosya yolu ve EXIF bilgisi modele
gitmez. İstek ve yanıt gövdeleri uygulama günlüklerine yazılmaz.

24 saatlik taslak süresi yalnızca KombinAI için geçerlidir. Google'ın
[Gemini API koşullarına](https://ai.google.dev/gemini-api/terms) göre ücretsiz
hizmetlerde içerik ürün geliştirmede kullanılabilir ve insanlar tarafından
incelenebilir. Kişisel, hassas veya gizli bilgi içeren görseller kullanmayın.
Pilot öncesinde projenin ödeme durumunu ve veri kullanım koşullarını doğrulayın.

Fotoğraf analizi ve kombin sıralamasında model çağrısı en fazla 120 saniye sürer.
Mobil uygulama yükleme ve sunucu işlemleri için 25 saniye daha bekler.
PostgreSQL her hesap için
son 60 dakikada en fazla 20 denemeye izin verir. Yeniden analizler ve başarısız
denemeler de sayılır. Satır kilidi eşzamanlı isteklerin aynı hakkı kullanmasını önler.

| Durum | Sonuç |
| --- | --- |
| `ready` | [Şema](https://ai.google.dev/gemini-api/docs/structured-output) ve ortak etiket kurallarından geçen `labels` döner. Örnek olarak `{"name":"Mavi gömlek","category":"top","color":"blue","subtype":"shirt"}`. |
| `needs_retake` | Tek parça veya kategori ayırt edilemedi. Daha net bir fotoğraf seçin. |
| `invalid_category` | Model izin verilmeyen bir kategori döndürdü. |
| `retryable` | Anahtar eksik, servis yanıt vermedi, isteği reddetti veya çıktı doğrulanamadı. |
| `rate_limited` | Saatlik kota doldu. İlk denemenin üzerinden bir saat geçince tekrar deneyin. |

## Kombin sıralama

`npm run db:migrate` ile yerel kotayı ve sahiplik denetimini yükleyin.
[rank-outfits](supabase/functions/rank-outfits/index.ts) fotoğraf analiziyle
aynı sunucu anahtarını ve Gemini modelini kullanır. Gerçek model için yukarıdaki
`--env-file` komutuyla işlevleri başlatın. İstekler ücretli olabilir.

`POST /functions/v1/rank-outfits` için yayımlanabilir anahtarı, oturumun Bearer
belirtecini ve `Content-Type: application/json` başlığını gönderin. Gövde en fazla
16 KiB olabilir. Sürümü dolap görüntüsündeki metin biçiminde tutun.

```json
{
  "version": "7",
  "candidates": [
    { "code": "C1", "garmentIds": ["cfe7317e-8294-44d7-9f0b-d0d2c59b753e"] }
  ]
}
```

İsteğe bağlı `"context": { "weather": { "tempC": 9, "rain": true }, "event": "work", "style": "classic" }`
alanını gövdeye ekleyebilirsiniz. Her tercih bağımsızdır. Hava bilgisi yalnızca
−90 ile 60 °C arasında sayısal sıcaklık ve mantıksal yağış değeri içerir.
İl adı, kodu veya koordinat gönderilirse sunucu 400 döndürür.
10 °C altında kaban, 25 °C ve üzerinde dış giyimsiz aday, yağışta sandalet
yerine bot ve spor ayakkabı önceliklidir. Seçili parçalar korunur.
Her eşleşen parça bir puan alır. İş (`work`) gömlek ve pantolonu, günlük
(`daily`) tişört ve kot pantolonu, okul (`school`) kapüşonlu sweatshirt ve kot
pantolonu, davet (`occasion`) elbise veya bluz ve pantolonu öne çıkarır.
Eksik tür puan almaz. `rankingVersion` yoksa hava, etkinlik, stil, renk uyumu ve Gemini sırası
belirleyicidir. Model yanıtı eksikse sunucu ilk üçü doğrulanmış adaylardan
tamamlar. Boş veya eksik bağlamda mevcut sıralama geçerlidir.
Bilinmeyen alan veya etkinlik HTTP 400 döndürür.

Hibrit sıralama için gövdeye `"rankingVersion": 2` ekleyin. `version` yine
dolap sürümünü taşıyan metindir. Yalnız bu modda iki isteğe bağlı alan vardır.

- `"season": "winter"` için `spring`, `summer`, `fall` veya `winter` seçin.
  Hava varsa mevsim yok sayılır. Hava yoksa seçilen mevsime uyan her parça
  +1, uymayan −1, mevsim etiketi olmayan 0 puan alır. Seçim yoksa puan 0'dır.
- `"signalsByCode": { "C1": { "favorite": 80, "novelty": 60 } }` yalnız
  istekteki aday kodlarını kabul eder. İki puan da isteğe bağlıdır ve 0–100
  arası tamsayı olmalıdır. Eksik puan 50 sayılır. Geçersiz alanlar HTTP 400 döndürür.

Sunucu güncel dolap etiketleriyle sırasıyla hava veya mevsimi, etkinliği,
stili ve uyum puanını karşılaştırır. Eşitlikte daha az seçilen üst-alt çifti
veya tek parça önceliklidir. İlk üçü etkileyen eşitlikler için Gemini'ye en
fazla bir istek gider. Model yalnız geçici kodları ve onaylı parça etiketlerini
alır. Konum, geçmiş ve sinyaller gönderilmez. Model kapalıysa veya yanıt
eksikse sunucu kalan eşitlikleri sıralı parça kimlikleriyle çözer ve
`ready` yanıtında en fazla üç farklı adayı Türkçe gerekçeleriyle döndürür.

Her istekte 1–24 aday, benzersiz `C1`–`C24` kodları ve aday başına 1–5 farklı
parça kimliği kullanın. Sunucu etkin hesabı, sürümü ve tüm parçaların sahipliğini
doğrular. Bir üst ve alt veya tek parça gerekir. Aynı kategoriden ikinci parça
ve yalnız aksesuarıyla farklılaşan aday kabul edilmez.

Hesap, sürüm ve sahiplik doğrulandığında sunucu bir kota hakkı ayırır.
Bu aşamadan sonra kombin kurallarına uymayan bir istek de kotadan düşer.
Örneğin yalnızca bir üst içeren aday 400 döndürür ve modele ulaşmaz.

Sunucu eşlemeyi kendisi kurar. Modele kod, kategori, renk, biliniyorsa tür
ve hibrit modda onaylı `features` gider. Fotoğraf, serbest ad, hesap bilgisi, dolap sürümü ve kalıcı kimlikler
gönderilmez. Model renk ve günlük stil uyumuna göre sıralar.
[Yapılandırılmış çıktıda](https://ai.google.dev/gemini-api/docs/structured-output)
kısa Türkçe gerekçeler arasından seçim yapar. Sunucu kodu ve gerekçeyi yeniden
doğrular. Bilinmeyen kodları, tekrarları ve hatalı satırları eler.

| HTTP | Yanıt ve istemci davranışı |
| --- | --- |
| 200 | `{"status":"ready","results":[{"code":"C1","reason":"Tek parça günlük bir görünüm sunuyor."}]}` için ilk üç geçerli kodu yalnız aynı isteğin adaylarıyla eşleyin. |
| 200 | `rankingVersion` ve bağlam yoksa, anahtar eksikse veya model 120 saniyede geçerli sonuç vermezse `{"status":"fallback"}` döner. Güncel adaylarla temel öneriye geçin. Bağlam varsa sunucu eski sürümde de adayları hava, etkinlik, stil ve renge göre sıralar. |
| 200 | `{"status":"rate_limited"}` hesabın son 60 dakikada 40 denemeyi kullandığını bildirir. Temel öneriye geçin. Başarısız model çağrıları sayılır. Fotoğraf kotası ayrıdır. |
| 409 | Hesap etkin değil, sürüm değişti veya bir parça bu dolapta yok. Eski adayları bırakın ve dolabı yenileyin. Sunucu model çağrısından sonra da hesabı ve sürümü denetler. |
| 400, 401, 405, 413, 415, 503 | Sırasıyla geçersiz istek, oturum, yöntem, gövde boyutu, içerik türü veya servis hatası. |

İstemci seçim veya oturum değiştiğinde bekleyen yanıtı bırakmalıdır.
`node --test tests/ranking.test.mjs` sağlayıcı isteklerini ve örnek yanıtları
çevrimdışı sınar. `npm test` ayrıca yerel oturumları ve son kota hakkı için
eşzamanlı istekleri sınar. Bu testler Gemini'ye istek göndermez.

### Ortak uyum puanı

[`compatibility(items, signals?)`](supabase/functions/_shared/compatibility.ts)
cihazda ve sunucuda ağ erişimi olmadan çalışır. Mevcut sıralama akışına henüz
bağlanmadı. Hesap sahibinin stil tercihi bu puanın dışındadır (#54).

| Ölçüt | Ağırlık | Örnekler ve alt puanlar |
| --- | ---: | --- |
| Renk | 40 | Mavi + mavi 100, siyah + bej veya gri + mavi 85, yakın mavi + yeşil ve tamamlayıcı mavi + turuncu 75, diğer çok vurgulu paletler 65 |
| Parçalar arası stil | 20 | Spor + spor 100, farklı stiller 0 |
| Desen ve doku | 15 | Düz + çizgili veya pürüzsüz + fitilli 100, aynı belirgin desen veya doku 50, farklı belirgin desenler veya dokular 0 |
| Kalıp | 10 | Bol üst + dar alt 100, iki bol parça 0, iki normal veya dar parça 50 |
| Favori | 10 | `favorite` için 0–100 arasında tamsayı |
| Yenilik | 5 | `novelty` için 0–100 arasında tamsayı |

Renk paletinde bilinmeyen ve çok renkli parçalar sayılmaz. İkiden az bilinen
renk varsa puan 50 olur. Siyah, beyaz, gri, bej ve kahverengi nötrdür.
Diğer renkler vurgu sayılır. Karşılaştırılabilir stil, desen, doku, kumaş veya
kalıp yoksa iki veya daha fazla vurgu her zaman 65 alır. Böylece eski renk
sırası ve eşitlikleri korunur.

| Çift karşılaştırması | Kural |
| --- | --- |
| Desen ve doku | En az bir parça düzse desen 100, en az biri pürüzsüzse doku 100 alır. |
| Kumaş görünümü | Aynı görünüm veya örgü + denim 100, diğer çiftler 50 alır. Bu değer desen ve doku ortalamasına katılır. |
| Üst ve alt | Bol ve oversize aynı gruptadır. Dar ve normal diğer gruptadır. Üst ve alt yer değiştirince sonuç değişmez. |

Her parça çifti bir kez değerlendirilir. İki tarafta da bilinen değerler
karşılaştırılır. Her ölçütün ortalaması en yakın tamsayıya yuvarlanır.
Karşılaştırma yoksa veya kişisel sinyal geçersiz ya da eksikse 50 kullanılır.
Ağırlıklı toplam 100'e bölünmez. Tüm alt puanlar 50 ise sonuç 5000,
yalnız renk 100'e çıkarsa 7000 olur. Aralık 0–10000'dir.

Depo kökünde `node --test backend/tests/compatibility.test.mjs` ile sınayın.

## Fotoğrafı onaylama

`npm run db:migrate` ile onay işlevlerini yükleyin. Başarılı analizde sunucu
doğrulanmış etiketleri taslakta saklar. Aynı taslağa gelen tekrar istekleri
ilk hazır kartı döndürür. Yalnızca sunucu analiz sonucu yazabilir.

`POST /functions/v1/photo-intake?action=confirm&draftId=<UUIDv4>` aynı oturumu
kullanır. Gövdesiz istek taslağın etiketlerini onaylar. Düzeltme için
`application/json` gövdesinde `name`, `category`, `color`, `subtype` gönderin.
İsteğe bağlı `features` gönderilmezse analizdeki özellikler korunur.
Kategori değiştiğinde önceki kalıp devralınmaz.
Ad ve kategori zorunludur. Bilinmeyen renk `unknown`, tür `null` olabilir.
Renk ve tür eski kodları veya büyük harfle başlayan Türkçe etiketleri kabul eder.
Etiketler en fazla 60 karakterdir. Harf ve rakam grupları tek boşluk veya
kısa çizgiyle ayrılabilir. Örneğin `Kum Beji` ve `Eşofman Altı` saklanabilir.
Geçersiz etiketler 400, erişilemeyen veya hazır olmayan taslak 404 döndürür.

İlk onay etkin hesabı ve taslağı kilitler. Süresi dolmamış, yüklenmiş ve
kategorisi belirlenmiş taslaktan tek parça oluşturur. Yanıt
`{ draftId, status: "confirmed", garment }` biçimindedir. Tekrarlar aynı
kaydı döndürür. Fotoğrafın özel depodaki yolu korunur. Onay modeli çağırmaz.

Yerel doğrulama için [pantolon fotoğrafını](tests/IMG_20261223_134303_507.jpg) seçin.
**Analiz et** sonrasında **Alt** görünmelidir. **Dolaba kaydet** ile onaylayın.
Dolabı yenilediğinizde aynı fotoğraflı tek kart görünmelidir.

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
