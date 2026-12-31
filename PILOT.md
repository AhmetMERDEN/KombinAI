# Android pilot kabulü · 24 Aralık 2026

[#23](https://github.com/AhmetMERDEN/KombinAI/issues/23) için boş dolaptan ilk öneriye kadar akış
emülatörde tamamlandı. **Pilot onayı bekliyor.** Gerçek posta teslimatı ve pilot projesinin
veri ayarları doğrulanmadı. Fiziksel cihaz yerine emülatör kullanıldı.

## Test ortamı

- Android Studio emülatörü `sdk_gphone64_x86_64`, Android 16, 1080 × 2400.
- KombinAI 1.0.0, Expo Go 58.0.7, [yerel Supabase ve Mailpit](README.md#yerel-supabase-ve-mailpit).
- Gemini 3.1 Flash-Lite. Sunucu anahtarıyla canlı analiz ve sıralama.
  Galerideki örnekler [backend/tests](backend/tests) dizininden alındı.

## Kabul senaryoları

| Adım | Emülatörde gözlenen sonuç |
| --- | --- |
| Yeni adresle kod iste ve Mailpit kodunu doğrula. | Geçti. Dolabım 0 parça ile açıldı. |
| Parça ekle ekranında açıklamayı incele. | Geçti. Önceki açıklamayı kapatan hesapta [yeni metin](frontend/screenshots/issue-23-notice.png) göründü. |
| Kamera izni kapalıyken çekimi dene, izin verip tekrar çek. | Geçti. Ayarlar ve galeri yönlendirmesi çıktı. İzin sonrası emülatör kamerasının çekimi önizlendi. Kamera görüntüsü modele gönderilmedi. |
| Galeriden önce `IMG_20261223_134303_507.jpg`, sonra `IMG_20261223_134244_027.jpg` seç. Her birini analiz et ve düzenlemeden kaydet. | Geçti. Siyah kot pantolon (alt) ve beyaz sweatshirt (üst) ayrı kartlarda göründü. |
| Beyaz sweatshirt kartından **Bu parçayla kombin öner** seç. | Geçti. Tek öneride seçilen üst ve siyah kot vardı. Gerekçe “Açık ve koyu renkler birbirini öne çıkarıyor.” |
| Favoriye ekle, çıkış yap ve yeni kodla aynı hesaba gir. | Geçti. Favoriler iki fotoğrafı aynı kombin içinde gösterdi. İkinci oturum aynı emülatörde açıldı. |
| Dolap yüklüyken Wi-Fi ve mobil veriyi kapat, yenile ve öneri iste. Bağlantıyı açıp tekrar dene. | Geçti. Ağ yokken fotoğraflı temel öneri ve favori yükleme uyarısı göründü. Tekrar denemede model gerekçesi döndü. Favorilerin ayrı yenileme düğmesi var. |
| `IMG_20261223_134203_144.jpg` merkezinden sağ alta doğru 256 × 256 piksellik kumaş kesitini `IMG_23_detail.jpg` olarak analiz et. | Geçti. Tek parça seçilemediği bildirildi. Tekrar deneme ve yeniden çekim sunuldu. Kaydetme düğmesi yoktu. |
| Hesabı silmekten vazgeç, ardından silmeyi onayla. | Geçti. Onaydan sonra giriş ekranı açıldı. İki deneme hesabı da `deleting` durumundaydı ve her biri için tek temizlik işi vardı. Bu hesapların kalıcı temizliği ayrıca gözlenmedi. |

## Otomatik doğrulama

24 Aralık çalıştırmasında `backend/` içinde `npm run test:model:live` üç özgün IMG dosyasının
kategori ve renk kontrollerini geçti (iki üst, bir alt). İlk kısıtlı ağ denemesi yanıt alamadı.
Ağ erişimiyle üçü de aynı çalıştırmada geçti. Kesit testi ayrıca mobil uygulamada yapıldı.

- `backend/` içinde `npm test` 22/22, `npm run test:db` 92/92 geçti. `npm run db:lint` hata bulmadı.
- `frontend/` içinde `npm test` 117/117 geçti. `npm run lint` ve `npm run typecheck` başarılı.

## Pilot öncesi açık kontroller

- [ ] Yetkili pilot ortamında harici test posta kutusuna kodun ulaştığını ve girişin çalıştığını doğrula.
- [ ] Pilot sunucusundan IMG örnekleriyle analiz ve sıralamayı tekrarla.
- [ ] Pilot projesinin faturalandırma, veri paylaşımı ve saklama ayarlarını doğrula.
  [Gemini koşulları](https://ai.google.dev/gemini-api/terms) hizmet türüne göre veri kullanımını ayırıyor.
  [Kötüye kullanım politikası](https://ai.google.dev/gemini-api/docs/usage-policies) istem, bağlam ve yanıtlar
  için 55 günlük saklama süresi belirtiyor. Ekrandaki 24 saat yalnızca KombinAI taslağına ait.
  Pilot ayarlarıyla metni karşılaştır ve sonucu tarih ile kaydet.
- [ ] #23'ün fiziksel Android koşulu için yukarıdaki adımları telefon modeli, Android ve uygulama sürümüyle kaydet.
  İkinci cihazda favoriyi aç ve silme sonrasında erişimi kontrol et.

Emülatörde yeniden üretilebilen ürün hatası görülmedi. Başarısız her adım için beklenen ve gözlenen
sonucu ayrı GitHub kaydına yazıp ilgili satıra bağla. Kritik hataları yeniden sınamadan pilotu onaylama.
Yayın öncesi iOS kabulü [#25](https://github.com/AhmetMERDEN/KombinAI/issues/25) üzerinden izlenir.

## #85 · Kör tercih karşılaştırması

Bu çalışma #23 ilk kullanım pilotundan bağımsızdır. 27 Aralık 2026 tarihli kör karşılaştırmanın
anonim toplamları aşağıdadır.

| Katılımcı | Eski yöntem | Hibrit yöntem | Beraberlik |
|---:|---:|---:|---:|
| 1 | 0 | 1 | 0 |

Günlük kullanım için aynı sentetik dolaptan iki yöntemin ilk üç önerisi metin olarak sunuldu.
Dolapta sırasıyla mavi, kırmızı ve yeşil tişörtler, bej, mavi ve siyah pantolonlar ve
beyaz spor ayakkabı vardı. Seçili parça, hava bilgisi ve kişisel sinyal kullanılmadı.
Eksik liste, görüntüleme hatası veya yarım oturum bildirilmedi.

Tek katılımcı ve tek dolapla sonuç genellenemez. Gösterim sırası dengelenemedi.
Sonraki bağımsız katılımcıya aynı listeler ters sırada sunulmalı.
[Otomatik yakalama oranı](VERIFICATION.md) kullanıcı oyu sayılmaz.

1. Her katılımcıya tek karşılaştırma sun. Aynı dolap anlık görüntüsü, seçili parça ve bağlamla
   eski aday üreticisinin (`293ef70`) ve hibrit yöntemin ilk üç
   önerisini hazırla. Kişisel sinyalleri ve ağ çağrılarını kapat. İki listeyi aynı görsel
   düzenle göster. Yöntem adlarını, puanları ve açıklamaları gizle.
2. Uygulayıcı, `frontend/src/outfits/benchmark.ts` içindeki `blindPair(i, eski, hibrit)`
   ile yalnız A ve B listelerini gösterir. Her dolap ve bağlam için tamamlanan yanıtları
   sıfırdan say. Çift sırada önce eski, tek sırada önce hibrit gelir. Mümkünse çift sayıda
   yanıt topla. “Hangisini giymeyi tercih edersiniz?” sorusuna A, B veya eşit yanıtını al.
3. Her grup için gösterim sırasındaki yanıtları `summarizeVotes(['A', 'B', 'tie'])`
   biçiminde işle (örnek girdi). Grup toplamlarını birleştir. Yalnız katılımcı, eski,
   hibrit ve eşit sayılarını yayımla. Kimlik, fotoğraf veya tekil oy saklama.
4. Aynı listeler de oylanabilir. Eksik listeyi, görüntüleme hatasını ve yarım oturumu oy
   sayma. Her birini ayrı sayıp nedenini yaz. Örneklem büyüklüğünü, sıra dengesizliğini
   ve temsil edilmeyen kullanım koşullarını belirt.

## #106 · Fotoğraf Stüdyosu karşılaştırma kümesi · 30 Aralık 2026

[Üretici](backend/segmenter/dataset.py) aynı ürün kodlarıyla 100 sentetik JPEG ve
`manifest.json` oluşturur. Özel fotoğraf okumaz. Python 3.12 ve Pillow 12.2.0 ile
depo kökünden çalıştır. Çıktı için henüz var olmayan bir dizin seç.

```sh
python -m pip install Pillow==12.2.0
python -m unittest discover -s backend/segmenter -p "test_dataset.py"
python backend/segmenter/dataset.py ../kombinai-pilot-106
```

Her satırın `product_id` değeri dosya adının uzantısız halidir. Aynı kodu yeniden
kullanma. #107 ölçümleri boyunca aynı çıktıları ve küme ayrımını koru.

| Kategori (`category`) | Düz zemin (`flat_lay`) | Askı (`hanger`) |
| --- | --- | --- |
| Üst (`top`) | SYN-001–010 | SYN-011–020 |
| Alt (`bottom`) | SYN-021–030 | SYN-031–040 |
| Tek parça (`one_piece`) | SYN-041–050 | SYN-051–060 |
| Dış giyim (`outerwear`) | SYN-061–070 | SYN-071–080 |

Her kategori ve çekim modu (`mode`) için ilk beş ürün geliştirmeye
(`split=development`), sonraki beş değerlendirmeye (`evaluation`) ayrılır.
Her beşlide iki düzgün (`defect=none`) ve üç eğik (`tilt`) çekim vardır.
SYN-081–100 ayrı zor örneklerdir (`hard`). Kadrajdan taşan ürün (`incomplete`),
desen (`pattern`), kalın askı (`hanger`) ve asimetrik kesim (`asymmetry`) için
dörder, ayakkabı (`footwear`) ve aksesuar (`accessory`) için ikişer örnek bulunur.
Sentetik çizimler gerçek kumaş ve kamera koşullarını temsil etmez.

### Kamera rehberi · [#112](https://github.com/AhmetMERDEN/KombinAI/issues/112)

Android emülatöründe Expo Go ve geçici bir test ekranıyla doğrulandı.
Aynı eğimde düz zemin modu “Telefonu yatay tutun”, [askı modu](frontend/screenshots/issue-112-hanger.png)
“Telefon dik” gösterdi. Mod değişince “Tek parça” şablonu korundu.
Sensörün kullanılamadığı senaryoda (`isAvailableAsync` için `false` taklidi)
genel kadraj yönlendirmesi çıktı. Manuel çekimden dönen JPEG önizlemesinde rehber görünmedi.

Fiziksel Android ve iOS pilotunda iki modu aynı eğimde karşılaştırın.
Yataydan 0° ve 90° hedefleri için başlangıç toleransı ±5°.
Üst, alt, tek parça ve dış giyimin ayrı şablonlarını kontrol edin.
Ayakkabı ve aksesuar genel çerçeveyi kullanmalı. Sensör verisi bir saniye
kesildiğinde hizalama bildirimi kalkmalı. Çekim hâlâ çalışmalı.
Çıktı JPEG’inde şablon, simge ve metin bulunmadığını doğrulayın.

### Referans donanım

- Yerel işlem CPU’su Intel Core i5-11400H @ 2.70 GHz.
- Android referansı kurulu `Pixel_8` emülatörü, Android 16 (API 36),
  Google Play x86_64, 4 sanal çekirdek, 2048 MB RAM, 1080 × 2400.
  İki yerel profil aynı donanıma sahip. Karşılaştırmalarda `Pixel_8` kullan.
- Fiziksel Android pilotunda erişilebilir en düşük performanslı cihazın modelini
  ve Android sürümünü kaydet. Emülatör sonuçları fiziksel cihaz kabulü için yeterli değildir.
- iOS cihazı veya simülatörü bulunmadığı için iOS doğrulaması son pilot aşamasına
  ([Faz 6 · #121](https://github.com/AhmetMERDEN/KombinAI/issues/121)) ertelendi.
  Önceki fazlar Android emülatörüyle ilerler. Son aşamada erişilebilir en düşük
  performanslı iPhone modelini ve iOS sürümünü kaydedip pilot kontrollerini çalıştır.

### Canlı kalite rehberi · #117

`npm --prefix frontend test -- quality.test.tsx` ile sentetik kareleri sınayın.
[Geliştirme derlemesinde](README.md) canlı kategori ve hız sayacını açın.
Otomatik modda 60 saniye boyunca çekim yapmayın. Her referansta en az 180
güncelleme beklenir. Sayaç aynı uyarının yeni kareyle tekrar değerlendirilmesini
de içerir. Sensör güncellemeleri ve geçersiz kareler sayılmaz.

31 Aralık 2026 tarihli kıyafetsiz ölçümde geçici test girişi doğrudan
`StudioCamera` bileşenini açtı. Infinix X6833B (Android 13) üzerinde
225 güncelleme ölçüldü (3,75 Hz). Android 16 x86_64 emülatöründe
[223 güncelleme ölçüldü](frontend/screenshots/studio-quality.png) (3,72 Hz).
Bu sonuçlar gerçek kıyafet doğruluğunu veya ikinci fiziksel cihazı kapsamaz.

- [ ] #116 için gerçek kıyafetle üç tutarlı tahminden sonra şablonu doğrulayın.
  İki ürün gösterin, sonra manuel kategori seçin. Seçim korunmalı.
- [ ] Düz zeminde ve askıda karanlık, ters ışık, kesik kol, sallanma,
  bulanıklık ve sensör kaybını ayrı ayrı ve birlikte deneyin. Tek simge ve
  tek uyarı görünmeli. Hatalı durumda **Çekime hazır** görünmemeli.
- [ ] Sonuç 500 ms, eğim 1 saniye kesilince hazır bildiriminin kalktığını
  kontrol edin. Sekiz ardışık geçersiz veya 300 ms'den yavaş örnekte ya da
  2 saniye yanıtsız istekte manuel rehbere dönmeli. **Çek** çalışmalı.

48 × 64 parlaklık ızgarasındaki kenarlar netliği, ardışık kare farkı hareketi,
zemin ve merkez parlaklığı ters ışığı yaklaşık olarak gösterir. Beyaz zeminde
siyah kumaş, yoğun desen veya gölge yanlış uyarıya yol açabilir.
