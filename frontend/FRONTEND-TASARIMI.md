# KombinAI frontend tasarımı

KombinAI, kıyafet fotoğraflarını öne çıkaran, mobil öncelikli bir dijital gardırop arayüzü kullanır. Ana ekran kullanıcının «Bugün ne giysem?» sorusuna odaklanır.

## Tasarım referansları

- [Acloset](https://www.acloset.app/) ana referanstır. Günün kombinini büyük bir görselle sunma yaklaşımı, KombinAI’nin giriş ekranını şekillendirir.
- [Libre Closet](https://github.com/Lazztech/Libre-Closet#screenshots) gardırop için referanstır. Fotoğraflı kartların mobil ve masaüstü ızgarasında nasıl yerleşebileceğini gösterir.

## Ekranlar

| Ekran | Yerleşim | Ana işlem |
| --- | --- | --- |
| **Bugün** | «Bugün ne giysem?» başlığı, «Günlük / İş / Özel gün» seçimleri ve üst, alt, ayakkabı görsellerini bir arada gösteren büyük kombin kartı. | **Kaydet** ve **Başka kombin göster** |
| **Gardırop** | Kategori filtrelerinin altında fotoğraf ve parça adından oluşan kartlar. Telefonda iki sütun, geniş ekranda dört sütun. | **Parça ekle** |
| **Kaydedilenler** | Kombin görselleri ve adlarından oluşan ızgara. Bir karta dokununca kombin parçaları açılır. | **Kombini aç** |

Telefonda gezinme ekranın altında yer alır. Masaüstünde aynı üç bağlantı üst çubuğa taşınır. Etkin sayfa hem renkle hem belirgin yazıyla gösterilir.

Gardırop boşken **Bugün** ekranındaki kombin kartının yerini **İlk parçanı ekle** düğmesi alır. Kaydedilenler boşken **Bugüne dön** düğmesi gösterilir.

## Görsel dil

| Öğe | Karar |
| --- | --- |
| Sayfa ve kartlar | Kırık beyaz sayfa `#F7F5EF`, beyaz kartlar `#FFFFFF` |
| Metin | Kömür siyahı `#20241F` |
| Ana düğme | Koyu zeytin yeşili `#344E41` ve beyaz metin |
| İkincil düğme | Beyaz zemin, koyu yeşil kenarlık ve metin |
| Tipografi | Başlıklarda Instrument Serif, arayüz metinlerinde Inter |
| Kartlar | 16 px köşe yarıçapı, ince kenarlık ve kıyafetleri kesmeden gösteren nötr görsel alanı |
| Mobil yerleşim | 16 px yatay boşluk, etkileşimli öğelerde en az 44 × 44 px dokunma alanı |

## Mobil ana ekran taslağı

```text
KombinAI

Bugün ne giysem?
[ Günlük ] [ İş ] [ Özel gün ]

┌──────────────────────────────┐
│       Kombin görselleri      │
│    Üst · Alt · Ayakkabı      │
└──────────────────────────────┘

[ Kaydet ]
[ Başka kombin göster ]

    Bugün    Gardırop    Kaydedilenler
```
