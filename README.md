# Photo Marker — Live WYSIWYG Timestamp & Geotag

Aplikasi web sederhana tanpa login & tanpa registrasi untuk memasang marker *timestamp* dan *geotag* bergaya Timemark secara otomatis pada foto, lengkap dengan editor teks **Live WYSIWYG** langsung di atas foto.

**Demo Live (GitHub Pages):** https://ai256sha-lgtm.github.io/photomarker/

## Fitur Utama
- **Upload Foto Otomatis Pasang Marker**: Mendukung **`.HEIC` / `.HEIF` (iPhone)**, **JPG**, **PNG**, dan **WebP** melalui tombol upload, *drag & drop*, atau `Ctrl+V`.
- **Edit Live WYSIWYG**: Klik langsung semua elemen teks di atas foto (jam, tanggal, hari, alamat, *Coordinate*, *Altitude*, *Photo Code*, label peta, hingga watermark kanan & bawah) untuk mengedit secara *real-time*.
- **Waktu Sekarang & Custom Waktu**: Isi jam/tanggal saat ini dengan 1 klik atau pilih tanggal & jam bebas lewat kalender *Custom Waktu* (format Inggris maupun Indonesia).
- **Update Peta & Lokasi Otomatis via API Gratis (Tanpa API Key)**:
  - **GPS Saya**: Ambil titik GPS perangkat saat ini.
  - **Cari Lokasi & Peta**: Cari nama jalan/gedung/kota untuk memperbarui gambar peta jalan (**Apple Style OSM**, **OpenStreetMap**, atau **Satelit**), teks alamat, koordinat, dan *altitude* secara otomatis.
- **Kompresi & Pengaturan Ukuran Output**: Ekspor ke **JPG**, **WebP**, atau **PNG** dengan preset kualitas, batas resolusi, atau **batas ukuran maksimal file (KB)** otomatis beserta estimasi ukuran *live*.

## Cara Menjalankan
Cukup buka `index.html` melalui server statis lokal (atau aktifkan **GitHub Pages** langsung dari repositori ini):

```bash
python3 -m http.server 8123
```

Lalu buka `http://127.0.0.1:8123/` di browser.
