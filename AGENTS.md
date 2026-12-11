# Photo Marker — Project Memory & Agent Rules

## 1. Ringkasan Proyek & Stack
- **Nama Aplikasi**: Photo Marker (`https://github.com/ai256sha-lgtm/photomarker`, Live GitHub Pages: `https://ai256sha-lgtm.github.io/photomarker/`).
- **Arsitektur**: Murni *Static Single-Page Progressive Web App (PWA)* tanpa *build step* (`index.html`, `styles.css`, `app.js`, `manifest.webmanifest`, `sw.js`, `icons/*` — Vanilla JS + HTML5 Canvas 2D, tidak memakai Node/npm/bundler).
- **Mobile & PWA Native UX**: Pada layar `<= 820px`, kontrol utama berpindah ke *bottom dock* tetap (`#mobileDock`) dan panel pengaturan (`#timePopover`, `#mapPopover`, `#compressPopover`) otomatis tampil sebagai *slide-up bottom sheet* di atas `#sheetBackdrop` dengan dukungan *safe-area*, *offline cache* (`sw.js`), tombol *Install App* (`#btnInstallApp`), serta *Web Share API* (`#btnShareMain`).
- **Menjalankan Lokal**: `python3 -m http.server 8123 --bind 127.0.0.1` lalu buka `http://127.0.0.1:8123/`.
- **Bahasa Komunikasi**: Gunakan **Bahasa Indonesia** yang ringkas dan jelas.

## 2. Peta Kode (`index.html`, `styles.css`, `app.js`)
Gunakan peta bagian ini agar bisa langsung melompat (`grep` / `read_file` dengan `StartLine`/`EndLine`) tanpa membaca seluruh file dari awal:

### `index.html` (~616 baris)
- `#pinGate` & `#pinForm`: Layar kunci PIN + *keypad* sebelum masuk ke `#appShell`.
- `.topbar`: Pemilih 5 Tema (`.theme-tab[data-theme="theme1..theme5"]`), Upload Foto (`.heic/.heif/image/*`), Putar Foto 90° (`#btnRotatePhoto`), Waktu Sekarang (`#btnNow`), Custom Waktu (`#timePopover`), GPS Saya (`#btnLiveGps`), Lokasi & Peta API (`#mapPopover`), Acak (`#btnRandomCode`), Reset (`#btnReset`), Kompresi & Output (`#compressPopover`), Download (`#btnDownloadMain`), dan Kunci Ulang (`#btnLockApp`).
- `#photoStage`: Kontainer foto (`#photoImg`) + 5 layer overlay marker (`#theme1Layer` .. `#theme5Layer`), di mana **semua elemen teks memiliki `class="... editable-text" contenteditable="true" spellcheck="false"`**.

### `styles.css` (~1.670 baris)
- Variabel skala responsif pada `.photo-stage`:
  - `--u`: `min(W, H) / 564` (dipakai **Tema 1 — Timemark**)
  - `--u2`: `min(W, H) / 701` (dipakai **Tema 2 — GPS Map Camera**)
  - `--u3`: `min(W, H) / 576` (dipakai **Tema 3 — Journey Stamp**, **Tema 4 — Timestamp Classic**, & **Tema 5 — GeoCam Modern**)
- Selektor orientasi otomatis: `.photo-stage[data-orientation="portrait"]` dan `.photo-stage[data-orientation="landscape"]`.

