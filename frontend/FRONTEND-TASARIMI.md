# KombinAI mobil arayüzü

Girişten sonra **Dolabım** açılır. Üst çubuktaki simge, her iki sekmede de ızgara ve liste görünümü arasında geçiş yapar. Etkin sekmenin altında siyah çizgi bulunur.

## Dolap

- **Parçalar** sekmesi toplam parça ve kategori sayısını gösterir. Filtreler dolaptaki kategorilerden oluşur. Izgarada telefonda iki, geniş ekranda dört sütun bulunur. Karta dokununca parça düzenleyicisi açılır.
- **Kombinler** sekmesi favoriye eklenen kombinleri iki sütunda gösterir. Kartlar kayıtlı parçaların fotoğraflarını, adlarını ve parça sayısını içerir. Farklı büyüklükte kombinler varsa parça sayısı filtresi görünür.
- Alt menüden dolaba, kombin önerilerine, favorilere ve hesaba ulaşılır. Ortadaki **+** düğmesi fotoğraf ekleme ekranını açar. Parça ekleme ve öneri işlemleri dolap verileri yüklendiğinde kullanılabilir.

## Görsel dil

Renkler ve yazı tipleri [src/theme.ts](src/theme.ts) dosyasında tanımlıdır. Playfair Display ve Raleway uygulamayla birlikte paketlenir.

| Öğe | Tasarım |
| --- | --- |
| Sayfa ve kartlar | Açık zemin `#FDF8F7`, fotoğraf kartlarında `#F7F3F1` |
| Metin | Başlıklarda `#1C1B1B`, açıklamalarda `#4D4540` |
| Ana düğme ve seçili filtre | Siyah zemin, beyaz yazı |
| Izgara | 16 birim yatay kenar boşluğu, yuvarlatılmış kartlar ve 3:4 fotoğraf alanları |

Android örnekleri için [Parçalar](screenshots/tasarim-parts.png) ve [Kombinler](screenshots/tasarim-outfits.png) ekranlarına bakın. Görüntülerde örnek kayıtlar kullanıldı.
