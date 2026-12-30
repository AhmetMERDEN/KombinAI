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

## #107 · Fotoğraf Stüdyosu referans ölçümü · 30 Aralık 2026

[Ölçüm aracı](backend/segmenter/benchmark.py) [#106 kümesini](PILOT.md#106--fotoğraf-stüdyosu-karşılaştırma-kümesi--30-aralık-2026)
kullanır. Sabit manifestin SHA-256 değeri
`42e1ba19c0b75c9c98d9b6ad7f8580584c4a0b1e087dcd476865128009839b71`.
40 geliştirme, 40 değerlendirme ve 20 zor örneğin tümünü koru. Sonuçları açmadan
önce belirlenen tercih paydası yalnızca `evaluation` içindeki 24 `tilt` örneğidir.
En az %60 (15/24) yeni tercihi ve 100 üründe sıfır kritik değişiklik gerekir.
Eşitlikler ve başarısız çiftler kazanım getirmez. Paydası sıfır olan grupta
`preference=null` ve `passed=false` döner.

### Mevcut flat_lay

`5dd7c5a` sürümünde Intel Core i5-11400H, Docker Linux, Python 3.12.16,
ONNX Runtime 1.23.2 (CPU, iki iş parçacığı), NumPy 2.2.6 ve Pillow 12.2.0
kullanıldı. Model yüklendikten sonra ön ısıtma yapmadan sırayla 100 kez
`segment(body, framed=True)` çağrıldı. JPEG çözme ve kodlama dahil, disk,
kusur denetimi ve ağ hariç toplam 145,117 sn, ilk çağrı 1,373 sn,
sıralı 95. süre **1,698 sn** (hedef ≤12 sn). Model yükleme ve denetimler
dahil süreç tepe RSS değeri 700384 KiB (684 MiB). Telefon bekleme süresi ölçülmedi.

| Kategori | Mod | Katalog çıktısı / tümü | Hata | Eğiklik kaldı / eğik değerlendirme | Ek düzeltme / tümü |
| --- | --- | ---: | ---: | ---: | ---: |
| top | flat_lay | 13/13 | 0 | 3/3 | 0/13 (%0) |
| top | hanger | 11/11 | 0 | 3/3 | 0/11 (%0) |
| bottom | flat_lay | 10/10 | 0 | 3/3 | 0/10 (%0) |
| bottom | hanger | 14/14 | 0 | 3/3 | 0/14 (%0) |
| one_piece | flat_lay | 13/13 | 0 | 3/3 | 0/13 (%0) |
| one_piece | hanger | 11/11 | 0 | 3/3 | 0/11 (%0) |
| outerwear | flat_lay | 10/10 | 0 | 3/3 | 0/10 (%0) |
| outerwear | hanger | 14/14 | 0 | 3/3 | 0/14 (%0) |
| footwear | flat_lay | 2/2 | 0 | 0/0 | 0/2 (%0) |
| accessory | flat_lay | 2/2 | 0 | 0/0 | 0/2 (%0) |
| **Toplam** | | **100/100** | **0** | **24/24** | **0/100 (%0)** |

Referans yalnızca katalog çerçevesini uygular. Ek geometrik düzeltme yoktur.
Sentetik ürünlerde alt kenarın x=380 ve x=520 sütunlarındaki yükseklik farkı
≥10 piksel ise eğiklik sayıldı. Geliştirmede de 24/24 eğiklik kaldı.
`audit` ölçülemeyenleri `None` olarak ayırır. Kaynak kumaş rengine kanal
başına ±25 yakın piksellerin alanında %10'u aşan kayıp veya artış 0/96.
Düşük kontrast nedeniyle iki ayakkabı ve iki aksesuar bu ölçümün dışında.
Bu kontroller gerçek kumaş, logo ve kesim doğruluğunu kanıtlamaz.

### Tekrar çalıştırma

Depo kökünde PowerShell, Docker ve yerel Pillow 12.2.0 kullan.
Her yeni referans için boş dizin seç. Sonraki sürümlerde aynı `input` ve
`old` dizinlerini koru. `old/metrics.json` her çağrının süresini ve durumunu içerir.

```powershell
python -m unittest discover -s backend/segmenter -p "test_benchmark.py"
docker build -t kombinai-photo-kombinai-segmenter backend/segmenter
$out = Join-Path $env:TEMP 'kombinai-107-run'
New-Item -ItemType Directory -Path $out
docker run --rm --network none -v "${PWD}/backend/segmenter:/src:ro" -v "${out}:/data" -e PYTHONPATH=/src kombinai-photo-kombinai-segmenter:latest sh -ec 'python -B /src/dataset.py /data/input && python -B /src/benchmark.py measure /data/input /data/old'
python backend/segmenter/benchmark.py audit "$out/input" "$out/old"
```

### Kör tur

1. Adayın aynı CPU'da ürettiği JPEG'leri aynı ürün adlarıyla `new` dizinine koy.
   `new/applied.json` içinde 100 kodun her biri için ek dönüşümün gerçekten
   uygulanıp uygulanmadığını kaydet (`{"SYN-001": true, "SYN-002": false, ...}`).
   Güvenli geri dönüşte çıkan JPEG'i koru ve `false` yaz. Eksik veya okunamayan
   çıktı başarısız çift sayılır.
2. `python backend/segmenter/benchmark.py prepare "$out/input" "$out/old" "$out/new" "$out/round"`
   çalıştır. Yalnızca `round/sheets` dizinini iki bağımsız kişiye göster.
   Her kart soldan sağa orijinal, A, B sırasındadır. Ürün başına rastgele
   atanan tarafı içeren `key.json` oylar kesinleşene kadar kapalı kalır.
3. Her kişi ayrı `ballot.json` kopyasında `vote` alanına `A`, `B` veya `tie`
   yazar. Orijinale göre kritik ürün değişikliklerini ilgili tarafın listesine
   ekler. Örnek kayıt `{"vote":"A","A":[],"B":["logo"]}`.
   Kopyaları `round/1.json` ve `round/2.json` olarak kaydet.
   Ayrışan kartları önceki oyları göstermeden üçüncü kişiye ver.
   Kararı `round/3.json` dosyasına kaydet. Ayrışma yoksa `{}` kullan.
4. `python backend/segmenter/benchmark.py score "$out/round"` çalıştır.
   Üçüncü oy ayrışmayı çözer. Herhangi bir değerlendiricinin yeni tarafta
   bildirdiği kritik değişiklik kabulü engeller. Rapor kategori ve mod başına
   `wins/eligible`, `applied/total`, oranlar, hata ve kritik ürün sayılarını verir.

Kontrol turunda aynı 100 JPEG iki tarafa kondu. Sentetik eşitlik oylarıyla
0/24 kazanım ve `passed=false` doğrulandı. Yeni sürüm ve gerçek insan oyları
henüz yok. Tercih hedefi ve kritik değişiklik kabulü açık.

## #110 · Işık ve hafif kırışıklık düzeltmesi · 30 Aralık 2026

`server.RELIGHT_ENABLED = False` kalır. Yalnızca ölçüm sürecinde açılan
`relight`, `/flat-lay` için kadrajdan önce çalışır. 5×5 çevrede maske
güveni ve renk aralığını denetler. Baskın kumaş güvenilir alanın yarısını
aşmazsa önceki görüntüyü korur. Yumuşak gölgelerde üç kanala aynı miktarı
ekler veya çıkarır (en fazla 8/255). Dikiş, baskı, doku ve derin kıvrım
koruması renk ve kontrast tahminine dayanır.

`python -m unittest discover -s backend/segmenter -p "test_lighting.py"`
ile 7 test geçti. Aynı sentetik SYN-001 kalıbında düz renk, kot dokusu,
çizgiler ve yazılı tişört piksel düzeyinde değişmedi. Gölgeli beyaz tişörtte
gölge merkezi aydınlandı, arka plan aynı kaldı. Ayrı ince dokuma örneğinde
komşu piksel farkı 6/255 olarak korundu.

### Faz 0 sonucu

#107 ile aynı Intel Core i5-11400H ve aynı manifest kullanıldı. Docker'da
ısınma turu olmadan 100/100 JPEG üretildi. İlk çağrı 1,602 sn, toplam
157,860 sn, p95 **1,691 sn** (hedef ≤12 sn), tepe RSS 684380 KiB.
Renk alanı 96 örnekte ±%10 sınırında kaldı. Dört örnekte kontrast
yetersizdi. Kadraj sonrası 24 eğik değerlendirme örneğinde eğiklik kalmadı.

Işık düzeltmesi yalnızca SYN-015'te uygulandı (1/100). Tercih paydasındaki
24 örneğin hiçbirinde uygulanmadı. Sabit kümede etiketli kusur eğikliktir.
Bu nedenle bu tur ışık iyileşmesini göstermez. 100 kör karşılaştırma kartı
hazırlandı. Bağımsız oylar olmadan ≥15/24 tercih ve 100 üründe sıfır kritik
değişiklik doğrulanamadı. Yalnızca süre eşiği geçti. Özellik kapalı kalır.

### Ölçümü tekrarlama

#107'de saklanan girdileri ve eski JPEG'leri kullan. Aşağıdaki örnekte
`$baseline` bu iki dizinin üst klasörüdür. Her turda boş bir çıktı yolu seç.

```powershell
docker build -t kombinai-segmenter:issue-110 backend/segmenter
$baseline = Join-Path $env:TEMP 'kombinai-107-baseline'
$out = Join-Path $env:TEMP 'kombinai-110'
$inputDir = Join-Path $baseline 'input'
New-Item -ItemType Directory -Path $out | Out-Null
@'
from pathlib import Path
import benchmark, server
source, dest = Path('/input'), Path('/data/new')
server.RELIGHT_ENABLED = True
original = server.relight
flags = []
def track(image, alpha):
    result = original(image, alpha)
    flags.append(result is not image)
    return result
server.relight = track
benchmark.measure(source, dest)
rows = benchmark.read_json(dest / 'metrics.json')['rows']
benchmark.write_json(dest / 'applied.json', {r['product_id']: flag and not r['failed'] for r, flag in zip(rows, flags, strict=True)})
'@ | docker run --rm -i --network none -v "${PWD}/backend/segmenter/benchmark.py:/app/benchmark.py:ro" -v "${inputDir}:/input:ro" -v "${out}:/data" kombinai-segmenter:issue-110 python -B -
python backend/segmenter/benchmark.py audit "$baseline/input" "$out/new"
python backend/segmenter/benchmark.py prepare "$baseline/input" "$baseline/old" "$out/new" "$out/round"
```

`applied.json`, kadrajdan önce en az bir pikseli değişen ve JPEG üreten
örnekleri işaretler. #107'deki kör turu `$out/round` üzerinde tamamla.
#107 ile karşılaştırma #109 kadraj değişikliklerini de içerir.

## #115 · Kol, omuz ve paça hizalama

`GEOMETRY_ENABLED = False` varsayılandır. Işık ayarından bağımsızdır.
Her taraf en çok ürün yüksekliğinin %2'si ve 12 piksel kadar kayabilir.
RGB ve alfa aynı kaynak piksellerini kullanır. Güvenilir eşler yoksa,
kumaş içinde belirgin renk geçişi varsa, alan %1'den fazla değişirse
veya simetri iyileşmezse mevcut kadraj korunur. Ayrıntı denetimi
sezgiseldir. Düşük kontrastlı baskılarda insan incelemesi gerekir.

#106'nın 100 sentetik JPEG'i, CPU, tek istek, ışık kapalı. Aynı maskeyle
#114 güvenlik kontrollerini iki kolda da koruduk. Süreye maske çıkarımı
ve açık stüdyo işlemi dahil. p95 **1,51 sn** (sınır 12 sn). 46 `ok`,
2 `wrinkles`, 52 `incomplete`. Açık ve kapalı çıktılar 100/100 bayt
düzeyinde aynıydı. Faz 1 arşiviyle (#110, ışık uygulanan SYN-015 yeniden
kapalı üretildi) 48/100 aynıydı. Diğer 52 girdide her iki kol da #114
akışında kaynak fotoğrafı korudu.

**Kabul geçmedi.** Kusurlu değerlendirme kümesinin 24/24 örneği eğiklik
içeriyor. Hiçbirinde çıktı değişmedi. 100 kör kart hazırlandı. Bağımsız
oylar olmadan ≥15/24 tercih ve 0/100 kritik değişiklik doğrulanmadı.
Boş kusur grubu geçemez. Gerçek bölgesel kaymaları içeren izinli örneklerle
ayrı bir kör tur yapılana kadar geometri kapalı kalır.

### Tekrar çalıştırma

```powershell
python -m unittest discover -s backend/segmenter -p "test_geometry.py"
docker build -t kombinai-segmenter:issue-115 backend/segmenter
$inputDir = Join-Path $env:TEMP 'kombinai-107-baseline/input'
$out = Join-Path $env:TEMP 'kombinai-115'
New-Item -ItemType Directory -Path $out -ErrorAction Stop | Out-Null
@'
from pathlib import Path
from time import perf_counter
from collections import Counter
import benchmark, server
source, dest = Path('/input'), Path('/data')
rows = benchmark.inputs(source)
original = server._mask
times, flags, statuses = [], {}, Counter()
for label in ('old', 'new'):
    (dest / label).mkdir()
for row in rows:
    code = row['product_id']
    name = code + '.jpg'
    body = (source / name).read_bytes()
    mode = 'flat' if row['mode'] == 'flat_lay' else 'hanger'
    start = perf_counter()
    layers = original(body, True)
    server._mask = lambda *_: layers
    server.GEOMETRY_ENABLED = True
    new, status = server.studio(body, row['category'], mode)
    times.append(perf_counter() - start)
    statuses[status] += 1
    server.GEOMETRY_ENABLED = False
    old, _ = server.studio(body, row['category'], mode)
    flags[code] = old != new
    (dest / 'old' / name).write_bytes(old)
    (dest / 'new' / name).write_bytes(new)
print(statuses, sorted(times)[94], sum(flags.values()))
benchmark.write_json(dest / 'new/applied.json', flags)
benchmark.prepare(source, dest / 'old', dest / 'new', dest / 'round')
'@ | docker run --rm -i --network none -v "${PWD}/backend/segmenter/benchmark.py:/app/benchmark.py:ro" -v "${inputDir}:/input:ro" -v "${out}:/data" kombinai-segmenter:issue-115 python -B -
```

Yeni turda boş bir çıktı dizini seç. `applied.json` son JPEG'in değişip
değişmediğini gösterir. #107 kör oy prosedürünü `$out/round` üzerinde uygula.
