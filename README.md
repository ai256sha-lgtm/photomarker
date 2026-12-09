# Photo Marker — Multi-Theme Live WYSIWYG Timestamp & Geotag

Aplikasi web untuk memasang marker *timestamp*, *geotag*, peta, dan sensor cuaca secara otomatis pada foto, dilengkapi pengaman **PIN Akses (SHA-256)** serta editor teks **Live WYSIWYG** langsung di atas foto.

**Demo Live (GitHub Pages):** https://ai256sha-lgtm.github.io/photomarker/

## Fitur Utama
- **Pengaman PIN Akses (SHA-256)**: Layar kunci PIN sebelum masuk aplikasi (kode PIN dienkripsi hash SHA-256 + *salt*).
- **2 Pilihan Tema Marker (Otomatis Menyesuaikan Foto Portrait & Landscape)**:
  - **Tema 1 (Gaya Timemark)**: Mini-map Apple Maps + sorot kompas hijau, jam besar condensed, garis emas, kartu koordinat & *altitude* transparan, *Photo Code*, serta watermark vertikal.
  - **Tema 2 (Gaya GPS Map Camera)**: Peta satelit dengan pin lensa kamera merah, lencana `GPS MAP CAMERA`, judul kota emas, alamat lengkap, koordinat `Lat/Long`, tanggal & waktu 12-jam, serta 6 indikator cuaca & sensor berwarna (kecepatan angin, kelembapan, medan magnet `uT`, suhu `°C`, arah kompas, dan ketinggian).
- **Support `.HEIC` / `.HEIF` (iPhone), JPG, PNG, & WebP**: Dilengkapi konverter HEIC otomatis di browser serta tombol **Putar Foto 90°**.
- **Edit Live WYSIWYG di Semua Elemen Teks**: Klik langsung teks mana saja di atas foto untuk mengedit secara *real-time*.
- **Update Peta, Alamat, Altitude & Cuaca Otomatis via API Gratis**: Terintegrasi dengan OpenStreetMap, Esri World Imagery, Nominatim Geocoding, dan Open-Meteo Weather & Elevation API.
- **Kompresi & Pengaturan Ukuran Output**: Ekspor ke **JPG**, **WebP**, atau **PNG** lengkap dengan *preset* hemat, batas resolusi, atau **batas maksimal ukuran file (KB)** otomatis.
