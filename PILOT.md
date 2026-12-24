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
