# KombinAI

Android ve iOS için Türkçe mobil uygulama. Expo SDK 58, React Native 0.88.2,
React 19.3.0 ve TypeScript kullanır.

İlk kurulumda sırasıyla [Supabase'i başlatın](#yerel-supabase-ve-mailpit),
[mobil bağlantıyı ayarlayın](#mobil-bağlantı) ve [Expo'yu açın](#mobil-uygulamayı-çalıştırma).
[Test komutları](#kontroller) ve [MVP doğrulama raporu](VERIFICATION.md) ayrı bölümlerdedir.
[Android pilot kabul listesi](PILOT.md) emülatör sonuçlarını ve açık pilot kontrollerini içerir.

## Dizin haritası

- [frontend/](frontend/) Expo mobil uygulamasını, testlerini ve
  [arayüz tasarımını](frontend/FRONTEND-TASARIMI.md) içerir.
  `index.ts` uygulamayı Expo'ya kaydeder. `App.tsx` giriş ekranlarını ve oturum
  kontrolünü, `session.ts` güvenli saklamayı ve hesaba özel önbellekleri,
  `photos.ts` oturumla fotoğraf indirmeyi, `auth.ts` kod isteklerini,
  [src/wardrobe/](frontend/src/wardrobe/) dolap listesini, fotoğraf seçimini, düzenleme formunu ve Supabase sorgularını,
  [src/outfits/](frontend/src/outfits/) aday üretimini, sıralama isteğini ve öneri ekranını,
  [src/favorites/](frontend/src/favorites/) favori işlemlerini, listeyi ve kombin ayrıntılarını,
  [src/account/](frontend/src/account/) çıkış ve hesap silme onayını,
  `supabaseConfig.ts` bağlantı ayarlarını,
  `app.json` Android ve iOS ayarlarını tanımlar.
  `metro.config.js` ortak etiket tanımlarını `backend/supabase/functions/_shared/` dizininden yükler.
- [backend/](backend/) yerel Supabase yapılandırmasını, dolap ve favori tablolarını,
  [kombin sıralama işlevini](backend/supabase/functions/rank-outfits/index.ts),
  [özel fotoğraf alanını](backend/README.md#özel-fotoğraflar), ortak parça
  sözleşmesini, SQL, Storage ve Mailpit testlerini içerir.
  Giriş ekranı çevrimdışı açılır. Kod göndermek ve doğrulamak için backend gerekir.

## Yerel Supabase ve Mailpit

Node.js 24 LTS, npm 11 ve Docker Compose v2 içeren, Linux konteynerleri çalıştıran Docker Desktop gerekir.
Docker'ı başlatın. `docker version` çıktısında sunucu sürümünü doğrulayın.
Yerel API, PostgreSQL, Studio ve Mailpit sırasıyla 45321, 54322, 54323 ve 54324 portlarını kullanır.
Supabase CLI, backend bağımlılıklarıyla kurulur. Depo kökünde çalıştırın.

```sh
cd backend
npm ci --ignore-scripts
npm start
npm run db:migrate
```

İlk açılışta Docker, [arka plan modelini](backend/segmenter/server.py) de indirir.
Supabase zaten çalışıyorsa `backend/` içinde `npm run segmenter` ile bu servisi başlatın.
İlk açılışta CLI Docker imajlarını indirir ve PostgreSQL 17 veritabanını
hazırlar. `db:migrate` bekleyen migration'ları mevcut yerel verileri koruyarak uygular.
[Mailpit](http://127.0.0.1:54324) gelen kutusunu bilgisayarda açın.
Bulut hesabı ve harici SMTP gerekmez. Yerel giriş ve otomatik testler
Gemini anahtarı olmadan çalışır.

Fotoğraf analizi ve modelle kombin sıralaması için yalnızca
`backend/supabase/functions/.env` içinde `GEMINI_API_KEY` tanımlayın.
`npm start` bu dosyayı otomatik yükler. Eski kurulumlarda aynı dizindeki
`.env.local` dosyasını `.env` olarak yeniden adlandırın. Mevcut bir `.env`
varsa yalnızca eksik anahtarı ekleyin. Supabase zaten çalışıyorsa
`backend/` içinde `npx supabase stop` ve ardından `npm start` çalıştırın.
[Canlı model kullanımı](backend/README.md#fotoğraf-analizi) ücretli olabilir.

### Mobil bağlantı

`backend/` içinde hedefinize uygun tek komutu çalıştırın.

| Hedef | Komut | `EXPO_PUBLIC_SUPABASE_URL` |
| --- | --- | --- |
| Android Studio emülatörü | `npm run mobile:env -- --android` | `http://10.0.2.2:45321` |
| iOS Simulator | `npm run mobile:env` | `http://127.0.0.1:45321` |

Komut, adresi ve `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` değerini `frontend/.env.local` dosyasına yazar.
Mevcut dosyayı değiştirmez. Hedef değiştirirken `EXPO_PUBLIC_SUPABASE_URL`
değerini elle güncelleyin. [Örnek dosya](frontend/.env.example) iki alanı gösterir.
Expo bu alanları uygulama paketine ekler. Gizli anahtarları veya tüm CLI
çıktısını kopyalamayın. Yerel servisleri güvenilir bir ağda çalıştırın.

### Mailpit ile giriş

[Mobil uygulamayı başlatın](#mobil-uygulamayı-çalıştırma). Ayarları değiştirirseniz Expo'yu yeniden başlatın.
Uygulamada bir deneme adresi girip **Kod gönder** düğmesine dokunun.
[Mailpit](http://127.0.0.1:54324) içindeki son altı haneli kodu 10 dakika
içinde girip **Doğrula** düğmesine dokunun. Yanlış veya süresi dolmuş kod
dolabı açmaz. **Yeni kod iste** ile tekrar deneyin.
İlk doğrulama ve sonraki girişler aynı akışı kullanır. Başarılı doğrulama
**Dolabım** ekranını açar. Uygulama oturumu cihazda
[Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/) ile saklar.
Erişim belirtecinin süresi dolduğunda yeniden kod gerekir.

Oturumu sınamak için girişten sonra uygulamayı tamamen kapatıp yeniden açın.
Süre dolmadıysa **Dolabım** görünmelidir. **Hesap** ekranında **Çıkış yap** düğmesine dokunun.
Uygulamayı yeniden açtığınızda e-posta alanı boş olmalıdır.
Çıkış cihazdaki oturumu ve bellekteki parça, fotoğraf, favori ve önerileri temizler.
Hesaba bağlı verileri `Account.load` ile yükleyin. Kapanan oturumun geç gelen
yanıtları önbelleğe yazılmaz ve ekranın güncelleme işlevine iletilmez.
Parça veya taslak fotoğrafını `account.loadPhoto(photoPath, show)` ile indirin.
`photoPath` sunucudan gelen göreli yoldur. `show` JPEG baytlarını
(`Uint8Array`) yalnızca oturum hâlâ açıksa alır.

### Hesap silme

**Hesap** ekranında **Hesabımı sil** seçeneğini açın. **Vazgeç** isteği iptal eder.
**Silmeyi onayla** ile sunucu [silme isteğini](backend/README.md#hesap-silme-isteği)
kaydettiğinde uygulama oturumu ve önbelleği temizler. Diğer cihazların sunucu
erişimi hemen kapanır. Uygulama dolabı yeniden sorguladığında kapalı hesabın
yerel oturumunu da temizler. [Zamanlanmış temizlik](backend/README.md#zamanlanmış-temizlik)
önce fotoğrafları, ardından Auth hesabını ve bağlı verileri kaldırır.

### Dolabı görüntüleme ve düzenleme

**Dolabım** ekranındaki **Parçalar** sekmesi yalnızca aktif hesabın kayıtlı parçalarını gösterir.
Sağ üstteki simgeyle ızgara ve liste görünümü arasında geçiş yapabilirsiniz.
Mevcut parçaları kategoriye göre filtreleyin veya listeyi
aşağı çekerek yenileyin. Bir karta dokunup adı, kategoriyi, rengi veya türü
düzenleyin. Kategoriyi değiştirdiğinizde tür **Bilinmiyor** olur.
Fotoğraf taslağında **Düzelt** ile veya kayıtlı parçayı açarak kumaş görünümü, doku,
desen, kalıp, tarz ve mevsim seçebilirsiniz. Bu alanlar isteğe bağlıdır.
Birden fazla mevsim seçebilir, seçili mevsime tekrar dokunarak seçimi kaldırabilirsiniz.
**Temizle** açık alandaki tüm seçimleri kaldırır. Kategori değişince kalıp sıfırlanır.
Ayakkabı ve aksesuarda kalıp gösterilmez. Kayıtlı parçayı düzenlemek yeni analiz başlatmaz.
**Vazgeç** değişiklikleri atar. **Kaydet** etiketleri günceller ve dolabı
sunucudaki sürümüyle yeniden yükler. Başka bir oturum aynı parçayı değiştirdiyse
eski form güncel kaydı ezmez. **Değişiklikleri bırak ve yenile** ile son kaydı açabilirsiniz.

Kaydı doğrulamak için uygulamayı kapatıp açın, ardından çıkış yapıp aynı
hesapla tekrar girin. Güncel etiketler ve fotoğraf görünmelidir. Farklı
hesapla giriş yaptığınızda önceki hesabın parçaları görünmemelidir.

### Kombin önerileri

**Dolabım** ekranında **Kombin öner** tüm dolabı kullanır. Kategori filtresi
yalnızca listeyi etkiler. Belirli bir parçayla başlamak için kartını açıp
**Bu parçayla kombin öner** seçeneğine dokunun. Düzenleme yaptıysanız önce
kaydedin ve kartı yeniden açın. Seçtiğiniz parça her sonuçta yer alır.

İsterseniz önce **İl seç** ile il merkezinin güncel sıcaklığını ve yağış durumunu alın.
İl kodu yalnızca hava servisine gider. Sıralamada konum paylaşılmaz. Hava verisi
alınamazsa uyarı görünür. İl seçmediyseniz veya hava alınamadıysa isteğe bağlı
bir mevsim seçebilirsiniz. Seçimi kaldırmak için aynı mevsime tekrar dokunun.
Güncel hava varsa mevsim kullanılmaz. İkisi de yoksa uygulama mevsim varsaymaz.

İsteği başlatmak için **Günlük**, **İş**, **Okul** veya **Davet** seçin.
**Seçmeden devam et** etkinlik bilgisi göndermeden öneri alır. **Tekrar dene**
etkinliği, hava veya mevsim seçimini ve başlangıç parçasını korur. Dolaba dönüp
yeni öneri istediğinizde etkinlik, il ve mevsim seçimleri sıfırlanır.

**Hesap > Stil tercihi** bölümünde **Sade**, **Spor** veya **Klasik** seçin.
**Tercih yok** kayıtlı stili kaldırır. Diğer cihazdaki değişikliği almak için
**Stili yenile** düğmesine dokunun veya dolabı yenileyin. Uygulama oturum
açıldığında ve ön plana geldiğinde de tercihi okur. Çevrimdışıyken bu oturumda
son alınan tercih kullanılır.

Öneri ekranı en fazla üç farklı kombini kayıtlı fotoğraflarla ve kısa Türkçe
gerekçelerle gösterir. Tek aday varsa tek sonuç görünür. Eksik kategori
bildirildiğinde **Parça ekle** fotoğraf ekranını açar. **Dolaba dön**
bekleyen isteği iptal eder. Sunucu dolap sürümünün değiştiğini bildirirse
uygulama sonuçları göstermeden dolabı yeniler.

#### Kombin adayları

`buildCandidates(snapshot.garments, anchorId?, { context, season, signals })` bir üst ve altı eşleştirir veya tek
parça kullanır. Varsa dış giyim, ayakkabı ve aksesuar ekler. Her temele sırayla
yer verir. Temel başına en fazla dört, toplamda en fazla 24 aday döndürür.
Yalnızca aksesuarı değiştirmek yeni aday oluşturmaz.
10 °C altında kabanlı, 25 °C ve üzerinde dış giyimsiz kombinlere öncelik verilir.
Yağışta bot ve spor ayakkabı sandaletin önüne geçer. Seçtiğiniz parça her zaman korunur.
Sunucu ve cihaz sırasıyla hava veya mevsim, etkinlik, stil ve uyum puanına bakar.
Uyum puanı renk, stil, desen, doku, kumaş görünümü ve kalıp bilgilerini kullanır.

**Favori benzerliğini göster** varsayılan olarak kapalıdır. Açarsanız cihaz
favori benzerliğini ve son on gösterime göre yeniliği hesaplar. Aday üretimi
ve sıralama aynı oturum verilerini kullanır. Sunucuya yalnızca aday koduna göre
iki puan gönderilir (`signalsByCode`). Favori listesi ve gösterim geçmişi
gönderilmez. Kapatınca geçmiş silinir ve sonraki isteklere puan eklenmez.

`candidates` listesindeki her aday, o çağrıya özgü bir kod ve parça kimlikleri
taşır. Seçilen parça her adayda bulunur. Parça artık dolapta yoksa hem
`candidates` hem `missing` boş döner. Temel kurulamıyorsa `missing` eksik
kategorileri bildirir. Örneğin tek gömlek için `bottom` gerekir. Hiç temel
parçası yoksa üst ve alt eklemek veya tek parça eklemek yeterlidir.

[Sıralama isteği](backend/README.md#kombin-sıralama) dolap sürümünü ve bu adayları
alır. Mobil uygulama `rankingVersion: 2` gönderir. Sunucu yalnızca ilk üçü
etkileyen eşitliklerde Gemini'ye geçici kodları ve kayıtlı etiketleri gönderir.
Model yanıt vermezse sunucu ortak sıralamayı kullanır. Uygulama sıralama
isteği için en fazla 145 saniye bekler.

#### Temel öneri

Bağlantı kesilirse, süre dolarsa, saatlik sınıra ulaşılırsa veya sunucu yanıtı
eksikse **Temel öneri** görünür. Cihaz isteğin başında sıraladığı ilk üç farklı
adayı kayıtlı parçalara dayanan Türkçe gerekçelerle gösterir. Eşit puanlı
adaylar dışında sıra sunucuyla aynıdır. **Tekrar dene** aynı seçimlerle yeni
bir istek başlatır.

Çevrimdışı denemek için dolabı ve fotoğrafları yükleyin. Uygulamayı kapatmadan
bağlantıyı kesin, listeyi aşağı çekin ve **Kombin öner** ekranında **İş** seçin.
Yenileme başarısız olduğunda uygulama o oturumda yüklenen son dolabı kullanır.
Fotoğraflar için bellekte en son kullanılan 24 MiB tutulur. Fotoğraf yoksa
parça adı görünür. Çıkışta veya uygulama süreci kapandığında bu veriler silinir.
Dolap henüz yüklenmediyse bağlantıyı açıp **Tekrar dene** seçeneğine dokunun.

### Favoriler ve ikinci cihaz

Önerinin altındaki **Favoriye ekle** düğmesi kombini hesabınıza kaydeder.
**Kombinler** sekmesini veya alt menüdeki **Favoriler** seçeneğini açın.
Farklı sayıda parça içeren kombinleri parça sayısına göre filtreleyebilirsiniz.
Ayrıntıları görmek için kombin kartına dokunun. Ayrıntıda parçaların güncel fotoğrafları, adları, kategorileri
ve renkleri görünür. Öneriden veya ayrıntıdan **Favoriden çıkar** seçeneğini
kullandığınızda parçalar dolapta kalır. Favori işlemleri bağlantı gerektirir.

Aynı hesapla ikinci cihazda oturum açın. Dolabı, fotoğrafları ve favorileri
yeniden veri girmeden görmelisiniz. Bir cihazda favoriyi kaldırın. Diğerinde
**Favoriler** ekranını yeniden açın, uygulamayı ön plana getirin veya listeyi
aşağı çekin. Kaldırdığınız kombin artık görünmemelidir.

Bu akışı otomatik sınamak için `frontend/` içinde `npm test -- favorites.test.tsx`
çalıştırın. Yerel Supabase açıkken `backend/` içinde `npm test` iki bağımsız
oturumla favori listesini ve özel JPEG dosyasını da doğrular.

### Dolaptan parça silme

**Dolabım** ekranında parçayı açın ve **Parçayı sil** seçeneğine dokunun.
Önizlemede bu parçayı içeren favori kombinler listelenir. **Silmeyi onayla**
parçayı ve listedeki favorileri kaldırır. Kombinlerdeki diğer parçalar dolapta kalır.
Fotoğrafa erişim kapanır ve sunucu dosyayı temizleme kuyruğuna alır.

Onay vermeden önce ikinci cihazda bu parçayı içeren bir favori ekleyin veya
kaldırın. İlk cihazda onay verdiğinizde güncel liste görünmeli ve parça
dolapta kalmalıdır. Yeni listeyi onaylayabilir veya **Vazgeç** ile dönebilirsiniz.

### Fotoğraf stüdyosunda askı ve referans noktaları

[`locate`](backend/segmenter/landmarks.py) kaynak görüntüdeki piksel koordinatlarını,
alfa maskesini ve işlem durumunu döndürür. Üst, dış giyim ve tek parçada yaka,
omuz ve kol uçlarını, pantolonda bel ve paça kenarlarını arar. Bel için üst
bölgedeki ilk geniş satırı, her paça için alt kenarın medyan yüksekliğini
kullanır. Noktalar belirsizse sözlük boş kalır. Ayakkabı ve aksesuarda
genel kadraj sürer. Nokta tespiti ürünü dönüştürmez.

Geometri açıldığında [hizalama](backend/segmenter/geometry.py) sonrasında
maske ile yatay aynasının kesişim/birleşim oranı hem artmalı hem de en az
0,95 olmalıdır. Aksi halde önceki kadraj korunur.

Yalnızca `hanger` modunda, kumaştan renk ve biçim olarak ayrılan, altında
boşluk bulunan kanca maskeden çıkarılır. Askı kumaşa bağlı görünüyorsa
veya fotoğraftaki sap maske boşluğunda devam ediyorsa `locate` durumu
`incomplete` olarak işaretler. Sunucu hizalamayı atlayıp görünen kumaşı
kadrajlar. Görünmeyen kumaş doldurulmaz.

[#106 geliştirme kümesinde](backend/segmenter/dataset.py) aynı U²-Net maskeleriyle
iki kontur eşiğini karşılaştırdık. Her hücre **nokta bulunan / reddedilen** ürün
sayısını gösterir. Düz çekimde ret genel kadrajla devam eder. Askılı örneklerin
tamamında ret nedeni olası örtüşmeydi.

| Kategori | Düz 0,85 | Düz 0,95 | Askı 0,85 | Askı 0,95 |
| --- | --- | --- | --- | --- |
| Üst | 2 / 3 | 2 / 3 | 0 / 5 | 0 / 5 |
| Alt | 2 / 3 | 2 / 3 | 0 / 5 | 0 / 5 |
| Tek parça | 2 / 3 | 2 / 3 | 0 / 5 | 0 / 5 |
| Dış giyim | 2 / 3 | 2 / 3 | 0 / 5 | 0 / 5 |

Yerel Docker ölçümünde görüntü başına ortalama CPU süresi 0,85 eşiğinde
1,05 ms, 0,95 eşiğinde 0,94 ms oldu. Süreler donanıma göre değişir.
Bu ilk ölçümde iki eşik aynı kapsamı sağladı. #115 ile simetri kontrolü
hizalama sonrasına taşındı.
Kontur hesabı mevcut NumPy ve Pillow paketlerini kullanır. Ek model ağırlığı,
çıkarım veya model lisansı gerektirmez. Sentetik sayılar gerçek fotoğraf
doğruluğunu ölçmez. Ayrık kanca ve ince bluz askısı ayrı birim testlerindedir.

Depo kökünde PowerShell ile testleri ve CPU karşılaştırmasını çalıştırın.
Ölçüm her örnekte yalnızca `locate` çağrısını 10 kez zamanlar. Çıktıda
`0` güncel nokta tespitini, `0.85` ve `0.95` eski ön filtrelerin etkisini gösterir.

```powershell
python -m unittest discover -s backend/segmenter -p "test_landmarks.py"
docker build -t kombinai-segmenter:issue-114 backend/segmenter
docker run --rm --network none -v "${PWD}/backend/segmenter:/src:ro" kombinai-segmenter:issue-114 python -B /src/test_landmarks.py
```

### Fotoğraf çekme ve seçme

**Dolabım** ekranında alt menünün ortasındaki **+** (Parça ekle) ile [fotoğraf ekranını](frontend/src/wardrobe/PhotoIntakeScreen.tsx)
açın. İlk kullanımda analiz ve saklama açıklaması görünür. **Anladım** seçimi
cihazda hesap başına tutulur. Önizleme cihazda kalır. **Analiz et** ile
[Gemini](backend/README.md#fotoğraf-analizi) orijinalden ad, kategori, renk ve tür önerir.
Sunucu arka planı kaldırır ve yerel kesimi gri fonda gösterir.
Sunucudaki `CATALOG_GENERATION_ENABLED` varsayılan olarak kapalıdır.
Faz 5 bütçe kontrolü hazır olana kadar `true` değeri verilse bile
Gemini görsel üretimi ve karşılaştırması çalışmaz. Özellik analizi devam eder.
Kaydetmeden önce rengi, kesimi, desenleri ve özellikleri kontrol edin.
Temizleme başarısız olursa orijinal fotoğraf kaydedilmez. **Tekrar dene** ile
yeniden analiz edin veya farklı bir fotoğraf seçin.
Sunucuda model anahtarı yoksa analiz tamamlanamaz. **Tekrar dene** aynı
taslağı kullanır. **Vazgeç**, Android geri tuşu veya yeni bir seçim
taslağı bırakma isteği gönderir. Çevrimdışıyken sunucudaki taslağın erişimi
en geç 24 saat sonunda kapanır.

Başarılı analizden sonra **Dolaba kaydet** ile kartı tek dokunuşla onaylayın.
**Düzelt** ile adı, kategoriyi, rengi veya türü değiştirebilirsiniz. Renk ve tür
**Bilinmiyor** kalabilir. Kategori belirlenemezse **Tekrar dene** veya
**Yeniden çek** seçeneklerini kullanın. Kayıt yanıtı kaybolursa aynı kartta
**Dolaba kaydet** düğmesine tekrar dokunun. Dolapta tek fotoğraflı parça görünür.

Kamera ve galeri seçimleri önizlemeden önce cihazda
[JPEG'e dönüştürülür](frontend/src/wardrobe/preparePhoto.ts).
[Expo ImageManipulator](https://docs.expo.dev/versions/v58.0.0/sdk/imagemanipulator/#imageloadoptions)
fotoğrafın yönünü ve oranını korur. Uzun kenar en fazla 1.600 pikseldir.
Küçük fotoğraflar büyütülmez. Uygulama GPS dahil EXIF bilgilerini kaldırır.
Çıktı 5 MiB'ı aşarsa veya dosya açılamazsa başka bir fotoğraf seçebilirsiniz.
Önizleme yalnızca işlenmiş JPEG'i kullanır. Galerideki asıl dosya değişmez.

Yönü sınamak için [yapay GPS verili örneği](frontend/src/wardrobe/__tests__/fixtures/gps.jpg)
galeriden seçin. Önizleme dikey olmalı, kırmızı alan üstte ve mavi alan altta görünmelidir.

**Fotoğraf çek**, Android ve iOS'ta [Expo Camera](https://docs.expo.dev/versions/v58.0.0/sdk/camera/)
ile [uygulama içi kamerayı](frontend/screenshots/issue-111-camera.png) açar.
SDK 58 için Expo Go kamerayı içerir. Özel derleme gerekmez.
Kendi uygulama derlemenizi kullanıyorsanız yeni modül ve izin yapılandırması için yeniden derleyin.
Mikrofon izni istenmez. Canlı kareler cihazda kalır. **Çek** ile alınan fotoğraf
işlendikten sonra geçici çekim dosyası silinir. Yükleme ancak **Analiz et** ile başlar.
Kamera modülü yoksa, açılış 10 saniyeyi aşarsa veya çekim başarısız olursa
[Expo ImagePicker](https://docs.expo.dev/versions/v58.0.0/sdk/imagepicker/) sistem kamerasını açmayı dener.
Sistem kamerasını doğrudan kullanmak için `frontend/.env.local` içinde
`EXPO_PUBLIC_STUDIO_CAMERA=false` ayarlayıp uygulamayı yeniden yükleyin.

#### Cihazda otomatik şablon (pilot, #116)

Pilot varsayılan olarak kapalıdır. `frontend/.env.local` içinde
`EXPO_PUBLIC_LIVE_CATEGORY=true` ayarlayın. `frontend` dizininde
`npx expo run:android --device` ile fiziksel Android cihaz için yeniden derleyin.
Expo Go ve eski derlemelerde manuel rehber çalışır.

[Yerel Expo modülü](frontend/modules/studio-frames) Android'de
[CameraX PreviewView](https://developer.android.com/reference/androidx/camera/view/PreviewView),
iOS'ta [AVCaptureVideoDataOutput](https://developer.apple.com/documentation/avfoundation/avcapturevideodataoutput)
üzerinden önizlemeyi bellekte örnekler. JS'e yalnızca ortadaki 48 × 64 parlaklık
değerini iletir. Canlı analiz dosya oluşturmaz ve ağ isteği göndermez.
[Siluet kuralları](frontend/src/wardrobe/liveCategory.ts) ek bir model indirmez
(0 bayt model ağırlığı, ek model lisansı yok).

Telefonu portre yönünde tutun. Düz, kontrastlı zeminde tek ürünü ortalayın.
250 ms arayla üç aynı tahmin üst, alt, tek parça veya dış giyim rehberini seçer.
Belirsizlik, ayrık ikinci ürün veya veri kesintisinde genel çerçeveye döner.
Birbirine değen ürünler, gölgeler, desenler ve arka plana yakın renkler yanıltabilir.
Menüden kategori veya **Genel çerçeve** seçmek analizi durdurur.
**Otomatik** seçeneğine tekrar dokunmak, mod değiştirmek veya 500 ms'den
uzun süre sonuç alamamak tahmin geçmişini sıfırlar. 500 ms'den geç gelen
kareler sayılmaz. Yeni şablon için tekrar üç eşleşme gerekir.
Otomatik modda [canlı rehber](frontend/src/wardrobe/liveQuality.ts) tek uyarı
gösterir. Işık, kadraj, ürün sayısı, hareket, netlik, hizalama ve kategori
uygunsa **Çekime hazır** görünür. Çekim her zaman manueldir. Sensör kesilirse
hazır bildirimi kalkar. Yavaş cihazlarda örnekleme seyrekleşir, gerekirse
manuel rehber açılır. **Otomatik** ile tekrar deneyebilirsiniz.

Depo kökünde `npm --prefix frontend test -- category.test.tsx` ile sentetik
kareleri ve kamera durum geçişlerini sınayın. Pilot açılmadan önce düşük donanımlı
fiziksel bir Android cihazda ölçüm yapın. Geliştirme derlemesinde
`frontend/.env.local` dosyasına `EXPO_PUBLIC_STUDIO_BENCHMARK=true` ekleyin,
uygulamayı yeniden yükleyin ve stüdyoyu otomatik modda 60 saniye açık bırakın.
Önizlemedeki sayaç ilk dakikada geçerli ızgaralarla ekrana yansıyan rehber güncellemelerini gösterir
(hedef ≥180). Kategori bulunmayan geçerli kareler de sayılır. Sayaç
sınıflandırma doğruluğunu ölçmez. Mod değişimi ölçümü yeniden başlatır.
Ağ trafiğini ve uygulama dosyalarını çekim düğmesine basmadan önce ve sonra
karşılaştırın. Canlı sürede yeni istek veya kare dosyası oluşmamalı.
Android API 36 x86_64 Pixel 8 emülatöründe, sanal kamera ve Expo debug
derlemesiyle [60 saniyede 221 geçerli kare](frontend/screenshots/studio-category.png)
ölçüldü. Gerçek cihaz hızı ve sınıflandırma doğruluğu henüz doğrulanmadı.

Android ve iOS'ta **Fotoğraf çek** ile kamera iznini reddedin.
**Ayarları aç** ile izin verip geri dönün. Kamera açılmalı.
**Vazgeç** ile çekimi iptal edin. Uygulamayı arka plana aldığınızda veya oturum değiştiğinde kamera kapanmalı.
**Galeriden seç** ile tek fotoğraf seçip önizlemeyi kontrol edin.
Kamera izni verildiğinde **Yeniden çek** ile yeni bir fotoğraf çekin.
Yeni çekimi iptal ederseniz önceki önizleme kalır. **Vazgeç** veya Android
geri tuşu önizlemeyi kapatır. Dolaptaki parçalar ve etkin filtre değişmemelidir.

Kamera testlerini depo kökünden `npm --prefix frontend test -- camera.test.tsx` ile çalıştırın.

[Android'de ilk kullanım](frontend/screenshots/issue-8-intake.png) ·
[Emülatör kamerası ile önizleme](frontend/screenshots/issue-8-preview.png)

Servisleri verileri koruyarak durdurmak için `backend/` içinde `npm stop`
çalıştırın. Yapılandırma veya şablon değişince durdurup `npm start` ile açın.

## Mobil uygulamayı çalıştırma

Node.js 24 LTS ve npm 11 kurun. Depo kökünde çalıştırın.

```sh
cd frontend
npm ci
npm start
```

- **Android** — Android Studio ile Android SDK, Platform Tools ve Emulator kurun.
  `ANDROID_HOME` değişkenini SDK dizinine ayarlayın. Device Manager'dan
  bir sanal cihaz başlatın. SDK'nın `platform-tools` dizinini `PATH` içine ekleyin.
  `adb devices` listesinde emülatör `device` durumundayken Expo terminalinde `a` tuşuna basın.
- **iOS** — macOS üzerinde Xcode ve iOS Simulator kurun.
  Expo terminalinde `i` tuşuna basın.

SDK 58 ile uyumlu [Expo Go](https://expo.dev/go?sdkVersion=58) kullanın.
İlk açılışta indirme gerekebilir. Ekranda “KombinAI” ve “Bugün ne giysem?”
görünmelidir. [İlk giriş](#mailpit-ile-giriş) için Mailpit'teki kodu kullanın.

### Android telefonda USB olmadan test

Telefonun mobil erişim noktasını açıp bilgisayarı bu ağa bağlayın.
İki cihazı aynı güvenilir Wi-Fi ağına da bağlayabilirsiniz. Yukarıdaki
yerel Supabase kurulumu tamamlanmış ve `frontend/.env.local` içinde
yayınlanabilir anahtar tanımlanmış olmalıdır. Depo kökünde çalıştırın.

```sh
npm --prefix frontend run start:wifi
```

Terminali açık tutun. Telefonda Expo Go içinden **Scan QR code** ile
terminaldeki kodu okutun. Kodu tekrar göstermek için terminalde `E` tuşuna
basın. Ağı değiştirirseniz `Ctrl+C` ile durdurup komutu yeniden çalıştırın.

`frontend/scripts/start-wifi.cjs` Wi-Fi bağdaştırıcısının IPv4 adresini
Expo (8083) ve Supabase (45321) için yalnızca bu oturumda kullanır.
Emülatör ayarları korunur. Bağdaştırıcı adı farklıysa örneğin
`npm --prefix frontend run start:wifi -- Ethernet` kullanın.
Telefonun iki porta da erişebilmesi gerekir. Yerel HTTP bağlantısı
şifrelenmediği için ortak ağlarda kullanmayın.

## Kontroller

Yerel Supabase açıkken `backend/` içinde çalıştırın.

```sh
npm run db:lint
npm run test:db
npm test
```

pgTAP, SQL kurallarını sınar. Node testleri geçici hesaplarla Mailpit'teki
kayıt ve giriş kodlarını, özel Storage dosyalarını ve dört Edge işlevini sınar.
İşlev bulunamazsa `backend/` içinde ayrı terminalde `npx supabase functions serve`
çalıştırıp testi tekrarlayın. Gerçek Gemini çağrıları için ayrıca
[canlı testi](backend/README.md#fotoğraf-analizi) çalıştırın.

Mobil bağımlılıkları kurduktan sonra `frontend/` içinde çalıştırın.

```sh
npm run lint
npm run typecheck
npm test
npx expo-doctor
```

Ekran testleri `frontend/__tests__/` altında jest-expo ve React Native
Testing Library ile çalışır. Yeni testleri `Bilesen.test.tsx` biçiminde adlandırın.
Dolap sorgularının ve fotoğraf ekranının testleri `frontend/src/wardrobe/__tests__/`
altında `*.test.ts` ve `*.test.tsx` biçimindedir. Kombin testleri
`frontend/src/outfits/__tests__/` altında `*.test.ts` ve `*.test.tsx` biçimindedir.
Favori ekranı testleri `frontend/src/favorites/__tests__/` altında `*.test.tsx` biçimindedir.
`npm test` tümünü, `npm test -- buildCandidates.test.ts` aday üretimini,
`npm test -- OutfitScreen.test.tsx` öneri ve yeniden deneme akışlarını,
`npm test -- App.test.tsx` çevrimdışı yenilemeyi ve hesap ayrımını sınar.
