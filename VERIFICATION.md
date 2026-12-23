# MVP doğrulaması · 23 Aralık 2026

[#22](https://github.com/AhmetMERDEN/KombinAI/issues/22) için [yerel kurulum](README.md#yerel-supabase-ve-mailpit)
Windows'ta temiz bir Git kopyasında sınandı. Node.js 24.14.1, npm 11.11.0,
Docker Engine 29.10.1 ve Supabase CLI 3.7.0 kullanıldı.

Mevcut yerel verileri korumak için geçici kopyada proje adı `kombinai22`,
portlar 55321–55324 olarak ayarlandı. Test ve mobil ayar betiklerindeki yerel
adresler de bu portlara uyarlandı. Depodaki varsayılanlar değişmedi.
Canlı test, sunucu anahtarının bulunduğu çalışma dizininde çalıştı.

## Komut sonuçları

| Dizin | Komut | Sonuç |
| --- | --- | --- |
| backend | `npm ci --ignore-scripts` | Geçti |
| backend | `npm start`, `npm run db:migrate` | 10 migration uygulandı, bekleyen kalmadı |
| backend | `npm run db:lint` | Şema hatası yok |
| backend | `npm run test:db` | 8 dosyada 92/92 geçti |
| backend | `npm test` | Mailpit, Storage, Edge ve model testleri 22/22 geçti |
| backend | `npm run mobile:env -- --android` | Mobil ortam dosyası oluştu |
| frontend | `npm ci --prefer-offline` | Geçti. npm 20 orta, 5 yüksek risk bildirdi |
| frontend | `npm run lint`, `npm run typecheck` | İkisi de geçti |
| frontend | `npm test` | 7 Jest paketinde 117/117 geçti |
| frontend | `npx expo-doctor` | Expo 58.1.5 ve jest-expo 58.0.18 güncellemesi sonrası 20/20 geçti |
| frontend | `npx expo export --platform android --max-workers 2` | Android paketi üretildi |

Android emülatörü ADB'de göründü. Etkileşimli cihaz testi yapılmadı.
iOS Simulator için macOS gerekir. npm uyarıları bu çalışmada giderilmedi.

## Kritik senaryolar

| Kontrol | Doğrulanan sonuç | Test dosyaları |
| --- | --- | --- |
| Fotoğraf erişimi | Aktif sahip JPEG'i indirir. Diğer hesap ve oturumsuz istemci indiremez. | `photos.test.sql`, `photos.test.mjs` |
| Çift kayıt | Çift dokunma, eşzamanlı onay ve tekrar aynı taslaktan tek parça üretir. | `photoIntake.test.tsx`, `photos.test.mjs`, `confirm.test.sql` |
| Eski sonuç | Önceki seçimin geç yanıtı yeni kombini değiştirmez. Sunucu eski dolap sürümünü reddeder. | `OutfitScreen.test.tsx`, `ranking-api.test.mjs` |
| Zaman aşımı | Benzetilmiş model hatasında analiz yeniden denenebilir. Sıralama temel öneriye döner ve istemci geç yanıtı yok sayar. | `model.test.mjs`, `ranking.test.mjs`, `OutfitScreen.test.tsx` |
| Hesap silme | Sahibin tüm oturumlarında erişim kapanır. Tek iş oluşur. Temizlik fotoğrafları, Auth kullanıcısını ve bağlı kayıtları kaldırır. | `delete-account.test.mjs`, `cleanup-media.test.mjs` |

## Canlı Gemini

`backend/` içinde `npm run test:model:live` doğrudan Gemini'ye istek gönderdi.
`IMG_20261223_134203_144.jpg` ve `IMG_20261223_134244_027.jpg` üst olarak tanındı.
`IMG_20261223_134303_507.jpg` için ilk çağrıda HTTP yanıtı alınamadı.
Aşağıdaki tekil tekrarda alt kategorisi ve renk kontrolü geçti.
Üç görselin tamamı toplam dört denemede doğrulandı.

```sh
node --env-file-if-exists=supabase/functions/.env.local --test --test-name-pattern=134303_507 tests/model.live.mjs
```
