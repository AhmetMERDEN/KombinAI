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

## #85 · Hibrit aday ölçümü · 27 Aralık 2026

Temiz kopyada `npm --prefix frontend ci` sonrasında PowerShell ile raporu üretin.

```powershell
$env:REPORT_QUALITY = '1'
npm --prefix frontend test -- candidateQuality
Remove-Item Env:REPORT_QUALITY
```

#81'de saklanan eski kısa listeleri ve güncel en fazla 24 adayı aynı tam taramayla
karşılaştırdık. Her iki tarafta aynı sabit parça, boş bağlam, mevsimsiz ve kişisel
sinyalsiz puanlama kullanıldı. Aksesuar değişimi ayrı kombin sayılmaz. Payda en fazla
üç geçerli referanstır. Hücreler yakalanan / referans sayısını gösterir.

| Sentetik dolap | Eski | Hibrit |
|---|---:|---:|
| minimal pair | 1/1 | 1/1 |
| single dress | 1/1 | 1/1 |
| two dresses | 2/2 | 2/2 |
| ties | 2/3 | 3/3 |
| legacy labels | 3/3 | 3/3 |
| optional coats | 2/3 | 3/3 |
| optional accessories | 3/3 | 3/3 |
| mixed bases | 1/3 | 3/3 |
| fixed top02 | 1/3 | 3/3 |
| fixed bottom01 | 1/3 | 3/3 |
| fixed one_piece03 | 1/3 | 3/3 |
| fixed footwear05 | 3/3 | 3/3 |
| fixed outerwear04 | 2/3 | 3/3 |
| fixed accessory02 | 1/3 | 3/3 |
| late strong pair | 2/3 | 3/3 |
| large | 0/3 | 3/3 |
| many shoes | 3/3 | 3/3 |
| style | 2/2 | 2/2 |
| fit | 2/2 | 2/2 |
| pattern | 2/2 | 2/2 |
| **20 dolabın eşit ağırlıklı ortalaması** | **%71,67** | **%100** |

`empty`, `missing bottom` ve `deleted anchor` için referans yoktu. Bu üç durum
ortalama dışında kaldı. %95 hedefi aşıldığı için ara aday sınırı 8 kaldı.
Sabit parça örnekleri aynı dolabı paylaşır. Sonuç gerçek kullanıcı tercihini veya
farklı hava ve kişiselleştirme koşullarını ölçmez. Kör çalışma [PILOT.md](PILOT.md) içinde.

### Fiziksel Android

Infinix X6833B, Android 13, X6833B-H894FH-T-TR-231009V2719, KombinAI 1.0.0,
Expo Go 58.0.7, SDK 58, Hermes geliştirme derlemesi. İlk denemede süre serisi
tamamlanmadı. Büyük dolapta tek üretim 19.400 Türkçe küçük harf dönüşümü
yapıyordu. Sabit renk adlarını modül yüklenirken dönüştürdük.

Geçici kopyada `frontend/index.ts` içeriğini aşağıdaki kodla değiştirin.
`frontend` içinde `adb reverse tcp:8096 tcp:8095` ve
`npx expo start --localhost --port 8095` çalıştırın. Fiziksel telefonda Expo Go
ile `exp://127.0.0.1:8096` adresini açın. Birden çok cihaz bağlıysa `adb -d` kullanın.

```ts
import { registerRootComponent } from 'expo';
import { createElement, useEffect, useState } from 'react';
import { Text } from 'react-native';
import { measureCandidates } from './src/outfits/benchmark';

function Benchmark() {
  const [report, setReport] = useState('Benchmark #85');
  useEffect(() => {
    const timer = setTimeout(() => {
      const result = JSON.stringify(measureCandidates());
      console.log('H11', result);
      setReport(result);
    }, 2000);
    return () => clearTimeout(timer);
  }, []);
  return createElement(Text, { style: { margin: 48 } }, report);
}
registerRootComponent(Benchmark);
```

20 üst × 10 alt × 5 ayakkabı × (4 ceket + ceketsiz) = 5.000 olasılık.
Beş ısınma turundan sonra yalnız yerel aday üretimi ölçüldü. Ağ ve ekran çizimi
hariçtir. 30 sürenin artan sırada 29'uncusu **199,27 ms** oldu (hedef ≤ 500 ms).
Tek cihaz ve tek derleme için ölçüm sırasındaki süreler (ms, iki ondalığa yuvarlandı) aşağıdadır.

```text
214.55 107.87 78.02 173.94 101.13 80.39 179.35 89.53 77.25 97.95
76.75 139.13 199.27 189.65 174.44 83.31 94.58 172.64 77.50 88.94
85.94 78.31 184.45 87.86 78.72 96.76 77.41 98.66 79.20 96.02
```

### Otomatik kontroller

İlk kabul testi `benchmark.ts` bulunmadığı için başarısız oldu. Renk dönüşümü
testi de iyileştirme öncesinde 39 çağrı sınırını aştı. Son sürümde temiz kopyada
`npm --prefix frontend test` 185/185 geçti. `npm --prefix frontend run typecheck`
ve `npm --prefix frontend run lint` başarılı. Paylaşılan puanlama kodu için
`npm --prefix backend test` 63/63 geçti.
