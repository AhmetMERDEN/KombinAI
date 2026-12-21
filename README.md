# KombinAI

Android ve iOS için Türkçe mobil uygulama. Expo SDK 58, React Native 0.88.2,
React 19.3.0 ve TypeScript kullanır.

## Dizin haritası

- [frontend/](frontend/) Expo mobil uygulamasını, testlerini ve
  [arayüz tasarımını](frontend/FRONTEND-TASARIMI.md) içerir.
  `index.ts` uygulamayı Expo'ya kaydeder. `App.tsx` giriş ekranlarını ve oturum
  kontrolünü, `auth.ts` kod isteklerini, `supabaseConfig.ts` bağlantı ayarlarını,
  `app.json` Android ve iOS ayarlarını tanımlar.
- [backend/](backend/) yerel Supabase yapılandırmasını ve Mailpit testini içerir.
  Giriş ekranı çevrimdışı açılır. Kod göndermek ve doğrulamak için backend gerekir.

## Yerel Supabase ve Mailpit

Node.js 24 LTS, npm 11 ve Linux konteynerleri çalıştıran Docker Desktop gerekir.
Docker'ı başlatın. Depo kökünde çalıştırın.

```sh
cd backend
npm ci --ignore-scripts
npm start
npm test
```

İlk açılışta CLI Docker imajlarını indirir ve PostgreSQL 17 veritabanını
hazırlar. Uygulama tabloları henüz yoktur. Bulut hesabı ve harici SMTP gerekmez.
Test, her çalıştırmada yerel bir deneme hesabı oluşturur. Kayıt ve giriş
kodlarını [Mailpit](http://127.0.0.1:54324) üzerinden okuyup doğrular.
Her iki iletide de bağlantı olmadan altı haneli kod görünmelidir.

### Mobil bağlantı

`backend/` içinde hedefinize uygun komutlardan birini çalıştırın.

```sh
npm run mobile:env -- --android
npm run mobile:env
```

İlk komut Android Studio emülatörü için `http://10.0.2.2:54321`, ikincisi
iOS Simulator için `http://127.0.0.1:54321` kullanır. Komut, yerel hizmet
adresini ve yayımlanabilir anahtarı `frontend/.env.local` dosyasına yazar.
Mevcut dosyayı değiştirmez. Hedef değiştirirken `EXPO_PUBLIC_SUPABASE_URL`
değerini elle güncelleyin. [Örnek dosya](frontend/.env.example) iki alanı gösterir.
Expo bu alanları uygulama paketine ekler. Gizli anahtarları veya tüm CLI
çıktısını kopyalamayın. Yerel servisleri güvenilir bir ağda çalıştırın.
Uygulamada bir deneme adresi girip **Kod gönder** düğmesine dokunun.
[Mailpit](http://127.0.0.1:54324) içindeki son altı haneli kodu 10 dakika
içinde girip **Doğrula** düğmesine dokunun. Yanlış veya süresi dolmuş kod
dolabı açmaz. **Yeni kod iste** ile tekrar deneyin.
İlk doğrulama ve sonraki girişler aynı akışı kullanır. Başarılı doğrulama
boş **Dolabım** ekranını açar. Oturum yalnızca bellekte tutulur.
Uygulama yeniden başlatıldığında veya oturum süresi dolduğunda yeniden giriş gerekir.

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
  bir sanal cihaz başlatın. Expo terminalinde `a` tuşuna basın.
- **iOS** — macOS üzerinde Xcode ve iOS Simulator kurun.
  Expo terminalinde `i` tuşuna basın.

SDK 58 ile uyumlu [Expo Go](https://expo.dev/go?sdkVersion=58) kullanın.
İlk açılışta indirme gerekebilir. Ekranda “KombinAI” ve “Bugün ne giysem?”
görünmelidir.

## Kontroller

Komutları `frontend/` içinde çalıştırın.

```sh
npm run lint
npm run typecheck
npm test
```

Ekran testleri `frontend/__tests__/` altında jest-expo ve React Native
Testing Library ile çalışır. Yeni testleri `Bilesen.test.tsx` biçiminde adlandırın.