### `app.js` (~3.236 baris) — Cari berdasarkan nama fungsi/bagian:
1. **PIN Lock Gate** (`PIN_SALT`, `PIN_EXPECTED_SHA256`, `sha256PureJs`, `computeSaltedPinHash`, `unlockAppUI`, `lockAppUI`): Verifikasi PIN dengan *Salted SHA-256* (Web Crypto + fallback pure-JS untuk HTTP LAN / `file://`) dan sesi `sessionStorage`.
2. **Konfigurasi 5 Tema** (`THEME_CONFIGS`, `switchTheme`, `updateMarkerScale`): Menyimpan nilai *default* teks, koordinat, zoom, arah kompas, dan mode peta tiap tema.
3. **Renderer Kanvas Ikon & Peta** (`drawGmcBadgeIconToContext`, `drawJourneyAppIconToContext`, `drawSensorIconToContext`, `renderTheme1MiniMapToContext`, `renderTheme2MapToContext`, `renderTheme3MapToContext`, `renderTheme4CompassToContext`, `renderTheme5RadarToContext`, `refreshAllMapsAndIcons`): Fungsi gambar vektor Canvas 2D yang dipakai **bersama** oleh pratinjau DOM *live* dan pengekspor HD.
4. **Dekoder `.HEIC` / `.HEIF`** (`hasHeicMagicBytes`, `isHeicBlob`, `convertHeicToJpegBlob`, `decodeAnyImageFileToUrl`, `handleImageFile`): Deteksi ekstensi + *magic bytes* ISO-BMFF `ftyp`, konversi di browser via `heic-to@1.3.0` (libheif modern) dengan fallback `heic2any@0.0.4`.
5. **Sinkronisasi Waktu** (`applyDateObjectToMarker`, `applyCustomInputsToMarker`): Memperbarui format tanggal/jam spesifik untuk kelima tema sekaligus.
6. **Integrasi API Gratis Tanpa API Key** (`loadMapTilesFromApi`, `updateFullLocation`, `performPlaceSearch`, `fetchReverseDetails`, `fetchElevationAndWeather`):
   - *Map Tiles* (`crossOrigin="anonymous"`): OpenStreetMap (`tile.openstreetmap.org`, dengan filter warna lembut untuk mode `apple-osm`) & Esri World Imagery (`server.arcgisonline.com` untuk mode `satellite`).
   - *Geocoding & Reverse Geocoding*: Nominatim OpenStreetMap + fallback Photon Komoot.
   - *Elevation & Live Weather*: Open-Meteo API (`/v1/elevation` & `/v1/forecast` untuk suhu `°C`, kelembapan `%`, kecepatan angin `km/h`).
7. **Kompresi & Ekspor Vektor Resolusi Penuh** (`renderMarkedCanvasAtSize`, `generateOutputBlob`, `scheduleEstimateUpdate`, `downloadCompressedImage`):
   - Mengukur posisi aktual setiap elemen DOM (`el.getBoundingClientRect()` relatif terhadap `photoImg`) lalu merender ulang teks, kartu, peta, dan ikon secara vektor tajam langsung pada resolusi target `(outW, outH)`.
   - Mendukung format **JPG**, **WebP**, **PNG**, batas sisi panjang (`1024px`–`2560px` / Asli), serta mode **Target Maksimal KB** (*binary search* kualitas + penurunan skala bertahap).

## 3. Aturan Wajib (Invariants)
1. **Keamanan PIN & Kredensial (KRITIS)**:
   - **DILARANG KERAS** menuliskan angka PIN asli (*plaintext*) atau GitHub Personal Access Token (`ghp_...`) di file mana pun (termasuk kode, komentar, commit message, `AGENTS.md`, maupun `.git/config`).
   - Untuk mengubah PIN, aktifkan skill `change-access-pin`. Untuk `git push` dengan token, gunakan header sementara `git -c http.extraHeader="Authorization: Basic ..."` tanpa mengubah URL `remote origin`.
2. **Kesetaraan Live WYSIWYG & Hasil Download (1:1 Parity)**:
   - Setiap teks yang tampil di marker **wajib** bisa diklik dan diedit langsung di atas foto (`contenteditable="true"`).
   - Setiap penambahan/perubahan elemen visual di HTML/CSS tema **wajib** diikuti pembaruan gambar di `renderMarkedCanvasAtSize(outW, outH)` agar hasil unduhan JPG/WebP/PNG identik 100% (*plek ketiplek*) dengan tampilan di layar.
3. **Otomatis Portrait & Landscape Murni di Dalam Foto**:
   - Semua tema harus otomatis proporsional pada foto *Portrait* maupun *Landscape*. Jangan menambahkan bingkai luar foto (*outer frame*) atau tabel formulir laporan panjang kecuali diminta secara eksplisit oleh pengguna.
