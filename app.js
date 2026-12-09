(() => {
  // Exact template defaults matching reference image
  const TEMPLATE_DEFAULTS = {
    mapBrandText: 'Maps',
    timeText: '13:44',
    dateText: '25 Sep 2026',
    dayText: 'Fri',
    addressText: 'Jalan Bantul, Bantul, Yogyakarta',
    coordText: 'Coordinate: 7.967140°S, 110.287119°E',
    altitudeText: 'Altitude: 17.0m',
    photoCodeLabel: 'Photo Code:',
    photoCodeValue: 'DG61YRX1TCXY44',
    verticalVerifiedText: 'DG61YRX1TCXY44  Timemark Verified',
    photoByText: 'Photo by',
    brandYellowText: 'Time',
    brandWhiteText: 'mark',
    lat: -7.96714,
    lon: 110.287119,
    zoom: 16,
    coneAngle: 212,
    mapMode: 'apple-osm',
    customDateVal: '2026-09-25',
    customTimeVal: '13:44',
    dayLang: 'en',
  };

  // Application State
  const state = {
    lat: TEMPLATE_DEFAULTS.lat,
    lon: TEMPLATE_DEFAULTS.lon,
    zoom: TEMPLATE_DEFAULTS.zoom,
    coneAngle: TEMPLATE_DEFAULTS.coneAngle,
    mapMode: TEMPLATE_DEFAULTS.mapMode,
    customMapImage: null,
    rawTileCanvas: null,
    tileCacheKey: '',
    syncCode: true,
    dayLang: TEMPLATE_DEFAULTS.dayLang,
    fileNameBase: 'photo-marker',
    currentObjectUrl: null,
    // Output & Compression Settings
    outFormat: 'jpeg', // 'jpeg' | 'webp' | 'png'
    outQuality: 85, // 15..100
    outMaxRes: 1920, // 0 = original, or max long edge px
    outTargetKbEnabled: false,
    outTargetKb: 250,
    activePreset: 'balanced', // 'hd' | 'balanced' | 'small' | 'targetkb' | 'custom'
  };

  const tileImgCache = new Map();

  // Core DOM Elements
  const photoStage = document.getElementById('photoStage');
  const photoImg = document.getElementById('photoImg');
  const photoInput = document.getElementById('photoInput');
  const stageLoading = document.getElementById('stageLoading');
  const stageLoadingText = document.getElementById('stageLoadingText');
  const tmMapBox = document.getElementById('tmMapBox');
  const miniMapCanvas = document.getElementById('miniMapCanvas');
  const mapLoadingBadge = document.getElementById('mapLoadingBadge');
  const dragOverlay = document.getElementById('dragOverlay');
  const toastEl = document.getElementById('toast');

  const editableIds = [
    'mapBrandText',
    'timeText',
    'dateText',
    'dayText',
    'addressText',
    'coordText',
    'altitudeText',
    'photoCodeLabel',
    'photoCodeValue',
    'verticalVerifiedText',
    'photoByText',
    'brandYellowText',
    'brandWhiteText',
  ];

  const els = {};
  editableIds.forEach((id) => {
    els[id] = document.getElementById(id);
  });

  // Toolbar & Popover Controls
  const btnNow = document.getElementById('btnNow');
  const btnCustomTime = document.getElementById('btnCustomTime');
  const timePopover = document.getElementById('timePopover');
  const customDateInput = document.getElementById('customDateInput');
  const customTimeInput = document.getElementById('customTimeInput');
  const dayLangSelect = document.getElementById('dayLangSelect');

  const btnLiveGps = document.getElementById('btnLiveGps');
  const btnLiveGpsLabel = document.getElementById('btnLiveGpsLabel');
  const btnMapSettings = document.getElementById('btnMapSettings');
  const mapPopover = document.getElementById('mapPopover');
  const placeSearchInput = document.getElementById('placeSearchInput');
  const btnSearchPlace = document.getElementById('btnSearchPlace');
  const searchResults = document.getElementById('searchResults');
  const btnSyncFromCoord = document.getElementById('btnSyncFromCoord');
  const segBtns = document.querySelectorAll('.seg-btn');
  const customMapControls = document.getElementById('customMapControls');
  const customMapInput = document.getElementById('customMapInput');
  const mapZoomInput = document.getElementById('mapZoomInput');
  const mapZoomVal = document.getElementById('mapZoomVal');
  const coneAngleInput = document.getElementById('coneAngleInput');
  const coneAngleVal = document.getElementById('coneAngleVal');
  const syncCodeToggle = document.getElementById('syncCodeToggle');

  const btnRandomCode = document.getElementById('btnRandomCode');
  const btnReset = document.getElementById('btnReset');

  // Compression & Download Controls
  const btnCompressSettings = document.getElementById('btnCompressSettings');
  const compressSummaryBadge = document.getElementById('compressSummaryBadge');
  const compressPopover = document.getElementById('compressPopover');
  const presetBtns = document.querySelectorAll('.preset-btn');
  const fmtBtns = document.querySelectorAll('.fmt-btn');
  const qualityGroup = document.getElementById('qualityGroup');
  const qualityInput = document.getElementById('qualityInput');
  const qualityVal = document.getElementById('qualityVal');
  const maxResSelect = document.getElementById('maxResSelect');
  const targetKbGroup = document.getElementById('targetKbGroup');
  const enableTargetKb = document.getElementById('enableTargetKb');
  const targetKbRow = document.getElementById('targetKbRow');
  const targetKbInput = document.getElementById('targetKbInput');
  const kbPills = document.querySelectorAll('.kb-pill');
  const estDimensions = document.getElementById('estDimensions');
  const estFileSize = document.getElementById('estFileSize');
  const btnDownloadMain = document.getElementById('btnDownloadMain');
  const btnDownloadLabel = document.getElementById('btnDownloadLabel');

  let toastTimer = null;
  function showToast(msg, duration = 2900) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, duration);
  }

  function formatByteSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1000) return `${kb < 100 ? kb.toFixed(1) : Math.round(kb)} KB`;
    return `${(kb / 1024).toFixed(2)} MB`;
  }

  function updateMarkerScale() {
    const rect = photoImg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const minDim = Math.min(rect.width, rect.height);
    const u = minDim / 564;
    photoStage.style.setProperty('--u', `${u}px`);
  }

  const resizeObserver = new ResizeObserver(() => updateMarkerScale());
  resizeObserver.observe(photoImg);
  window.addEventListener('resize', updateMarkerScale);

  // =========================================================================
  // HEIC / HEIF DETECTION & CLIENT-SIDE CONVERSION
  // =========================================================================
  async function hasHeicMagicBytes(blob) {
    try {
      const slice = blob.slice(0, 16);
      const buf = await slice.arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (bytes.length < 12) return false;
      const boxType = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
      if (boxType !== 'ftyp') return false;
      const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
      return ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(brand);
    } catch {
      return false;
    }
  }

  async function isHeicBlob(file) {
    const type = (file.type || '').toLowerCase();
    const name = (file.name || '').toLowerCase();
    if (type.includes('heic') || type.includes('heif') || /\.(heic|heif)$/.test(name)) {
      return true;
    }
    return hasHeicMagicBytes(file);
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (window.HeicTo || window.heic2any) return resolve();
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('Gagal memuat script decoder HEIC')), { once: true });
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Gagal memuat decoder HEIC'));
      document.head.appendChild(s);
    });
  }

  async function convertHeicToJpegBlob(file) {
    // 1. Primary modern libheif decoder: HeicTo (supports iOS 16/17/18/19 HEIC)
    if (typeof window.HeicTo !== 'function') {
      try {
        await loadScriptOnce('https://cdn.jsdelivr.net/npm/heic-to@1.3.0/dist/iife/heic-to.js');
      } catch {
        // Fallback below
      }
    }
    if (typeof window.HeicTo === 'function') {
      try {
        const outBlob = await window.HeicTo({
          blob: file,
          type: 'image/jpeg',
          quality: 0.94,
        });
        if (outBlob) return outBlob;
      } catch (err) {
        console.warn('HeicTo failed, trying fallback heic2any:', err);
      }
    }

    // 2. Fallback decoder: heic2any
    if (typeof window.heic2any !== 'function') {
      await loadScriptOnce('https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js');
    }
    if (typeof window.heic2any === 'function') {
      const res = await window.heic2any({
        blob: file,
        toType: 'image/jpeg',
        quality: 0.94,
      });
      return Array.isArray(res) ? res[0] : res;
    }

    throw new Error('Library konversi HEIC tidak dapat dimuat.');
  }

  // Decode any image file (including .HEIC / .HEIF even when file.type is empty!) into an Object URL
  async function decodeAnyImageFileToUrl(file) {
    const heic = await isHeicBlob(file);
    const isStandardImage = (file.type || '').startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name || '');

    if (!heic && !isStandardImage) {
      throw new Error('Format file tidak didukung. Gunakan HEIC, JPG, PNG, atau WebP.');
    }

    if (heic) {
      const convertedBlob = await convertHeicToJpegBlob(file);
      return { url: URL.createObjectURL(convertedBlob), wasHeic: true };
    }

    return { url: URL.createObjectURL(file), wasHeic: false };
  }

  // =========================================================================
  // TIME & CUSTOM DATE/TIME PICKER LOGIC
  // =========================================================================
  const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAYS_ID_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const DAYS_ID_FULL = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  function applyDateObjectToMarker(dateObj) {
    const hh = String(dateObj.getHours()).padStart(2, '0');
    const mm = String(dateObj.getMinutes()).padStart(2, '0');
    const dd = String(dateObj.getDate()).padStart(2, '0');
    const yyyy = dateObj.getFullYear();
    const mIdx = dateObj.getMonth();
    const dIdx = dateObj.getDay();

    const monthName = state.dayLang === 'en' ? MONTHS_EN[mIdx] : MONTHS_ID[mIdx];
    let dayName = DAYS_EN[dIdx];
    if (state.dayLang === 'id') dayName = DAYS_ID_SHORT[dIdx];
    else if (state.dayLang === 'id-full') dayName = DAYS_ID_FULL[dIdx];

    els.timeText.textContent = `${hh}:${mm}`;
    els.dateText.textContent = `${dd} ${monthName} ${yyyy}`;
    els.dayText.textContent = dayName;

    const isoMonth = String(mIdx + 1).padStart(2, '0');
    customDateInput.value = `${yyyy}-${isoMonth}-${dd}`;
    customTimeInput.value = `${hh}:${mm}`;
  }

  function applyCustomInputsToMarker() {
    const dVal = customDateInput.value;
    const tVal = customTimeInput.value || '00:00';
    if (!dVal) return;
    const [y, m, d] = dVal.split('-').map(Number);
    const [hh, mm] = tVal.split(':').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
    if (!isNaN(dt.getTime())) {
      applyDateObjectToMarker(dt);
    }
  }

  btnNow.addEventListener('click', () => {
    applyDateObjectToMarker(new Date());
    showToast('Jam & tanggal diperbarui ke waktu sekarang.');
  });

  customDateInput.addEventListener('input', applyCustomInputsToMarker);
  customTimeInput.addEventListener('input', applyCustomInputsToMarker);
  dayLangSelect.addEventListener('change', () => {
    state.dayLang = dayLangSelect.value;
    applyCustomInputsToMarker();
  });

  // =========================================================================
  // POPOVER MANAGEMENT
  // =========================================================================
  function closeAllPopovers() {
    timePopover.hidden = true;
    mapPopover.hidden = true;
    compressPopover.hidden = true;
  }

  btnCustomTime.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasHidden = timePopover.hidden;
    closeAllPopovers();
    timePopover.hidden = !wasHidden;
  });

  btnMapSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasHidden = mapPopover.hidden;
    closeAllPopovers();
    mapPopover.hidden = !wasHidden;
    if (!mapPopover.hidden) {
      setTimeout(() => placeSearchInput.focus(), 40);
    }
  });

  btnCompressSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasHidden = compressPopover.hidden;
    closeAllPopovers();
    compressPopover.hidden = !wasHidden;
    if (!compressPopover.hidden) {
      scheduleEstimateUpdate();
    }
  });

  tmMapBox.addEventListener('click', (e) => {
    if (e.target === els.mapBrandText) return;
    e.stopPropagation();
    closeAllPopovers();
    mapPopover.hidden = false;
    setTimeout(() => placeSearchInput.focus(), 40);
  });

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = document.getElementById(btn.dataset.close);
      if (target) target.hidden = true;
    });
  });

  document.addEventListener('click', (e) => {
    if (!timePopover.hidden && !timePopover.contains(e.target) && e.target !== btnCustomTime) {
      timePopover.hidden = true;
    }
    if (!mapPopover.hidden && !mapPopover.contains(e.target) && e.target !== btnMapSettings && !tmMapBox.contains(e.target)) {
      mapPopover.hidden = true;
    }
    if (!compressPopover.hidden && !compressPopover.contains(e.target) && !btnCompressSettings.contains(e.target)) {
      compressPopover.hidden = true;
    }
  });

  // =========================================================================
  // COORDINATE FORMATTING, REVERSE GEOCODING, ELEVATION & MAP TILE API
  // =========================================================================
  function formatTimemarkCoord(lat, lon) {
    const ns = lat < 0 ? 'S' : 'N';
    const ew = lon < 0 ? 'W' : 'E';
    return `Coordinate: ${Math.abs(lat).toFixed(6)}°${ns}, ${Math.abs(lon).toFixed(6)}°${ew}`;
  }

  function parseCoordinates(str) {
    const cleaned = String(str || '').replace(/^Coordinate\s*:\s*/i, '').trim();
    const regex = /(-?\d+(?:\.\d+)?)\s*°?\s*([NSns])?\s*[,;/\s]+\s*(-?\d+(?:\.\d+)?)\s*°?\s*([EWew])?/;
    const m = cleaned.match(regex);
    if (!m) return null;
    let lat = parseFloat(m[1]);
    const ns = (m[2] || '').toUpperCase();
    let lon = parseFloat(m[3]);
    const ew = (m[4] || '').toUpperCase();
    if (ns === 'S' && lat > 0) lat = -lat;
    if (ns === 'N' && lat < 0) lat = -lat;
    if (ew === 'W' && lon > 0) lon = -lon;
    if (ew === 'E' && lon < 0) lon = -lon;
    if (isNaN(lat) || isNaN(lon) || Math.abs(lat) > 85.05 || Math.abs(lon) > 180) return null;
    return { lat, lon };
  }

  function cleanStateName(stateStr) {
    if (!stateStr) return '';
    return stateStr
      .replace(/^Daerah Istimewa\s+/i, '')
      .replace(/^Daerah Khusus Ibukota\s+/i, '')
      .replace(/^DKI\s+/i, '')
      .replace(/^Provinsi\s+/i, '')
      .trim();
  }

  function formatNominatimAddress(item) {
    const a = item.address || {};
    const primary =
      a.road ||
      a.pedestrian ||
      a.amenity ||
      a.building ||
      a.tourism ||
      a.shop ||
      a.neighbourhood ||
      a.suburb ||
      a.village ||
      a.hamlet ||
      item.name ||
      '';
    const area =
      a.city ||
      a.county ||
      a.town ||
      a.municipality ||
      a.city_district ||
      a.suburb ||
      a.village ||
      '';
    const region = cleanStateName(a.state || a.region || a.country || '');

    const parts = [];
    [primary, area, region].forEach((p) => {
      const trimmed = (p || '').trim();
      if (trimmed && !parts.some((existing) => existing.toLowerCase() === trimmed.toLowerCase())) {
        parts.push(trimmed);
      }
    });

    if (parts.length > 0) return parts.join(', ');
    if (item.display_name) {
      return item.display_name.split(',').slice(0, 3).map((s) => s.trim()).join(', ');
    }
    return '';
  }

  async function fetchReverseAddress(lat, lon) {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&accept-language=id`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) return null;
      const data = await res.json();
      return formatNominatimAddress(data);
    } catch {
      return null;
    }
  }

  async function fetchElevationMeters(lat, lon) {
    try {
      const url = `https://api.open-meteo.com/v1/elevation?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      if (data && Array.isArray(data.elevation) && typeof data.elevation[0] === 'number') {
        return data.elevation[0];
      }
      return null;
    } catch {
      return null;
    }
  }

  function getTileUrl(provider, z, x, y) {
    if (provider === 'satellite') {
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    }
    return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  }

  function loadTileImage(url) {
    if (tileImgCache.has(url)) {
      return Promise.resolve(tileImgCache.get(url));
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        tileImgCache.set(url, img);
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  let activeTileJob = 0;
  async function loadMapTilesFromApi(forceReload = false) {
    if (state.mapMode === 'custom') {
      refreshMiniMap();
      return;
    }

    const provider = state.mapMode === 'satellite' ? 'satellite' : 'osm';
    const key = `${provider}:${state.zoom}:${state.lat.toFixed(6)}:${state.lon.toFixed(6)}`;
    if (!forceReload && state.tileCacheKey === key && state.rawTileCanvas) {
      refreshMiniMap();
      return;
    }

    const jobId = ++activeTileJob;
    mapLoadingBadge.hidden = false;

    const z = state.zoom;
    const latRad = (state.lat * Math.PI) / 180;
    const n = Math.pow(2, z);
    const exactX = ((state.lon + 180) / 360) * n;
    const exactY = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

    const centerTileX = Math.floor(exactX);
    const centerTileY = Math.floor(exactY);
    const offsetPxX = (exactX - centerTileX) * 256;
    const offsetPxY = (exactY - centerTileY) * 256;

    const canvasSize = 360;
    const offCanvas = document.createElement('canvas');
    offCanvas.width = canvasSize;
    offCanvas.height = canvasSize;
    const octx = offCanvas.getContext('2d');
    octx.fillStyle = '#faf7f1';
    octx.fillRect(0, 0, canvasSize, canvasSize);

    const tasks = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const tx = ((centerTileX + dx) % n + n) % n;
        const ty = centerTileY + dy;
        if (ty < 0 || ty >= n) continue;
        const url = getTileUrl(provider, z, tx, ty);
        tasks.push(
          loadTileImage(url).then((img) => {
            if (!img) return false;
            const drawX = canvasSize / 2 - offsetPxX + dx * 256;
            const drawY = canvasSize / 2 - offsetPxY + dy * 256;
            octx.drawImage(img, drawX, drawY, 256, 256);
            return true;
          })
        );
      }
    }

    const loaded = await Promise.all(tasks);
    if (jobId !== activeTileJob) return;
    mapLoadingBadge.hidden = true;

    if (loaded.some(Boolean)) {
      state.rawTileCanvas = offCanvas;
      state.tileCacheKey = key;
    } else {
      state.rawTileCanvas = null;
      state.tileCacheKey = '';
    }
    refreshMiniMap();
  }

  async function updateFullLocation(lat, lon, opts = {}) {
    state.lat = lat;
    state.lon = lon;
    els.coordText.textContent = formatTimemarkCoord(lat, lon);

    if (state.mapMode === 'custom') {
      state.mapMode = 'apple-osm';
      updateMapModeButtons();
    }

    const tilePromise = loadMapTilesFromApi(true);
    const addrPromise = opts.address ? Promise.resolve(opts.address) : fetchReverseAddress(lat, lon);
    const elevPromise =
      typeof opts.altitudeMeters === 'number' && !isNaN(opts.altitudeMeters)
        ? Promise.resolve(opts.altitudeMeters)
        : fetchElevationMeters(lat, lon);

    const [addr, elev] = await Promise.all([addrPromise, elevPromise, tilePromise]);

    if (addr) els.addressText.textContent = addr;
    if (typeof elev === 'number' && !isNaN(elev)) {
      els.altitudeText.textContent = `Altitude: ${elev.toFixed(1)}m`;
    }
    refreshMiniMap();
  }

  btnLiveGps.addEventListener('click', () => {
    if (!navigator.geolocation) {
      showToast('Browser tidak mendukung Geolocation. Gunakan fitur Cari Lokasi.');
      closeAllPopovers();
      mapPopover.hidden = false;
      placeSearchInput.focus();
      return;
    }

    btnLiveGpsLabel.textContent = 'Mencari GPS...';
    btnLiveGps.disabled = true;
    showToast('Mengambil titik GPS perangkat & memuat peta API...');

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        btnLiveGpsLabel.textContent = 'GPS Saya';
        btnLiveGps.disabled = false;
        const { latitude, longitude, altitude, heading } = pos.coords;
        if (typeof heading === 'number' && !isNaN(heading)) {
          state.coneAngle = Math.round((heading - 90 + 360) % 360);
          coneAngleInput.value = String(state.coneAngle);
          coneAngleVal.textContent = `${state.coneAngle}°`;
        }
        await updateFullLocation(latitude, longitude, {
          altitudeMeters: typeof altitude === 'number' ? altitude : undefined,
        });
        showToast('Lokasi GPS, alamat, altitude, & peta berhasil diperbarui!');
      },
      (err) => {
        btnLiveGpsLabel.textContent = 'GPS Saya';
        btnLiveGps.disabled = false;
        let reason = 'Gagal mendapatkan sinyal GPS perangkat.';
        if (err && err.code === 1) {
          reason = 'Izin lokasi ditolak di browser. Silakan ketik nama lokasi di kotak pencarian ini.';
        } else if (err && err.code === 2) {
          reason = 'Sinyal GPS perangkat tidak tersedia. Silakan cari nama jalan/kota di bawah ini.';
        } else if (err && err.code === 3) {
          reason = 'Waktu tunggu GPS habis. Silakan cari nama lokasi secara langsung.';
        }
        showToast(reason, 4000);
        closeAllPopovers();
        mapPopover.hidden = false;
        setTimeout(() => placeSearchInput.focus(), 50);
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 }
    );
  });

  async function performPlaceSearch() {
    const q = (placeSearchInput.value || '').trim();
    if (!q) {
      showToast('Ketik nama jalan, tempat, kota, atau koordinat terlebih dahulu.');
      placeSearchInput.focus();
      return;
    }

    const directCoord = parseCoordinates(q);
    if (directCoord) {
      searchResults.hidden = true;
      showToast('Memuat peta & alamat dari koordinat...');
      await updateFullLocation(directCoord.lat, directCoord.lon);
      showToast('Peta, alamat, & altitude diperbarui!');
      return;
    }

    btnSearchPlace.disabled = true;
    btnSearchPlace.textContent = '...';
    searchResults.innerHTML = '<div class="search-item">Mencari lokasi via API...</div>';
    searchResults.hidden = false;

    try {
      let items = [];
      const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&accept-language=id&q=${encodeURIComponent(q)}`;
      const res = await fetch(nomUrl, { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = await res.json();
        items = data.map((row) => ({
          lat: parseFloat(row.lat),
          lon: parseFloat(row.lon),
          shortAddr: formatNominatimAddress(row),
          fullLabel: row.display_name,
        }));
      }

      if (items.length === 0) {
        const phoUrl = `https://photon.komoot.io/api/?limit=6&q=${encodeURIComponent(q)}`;
        const pRes = await fetch(phoUrl);
        if (pRes.ok) {
          const pData = await pRes.json();
          items = (pData.features || []).map((f) => {
            const p = f.properties || {};
            const [lon, lat] = f.geometry.coordinates;
            const parts = [p.name || p.street, p.city || p.county || p.district, cleanStateName(p.state || p.country)]
              .filter(Boolean);
            return {
              lat,
              lon,
              shortAddr: parts.join(', '),
              fullLabel: [p.name, p.street, p.city, p.state, p.country].filter(Boolean).join(', '),
            };
          });
        }
      }

      searchResults.innerHTML = '';
      if (items.length === 0) {
        searchResults.innerHTML = '<div class="search-item">Lokasi tidak ditemukan. Coba kata kunci lain.</div>';
      } else {
        items.forEach((item) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'search-item';
          const titleEl = document.createElement('strong');
          titleEl.textContent = item.shortAddr || item.fullLabel;
          const subEl = document.createElement('span');
          subEl.textContent = `${item.lat.toFixed(5)}, ${item.lon.toFixed(5)} — ${item.fullLabel}`;
          btn.appendChild(titleEl);
          btn.appendChild(subEl);

          btn.addEventListener('click', async () => {
            searchResults.hidden = true;
            showToast(`Memuat peta: ${item.shortAddr}...`);
            await updateFullLocation(item.lat, item.lon, { address: item.shortAddr });
            showToast('Gambar peta, alamat, koordinat & altitude diperbarui!');
          });
          searchResults.appendChild(btn);
        });
      }
    } catch {
      searchResults.innerHTML = '<div class="search-item">Gagal menghubungi server pencarian lokasi.</div>';
    } finally {
      btnSearchPlace.disabled = false;
      btnSearchPlace.textContent = 'Cari';
    }
  }

  btnSearchPlace.addEventListener('click', performPlaceSearch);
  placeSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      performPlaceSearch();
    }
  });

  btnSyncFromCoord.addEventListener('click', async () => {
    const parsed = parseCoordinates(els.coordText.textContent || '');
    if (!parsed) {
      showToast('Format teks Coordinate tidak valid (contoh: 7.967140°S, 110.287119°E)');
      return;
    }
    showToast('Memperbarui peta, alamat & altitude dari Coordinate...');
    await updateFullLocation(parsed.lat, parsed.lon);
    showToast('Peta & data lokasi berhasil disinkronkan!');
  });

  let coordDebounce = null;
  els.coordText.addEventListener('input', () => {
    clearTimeout(coordDebounce);
    coordDebounce = setTimeout(() => {
      const parsed = parseCoordinates(els.coordText.textContent || '');
      if (parsed) {
        state.lat = parsed.lat;
        state.lon = parsed.lon;
        loadMapTilesFromApi(false);
      }
    }, 650);
  });

  // =========================================================================
  // MINI MAP CANVAS RENDERER
  // =========================================================================
  function getStreetLabelFromAddress() {
    const raw = (els.addressText.textContent || '').trim();
    if (!raw) return 'JALAN BANTUL';
    const firstPart = raw.split(',')[0].trim();
    return (firstPart || raw).toUpperCase();
  }

  function renderMiniMapToContext(ctx, S) {
    ctx.save();
    ctx.clearRect(0, 0, S, S);

    if (state.mapMode === 'custom' && state.customMapImage) {
      const img = state.customMapImage;
      const scale = Math.max(S / img.naturalWidth, S / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (S - dw) / 2, (S - dh) / 2, dw, dh);
    } else if (state.rawTileCanvas) {
      ctx.save();
      if (state.mapMode === 'apple-osm') {
        ctx.filter = 'saturate(0.52) brightness(1.05) contrast(0.95)';
      }
      const srcSize = state.rawTileCanvas.width;
      const crop = Math.min(srcSize, 302);
      const sx = (srcSize - crop) / 2;
      const sy = (srcSize - crop) / 2;
      ctx.drawImage(state.rawTileCanvas, sx, sy, crop, crop, 0, 0, S, S);
      ctx.restore();
    } else {
      drawAppleStyleVectorBase(ctx, S, getStreetLabelFromAddress());
    }

    drawRadarAndPin(ctx, S, state.coneAngle);
    ctx.restore();
  }

  function drawAppleStyleVectorBase(ctx, S, streetName) {
    const k = S / 151;
    ctx.fillStyle = '#faf7f1';
    ctx.fillRect(0, 0, S, S);

    ctx.fillStyle = '#f3efe7';
    const blocks = [
      [[8, 8], [58, 12], [50, 48], [6, 42]],
      [[98, 6], [146, 10], [142, 54], [88, 46]],
      [[10, 65], [56, 72], [44, 118], [8, 110]],
      [[84, 72], [144, 76], [145, 134], [72, 128]],
    ];
    blocks.forEach((poly) => {
      ctx.beginPath();
      poly.forEach(([x, y], idx) => {
        if (idx === 0) ctx.moveTo(x * k, y * k);
        else ctx.lineTo(x * k, y * k);
      });
      ctx.closePath();
      ctx.fill();
    });

    ctx.strokeStyle = '#9dd4f0';
    ctx.lineWidth = 1.7 * k;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(41 * k, 0);
    ctx.bezierCurveTo(34 * k, 12 * k, 20 * k, 20 * k, 18 * k, 36 * k);
    ctx.bezierCurveTo(16 * k, 50 * k, 32 * k, 64 * k, 46 * k, 75 * k);
    ctx.bezierCurveTo(56 * k, 83 * k, 45 * k, 96 * k, 38 * k, 112 * k);
    ctx.stroke();

    const minorRoads = [
      [[0, 28], [38, 32], [68, 39], [92, 46], [128, 49], [151, 46]],
      [[0, 58], [32, 60], [74, 68], [116, 70], [151, 68]],
      [[0, 92], [28, 90], [64, 96], [112, 98], [151, 96]],
      [[0, 122], [48, 124], [89, 123], [132, 126], [151, 124]],
      [[24, 0], [22, 34], [28, 62], [22, 95], [26, 151]],
      [[54, 0], [50, 38], [46, 66], [36, 118], [32, 151]],
      [[108, 0], [104, 48], [98, 98], [95, 151]],
      [[130, 0], [128, 49], [122, 70], [125, 126], [128, 151]],
      [[78, 43], [74, 68]],
      [[86, 97], [82, 138], [114, 140]],
    ];

    const strokePaths = (paths, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width * k;
      paths.forEach((pts) => {
        ctx.beginPath();
        pts.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x * k, y * k);
          else ctx.lineTo(x * k, y * k);
        });
        ctx.stroke();
      });
    };

    strokePaths(minorRoads, '#e4dfd6', 3.6);
    strokePaths(minorRoads, '#ffffff', 2.2);

    const mainRoad = [[[45, 151], [75.5, 76.5], [107, 0]]];
    strokePaths(mainRoad, '#c9cfd8', 6.2);
    strokePaths(mainRoad, '#eaedf1', 4.2);

    const roadAngle = Math.atan2(0 - 151, 107 - 45);
    ctx.save();
    ctx.font = `600 ${6.8 * k}px "Roboto", -apple-system, sans-serif`;
    ctx.fillStyle = '#484a4f';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 2 * k;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.save();
    ctx.translate(93.5 * k, 33 * k);
    ctx.rotate(roadAngle);
    ctx.strokeText(streetName.slice(0, 14), 0, 0);
    ctx.fillText(streetName.slice(0, 14), 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(54.5 * k, 128 * k);
    ctx.rotate(roadAngle);
    ctx.strokeText(streetName, 0, 0);
    ctx.fillText(streetName, 0, 0);
    ctx.restore();
    ctx.restore();
  }

  function drawRadarAndPin(ctx, S, headingDeg) {
    const k = S / 151;
    const tipX = 75.5 * k;
    const tipY = 76.5 * k;

    const centerRad = (headingDeg * Math.PI) / 180;
    const halfSpan = (32 * Math.PI) / 180;
    const coneRadius = 43 * k;

    const grad = ctx.createRadialGradient(tipX, tipY, 2 * k, tipX, tipY, coneRadius);
    grad.addColorStop(0, 'rgba(0, 232, 132, 0.72)');
    grad.addColorStop(0.55, 'rgba(18, 238, 145, 0.42)');
    grad.addColorStop(1, 'rgba(18, 238, 145, 0.05)');

    ctx.save();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.arc(tipX, tipY, coneRadius, centerRad - halfSpan, centerRad + halfSpan);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(tipX, tipY, 4.3 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
    ctx.shadowBlur = 2.5 * k;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 1.2 * k;
    ctx.strokeStyle = '#0a84ff';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(tipX, tipY, 1.9 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#0a84ff';
    ctx.fill();
    ctx.restore();

    const headY = 56.5 * k;
    const headR = 11.8 * k;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 50, 120, 0.30)';
    ctx.shadowBlur = 4 * k;
    ctx.shadowOffsetY = 1.5 * k;

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.bezierCurveTo(
      tipX - 3.2 * k,
      tipY - 7.5 * k,
      tipX - headR,
      headY + 5.5 * k,
      tipX - headR,
      headY
    );
    ctx.arc(tipX, headY, headR, Math.PI, 0, false);
    ctx.bezierCurveTo(
      tipX + headR,
      headY + 5.5 * k,
      tipX + 3.2 * k,
      tipY - 7.5 * k,
      tipX,
      tipY
    );
    ctx.closePath();

    const pinGrad = ctx.createLinearGradient(tipX, headY - headR, tipX, tipY);
    pinGrad.addColorStop(0, '#1994ff');
    pinGrad.addColorStop(1, '#0077ed');
    ctx.fillStyle = pinGrad;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(tipX, headY, 5.2 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  function refreshMiniMap() {
    const ctx = miniMapCanvas.getContext('2d');
    renderMiniMapToContext(ctx, miniMapCanvas.width);
    const isDarkMap = state.mapMode === 'satellite';
    const mapBrandWrap = tmMapBox.querySelector('.tm-map-brand');
    if (mapBrandWrap) {
      mapBrandWrap.style.color = isDarkMap ? '#ffffff' : '#4f4f53';
      mapBrandWrap.style.textShadow = isDarkMap
        ? '0 1px 4px rgba(0,0,0,0.85)'
        : '0 0 3px rgba(255,255,255,0.95), 0 0 6px rgba(255,255,255,0.8)';
    }
  }

  function updateMapModeButtons() {
    segBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mapMode === state.mapMode);
    });
    customMapControls.hidden = state.mapMode !== 'custom';
  }

  segBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mapMode = btn.dataset.mapMode;
      updateMapModeButtons();
      if (state.mapMode === 'custom') {
        refreshMiniMap();
      } else {
        loadMapTilesFromApi(false);
      }
    });
  });

  mapZoomInput.addEventListener('input', () => {
    state.zoom = Number(mapZoomInput.value);
    mapZoomVal.textContent = String(state.zoom);
    loadMapTilesFromApi(false);
  });

  coneAngleInput.addEventListener('input', () => {
    state.coneAngle = Number(coneAngleInput.value);
    coneAngleVal.textContent = `${state.coneAngle}°`;
    refreshMiniMap();
  });

  customMapInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    customMapInput.value = '';
    if (!file) return;
    try {
      const { url } = await decodeAnyImageFileToUrl(file);
      const img = new Image();
      img.onload = () => {
        state.customMapImage = img;
        state.mapMode = 'custom';
        updateMapModeButtons();
        refreshMiniMap();
        showToast('Gambar peta custom dipasang.');
      };
      img.src = url;
    } catch (err) {
      showToast(err.message || 'Gagal memuat gambar peta.');
    }
  });

  syncCodeToggle.addEventListener('change', () => {
    state.syncCode = syncCodeToggle.checked;
  });

  // =========================================================================
  // PHOTO UPLOAD (INCLUDING .HEIC / .HEIF), DRAG-DROP & PASTE
  // =========================================================================
  function createSamplePhotoDataUrl() {
    const w = 1128;
    const h = 846;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    const wallGrad = ctx.createLinearGradient(0, 0, w, h);
    wallGrad.addColorStop(0, '#c8c4be');
    wallGrad.addColorStop(0.5, '#9d9890');
    wallGrad.addColorStop(1, '#585c66');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w * 0.25, 0);
    ctx.strokeStyle = 'rgba(65, 70, 78, 0.22)';
    ctx.lineWidth = 3;
    for (let gx = 0; gx < w * 0.8; gx += 74) {
      for (let gy = 20; gy < h * 0.72; gy += 74) {
        const ox = (gy / 74) % 2 === 0 ? 0 : 18;
        ctx.strokeRect(gx + ox, gy, 42, 42);
        ctx.fillStyle = 'rgba(235, 238, 242, 0.16)';
        ctx.fillRect(gx + ox + 12, gy + 12, 34, 34);
      }
    }
    ctx.restore();

    ctx.fillStyle = '#dfbe57';
    ctx.fillRect(w * 0.22, h * 0.16, w * 0.16, h * 0.56);

    const curtGrad = ctx.createLinearGradient(w * 0.18, 0, w * 0.25, 0);
    curtGrad.addColorStop(0, '#7c583a');
    curtGrad.addColorStop(0.5, '#a07550');
    curtGrad.addColorStop(1, '#6c4b30');
    ctx.fillStyle = curtGrad;
    ctx.fillRect(w * 0.18, h * 0.08, w * 0.065, h * 0.62);

    const floorGrad = ctx.createLinearGradient(0, h * 0.48, 0, h);
    floorGrad.addColorStop(0, 'rgba(30, 38, 52, 0)');
    floorGrad.addColorStop(0.45, 'rgba(28, 36, 48, 0.68)');
    floorGrad.addColorStop(1, 'rgba(20, 26, 36, 0.88)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, h * 0.45, w, h * 0.55);

    ctx.fillStyle = 'rgba(180, 215, 225, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.78);
    ctx.lineTo(w * 0.66, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.font = '600 24px "Roboto", sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 8;
    ctx.fillText('CONTOH KANVAS — UPLOAD FOTO (.HEIC / JPG / PNG) DI ATAS', w * 0.56, h * 0.43);
    ctx.font = '400 17px "Roboto", sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.fillText('Semua teks marker di foto ini dapat langsung diklik & diedit!', w * 0.56, h * 0.475);
    ctx.restore();

    return c.toDataURL('image/jpeg', 0.92);
  }

  async function handleImageFile(file) {
    if (!file) return;
    const baseName = file.name ? file.name.replace(/\.[^.]+$/, '') : 'photo-marker';
    state.fileNameBase = `${baseName}-marked`;

    const looksHeic = await isHeicBlob(file);
    if (looksHeic) {
      stageLoadingText.textContent = `Mengonversi foto HEIC (${formatByteSize(file.size)})...`;
      stageLoading.hidden = false;
    }

    try {
      const { url, wasHeic } = await decodeAnyImageFileToUrl(file);
      await new Promise((resolve, reject) => {
        photoImg.onload = () => resolve();
        photoImg.onerror = () => reject(new Error('Gagal membaca gambar.'));
        photoImg.src = url;
      });

      if (state.currentObjectUrl) {
        URL.revokeObjectURL(state.currentObjectUrl);
      }
      state.currentObjectUrl = url;

      updateMarkerScale();
      refreshMiniMap();
      if (!compressPopover.hidden) {
        scheduleEstimateUpdate();
      }

      showToast(
        wasHeic
          ? `Foto HEIC berhasil dikonversi & dimuat (${photoImg.naturalWidth}×${photoImg.naturalHeight})!`
          : `Foto berhasil dimuat (${photoImg.naturalWidth}×${photoImg.naturalHeight})!`
      );
    } catch (err) {
      showToast(err.message || 'Gagal memuat foto. Pastikan file gambar valid.', 3800);
    } finally {
      stageLoading.hidden = true;
    }
  }

  photoInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleImageFile(file);
    photoInput.value = '';
  });

  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      dragDepth++;
      dragOverlay.hidden = false;
    }
  });
  window.addEventListener('dragover', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
    }
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dragOverlay.hidden = true;
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    dragOverlay.hidden = true;
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleImageFile(file);
  });

  window.addEventListener('paste', (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file && (item.type.startsWith('image/') || /\.(heic|heif)$/i.test(file.name || ''))) {
          e.preventDefault();
          handleImageFile(file);
          return;
        }
      }
    }
  });

  // =========================================================================
  // LIVE WYSIWYG TEXT EDITING HELPERS
  // =========================================================================
  editableIds.forEach((id) => {
    const el = els[id];
    el.addEventListener('paste', (e) => {
      const text = e.clipboardData && e.clipboardData.getData('text/plain');
      if (text) {
        e.preventDefault();
        document.execCommand('insertText', false, text.replace(/\r?\n/g, ' '));
      }
    });

    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        el.blur();
      }
    });
  });

  els.addressText.addEventListener('input', () => {
    if (!state.rawTileCanvas) {
      refreshMiniMap();
    }
  });

  els.photoCodeValue.addEventListener('input', () => {
    if (!state.syncCode) return;
    const newCode = (els.photoCodeValue.textContent || '').trim();
    const currentRight = els.verticalVerifiedText.textContent || '';
    const parts = currentRight.trim().split(/\s{2,}|\s+(?=Timemark)/);
    if (parts.length >= 2) {
      els.verticalVerifiedText.textContent = `${newCode}  ${parts.slice(1).join(' ')}`;
    } else {
      els.verticalVerifiedText.textContent = `${newCode}  Timemark Verified`;
    }
  });

  btnRandomCode.addEventListener('click', () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ123456789';
    let code = '';
    for (let i = 0; i < 14; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    els.photoCodeValue.textContent = code;
    els.verticalVerifiedText.textContent = `${code}  Timemark Verified`;
    showToast(`Photo Code baru: ${code}`);
  });

  btnReset.addEventListener('click', () => {
    editableIds.forEach((id) => {
      els[id].textContent = TEMPLATE_DEFAULTS[id];
    });
    state.lat = TEMPLATE_DEFAULTS.lat;
    state.lon = TEMPLATE_DEFAULTS.lon;
    state.zoom = TEMPLATE_DEFAULTS.zoom;
    state.coneAngle = TEMPLATE_DEFAULTS.coneAngle;
    state.mapMode = TEMPLATE_DEFAULTS.mapMode;
    state.dayLang = TEMPLATE_DEFAULTS.dayLang;

    customDateInput.value = TEMPLATE_DEFAULTS.customDateVal;
    customTimeInput.value = TEMPLATE_DEFAULTS.customTimeVal;
    dayLangSelect.value = TEMPLATE_DEFAULTS.dayLang;
    mapZoomInput.value = String(state.zoom);
    mapZoomVal.textContent = String(state.zoom);
    coneAngleInput.value = String(state.coneAngle);
    coneAngleVal.textContent = `${state.coneAngle}°`;
    searchResults.hidden = true;
    placeSearchInput.value = '';

    updateMapModeButtons();
    loadMapTilesFromApi(false);
    showToast('Marker & peta dikembalikan ke template awal.');
  });

  // =========================================================================
  // COMPRESSION SETTINGS UI & PRESETS
  // =========================================================================
  function getFormatLabel(fmt) {
    if (fmt === 'webp') return 'WebP';
    if (fmt === 'png') return 'PNG';
    return 'JPG';
  }

  function getMimeType(fmt) {
    if (fmt === 'webp') return 'image/webp';
    if (fmt === 'png') return 'image/png';
    return 'image/jpeg';
  }

  function computeScaledDimensions(natW, natH, maxLongEdge) {
    if (!maxLongEdge || maxLongEdge <= 0) {
      return { outW: natW, outH: natH };
    }
    const longest = Math.max(natW, natH);
    if (longest <= maxLongEdge) {
      return { outW: natW, outH: natH };
    }
    const ratio = maxLongEdge / longest;
    return {
      outW: Math.max(1, Math.round(natW * ratio)),
      outH: Math.max(1, Math.round(natH * ratio)),
    };
  }

  function syncCompressionUi() {
    const fmtLabel = getFormatLabel(state.outFormat);
    const isPng = state.outFormat === 'png';

    fmtBtns.forEach((b) => b.classList.toggle('active', b.dataset.format === state.outFormat));
    presetBtns.forEach((b) => b.classList.toggle('active', b.dataset.preset === state.activePreset));

    qualityGroup.hidden = isPng || state.outTargetKbEnabled;
    targetKbGroup.hidden = isPng;
    enableTargetKb.checked = state.outTargetKbEnabled && !isPng;
    targetKbRow.hidden = !(state.outTargetKbEnabled && !isPng);

    qualityInput.value = String(state.outQuality);
    qualityVal.textContent = `${state.outQuality}%`;
    maxResSelect.value = String(state.outMaxRes);
    targetKbInput.value = String(state.outTargetKb);

    if (isPng) {
      compressSummaryBadge.textContent = state.outMaxRes > 0 ? `PNG • ${state.outMaxRes}px` : 'PNG • Lossless';
    } else if (state.outTargetKbEnabled) {
      compressSummaryBadge.textContent = `${fmtLabel} • ≤${state.outTargetKb}KB`;
    } else {
      compressSummaryBadge.textContent = `${fmtLabel} • ${state.outQuality}%`;
    }
  }

  function applyCompressionPreset(preset) {
    state.activePreset = preset;
    if (preset === 'hd') {
      state.outFormat = 'jpeg';
      state.outQuality = 92;
      state.outMaxRes = 0;
      state.outTargetKbEnabled = false;
    } else if (preset === 'balanced') {
      state.outFormat = 'jpeg';
      state.outQuality = 85;
      state.outMaxRes = 1920;
      state.outTargetKbEnabled = false;
    } else if (preset === 'small') {
      state.outFormat = 'jpeg';
      state.outQuality = 72;
      state.outMaxRes = 1280;
      state.outTargetKbEnabled = false;
    } else if (preset === 'targetkb') {
      if (state.outFormat === 'png') state.outFormat = 'jpeg';
      state.outTargetKbEnabled = true;
      state.outMaxRes = 1920;
    }
    syncCompressionUi();
    scheduleEstimateUpdate();
  }

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => applyCompressionPreset(btn.dataset.preset));
  });

  fmtBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.outFormat = btn.dataset.format;
      if (state.outFormat === 'png') {
        state.outTargetKbEnabled = false;
      }
      state.activePreset = 'custom';
      syncCompressionUi();
      scheduleEstimateUpdate();
    });
  });

  qualityInput.addEventListener('input', () => {
    state.outQuality = Number(qualityInput.value);
    state.activePreset = 'custom';
    syncCompressionUi();
    scheduleEstimateUpdate();
  });

  maxResSelect.addEventListener('change', () => {
    state.outMaxRes = Number(maxResSelect.value);
    state.activePreset = 'custom';
    syncCompressionUi();
    scheduleEstimateUpdate();
  });

  enableTargetKb.addEventListener('change', () => {
    state.outTargetKbEnabled = enableTargetKb.checked;
    state.activePreset = state.outTargetKbEnabled ? 'targetkb' : 'custom';
    syncCompressionUi();
    scheduleEstimateUpdate();
  });

  targetKbInput.addEventListener('input', () => {
    const val = Math.max(25, Math.min(10000, Number(targetKbInput.value) || 250));
    state.outTargetKb = val;
    syncCompressionUi();
    scheduleEstimateUpdate();
  });

  kbPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      state.outTargetKb = Number(pill.dataset.kb);
      state.outTargetKbEnabled = true;
      state.activePreset = 'targetkb';
      syncCompressionUi();
      scheduleEstimateUpdate();
    });
  });

  // =========================================================================
  // VECTOR-SHARP SCALED CANVAS RENDERER & AUTO-FIT KB COMPRESSOR
  // =========================================================================
  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawShieldIconCanvas(ctx, x, y, size, strokeColor) {
    const s = size / 24;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;

    const shield = new Path2D(
      'M12 2.4L20 5.8V11.6C20 16.7 16.55 20.45 12 22C7.45 20.45 4 16.7 4 11.6V5.8L12 2.4Z'
    );
    const check = new Path2D('M8.3 12.2L10.9 14.8L15.9 9.6');
    ctx.stroke(shield);
    ctx.stroke(check);
    ctx.restore();
  }

  function drawAppleLogoCanvas(ctx, x, y, w, h, color, isDark) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w / 170, h / 170);
    ctx.fillStyle = color;
    ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.85)' : 'rgba(255, 255, 255, 0.92)';
    ctx.shadowBlur = 4;
    const p = new Path2D(
      'M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.35.13-9.13-1.9-14.34-6.08-3.69-3.03-7.61-7.81-11.77-14.34-5.03-7.86-9.16-16.94-12.41-27.25-3.24-10.31-4.86-20.17-4.86-29.59 0-10.95 2.74-20.16 8.22-27.62 5.48-7.46 12.42-11.31 20.8-11.55 4.81 0 10.15 1.48 16.02 4.44 5.87 2.96 9.65 4.49 11.33 4.61 1.34 0 5.48-1.76 12.41-5.28 6.93-3.52 12.78-5.02 17.53-4.52 13.08 1.05 22.92 6.2 29.52 15.44-11.74 7.12-17.5 17.07-17.28 29.85.22 9.95 3.94 18.23 11.15 24.84 4.92 4.58 10.68 7.49 17.28 8.72-1.39 4.28-2.99 8.43-4.8 12.44zM119.22 31.01c0 7.79-2.85 15.05-8.54 21.78-6.86 8.01-15.16 12.63-24.18 11.9-.12-.95-.19-1.97-.19-3.07 0-7.48 3.26-15.47 9.06-22.02 2.89-3.32 6.56-6.08 11.01-8.28 4.44-2.19 8.65-3.41 12.63-3.64.14 1.14.21 2.25.21 3.33z'
    );
    ctx.fill(p);
    ctx.restore();
  }

  // Render photo + crisp vector markers directly at target dimensions (outW x outH)
  function renderMarkedCanvasAtSize(outW, outH) {
    const stageRect = photoImg.getBoundingClientRect();
    const scaleX = outW / stageRect.width;
    const scaleY = outH / stageRect.height;
    const U = Math.min(outW, outH) / 564;

    const toOutRect = (el) => {
      const r = el.getBoundingClientRect();
      return {
        x: (r.left - stageRect.left) * scaleX,
        y: (r.top - stageRect.top) * scaleY,
        w: r.width * scaleX,
        h: r.height * scaleY,
      };
    };

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // 1. Photo
    ctx.drawImage(photoImg, 0, 0, outW, outH);

    // 2. Top-Left Map Box
    const mapR = toOutRect(tmMapBox);
    const mapRadius = 7.5 * U;
    const mapBorder = 2.4 * U;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.30)';
    ctx.shadowBlur = 8 * U;
    ctx.shadowOffsetY = 2 * U;
    drawRoundedRectPath(ctx, mapR.x, mapR.y, mapR.w, mapR.h, mapRadius);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    const innerX = mapR.x + mapBorder;
    const innerY = mapR.y + mapBorder;
    const innerS = Math.max(16, Math.round(mapR.w - mapBorder * 2));
    const hiMapCanvas = document.createElement('canvas');
    hiMapCanvas.width = innerS;
    hiMapCanvas.height = innerS;
    renderMiniMapToContext(hiMapCanvas.getContext('2d'), innerS);

    ctx.save();
    drawRoundedRectPath(ctx, innerX, innerY, mapR.w - mapBorder * 2, mapR.h - mapBorder * 2, Math.max(1, mapRadius - mapBorder * 0.7));
    ctx.clip();
    ctx.drawImage(hiMapCanvas, innerX, innerY, mapR.w - mapBorder * 2, mapR.h - mapBorder * 2);

    const isDarkMap = state.mapMode === 'satellite';
    const mapBrandColor = isDarkMap ? '#ffffff' : '#4f4f53';
    const appleSvgEl = tmMapBox.querySelector('.apple-logo-svg');
    const appleR = toOutRect(appleSvgEl);
    drawAppleLogoCanvas(ctx, appleR.x, appleR.y, appleR.w, appleR.h, mapBrandColor, isDarkMap);

    const mapBrandR = toOutRect(els.mapBrandText);
    ctx.font = `500 ${13.8 * U}px -apple-system, BlinkMacSystemFont, "Roboto", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3 * U;
    ctx.strokeStyle = isDarkMap ? 'rgba(0, 0, 0, 0.75)' : 'rgba(255, 255, 255, 0.9)';
    ctx.strokeText(els.mapBrandText.textContent || '', mapBrandR.x, mapBrandR.y + mapBrandR.h * 0.52);
    ctx.fillStyle = mapBrandColor;
    ctx.fillText(els.mapBrandText.textContent || '', mapBrandR.x, mapBrandR.y + mapBrandR.h * 0.52);
    ctx.restore();

    const drawShadowedText = (text, x, centerY, font, color, shadowBlurU = 3, align = 'left') => {
      if (!text) return;
      ctx.save();
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      const metrics = ctx.measureText(text);
      if (typeof metrics.actualBoundingBoxAscent === 'number') {
        ctx.textBaseline = 'alphabetic';
        const baselineY = centerY + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
        ctx.shadowBlur = shadowBlurU * U;
        ctx.shadowOffsetY = 1 * U;
        ctx.fillText(text, x, baselineY);
      } else {
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
        ctx.shadowBlur = shadowBlurU * U;
        ctx.shadowOffsetY = 1 * U;
        ctx.fillText(text, x, centerY);
      }
      ctx.restore();
    };

    // 3. Big Time + Gold Bar + Date + Day
    const timeR = toOutRect(els.timeText);
    drawShadowedText(els.timeText.textContent, timeR.x, timeR.y + timeR.h * 0.5, `400 ${68 * U}px "Oswald", "Arial Narrow", sans-serif`, '#ffffff', 3.5);

    const goldBarR = toOutRect(document.getElementById('tmGoldBar'));
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 2.5 * U;
    ctx.shadowOffsetY = 1 * U;
    drawRoundedRectPath(ctx, goldBarR.x, goldBarR.y, goldBarR.w, goldBarR.h, 1.5 * U);
    ctx.fillStyle = '#e8c05d';
    ctx.fill();
    ctx.restore();

    const dateR = toOutRect(els.dateText);
    drawShadowedText(els.dateText.textContent, dateR.x, dateR.y + dateR.h * 0.5, `500 ${20.5 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, '#ffffff', 3);

    const dayR = toOutRect(els.dayText);
    drawShadowedText(els.dayText.textContent, dayR.x, dayR.y + dayR.h * 0.5, `500 ${20.5 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, '#ffffff', 3);

    // 4. Address
    const addrR = toOutRect(els.addressText);
    drawShadowedText(els.addressText.textContent, addrR.x, addrR.y + addrR.h * 0.5, `400 ${21.5 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, '#ffffff', 3);

    // 5. Coordinate & Altitude Frosted Card
    const cardR = toOutRect(document.getElementById('tmCoordCard'));
    ctx.save();
    drawRoundedRectPath(ctx, cardR.x, cardR.y, cardR.w, cardR.h, 3 * U);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.125)';
    ctx.fill();
    ctx.restore();

    const coordR = toOutRect(els.coordText);
    drawShadowedText(els.coordText.textContent, coordR.x, coordR.y + coordR.h * 0.5, `400 ${21 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, '#ffffff', 2.5);

    const altR = toOutRect(els.altitudeText);
    drawShadowedText(els.altitudeText.textContent, altR.x, altR.y + altR.h * 0.5, `400 ${21 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, '#ffffff', 2.5);

    // 6. Divider + Shield + Photo Code
    const codeWrapR = toOutRect(document.getElementById('tmCodeWrap'));
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.lineWidth = Math.max(1, 1 * U);
    ctx.beginPath();
    ctx.moveTo(codeWrapR.x, codeWrapR.y);
    ctx.lineTo(codeWrapR.x + codeWrapR.w, codeWrapR.y);
    ctx.stroke();
    ctx.restore();

    const bottomShieldR = toOutRect(document.getElementById('bottomShieldSvg'));
    drawShieldIconCanvas(ctx, bottomShieldR.x, bottomShieldR.y, bottomShieldR.w, 'rgba(255, 255, 255, 0.82)');

    const codeLabelR = toOutRect(els.photoCodeLabel);
    drawShadowedText(els.photoCodeLabel.textContent, codeLabelR.x, codeLabelR.y + codeLabelR.h * 0.5, `400 ${16.2 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, 'rgba(255, 255, 255, 0.76)', 2.5);

    const codeValR = toOutRect(els.photoCodeValue);
    drawShadowedText(els.photoCodeValue.textContent, codeValR.x, codeValR.y + codeValR.h * 0.5, `700 ${16.2 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, 'rgba(255, 255, 255, 0.88)', 2.5);

    // 7. Right Vertical Watermark
    const vertWrapR = toOutRect(document.getElementById('tmRightVertical'));
    const vertCenterX = vertWrapR.x + vertWrapR.w / 2;
    const vertCenterY = vertWrapR.y + vertWrapR.h / 2;

    ctx.save();
    ctx.translate(vertCenterX, vertCenterY);
    ctx.rotate(-Math.PI / 2);

    const vFont = `500 ${14.4 * U}px "Roboto", sans-serif`;
    ctx.font = vFont;
    if ('letterSpacing' in ctx) {
      ctx.letterSpacing = `${0.55 * U}px`;
    }
    const vText = els.verticalVerifiedText.textContent || '';
    const vIconSize = 15 * U;
    const vGap = 5 * U;
    const vTextWidth = ctx.measureText(vText).width;
    const totalLen = vIconSize + vGap + vTextWidth;
    const startX = -totalLen / 2;

    drawShieldIconCanvas(ctx, startX, -vIconSize / 2, vIconSize, 'rgba(255, 255, 255, 0.82)');
    drawShadowedText(vText, startX + vIconSize + vGap, 0, vFont, 'rgba(255, 255, 255, 0.82)', 3, 'left');
    ctx.restore();

    // 8. Bottom-Right "Photo by Timemark"
    const photoByR = toOutRect(els.photoByText);
    drawShadowedText(els.photoByText.textContent, photoByR.x + photoByR.w, photoByR.y + photoByR.h * 0.5, `400 ${13.8 * U}px "Roboto", sans-serif`, 'rgba(255, 255, 255, 0.86)', 3, 'right');

    const yellowR = toOutRect(els.brandYellowText);
    const whiteR = toOutRect(els.brandWhiteText);
    const brandFont = `700 ${23.5 * U}px "Roboto", sans-serif`;
    drawShadowedText(els.brandYellowText.textContent, yellowR.x, yellowR.y + yellowR.h * 0.5, brandFont, '#fff05a', 3.5, 'left');
    drawShadowedText(els.brandWhiteText.textContent, whiteR.x, whiteR.y + whiteR.h * 0.5, brandFont, '#ffffff', 3.5, 'left');

    return outCanvas;
  }

  function canvasToBlobAsync(canvas, mime, quality) {
    return new Promise((resolve) => {
      canvas.toBlob((b) => resolve(b), mime, quality);
    });
  }

  // Produce final compressed Blob according to current compression settings
  async function generateOutputBlob() {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    const natW = photoImg.naturalWidth;
    const natH = photoImg.naturalHeight;
    const mime = getMimeType(state.outFormat);
    let { outW, outH } = computeScaledDimensions(natW, natH, state.outMaxRes);

    // Lossless PNG or standard Quality mode
    if (state.outFormat === 'png' || !state.outTargetKbEnabled) {
      const canvas = renderMarkedCanvasAtSize(outW, outH);
      const q = state.outFormat === 'png' ? undefined : state.outQuality / 100;
      const blob = await canvasToBlobAsync(canvas, mime, q);
      return { blob, outW, outH, usedQuality: state.outQuality };
    }

    // Auto-Fit Target KB Mode: binary-search quality & step down dimensions if necessary
    const targetBytes = state.outTargetKb * 1024;
    let bestBlob = null;
    let bestQuality = 85;

    for (let scaleAttempt = 0; scaleAttempt < 4; scaleAttempt++) {
      const canvas = renderMarkedCanvasAtSize(outW, outH);

      // Quick check at 0.90 quality: if already <= targetBytes, use it right away!
      const hiBlob = await canvasToBlobAsync(canvas, mime, 0.9);
      if (hiBlob && hiBlob.size <= targetBytes) {
        return { blob: hiBlob, outW, outH, usedQuality: 90 };
      }

      // Check minimum reasonable quality (0.26) before deciding whether to shrink dimensions
      const minQ = scaleAttempt < 3 && Math.max(outW, outH) > 850 ? 0.28 : 0.14;
      const loBlob = await canvasToBlobAsync(canvas, mime, minQ);

      if (loBlob && loBlob.size <= targetBytes) {
        // Binary search between [minQ .. 0.90] for highest quality <= targetBytes
        let low = minQ;
        let high = 0.9;
        bestBlob = loBlob;
        bestQuality = Math.round(minQ * 100);

        for (let iter = 0; iter < 6; iter++) {
          const mid = (low + high) / 2;
          const candidate = await canvasToBlobAsync(canvas, mime, mid);
          if (candidate && candidate.size <= targetBytes) {
            bestBlob = candidate;
            bestQuality = Math.round(mid * 100);
            low = mid;
          } else {
            high = mid;
          }
        }
        return { blob: bestBlob, outW, outH, usedQuality: bestQuality };
      }

      bestBlob = loBlob;
      bestQuality = Math.round(minQ * 100);

      // Still larger than targetBytes -> step down resolution by 0.78x and re-render crisp vector text
      if (Math.max(outW, outH) <= 720) break;
      outW = Math.max(480, Math.round(outW * 0.78));
      outH = Math.max(360, Math.round(outH * 0.78));
    }

    return { blob: bestBlob, outW, outH, usedQuality: bestQuality };
  }

  // Live file size estimator inside compression popover
  let estTimer = null;
  let estJobId = 0;
  function scheduleEstimateUpdate() {
    if (compressPopover.hidden || !photoImg.complete || !photoImg.naturalWidth) return;
    const { outW, outH } = computeScaledDimensions(photoImg.naturalWidth, photoImg.naturalHeight, state.outMaxRes);
    estDimensions.textContent = `${outW} × ${outH} px`;
    estFileSize.textContent = 'Menghitung...';

    clearTimeout(estTimer);
    const job = ++estJobId;
    estTimer = setTimeout(async () => {
      try {
        const res = await generateOutputBlob();
        if (job !== estJobId || !res || !res.blob) return;
        estDimensions.textContent = `${res.outW} × ${res.outH} px`;
        const qInfo = state.outFormat === 'png' ? 'Lossless' : `Q:${res.usedQuality}%`;
        estFileSize.textContent = `~${formatByteSize(res.blob.size)} (${qInfo})`;
      } catch {
        if (job === estJobId) estFileSize.textContent = '—';
      }
    }, 220);
  }

  async function downloadCompressedImage() {
    if (!photoImg.complete || !photoImg.naturalWidth) {
      showToast('Foto belum siap untuk diunduh.');
      return;
    }

    btnDownloadMain.disabled = true;
    btnDownloadLabel.textContent = 'Memproses...';

    try {
      const { blob, outW, outH } = await generateOutputBlob();
      if (!blob) {
        showToast('Gagal mengekspor gambar.');
        return;
      }
      const ext = state.outFormat === 'png' ? 'png' : state.outFormat === 'webp' ? 'webp' : 'jpg';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${state.fileNameBase}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast(`Diunduh: ${formatByteSize(blob.size)} (${outW}×${outH} ${ext.toUpperCase()})!`);
    } finally {
      btnDownloadMain.disabled = false;
      btnDownloadLabel.textContent = 'Download';
    }
  }

  btnDownloadMain.addEventListener('click', downloadCompressedImage);

  // =========================================================================
  // INITIALIZATION
  // =========================================================================
  syncCompressionUi();

  photoImg.onload = () => {
    updateMarkerScale();
    refreshMiniMap();
  };
  photoImg.src = createSamplePhotoDataUrl();

  const params = new URLSearchParams(window.location.search);
  if (params.get('date') || params.get('time')) {
    if (params.get('date')) customDateInput.value = params.get('date');
    if (params.get('time')) customTimeInput.value = params.get('time');
    if (params.get('lang')) {
      state.dayLang = params.get('lang');
      dayLangSelect.value = state.dayLang;
    }
    applyCustomInputsToMarker();
  }

  if (params.get('mode')) {
    state.mapMode = params.get('mode');
    updateMapModeButtons();
  }

  if (params.get('q')) {
    placeSearchInput.value = params.get('q');
    (async () => {
      const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&accept-language=id&q=${encodeURIComponent(params.get('q'))}`;
      try {
        const res = await fetch(nomUrl);
        const data = await res.json();
        if (data && data[0]) {
          await updateFullLocation(parseFloat(data[0].lat), parseFloat(data[0].lon), {
            address: formatNominatimAddress(data[0]),
          });
          return;
        }
      } catch {}
      loadMapTilesFromApi(false);
    })();
  } else {
    loadMapTilesFromApi(false);
  }
})();
