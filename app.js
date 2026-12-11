(() => {
  // =========================================================================
  // PIN LOCK GATE (Salted SHA-256 — Plaintext PIN is NEVER stored in code)
  // =========================================================================
  const PIN_SALT = 'pm_v2_salt_9f3a:';
  const PIN_EXPECTED_SHA256 = '29eabcf8c59502193baac79afdadace53e670ed5e2b5707d57a8d36672fee386';
  const PIN_SESSION_KEY = 'pm_unlocked_hash_v2';

  function sha256PureJs(ascii) {
    const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    let result = '';
    const words = [];
    const asciiBitLength = ascii.length * 8;
    let hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += '\x80';
    while ((ascii.length % 64) - 56) ascii += '\x00';
    for (let i = 0; i < ascii.length; i++) {
      const j = ascii.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;
    for (let j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15];
        const w2 = w[i - 2];
        const a = hash[0];
        const e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  async function computeSaltedPinHash(pin) {
    const msg = PIN_SALT + String(pin || '').trim();
    if (window.crypto && window.crypto.subtle) {
      try {
        const buf = new TextEncoder().encode(msg);
        const digest = await window.crypto.subtle.digest('SHA-256', buf);
        return Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      } catch {}
    }
    return sha256PureJs(msg);
  }

  const pinGate = document.getElementById('pinGate');
  const pinCard = document.getElementById('pinCard');
  const pinForm = document.getElementById('pinForm');
  const pinInput = document.getElementById('pinInput');
  const pinError = document.getElementById('pinError');
  const appShell = document.getElementById('appShell');
  const btnLockApp = document.getElementById('btnLockApp');

  function unlockAppUI() {
    pinGate.hidden = true;
    appShell.hidden = false;
    pinError.hidden = true;
    pinInput.value = '';
    requestAnimationFrame(() => {
      updateMarkerScale();
      refreshAllMapsAndIcons();
    });
  }

  function lockAppUI() {
    try {
      sessionStorage.removeItem(PIN_SESSION_KEY);
    } catch {}
    if (typeof closeInlineCamera === 'function') closeInlineCamera();
    appShell.hidden = true;
    pinGate.hidden = false;
    pinInput.value = '';
    pinError.hidden = true;
  }

  try {
    if (sessionStorage.getItem(PIN_SESSION_KEY) === PIN_EXPECTED_SHA256) {
      pinGate.hidden = true;
      appShell.hidden = false;
    }
  } catch {}

  pinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const digest = await computeSaltedPinHash(pinInput.value);
    if (digest === PIN_EXPECTED_SHA256) {
      try {
        sessionStorage.setItem(PIN_SESSION_KEY, digest);
      } catch {}
      unlockAppUI();
    } else {
      pinError.hidden = false;
      pinCard.classList.remove('shake');
      void pinCard.offsetWidth;
      pinCard.classList.add('shake');
      pinInput.value = '';
    }
  });

  pinInput.addEventListener('input', async () => {
    pinError.hidden = true;
    if (pinInput.value.length >= 4) {
      const digest = await computeSaltedPinHash(pinInput.value);
      if (digest === PIN_EXPECTED_SHA256) {
        try {
          sessionStorage.setItem(PIN_SESSION_KEY, digest);
        } catch {}
        unlockAppUI();
      }
    }
  });

  document.querySelectorAll('.key-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.key;
      if (k === 'clear') {
        pinInput.value = '';
        pinError.hidden = true;
      } else if (k === 'back') {
        pinInput.value = pinInput.value.slice(0, -1);
        pinError.hidden = true;
      } else if (pinInput.value.length < 16) {
        pinInput.value += k;
        pinInput.dispatchEvent(new Event('input'));
      }
    });
  });

  // Allow physical keyboard typing on desktop without opening software keyboard on phones
  window.addEventListener('keydown', (e) => {
    if (pinGate.hidden) return;
    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      if (pinInput.value.length < 16) {
        pinInput.value += e.key;
        pinInput.dispatchEvent(new Event('input'));
      }
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      pinInput.value = pinInput.value.slice(0, -1);
      pinError.hidden = true;
    } else if (e.key === 'Escape') {
      e.preventDefault();
      pinInput.value = '';
      pinError.hidden = true;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pinForm.dispatchEvent(new Event('submit', { cancelable: true }));
    }
  });

  btnLockApp.addEventListener('click', lockAppUI);

  // =========================================================================
  // RANDOM INTERNATIONAL DEFAULT LOCATIONS & 5-THEME CONFIGS
  // =========================================================================
  const INTERNATIONAL_LOCATIONS = [
    {
      streetShort: 'Shibuya Crossing, Dogenzaka',
      area: 'Shibuya-ku',
      city: 'Tokyo',
      region: 'Kanto',
      country: 'Japan',
      postcode: '150-0043',
      lat: 35.659495,
      lon: 139.700554,
      elev: 34.0,
      tempC: 18,
      windKmh: 12,
      humidity: 58,
      magnetUt: 468.2,
    },
    {
      streetShort: '221B Baker Street, Marylebone',
      area: 'Westminster',
      city: 'London',
      region: 'England',
      country: 'United Kingdom',
      postcode: 'NW1 6XE',
      lat: 51.523767,
      lon: -0.158555,
      elev: 28.0,
      tempC: 14,
      windKmh: 16,
      humidity: 72,
      magnetUt: 489.4,
    },
    {
      streetShort: '5 Avenue Anatole France',
      area: 'Champ de Mars',
      city: 'Paris',
      region: 'Ile-de-France',
      country: 'France',
      postcode: '75007',
      lat: 48.85837,
      lon: 2.294481,
      elev: 35.0,
      tempC: 16,
      windKmh: 11,
      humidity: 64,
      magnetUt: 476.8,
    },
    {
      streetShort: '350 Fifth Avenue, Midtown',
      area: 'Manhattan',
      city: 'New York',
      region: 'NY',
      country: 'United States',
      postcode: '10118',
      lat: 40.748817,
      lon: -73.985428,
      elev: 15.0,
      tempC: 20,
      windKmh: 14,
      humidity: 55,
      magnetUt: 512.3,
    },
    {
      streetShort: 'Bahnhofstrasse 45, Altstadt',
      area: 'Kreis 1',
      city: 'Zurich',
      region: 'Zurich',
      country: 'Switzerland',
      postcode: '8001',
      lat: 47.37174,
      lon: 8.53857,
      elev: 408.0,
      tempC: 12,
      windKmh: 9,
      humidity: 67,
      magnetUt: 481.5,
    },
    {
      streetShort: 'Bennelong Point, Circular Quay',
      area: 'Sydney CBD',
      city: 'Sydney',
      region: 'NSW',
      country: 'Australia',
      postcode: '2000',
      lat: -33.856784,
      lon: 151.215297,
      elev: 8.0,
      tempC: 23,
      windKmh: 19,
      humidity: 61,
      magnetUt: 554.1,
    },
    {
      streetShort: '152 Teheran-ro, Yeoksam-dong',
      area: 'Gangnam-gu',
      city: 'Seoul',
      region: 'Seoul',
      country: 'South Korea',
      postcode: '06236',
      lat: 37.500024,
      lon: 127.036509,
      elev: 26.0,
      tempC: 17,
      windKmh: 10,
      humidity: 59,
      magnetUt: 503.7,
    },
    {
      streetShort: '10 Bayfront Avenue',
      area: 'Marina Bay',
      city: 'Singapore',
      region: 'Central',
      country: 'Singapore',
      postcode: '018956',
      lat: 1.283375,
      lon: 103.860726,
      elev: 6.0,
      tempC: 30,
      windKmh: 13,
      humidity: 76,
      magnetUt: 421.9,
    },
  ];

  let currentPresetIdx = -1;

  const THEME_CONFIGS = {
    theme1: {
      badgeLabel: 'TEMA 3: PHOTOMARK',
      lat: 35.659495,
      lon: 139.700554,
      zoom: 16,
      coneAngle: 212,
      mapMode: 'apple-osm',
      customDateVal: '2026-09-25',
      customTimeVal: '13:44',
      texts: {
        mapBrandText: 'Maps',
        timeText: '13:44',
        dateText: '25 Sep 2026',
        dayText: 'Fri',
        addressText: 'Shibuya Crossing, Shibuya-ku, Tokyo',
        coordText: 'Coordinate: 35.659495°N, 139.700554°E',
        altitudeText: 'Altitude: 34.0m',
        photoCodeLabel: 'Photo Code:',
        photoCodeValue: 'DG61YRX1TCXY44',
        verticalVerifiedText: 'DG61YRX1TCXY44  Photomark Verified',
        photoByText: 'Photo by',
        brandYellowText: 'Photo',
        brandWhiteText: 'mark',
      },
    },
    theme2: {
      badgeLabel: 'TEMA 4: GPS MAP CAMERA',
      lat: 35.659495,
      lon: 139.700554,
      zoom: 17,
      coneAngle: 182,
      mapMode: 'satellite',
      customDateVal: '2026-12-09',
      customTimeVal: '12:39',
      texts: {
        t2BadgeTop: 'GPS MAP',
        t2BadgeBottom: 'CAMERA',
        t2LegalText: 'Legal',
        t2TitleText: 'Tokyo, Kanto, Japan',
        t2AddressText: 'Shibuya Crossing, Dogenzaka, Shibuya-ku, Tokyo, Japan, 150-0043',
        t2LatLongText: 'Lat 35.659495° Long 139.700554°',
        t2DateTimeText: '09/12/2026 Wednesday, 12:39 PM',
        t2WindText: '12 km/h',
        t2HumidityText: '58%',
        t2MagnetText: '468.20 uT',
        t2TempText: '18 °C',
        t2CompassText: '272° W',
        t2AltitudeText: '34.00 m',
        t2TagText: 'Tag: GPS Map Camera',
      },
    },
    theme3: {
      badgeLabel: 'TEMA 5: JOURNEY STAMP',
      lat: 35.659495,
      lon: 139.700554,
      zoom: 17,
      coneAngle: 182,
      mapMode: 'satellite',
      customDateVal: '2026-12-09',
      customTimeVal: '12:42',
      texts: {
        t3BadgeText: 'Journey Stamp',
        t3TitleText: 'Tokyo, Japan',
        t3AddressText: 'Shibuya Crossing, Dogenzaka, Shibuya-ku, Tokyo, Japan...',
        t3LegalText: 'Legal',
        t3DateText: 'Dec 9, 2026',
        t3TimeText: '12:42 PM',
        t3LatText: 'Lat : 35.6595° N',
        t3LongText: 'Long : 139.7006° E',
      },
    },
    theme4: {
      badgeLabel: 'TEMA 1: TIMESTAMP CLASSIC',
      lat: 35.659495,
      lon: 139.700554,
      zoom: 16,
      coneAngle: 182,
      mapMode: 'apple-osm',
      customDateVal: '2026-12-09',
      customTimeVal: '12:42',
      texts: {
        t4DateTimeText: '09 Dec 2026  12:42:18',
        t4CoordText: '35.659495°N  139.700554°E',
        t4TelemetryText: 'Alt: 34.0m • 272° W • 18°C',
        t4StreetText: 'Shibuya Crossing, Dogenzaka',
        t4CityText: 'Tokyo, Japan',
      },
    },
    theme5: {
      badgeLabel: 'TEMA 2: GEOCAM MODERN',
      lat: 35.659495,
      lon: 139.700554,
      zoom: 16,
      coneAngle: 212,
      mapMode: 'apple-osm',
      customDateVal: '2026-12-09',
      customTimeVal: '12:42',
      texts: {
        t5TimePill: '12:42',
        t5DateText: 'Wednesday, 09 Dec 2026',
        t5CityText: 'Tokyo, Japan',
        t5StreetText: 'Shibuya Crossing, Shibuya-ku, Tokyo',
        t5CoordChip: '35.65950, 139.70055',
        t5AltChip: 'Alt 34.0m',
        t5WeatherChip: '18°C • 12 km/h',
      },
    },
  };

  function generateRandomPhotoCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ123456789';
    let code = '';
    for (let i = 0; i < 14; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return code;
  }

  function pickAndApplyRandomInternationalPreset() {
    let idx = Math.floor(Math.random() * INTERNATIONAL_LOCATIONS.length);
    if (INTERNATIONAL_LOCATIONS.length > 1 && idx === currentPresetIdx) {
      idx = (idx + 1) % INTERNATIONAL_LOCATIONS.length;
    }
    currentPresetIdx = idx;
    const loc = INTERNATIONAL_LOCATIONS[idx];

    const ns = loc.lat < 0 ? 'S' : 'N';
    const ew = loc.lon < 0 ? 'W' : 'E';
    const absLat6 = Math.abs(loc.lat).toFixed(6);
    const absLon6 = Math.abs(loc.lon).toFixed(6);
    const absLat4 = Math.abs(loc.lat).toFixed(4);
    const absLon4 = Math.abs(loc.lon).toFixed(4);

    const short3Part = `${loc.streetShort}, ${loc.area}, ${loc.city}`;
    const cityCountry = loc.city === loc.country ? loc.country : `${loc.city}, ${loc.country}`;
    const t2Title = loc.city === loc.country ? `${loc.area}, ${loc.country}` : `${loc.city}, ${loc.region}, ${loc.country}`;
    const t2Full = `${loc.streetShort}, ${loc.area}, ${loc.city}, ${loc.country}, ${loc.postcode}`;
    const t3Compact = t2Full.length > 58 ? `${t2Full.slice(0, 55)}...` : t2Full;

    // Update THEME_CONFIGS coordinates & default strings so switching themes stays on this random city
    Object.values(THEME_CONFIGS).forEach((cfg) => {
      cfg.lat = loc.lat;
      cfg.lon = loc.lon;
    });

    const randCode = generateRandomPhotoCode();
    THEME_CONFIGS.theme1.texts.addressText = short3Part;
    THEME_CONFIGS.theme1.texts.coordText = `Coordinate: ${absLat6}°${ns}, ${absLon6}°${ew}`;
    THEME_CONFIGS.theme1.texts.altitudeText = `Altitude: ${loc.elev.toFixed(1)}m`;
    THEME_CONFIGS.theme1.texts.photoCodeValue = randCode;
    THEME_CONFIGS.theme1.texts.verticalVerifiedText = `${randCode}  Photomark Verified`;

    THEME_CONFIGS.theme2.texts.t2TitleText = t2Title;
    THEME_CONFIGS.theme2.texts.t2AddressText = t2Full;
    THEME_CONFIGS.theme2.texts.t2LatLongText = `Lat ${loc.lat.toFixed(6)}° Long ${loc.lon.toFixed(6)}°`;
    THEME_CONFIGS.theme2.texts.t2WindText = `${loc.windKmh} km/h`;
    THEME_CONFIGS.theme2.texts.t2HumidityText = `${loc.humidity}%`;
    THEME_CONFIGS.theme2.texts.t2MagnetText = `${loc.magnetUt.toFixed(2)} uT`;
    THEME_CONFIGS.theme2.texts.t2TempText = `${loc.tempC} °C`;
    THEME_CONFIGS.theme2.texts.t2AltitudeText = `${loc.elev.toFixed(2)} m`;

    THEME_CONFIGS.theme3.texts.t3TitleText = cityCountry;
    THEME_CONFIGS.theme3.texts.t3AddressText = t3Compact;
    THEME_CONFIGS.theme3.texts.t3LatText = `Lat : ${absLat4}° ${ns}`;
    THEME_CONFIGS.theme3.texts.t3LongText = `Long : ${absLon4}° ${ew}`;

    THEME_CONFIGS.theme4.texts.t4CoordText = `${absLat6}°${ns}  ${absLon6}°${ew}`;
    THEME_CONFIGS.theme4.texts.t4TelemetryText = `Alt: ${loc.elev.toFixed(1)}m • 272° W • ${loc.tempC}°C`;
    THEME_CONFIGS.theme4.texts.t4StreetText = `${loc.streetShort}, ${loc.area}`;
    THEME_CONFIGS.theme4.texts.t4CityText = cityCountry;

    THEME_CONFIGS.theme5.texts.t5CityText = cityCountry;
    THEME_CONFIGS.theme5.texts.t5StreetText = short3Part;
    THEME_CONFIGS.theme5.texts.t5CoordChip = `${loc.lat.toFixed(5)}, ${loc.lon.toFixed(5)}`;
    THEME_CONFIGS.theme5.texts.t5AltChip = `Alt ${loc.elev.toFixed(1)}m`;
    THEME_CONFIGS.theme5.texts.t5WeatherChip = `${loc.tempC}°C • ${loc.windKmh} km/h`;

    state.lat = loc.lat;
    state.lon = loc.lon;
    state.lastTempC = loc.tempC;
    state.lastWindKmh = loc.windKmh;
    state.lastElevM = loc.elev;

    return loc;
  }

  const state = {
    activeTheme: 'theme4',
    orientation: 'landscape',
    isUsingSamplePhoto: true,
    lat: THEME_CONFIGS.theme4.lat,
    lon: THEME_CONFIGS.theme4.lon,
    zoom: THEME_CONFIGS.theme4.zoom,
    coneAngle: THEME_CONFIGS.theme4.coneAngle,
    mapMode: THEME_CONFIGS.theme4.mapMode,
    userOverrodeLocation: false,
    lastTempC: 32,
    lastWindKmh: 10,
    lastElevM: 114.0,
    customMapImage: null,
    rawTileCanvas: null,
    tileCacheKey: '',
    syncCode: true,
    dayLang: 'en',
    fileNameBase: 'photo-marker',
    currentObjectUrl: null,
    outFormat: 'jpeg',
    outQuality: 85,
    outMaxRes: 1920,
    outTargetKbEnabled: false,
    outTargetKb: 250,
    activePreset: 'balanced',
  };

  const tileImgCache = new Map();

  // DOM Elements
  const photoStage = document.getElementById('photoStage');
  const photoImg = document.getElementById('photoImg');
  const photoInput = document.getElementById('photoInput');
  const btnRotatePhoto = document.getElementById('btnRotatePhoto');
  const stageLoading = document.getElementById('stageLoading');
  const stageLoadingText = document.getElementById('stageLoadingText');
  const activeThemeBadge = document.getElementById('activeThemeBadge');
  const themeTabs = document.querySelectorAll('.theme-tab');

  const themeLayers = {
    theme1: document.getElementById('theme1Layer'),
    theme2: document.getElementById('theme2Layer'),
    theme3: document.getElementById('theme3Layer'),
    theme4: document.getElementById('theme4Layer'),
    theme5: document.getElementById('theme5Layer'),
  };

  const tmMapBox = document.getElementById('tmMapBox');
  const miniMapCanvas = document.getElementById('miniMapCanvas');
  const mapLoadingBadge = document.getElementById('mapLoadingBadge');

  const gmcMapWrap = document.getElementById('gmcMapWrap');
  const gmcMapCanvas = document.getElementById('gmcMapCanvas');
  const gmcBadgeIconCanvas = document.getElementById('gmcBadgeIconCanvas');

  const jsMapWrap = document.getElementById('jsMapWrap');
  const jsMapCanvas = document.getElementById('jsMapCanvas');
  const jsAppIconCanvas = document.getElementById('jsAppIconCanvas');

  const tcCompassBox = document.getElementById('tcCompassBox');
  const tcCompassCanvas = document.getElementById('tcCompassCanvas');

  const gcRadarWrap = document.getElementById('gcRadarWrap');
  const gcRadarCanvas = document.getElementById('gcRadarCanvas');

  const dragOverlay = document.getElementById('dragOverlay');
  const toastEl = document.getElementById('toast');

  const allEditableIds = Object.values(THEME_CONFIGS).flatMap((cfg) => Object.keys(cfg.texts));
  const els = {};
  allEditableIds.forEach((id) => {
    els[id] = document.getElementById(id);
  });

  // Toolbar Controls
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
  const syncCodeWrap = document.getElementById('syncCodeWrap');

  const btnRandomCode = document.getElementById('btnRandomCode');
  const btnReset = document.getElementById('btnReset');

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

  const liveCameraVideo = document.getElementById('liveCameraVideo');
  let cameraOrientOverride = null; // null (auto) | 'portrait' | 'landscape'

  function updateMarkerScale() {
    const isCamLive = liveCameraVideo && !liveCameraVideo.hidden;
    const mediaEl = isCamLive ? liveCameraVideo : photoImg;
    const rect = mediaEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    let nextOrientation;
    if (isCamLive && cameraOrientOverride) {
      nextOrientation = cameraOrientOverride;
    } else {
      const natW = (isCamLive ? liveCameraVideo.videoWidth : photoImg.naturalWidth) || rect.width;
      const natH = (isCamLive ? liveCameraVideo.videoHeight : photoImg.naturalHeight) || rect.height;
      nextOrientation = natH > natW ? 'portrait' : 'landscape';
    }

    const orientChanged = state.orientation !== nextOrientation || photoStage.dataset.orientation !== nextOrientation;
    state.orientation = nextOrientation;
    photoStage.dataset.orientation = nextOrientation;

    const minDim = Math.min(rect.width, rect.height);
    photoStage.style.setProperty('--u', `${minDim / 564}px`);
    photoStage.style.setProperty('--u2', `${minDim / 701}px`);
    photoStage.style.setProperty('--u3', `${minDim / 576}px`);

    if (orientChanged && isCamLive && typeof refreshAllMapsAndIcons === 'function') {
      requestAnimationFrame(() => refreshAllMapsAndIcons());
    }
  }

  const resizeObserver = new ResizeObserver(() => updateMarkerScale());
  resizeObserver.observe(photoImg);
  if (liveCameraVideo) {
    resizeObserver.observe(liveCameraVideo);
    liveCameraVideo.addEventListener('loadedmetadata', () => updateMarkerScale());
    liveCameraVideo.addEventListener('resize', () => {
      // Auto-sync when device physically rotates and video stream swaps W/H
      cameraOrientOverride = null;
      liveCameraVideo.classList.remove('cam-orient-portrait', 'cam-orient-landscape');
      updateMarkerScale();
    });
  }
  window.addEventListener('resize', updateMarkerScale);
  window.addEventListener('orientationchange', () => {
    if (liveCameraVideo && !liveCameraVideo.hidden) {
      cameraOrientOverride = null;
      liveCameraVideo.classList.remove('cam-orient-portrait', 'cam-orient-landscape');
    }
    setTimeout(updateMarkerScale, 120);
    setTimeout(updateMarkerScale, 360);
  });
  if (screen.orientation && screen.orientation.addEventListener) {
    screen.orientation.addEventListener('change', () => {
      if (liveCameraVideo && !liveCameraVideo.hidden) {
        cameraOrientOverride = null;
        liveCameraVideo.classList.remove('cam-orient-portrait', 'cam-orient-landscape');
      }
      setTimeout(updateMarkerScale, 120);
      setTimeout(updateMarkerScale, 360);
    });
  }

  // =========================================================================
  // 5-THEME SWITCHER
  // =========================================================================
  function switchTheme(themeName) {
    if (!THEME_CONFIGS[themeName]) return;
    state.activeTheme = themeName;
    photoStage.dataset.activeTheme = themeName;

    themeTabs.forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.theme === themeName);
    });

    Object.keys(themeLayers).forEach((k) => {
      themeLayers[k].hidden = k !== themeName;
    });

    syncCodeWrap.hidden = themeName !== 'theme1';
    const cfg = THEME_CONFIGS[themeName];
    activeThemeBadge.textContent = cfg.badgeLabel;

    if (!state.userOverrodeLocation) {
      state.lat = cfg.lat;
      state.lon = cfg.lon;
      state.zoom = cfg.zoom;
      state.coneAngle = cfg.coneAngle;
      if (state.mapMode !== 'custom') {
        state.mapMode = cfg.mapMode;
      }
      mapZoomInput.value = String(state.zoom);
      mapZoomVal.textContent = String(state.zoom);
      coneAngleInput.value = String(state.coneAngle);
      coneAngleVal.textContent = `${state.coneAngle}°`;
      updateMapModeButtons();
      loadMapTilesFromApi(false);
    } else {
      refreshAllMapsAndIcons();
    }

    updateMarkerScale();
    if (!compressPopover.hidden) scheduleEstimateUpdate();
  }

  themeTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      switchTheme(tab.dataset.theme);
      showToast(`Beralih ke ${THEME_CONFIGS[tab.dataset.theme].badgeLabel}`);
    });
  });

  // =========================================================================
  // VECTOR CANVAS RENDERERS FOR TEMA 2, TEMA 3, TEMA 4 & TEMA 5
  // =========================================================================
  function drawGmcBadgeIconToContext(ctx, S) {
    const k = S / 64;
    ctx.save();
    ctx.clearRect(0, 0, S, S);

    const bgGrad = ctx.createLinearGradient(0, 0, 0, S);
    bgGrad.addColorStop(0, '#2a85f2');
    bgGrad.addColorStop(0.6, '#71c6ff');
    bgGrad.addColorStop(1, '#bce8ff');
    drawRoundedRectPath(ctx, 0, 0, S, S, 7 * k);
    ctx.fillStyle = bgGrad;
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.beginPath();
    ctx.arc(13 * k, 32 * k, 9 * k, 0, Math.PI * 2);
    ctx.arc(52 * k, 28 * k, 10 * k, 0, Math.PI * 2);
    ctx.arc(48 * k, 38 * k, 7 * k, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2.2 * k;
    const c = 6 * k;
    const l = 7 * k;
    [
      [c, c + l, c, c, c + l, c],
      [S - c - l, c, S - c, c, S - c, c + l],
      [c, S - c - l, c, S - c, c + l, S - c],
      [S - c - l, S - c, S - c, S - c, S - c, S - c - l],
    ].forEach(([x1, y1, x2, y2, x3, y3]) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.stroke();
    });

    ctx.fillStyle = 'rgba(18, 52, 68, 0.85)';
    drawRoundedRectPath(ctx, 10 * k, 45 * k, 44 * k, 12 * k, 2 * k);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(12 * k, 47 * k, 9 * k, 8 * k);
    ctx.fillStyle = '#6ee7b7';
    ctx.fillRect(24 * k, 48.5 * k, 26 * k, 2 * k);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(24 * k, 52.5 * k, 20 * k, 2 * k);

    const tipX = 32 * k;
    const tipY = 46 * k;
    const headY = 23 * k;
    const headR = 14 * k;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.bezierCurveTo(tipX - 4 * k, tipY - 8 * k, tipX - headR, headY + 6 * k, tipX - headR, headY);
    ctx.arc(tipX, headY, headR, Math.PI, 0, false);
    ctx.bezierCurveTo(tipX + headR, headY + 6 * k, tipX + 4 * k, tipY - 8 * k, tipX, tipY);
    ctx.closePath();
    const pinG = ctx.createLinearGradient(0, headY - headR, 0, tipY);
    pinG.addColorStop(0, '#ffd43b');
    pinG.addColorStop(1, '#f08c00');
    ctx.fillStyle = pinG;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(tipX, headY, 8.2 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#18181b';
    ctx.fill();
    ctx.lineWidth = 1.6 * k;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(tipX - 2.6 * k, headY - 2.6 * k, 2.1 * k, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fill();
    ctx.restore();
  }

  // Tema 3 "Journey Stamp" App Icon (matching t3_badge.png!)
  function drawJourneyAppIconToContext(ctx, S) {
    const k = S / 56;
    ctx.save();
    ctx.clearRect(0, 0, S, S);

    drawRoundedRectPath(ctx, 0, 0, S, S, 12 * k);
    ctx.clip();

    // Sky top -> golden horizon -> dark mountain silhouette bottom
    const skyG = ctx.createLinearGradient(0, 0, 0, S);
    skyG.addColorStop(0, '#0284c7');
    skyG.addColorStop(0.45, '#7dd3fc');
    skyG.addColorStop(0.62, '#fde047');
    skyG.addColorStop(0.68, '#292524');
    skyG.addColorStop(1, '#0c0a09');
    ctx.fillStyle = skyG;
    ctx.fillRect(0, 0, S, S);

    // Mountain ridge silhouette
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.moveTo(0, 34 * k);
    ctx.lineTo(14 * k, 27 * k);
    ctx.lineTo(28 * k, 35 * k);
    ctx.lineTo(44 * k, 25 * k);
    ctx.lineTo(S, 32 * k);
    ctx.lineTo(S, S);
    ctx.lineTo(0, S);
    ctx.closePath();
    ctx.fill();

    // White viewfinder corners
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2.1 * k;
    const m = 6 * k;
    const len = 6.5 * k;
    [
      [m, m + len, m, m, m + len, m],
      [S - m - len, m, S - m, m, S - m, m + len],
      [m, S - m - len, m, S - m, m + len, S - m],
      [S - m - len, S - m, S - m, S - m, S - m, S - m - len],
    ].forEach(([x1, y1, x2, y2, x3, y3]) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.stroke();
    });

    // Center golden-ringed dark camera lens
    const cx = 28 * k;
    const cy = 24 * k;
    ctx.beginPath();
    ctx.arc(cx, cy, 10.5 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#eab308';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, 8 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#18181b';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx - 2.3 * k, cy - 2.3 * k, 2.2 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Tiny bottom stamp preview bar inside icon
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(11 * k, 40 * k, 7 * k, 7 * k);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(21 * k, 41 * k, 22 * k, 2.2 * k);
    ctx.fillStyle = '#a3e635';
    ctx.fillRect(21 * k, 45 * k, 17 * k, 2 * k);

    ctx.restore();
  }

  function drawSensorIconToContext(ctx, type, S) {
    const k = S / 48;
    ctx.save();
    ctx.clearRect(0, 0, S, S);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (type === 'wind') {
      const g = ctx.createLinearGradient(4 * k, 0, 44 * k, 0);
      g.addColorStop(0, '#5eead4');
      g.addColorStop(0.5, '#38bdf8');
      g.addColorStop(1, '#0284c7');
      ctx.strokeStyle = g;
      ctx.lineWidth = 4.2 * k;

      ctx.beginPath();
      ctx.moveTo(5 * k, 18 * k);
      ctx.lineTo(25 * k, 18 * k);
      ctx.arc(25 * k, 12.5 * k, 5.5 * k, Math.PI * 0.5, -Math.PI * 0.65, true);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(5 * k, 26 * k);
      ctx.lineTo(36 * k, 26 * k);
      ctx.arc(36 * k, 20 * k, 6 * k, Math.PI * 0.5, -Math.PI * 0.6, true);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(5 * k, 34 * k);
      ctx.lineTo(28 * k, 34 * k);
      ctx.arc(28 * k, 39.5 * k, 5.5 * k, -Math.PI * 0.5, Math.PI * 0.65, false);
      ctx.stroke();
    } else if (type === 'humidity') {
      ctx.beginPath();
      ctx.moveTo(24 * k, 5 * k);
      ctx.bezierCurveTo(34 * k, 17 * k, 39 * k, 24 * k, 39 * k, 31 * k);
      ctx.arc(24 * k, 31 * k, 15 * k, 0, Math.PI, false);
      ctx.bezierCurveTo(9 * k, 24 * k, 14 * k, 17 * k, 24 * k, 5 * k);
      ctx.closePath();

      const dg = ctx.createLinearGradient(12 * k, 6 * k, 36 * k, 44 * k);
      dg.addColorStop(0, '#7dd3fc');
      dg.addColorStop(0.6, '#29b6f6');
      dg.addColorStop(1, '#0288d1');
      ctx.fillStyle = dg;
      ctx.fill();

      ctx.strokeStyle = '#e0f7fa';
      ctx.lineWidth = 2.6 * k;
      ctx.beginPath();
      ctx.moveTo(18 * k, 36 * k);
      ctx.lineTo(30 * k, 23 * k);
      ctx.stroke();

      ctx.fillStyle = '#e0f7fa';
      ctx.beginPath();
      ctx.arc(19.5 * k, 25.5 * k, 2.7 * k, 0, Math.PI * 2);
      ctx.arc(28.5 * k, 34.5 * k, 2.7 * k, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'magnet') {
      ctx.save();
      ctx.translate(22 * k, 27 * k);
      ctx.rotate(-Math.PI / 4);

      const R = 11 * k;
      ctx.lineWidth = 7 * k;
      ctx.lineCap = 'butt';

      ctx.strokeStyle = '#1d7dfa';
      ctx.beginPath();
      ctx.moveTo(-R, 8 * k);
      ctx.lineTo(-R, -3 * k);
      ctx.arc(0, -3 * k, R, Math.PI, Math.PI * 1.5, false);
      ctx.stroke();

      ctx.strokeStyle = '#ef233c';
      ctx.beginPath();
      ctx.arc(0, -3 * k, R, Math.PI * 1.5, 0, false);
      ctx.lineTo(R, 8 * k);
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-R - 3.5 * k, 7 * k, 7 * k, 5 * k);
      ctx.fillRect(R - 3.5 * k, 7 * k, 7 * k, 5 * k);
      ctx.restore();

      ctx.fillStyle = '#fbbf24';
      const drawSpark = (sx, sy) => {
        ctx.beginPath();
        ctx.moveTo(sx * k, sy * k);
        ctx.lineTo((sx + 7) * k, (sy - 2) * k);
        ctx.lineTo((sx + 3) * k, (sy + 3) * k);
        ctx.lineTo((sx + 8) * k, (sy + 3) * k);
        ctx.lineTo((sx + 1) * k, (sy + 9) * k);
        ctx.lineTo((sx + 3) * k, (sy + 4) * k);
        ctx.closePath();
        ctx.fill();
      };
      drawSpark(27, 5);
      drawSpark(35, 14);
    } else if (type === 'temp') {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(30 * k, 16 * k, 8 * k, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.2 * k;
      for (let a = 0; a < 8; a++) {
        const ang = (a * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo((30 + Math.cos(ang) * 10) * k, (16 + Math.sin(ang) * 10) * k);
        ctx.lineTo((30 + Math.cos(ang) * 12.5) * k, (16 + Math.sin(ang) * 12.5) * k);
        ctx.stroke();
      }

      const cg = ctx.createLinearGradient(0, 14 * k, 0, 34 * k);
      cg.addColorStop(0, '#bae6fd');
      cg.addColorStop(1, '#7dd3fc');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(14 * k, 27 * k, 7 * k, Math.PI * 0.5, Math.PI * 1.5);
      ctx.arc(22 * k, 22 * k, 9 * k, Math.PI, 0);
      ctx.arc(33 * k, 27 * k, 7 * k, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.6 * k;
      [15, 23, 31].forEach((rx) => {
        ctx.beginPath();
        ctx.moveTo(rx * k, 37 * k);
        ctx.lineTo((rx - 2) * k, 42 * k);
        ctx.stroke();
      });
    } else if (type === 'compass') {
      ctx.beginPath();
      ctx.arc(24 * k, 24 * k, 19.5 * k, 0, Math.PI * 2);
      ctx.fillStyle = '#1e3a5f';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(24 * k, 24 * k, 16.5 * k, 0, Math.PI * 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();

      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.8 * k;
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const r1 = i % 2 === 0 ? 12 : 13.5;
        ctx.beginPath();
        ctx.moveTo((24 + Math.cos(ang) * r1) * k, (24 + Math.sin(ang) * r1) * k);
        ctx.lineTo((24 + Math.cos(ang) * 15.5) * k, (24 + Math.sin(ang) * 15.5) * k);
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.moveTo(24 * k, 21 * k);
      ctx.lineTo(35 * k, 24 * k);
      ctx.lineTo(24 * k, 27 * k);
      ctx.closePath();
      ctx.fillStyle = '#ef4444';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(24 * k, 21 * k);
      ctx.lineTo(13 * k, 24 * k);
      ctx.lineTo(24 * k, 27 * k);
      ctx.closePath();
      ctx.fillStyle = '#3b82f6';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(24 * k, 24 * k, 2.2 * k, 0, Math.PI * 2);
      ctx.fillStyle = '#1e293b';
      ctx.fill();
    } else if (type === 'altitude') {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.3 * k;
      for (let i = 0; i <= 6; i++) {
        const ang = Math.PI + (i * Math.PI) / 6;
        ctx.beginPath();
        ctx.moveTo((24 + Math.cos(ang) * 11.5) * k, (29 + Math.sin(ang) * 11.5) * k);
        ctx.lineTo((24 + Math.cos(ang) * 16) * k, (29 + Math.sin(ang) * 16) * k);
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(24 * k, 29 * k, 9 * k, Math.PI, 0, false);
      ctx.fillStyle = '#facc15';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(5 * k, 37 * k);
      ctx.quadraticCurveTo(17 * k, 27 * k, 28 * k, 37 * k);
      ctx.closePath();
      ctx.fillStyle = '#22c55e';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(18 * k, 37 * k);
      ctx.quadraticCurveTo(31 * k, 26 * k, 43 * k, 37 * k);
      ctx.closePath();
      ctx.fillStyle = '#16a34a';
      ctx.fill();
    }

    ctx.restore();
  }

  // Helper to draw center-cropped map base onto any rectangle W x H
  function drawBaseMapRect(ctx, W, H) {
    if (state.mapMode === 'custom' && state.customMapImage) {
      const img = state.customMapImage;
      const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else if (state.rawTileCanvas) {
      ctx.save();
      if (state.mapMode === 'apple-osm') {
        ctx.filter = 'saturate(0.52) brightness(1.05) contrast(0.95)';
      }
      const src = state.rawTileCanvas;
      const scale = Math.max(W / 302, H / 302);
      const cropW = W / scale;
      const cropH = H / scale;
      const sx = (src.width - cropW) / 2;
      const sy = (src.height - cropH) / 2;
      ctx.drawImage(src, sx, sy, cropW, cropH, 0, 0, W, H);
      ctx.restore();
    } else {
      ctx.fillStyle = '#2d3a2e';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#475548';
      for (let rx = 8; rx < W; rx += 36) {
        for (let ry = 8; ry < H; ry += 32) {
          ctx.fillRect(rx, ry, 24, 18);
        }
      }
    }
  }

  function renderTheme2MapToContext(ctx, W, H) {
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    drawBaseMapRect(ctx, W, H);

    const k = W / 187;
    const tipX = W * 0.5;
    const tipY = H * 0.59;
    const headR = 16.5 * k;
    const headY = tipY - 27 * k;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
    ctx.shadowBlur = 5 * k;
    ctx.shadowOffsetY = 2 * k;

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.bezierCurveTo(tipX - 5 * k, tipY - 9 * k, tipX - headR, headY + 7 * k, tipX - headR, headY);
    ctx.arc(tipX, headY, headR, Math.PI, 0, false);
    ctx.bezierCurveTo(tipX + headR, headY + 7 * k, tipX + 5 * k, tipY - 9 * k, tipX, tipY);
    ctx.closePath();

    const redGrad = ctx.createLinearGradient(tipX, headY - headR, tipX, tipY);
    redGrad.addColorStop(0, '#ff2a32');
    redGrad.addColorStop(1, '#c81018');
    ctx.fillStyle = redGrad;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(tipX, headY, 10.6 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#27272a';
    ctx.fill();
    ctx.lineWidth = 1.4 * k;
    ctx.strokeStyle = '#e4e4e7';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(tipX, headY, 8.2 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#09090b';
    ctx.fill();
    ctx.lineWidth = 0.8 * k;
    ctx.strokeStyle = '#71717a';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(tipX - 2.6 * k, headY - 2.6 * k, 1.8 * k, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fill();
    ctx.restore();
  }

  // Tema 3 "Journey Stamp" Rounded Map + Pink White-Bordered Pushpin Balloon (matching t3_map_pin.png!)
  function renderTheme3MapToContext(ctx, W, H) {
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    drawBaseMapRect(ctx, W, H);

    const k = W / 140;
    const cx = W * 0.5;
    const cy = H * 0.23; // Upper-middle just like t3_map_pin.png!
    const R = 19.5 * k;
    const tipY = cy + R + 6 * k;

    // White speech-circle outer shell + bottom triangle tip
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowBlur = 4.5 * k;
    ctx.shadowOffsetY = 1.5 * k;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, R + 2.8 * k, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx - 5.5 * k, cy + R + 0.8 * k);
    ctx.lineTo(cx, tipY);
    ctx.lineTo(cx + 5.5 * k, cy + R + 0.8 * k);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Vibrant pink-to-crimson circle inside white border
    const pg = ctx.createLinearGradient(cx, cy - R, cx, cy + R);
    pg.addColorStop(0, '#fb7185');
    pg.addColorStop(0.5, '#f43f5e');
    pg.addColorStop(1, '#e11d48');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    // Crisp white pushpin icon inside pink circle (white round head + vertical stem)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy - 5 * k, 4.3 * k, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6 * k;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 1 * k);
    ctx.lineTo(cx, cy + 9.5 * k);
    ctx.stroke();

    ctx.restore();
  }

  // Tema 4 Aviation/Camera Circular Compass Rose
  function renderTheme4CompassToContext(ctx, S) {
    const k = S / 82;
    const cx = S / 2;
    const cy = S / 2;
    const R = 37 * k;

    ctx.save();
    ctx.clearRect(0, 0, S, S);

    // Translucent dark dial + crisp white ring
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(12, 18, 28, 0.56)';
    ctx.fill();
    ctx.lineWidth = 1.6 * k;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.stroke();

    // Degree tick marks around dial
    for (let i = 0; i < 36; i++) {
      const ang = (i * 10 * Math.PI) / 180;
      const major = i % 9 === 0;
      const rIn = major ? R - 6.5 * k : R - 4 * k;
      ctx.strokeStyle = major ? '#ffffff' : 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = (major ? 1.5 : 0.9) * k;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * rIn, cy + Math.sin(ang) * rIn);
      ctx.lineTo(cx + Math.cos(ang) * (R - 1.5 * k), cy + Math.sin(ang) * (R - 1.5 * k));
      ctx.stroke();
    }

    // Cardinal letters N, E, S, W
    ctx.font = `700 ${8.5 * k}px "Roboto", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f87171';
    ctx.fillText('N', cx, cy - R + 12 * k);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('E', cx + R - 12 * k, cy);
    ctx.fillText('S', cx, cy + R - 12 * k);
    ctx.fillText('W', cx - R + 12 * k, cy);

    // Rotating needle synced with state.coneAngle
    const rad = (state.coneAngle * Math.PI) / 180;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rad);

    // Red forward pointer
    ctx.beginPath();
    ctx.moveTo(18 * k, 0);
    ctx.lineTo(-3 * k, -4 * k);
    ctx.lineTo(-3 * k, 4 * k);
    ctx.closePath();
    ctx.fillStyle = '#ef4444';
    ctx.fill();

    // White tail pointer
    ctx.beginPath();
    ctx.moveTo(-16 * k, 0);
    ctx.lineTo(-3 * k, -3.5 * k);
    ctx.lineTo(-3 * k, 3.5 * k);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fill();
    ctx.restore();

    // Center hub dot
    ctx.beginPath();
    ctx.arc(cx, cy, 3 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();

    ctx.restore();
  }

  // Tema 5 Circular GeoCam Radar Map
  function renderTheme5RadarToContext(ctx, S) {
    const k = S / 86;
    const cx = S / 2;
    const cy = S / 2;

    ctx.save();
    ctx.clearRect(0, 0, S, S);
    ctx.beginPath();
    ctx.arc(cx, cy, S / 2, 0, Math.PI * 2);
    ctx.clip();

    drawBaseMapRect(ctx, S, S);

    // Subtle radar crosshair rings
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1 * k;
    ctx.beginPath();
    ctx.arc(cx, cy, 24 * k, 0, Math.PI * 2);
    ctx.stroke();

    // Cyan directional sweep cone
    const rad = (state.coneAngle * Math.PI) / 180;
    const span = (34 * Math.PI) / 180;
    const rg = ctx.createRadialGradient(cx, cy, 2 * k, cx, cy, 34 * k);
    rg.addColorStop(0, 'rgba(56, 189, 248, 0.65)');
    rg.addColorStop(1, 'rgba(56, 189, 248, 0.04)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 34 * k, rad - span, rad + span);
    ctx.closePath();
    ctx.fill();

    // Glowing cyan-blue GPS pulse dot in center
    ctx.beginPath();
    ctx.arc(cx, cy, 7.5 * k, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, 4.6 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, 3.1 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#0284c7';
    ctx.fill();

    ctx.restore();
  }

  function renderAllStaticIcons() {
    drawGmcBadgeIconToContext(gmcBadgeIconCanvas.getContext('2d'), gmcBadgeIconCanvas.width);
    drawJourneyAppIconToContext(jsAppIconCanvas.getContext('2d'), jsAppIconCanvas.width);
    document.querySelectorAll('.gmc-sensor-icon').forEach((c) => {
      drawSensorIconToContext(c.getContext('2d'), c.dataset.sensorIcon, c.width);
    });
  }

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
    if (type.includes('heic') || type.includes('heif') || /\.(heic|heif)$/.test(name)) return true;
    return hasHeicMagicBytes(file);
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (window.HeicTo || window.heic2any) return resolve();
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('Gagal memuat decoder HEIC')), { once: true });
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
    if (typeof window.HeicTo !== 'function') {
      try {
        await loadScriptOnce('https://cdn.jsdelivr.net/npm/heic-to@1.3.0/dist/iife/heic-to.js');
      } catch {}
    }
    if (typeof window.HeicTo === 'function') {
      try {
        const outBlob = await window.HeicTo({ blob: file, type: 'image/jpeg', quality: 0.94 });
        if (outBlob) return outBlob;
      } catch (err) {
        console.warn('HeicTo fallback to heic2any:', err);
      }
    }
    if (typeof window.heic2any !== 'function') {
      await loadScriptOnce('https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js');
    }
    if (typeof window.heic2any === 'function') {
      const res = await window.heic2any({ blob: file, toType: 'image/jpeg', quality: 0.94 });
      return Array.isArray(res) ? res[0] : res;
    }
    throw new Error('Library konversi HEIC tidak dapat dimuat.');
  }

  async function decodeAnyImageFileToUrl(file) {
    const heic = await isHeicBlob(file);
    const isStandardImage =
      (file.type || '').startsWith('image/') ||
      /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name || '');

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
  // TIME & CUSTOM DATE/TIME PICKER (Updates ALL 5 Themes!)
  // =========================================================================
  const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const DAYS_EN_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAYS_EN_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DAYS_ID_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const DAYS_ID_FULL = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  function applyDateObjectToMarker(dateObj) {
    const H24 = dateObj.getHours();
    const hh24 = String(H24).padStart(2, '0');
    const mm = String(dateObj.getMinutes()).padStart(2, '0');
    const ss = String(dateObj.getSeconds()).padStart(2, '0');
    const dNum = dateObj.getDate();
    const dd = String(dNum).padStart(2, '0');
    const mIdx = dateObj.getMonth();
    const mmNum = String(mIdx + 1).padStart(2, '0');
    const yyyy = dateObj.getFullYear();
    const dIdx = dateObj.getDay();

    const monthName = state.dayLang === 'en' ? MONTHS_EN[mIdx] : MONTHS_ID[mIdx];
    let dayShort = DAYS_EN_SHORT[dIdx];
    if (state.dayLang === 'id') dayShort = DAYS_ID_SHORT[dIdx];
    else if (state.dayLang === 'id-full') dayShort = DAYS_ID_FULL[dIdx];
    const dayLong = state.dayLang === 'en' ? DAYS_EN_FULL[dIdx] : DAYS_ID_FULL[dIdx];

    const ampm = H24 >= 12 ? 'PM' : 'AM';
    const h12NoPad = String(H24 % 12 || 12);
    const h12Pad = h12NoPad.padStart(2, '0');

    // Tema 1
    els.timeText.textContent = `${hh24}:${mm}`;
    els.dateText.textContent = `${dd} ${monthName} ${yyyy}`;
    els.dayText.textContent = dayShort;

    // Tema 2
    els.t2DateTimeText.textContent = `${dd}/${mmNum}/${yyyy} ${dayLong}, ${h12Pad}:${mm} ${ampm}`;

    // Tema 3 ("Dec 9, 2026" & "12:42 PM")
    els.t3DateText.textContent = `${monthName} ${dNum}, ${yyyy}`;
    els.t3TimeText.textContent = `${h12NoPad}:${mm} ${ampm}`;

    // Tema 4 ("09 Dec 2026  12:42:18")
    els.t4DateTimeText.textContent = `${dd} ${monthName} ${yyyy}  ${hh24}:${mm}:${ss}`;

    // Tema 5 ("12:42" & "Wednesday, 09 Dec 2026")
    els.t5TimePill.textContent = `${hh24}:${mm}`;
    els.t5DateText.textContent = `${dayLong}, ${dd} ${monthName} ${yyyy}`;

    customDateInput.value = `${yyyy}-${mmNum}-${dd}`;
    customTimeInput.value = `${hh24}:${mm}`;
  }

  function applyCustomInputsToMarker() {
    const dVal = customDateInput.value;
    const tVal = customTimeInput.value || '00:00';
    if (!dVal) return;
    const [y, m, d] = dVal.split('-').map(Number);
    const [hh, mm] = tVal.split(':').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 18);
    if (!isNaN(dt.getTime())) applyDateObjectToMarker(dt);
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
  // POPOVER & MOBILE BOTTOM SHEET MANAGEMENT
  // =========================================================================
  const sheetBackdrop = document.getElementById('sheetBackdrop');
  const mobileDock = document.getElementById('mobileDock');
  const btnNowInSheet = document.getElementById('btnNowInSheet');
  const mobileCompressLabel = document.getElementById('mobileCompressLabel');

  function syncSheetBackdrop() {
    if (!sheetBackdrop) return;
    const anyOpen = !timePopover.hidden || !mapPopover.hidden || !compressPopover.hidden;
    const isMobile = window.innerWidth <= 820;
    sheetBackdrop.hidden = !(anyOpen && isMobile);
  }

  function closeAllPopovers() {
    timePopover.hidden = true;
    mapPopover.hidden = true;
    compressPopover.hidden = true;
    syncSheetBackdrop();
  }

  function togglePopover(panel) {
    const wasHidden = panel.hidden;
    closeAllPopovers();
    panel.hidden = !wasHidden;
    syncSheetBackdrop();
    if (!panel.hidden) {
      if (panel === mapPopover) setTimeout(() => placeSearchInput.focus(), 80);
      if (panel === compressPopover) scheduleEstimateUpdate();
    }
  }

  if (sheetBackdrop) {
    sheetBackdrop.addEventListener('click', closeAllPopovers);
  }

  if (btnNowInSheet) {
    btnNowInSheet.addEventListener('click', () => {
      applyDateObjectToMarker(new Date());
      showToast('Jam & tanggal diperbarui ke waktu sekarang.');
    });
  }

  btnCustomTime.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover(timePopover);
  });

  btnMapSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover(mapPopover);
  });

  btnCompressSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover(compressPopover);
  });

  // Mobile Bottom Dock Actions
  document.querySelectorAll('[data-mobile-action]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = btn.dataset.mobileAction;
      if (action === 'rotate') btnRotatePhoto.click();
      else if (action === 'time') togglePopover(timePopover);
      else if (action === 'gps') btnLiveGps.click();
      else if (action === 'map') togglePopover(mapPopover);
      else if (action === 'compress') togglePopover(compressPopover);
      else if (action === 'reset') btnReset.click();
    });
  });

  const openMapSettingsOnWidgetClick = (e, ignoreEl) => {
    if (ignoreEl && e.target === ignoreEl) return;
    e.stopPropagation();
    closeAllPopovers();
    mapPopover.hidden = false;
    syncSheetBackdrop();
    setTimeout(() => placeSearchInput.focus(), 80);
  };

  tmMapBox.addEventListener('click', (e) => openMapSettingsOnWidgetClick(e, els.mapBrandText));
  gmcMapWrap.addEventListener('click', (e) => openMapSettingsOnWidgetClick(e, els.t2LegalText));
  jsMapWrap.addEventListener('click', (e) => openMapSettingsOnWidgetClick(e, els.t3LegalText));
  tcCompassBox.addEventListener('click', (e) => openMapSettingsOnWidgetClick(e, null));
  gcRadarWrap.addEventListener('click', (e) => openMapSettingsOnWidgetClick(e, null));

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = document.getElementById(btn.dataset.close);
      if (target) target.hidden = true;
      syncSheetBackdrop();
    });
  });

  document.addEventListener('click', (e) => {
    if (mobileDock && mobileDock.contains(e.target)) return;
    if (!timePopover.hidden && !timePopover.contains(e.target) && !btnCustomTime.contains(e.target)) {
      timePopover.hidden = true;
      syncSheetBackdrop();
    }
    if (
      !mapPopover.hidden &&
      !mapPopover.contains(e.target) &&
      !btnMapSettings.contains(e.target) &&
      !tmMapBox.contains(e.target) &&
      !gmcMapWrap.contains(e.target) &&
      !jsMapWrap.contains(e.target) &&
      !tcCompassBox.contains(e.target) &&
      !gcRadarWrap.contains(e.target)
    ) {
      mapPopover.hidden = true;
      syncSheetBackdrop();
    }
    if (!compressPopover.hidden && !compressPopover.contains(e.target) && !btnCompressSettings.contains(e.target)) {
      compressPopover.hidden = true;
      syncSheetBackdrop();
    }
  });

  window.addEventListener('resize', syncSheetBackdrop);

  // =========================================================================
  // COORDINATES, GEOCODING, ELEVATION, WEATHER & MAP TILE API (ALL 5 THEMES!)
  // =========================================================================
  function applyCoordsToAllThemes(lat, lon) {
    const ns = lat < 0 ? 'S' : 'N';
    const ew = lon < 0 ? 'W' : 'E';
    const absLat6 = Math.abs(lat).toFixed(6);
    const absLon6 = Math.abs(lon).toFixed(6);
    const absLat4 = Math.abs(lat).toFixed(4);
    const absLon4 = Math.abs(lon).toFixed(4);

    // Tema 1
    els.coordText.textContent = `Coordinate: ${absLat6}°${ns}, ${absLon6}°${ew}`;
    // Tema 2
    els.t2LatLongText.textContent = `Lat ${lat.toFixed(6)}° Long ${lon.toFixed(6)}°`;
    // Tema 3
    els.t3LatText.textContent = `Lat : ${absLat4}° ${ns}`;
    els.t3LongText.textContent = `Long : ${absLon4}° ${ew}`;
    // Tema 4
    els.t4CoordText.textContent = `${absLat6}°${ns}  ${absLon6}°${ew}`;
    // Tema 5
    els.t5CoordChip.textContent = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  }

  function parseCoordinates(str) {
    const cleaned = String(str || '')
      .replace(/^Coordinate\s*:\s*/i, '')
      .replace(/Lat\s*:?\s*/i, '')
      .replace(/Long\s*:?\s*/i, ', ')
      .trim();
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

  function formatAddressDetails(item) {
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
    const houseNo = a.house_number ? `No. ${a.house_number}` : '';
    const streetWithNo = [primary, houseNo].filter(Boolean).join(' ');
    const district = a.suburb || a.city_district || a.municipality || a.village || '';
    const city = a.city || a.county || a.town || a.municipality || '';
    const stateClean = cleanStateName(a.state || a.region || '');
    const country = a.country || 'Indonesia';
    const postcode = a.postcode || '';

    const uniqPush = (arr, val) => {
      const t = (val || '').trim();
      if (t && !arr.some((x) => x.toLowerCase() === t.toLowerCase())) arr.push(t);
    };

    const t1Parts = [];
    [primary, city || district, stateClean || country].forEach((p) => uniqPush(t1Parts, p));
    const shortAddr =
      t1Parts.length > 0
        ? t1Parts.join(', ')
        : (item.display_name || '').split(',').slice(0, 3).map((s) => s.trim()).join(', ');

    const t2Title = [city || district || stateClean, stateClean || city, country].filter(Boolean).join(', ');
    const cityCountry = [city || stateClean || district, country].filter(Boolean).join(', ');
    const streetDistrict = [streetWithNo || primary, district].filter(Boolean).join(', ') || shortAddr;

    const t2FullParts = [streetWithNo || primary, district, city, stateClean, country, postcode].filter(
      (x) => x && String(x).trim()
    );
    const t2FullAddr = t2FullParts.length > 0 ? t2FullParts.join(', ') : item.display_name || shortAddr;

    // Tema 3 compact multi-line address (truncated cleanly around 58 chars like Journey Stamp)
    const t3Raw = [streetWithNo || primary, city, district, stateClean, country].filter(Boolean).join(', ');
    const t3Addr = t3Raw.length > 58 ? `${t3Raw.slice(0, 55)}...` : t3Raw;

    return {
      shortAddr,
      t2Title,
      t2FullAddr,
      cityCountry,
      streetDistrict,
      t3Addr: t3Addr || shortAddr,
    };
  }

  async function fetchReverseDetails(lat, lon) {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&accept-language=id`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) return null;
      const data = await res.json();
      return formatAddressDetails(data);
    } catch {
      return null;
    }
  }

  async function fetchElevationAndWeather(lat, lon) {
    const out = { elevation: null, tempC: null, humidity: null, windKmh: null };
    try {
      const [elevRes, wxRes] = await Promise.all([
        fetch(`https://api.open-meteo.com/v1/elevation?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}`).catch(() => null),
        fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,relative_humidity_2m,wind_speed_10m`
        ).catch(() => null),
      ]);

      if (elevRes && elevRes.ok) {
        const ed = await elevRes.json();
        if (ed && Array.isArray(ed.elevation) && typeof ed.elevation[0] === 'number') out.elevation = ed.elevation[0];
      }
      if (wxRes && wxRes.ok) {
        const wd = await wxRes.json();
        if (wd && wd.current) {
          if (typeof wd.current.temperature_2m === 'number') out.tempC = Math.round(wd.current.temperature_2m);
          if (typeof wd.current.relative_humidity_2m === 'number') out.humidity = Math.round(wd.current.relative_humidity_2m);
          if (typeof wd.current.wind_speed_10m === 'number') out.windKmh = Math.round(wd.current.wind_speed_10m);
        }
      }
    } catch {}
    return out;
  }

  function canvasAngleToCompassLabel(canvasDeg) {
    const bearing = Math.round((canvasDeg + 90) % 360);
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const dir = dirs[Math.round(bearing / 45) % 8];
    return `${bearing}° ${dir}`;
  }

  function refreshTheme4And5TelemetryStrings() {
    const comp = canvasAngleToCompassLabel(state.coneAngle);
    els.t2CompassText.textContent = comp;
    els.t4TelemetryText.textContent = `Alt: ${state.lastElevM.toFixed(1)}m • ${comp} • ${state.lastTempC}°C`;
    els.t5AltChip.textContent = `Alt ${state.lastElevM.toFixed(1)}m`;
    els.t5WeatherChip.textContent = `${state.lastTempC}°C • ${state.lastWindKmh} km/h`;
  }

  function getTileUrl(provider, z, x, y) {
    if (provider === 'satellite') {
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    }
    return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  }

  function loadTileImage(url) {
    if (tileImgCache.has(url)) return Promise.resolve(tileImgCache.get(url));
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
      refreshAllMapsAndIcons();
      return;
    }

    const provider = state.mapMode === 'satellite' ? 'satellite' : 'osm';
    const key = `${provider}:${state.zoom}:${state.lat.toFixed(6)}:${state.lon.toFixed(6)}`;
    if (!forceReload && state.tileCacheKey === key && state.rawTileCanvas) {
      refreshAllMapsAndIcons();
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

    const canvasSize = 380;
    const offCanvas = document.createElement('canvas');
    offCanvas.width = canvasSize;
    offCanvas.height = canvasSize;
    const octx = offCanvas.getContext('2d');
    octx.fillStyle = provider === 'satellite' ? '#242e25' : '#faf7f1';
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
    refreshAllMapsAndIcons();
  }

  async function updateFullLocation(lat, lon, opts = {}) {
    state.userOverrodeLocation = true;
    state.lat = lat;
    state.lon = lon;

    applyCoordsToAllThemes(lat, lon);

    if (state.mapMode === 'custom') {
      state.mapMode = ['theme2', 'theme3'].includes(state.activeTheme) ? 'satellite' : 'apple-osm';
      updateMapModeButtons();
    }

    const tilePromise = loadMapTilesFromApi(true);
    const addrPromise = opts.addrDetails ? Promise.resolve(opts.addrDetails) : fetchReverseDetails(lat, lon);
    const envPromise = fetchElevationAndWeather(lat, lon);

    const [addrInfo, env] = await Promise.all([addrPromise, envPromise, tilePromise]);

    if (addrInfo) {
      if (addrInfo.shortAddr) {
        els.addressText.textContent = addrInfo.shortAddr;
        els.t5StreetText.textContent = addrInfo.shortAddr;
      }
      if (addrInfo.t2Title) els.t2TitleText.textContent = addrInfo.t2Title;
      if (addrInfo.t2FullAddr) els.t2AddressText.textContent = addrInfo.t2FullAddr;
      if (addrInfo.cityCountry) {
        els.t3TitleText.textContent = addrInfo.cityCountry;
        els.t4CityText.textContent = addrInfo.cityCountry;
        els.t5CityText.textContent = addrInfo.cityCountry;
      }
      if (addrInfo.t3Addr) els.t3AddressText.textContent = addrInfo.t3Addr;
      if (addrInfo.streetDistrict) els.t4StreetText.textContent = addrInfo.streetDistrict;
    }

    const finalElev =
      typeof opts.altitudeMeters === 'number' && !isNaN(opts.altitudeMeters)
        ? opts.altitudeMeters
        : env.elevation;

    if (typeof finalElev === 'number' && !isNaN(finalElev)) {
      state.lastElevM = finalElev;
      els.altitudeText.textContent = `Altitude: ${finalElev.toFixed(1)}m`;
      els.t2AltitudeText.textContent = `${finalElev.toFixed(2)} m`;
    }
    if (env.windKmh !== null) {
      state.lastWindKmh = env.windKmh;
      els.t2WindText.textContent = `${env.windKmh} km/h`;
    }
    if (env.humidity !== null) els.t2HumidityText.textContent = `${env.humidity}%`;
    if (env.tempC !== null) {
      state.lastTempC = env.tempC;
      els.t2TempText.textContent = `${env.tempC} °C`;
    }
    refreshTheme4And5TelemetryStrings();
    refreshAllMapsAndIcons();
  }

  btnLiveGps.addEventListener('click', () => {
    if (!navigator.geolocation) {
      showToast('Browser tidak mendukung Geolocation. Gunakan fitur Cari Lokasi.');
      closeAllPopovers();
      mapPopover.hidden = false;
      placeSearchInput.focus();
      return;
    }

    btnLiveGpsLabel.textContent = 'Mencari...';
    btnLiveGps.disabled = true;
    showToast('Mengambil titik GPS, peta & cuaca API...');

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        btnLiveGpsLabel.textContent = 'GPS Saya';
        btnLiveGps.disabled = false;
        const { latitude, longitude, altitude, heading } = pos.coords;
        if (typeof heading === 'number' && !isNaN(heading)) {
          state.coneAngle = Math.round((heading - 90 + 360) % 360);
          coneAngleInput.value = String(state.coneAngle);
          coneAngleVal.textContent = `${state.coneAngle}°`;
          refreshTheme4And5TelemetryStrings();
        }
        await updateFullLocation(latitude, longitude, {
          altitudeMeters: typeof altitude === 'number' ? altitude : undefined,
        });
        showToast('Lokasi GPS, peta, alamat & cuaca berhasil diperbarui!');
      },
      (err) => {
        btnLiveGpsLabel.textContent = 'GPS Saya';
        btnLiveGps.disabled = false;
        let reason = 'Gagal mendapatkan sinyal GPS perangkat.';
        if (err && err.code === 1) {
          reason = 'Izin lokasi ditolak di browser. Silakan ketik nama lokasi di kotak pencarian ini.';
        } else if (err && err.code === 2) {
          reason = 'Sinyal GPS perangkat tidak tersedia. Silakan cari nama jalan/kota di bawah ini.';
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
      showToast('Memuat peta, alamat & cuaca dari koordinat...');
      await updateFullLocation(directCoord.lat, directCoord.lon);
      showToast('Peta, alamat & cuaca diperbarui!');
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
          addrDetails: formatAddressDetails(row),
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
            const city = p.city || p.county || p.district || '';
            const stateClean = cleanStateName(p.state || '');
            const country = p.country || 'Indonesia';
            const shortAddr = [p.name || p.street, city, stateClean || country].filter(Boolean).join(', ');
            const cityCountry = [city || stateClean, country].filter(Boolean).join(', ');
            return {
              lat,
              lon,
              addrDetails: {
                shortAddr,
                t2Title: [city || stateClean, stateClean || city, country].filter(Boolean).join(', '),
                t2FullAddr: [p.name, p.street, p.district, city, stateClean, country, p.postcode].filter(Boolean).join(', '),
                cityCountry,
                streetDistrict: [p.name || p.street, p.district || city].filter(Boolean).join(', '),
                t3Addr: shortAddr,
              },
              fullLabel: [p.name, p.street, city, p.state, country].filter(Boolean).join(', '),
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
          titleEl.textContent = item.addrDetails.shortAddr || item.fullLabel;
          const subEl = document.createElement('span');
          subEl.textContent = `${item.lat.toFixed(5)}, ${item.lon.toFixed(5)} — ${item.fullLabel}`;
          btn.appendChild(titleEl);
          btn.appendChild(subEl);

          btn.addEventListener('click', async () => {
            searchResults.hidden = true;
            showToast(`Memuat peta & cuaca: ${item.addrDetails.shortAddr}...`);
            await updateFullLocation(item.lat, item.lon, { addrDetails: item.addrDetails });
            showToast('Gambar peta, alamat, koordinat & cuaca diperbarui!');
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

  function getActiveThemeCoordinateString() {
    if (state.activeTheme === 'theme2') return els.t2LatLongText.textContent;
    if (state.activeTheme === 'theme3') return `${els.t3LatText.textContent}, ${els.t3LongText.textContent}`;
    if (state.activeTheme === 'theme4') return els.t4CoordText.textContent;
    if (state.activeTheme === 'theme5') return els.t5CoordChip.textContent;
    return els.coordText.textContent;
  }

  btnSyncFromCoord.addEventListener('click', async () => {
    const parsed = parseCoordinates(getActiveThemeCoordinateString() || '');
    if (!parsed) {
      showToast('Format koordinat pada tema aktif tidak valid.');
      return;
    }
    showToast('Memperbarui peta, alamat & cuaca dari koordinat...');
    await updateFullLocation(parsed.lat, parsed.lon);
    showToast('Peta & data lokasi berhasil disinkronkan!');
  });

  let coordDebounce = null;
  const triggerDebouncedMapReload = () => {
    clearTimeout(coordDebounce);
    coordDebounce = setTimeout(() => {
      const parsed = parseCoordinates(getActiveThemeCoordinateString() || '');
      if (parsed) {
        state.userOverrodeLocation = true;
        state.lat = parsed.lat;
        state.lon = parsed.lon;
        loadMapTilesFromApi(false);
      }
    }, 650);
  };
  ['coordText', 't2LatLongText', 't3LatText', 't3LongText', 't4CoordText', 't5CoordChip'].forEach((id) => {
    els[id].addEventListener('input', triggerDebouncedMapReload);
  });

  // =========================================================================
  // TEMA 1 MINI MAP CANVAS RENDERER
  // =========================================================================
  function getStreetLabelFromAddress() {
    const raw = (els.addressText.textContent || '').trim();
    if (!raw) return 'SHIBUYA CROSSING';
    const firstPart = raw.split(',')[0].trim();
    return (firstPart || raw).toUpperCase();
  }

  function renderTheme1MiniMapToContext(ctx, S) {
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
    [
      [[8, 8], [58, 12], [50, 48], [6, 42]],
      [[98, 6], [146, 10], [142, 54], [88, 46]],
      [[10, 65], [56, 72], [44, 118], [8, 110]],
      [[84, 72], [144, 76], [145, 134], [72, 128]],
    ].forEach((poly) => {
      ctx.beginPath();
      poly.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x * k, y * k) : ctx.lineTo(x * k, y * k)));
      ctx.closePath();
      ctx.fill();
    });

    ctx.strokeStyle = '#9dd4f0';
    ctx.lineWidth = 1.7 * k;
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
    ];

    const strokePaths = (paths, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width * k;
      paths.forEach((pts) => {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * k, y * k) : ctx.lineTo(x * k, y * k)));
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
    ctx.bezierCurveTo(tipX - 3.2 * k, tipY - 7.5 * k, tipX - headR, headY + 5.5 * k, tipX - headR, headY);
    ctx.arc(tipX, headY, headR, Math.PI, 0, false);
    ctx.bezierCurveTo(tipX + headR, headY + 5.5 * k, tipX + 3.2 * k, tipY - 7.5 * k, tipX, tipY);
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

  function refreshAllMapsAndIcons() {
    renderTheme1MiniMapToContext(miniMapCanvas.getContext('2d'), miniMapCanvas.width);
    renderTheme2MapToContext(gmcMapCanvas.getContext('2d'), gmcMapCanvas.width, gmcMapCanvas.height);
    renderTheme3MapToContext(jsMapCanvas.getContext('2d'), jsMapCanvas.width, jsMapCanvas.height);
    renderTheme4CompassToContext(tcCompassCanvas.getContext('2d'), tcCompassCanvas.width);
    renderTheme5RadarToContext(gcRadarCanvas.getContext('2d'), gcRadarCanvas.width);
    renderAllStaticIcons();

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
        refreshAllMapsAndIcons();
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
    refreshTheme4And5TelemetryStrings();
    refreshAllMapsAndIcons();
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
        refreshAllMapsAndIcons();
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
  // PHOTO UPLOAD (.HEIC / JPG / PNG), ROTATE 90°, DRAG-DROP & PASTE
  // =========================================================================
  function createSamplePhotoDataUrl(portrait = false) {
    const w = portrait ? 846 : 1128;
    const h = portrait ? 1128 : 846;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#26303d';
    ctx.fillRect(0, 0, w, h);

    return c.toDataURL('image/jpeg', 0.92);
  }

  async function handleImageFile(file) {
    if (!file) return;
    const baseName = file.name ? file.name.replace(/\.[^.]+$/, '') : 'photo-marker';
    state.fileNameBase = `${baseName}-marked`;
    state.isUsingSamplePhoto = false;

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

      if (state.currentObjectUrl) URL.revokeObjectURL(state.currentObjectUrl);
      state.currentObjectUrl = url;

      updateMarkerScale();
      refreshAllMapsAndIcons();
      if (!compressPopover.hidden) scheduleEstimateUpdate();

      const orientLabel = state.orientation === 'portrait' ? 'Portrait' : 'Landscape';
      showToast(
        wasHeic
          ? `Foto HEIC dimuat (${photoImg.naturalWidth}×${photoImg.naturalHeight} • ${orientLabel})!`
          : `Foto dimuat (${photoImg.naturalWidth}×${photoImg.naturalHeight} • ${orientLabel})!`
      );
    } catch (err) {
      showToast(err.message || 'Gagal memuat foto.', 3800);
    } finally {
      stageLoading.hidden = true;
    }
  }

  btnRotatePhoto.addEventListener('click', () => {
    // When inline live camera is active, toggle Portrait <-> Landscape preview & marker layout
    if (liveCameraVideo && !liveCameraVideo.hidden) {
      const nextOrient = state.orientation === 'portrait' ? 'landscape' : 'portrait';
      cameraOrientOverride = nextOrient;
      liveCameraVideo.classList.toggle('cam-orient-portrait', nextOrient === 'portrait');
      liveCameraVideo.classList.toggle('cam-orient-landscape', nextOrient === 'landscape');
      requestAnimationFrame(() => {
        updateMarkerScale();
        refreshAllMapsAndIcons();
      });
      showToast(`Orientasi kamera & marker: ${nextOrient === 'portrait' ? 'Portrait' : 'Landscape'}`);
      return;
    }

    if (!photoImg.complete || !photoImg.naturalWidth) return;
    if (state.isUsingSamplePhoto) {
      const nextPortrait = state.orientation === 'landscape';
      photoImg.onload = () => {
        updateMarkerScale();
        refreshAllMapsAndIcons();
        showToast(`Orientasi kanvas contoh: ${nextPortrait ? 'Portrait' : 'Landscape'}`);
      };
      photoImg.src = createSamplePhotoDataUrl(nextPortrait);
      return;
    }

    const nw = photoImg.naturalWidth;
    const nh = photoImg.naturalHeight;
    const c = document.createElement('canvas');
    c.width = nh;
    c.height = nw;
    const ctx = c.getContext('2d');
    ctx.translate(nh, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(photoImg, 0, 0);

    c.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        photoImg.onload = () => {
          if (state.currentObjectUrl) URL.revokeObjectURL(state.currentObjectUrl);
          state.currentObjectUrl = url;
          updateMarkerScale();
          refreshAllMapsAndIcons();
          if (!compressPopover.hidden) scheduleEstimateUpdate();
          showToast(`Foto diputar 90° (${photoImg.naturalWidth}×${photoImg.naturalHeight} • ${state.orientation === 'portrait' ? 'Portrait' : 'Landscape'})`);
        };
        photoImg.src = url;
      },
      'image/jpeg',
      0.96
    );
  });

  photoInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleImageFile(file);
    photoInput.value = '';
  });

  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (!appShell.hidden && e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      dragDepth++;
      dragOverlay.hidden = false;
    }
  });
  window.addEventListener('dragover', (e) => {
    if (!appShell.hidden && e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dragOverlay.hidden = true;
  });
  window.addEventListener('drop', (e) => {
    if (appShell.hidden) return;
    e.preventDefault();
    dragDepth = 0;
    dragOverlay.hidden = true;
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleImageFile(file);
  });

  window.addEventListener('paste', (e) => {
    if (appShell.hidden) return;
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
  allEditableIds.forEach((id) => {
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
    if (!state.rawTileCanvas) refreshAllMapsAndIcons();
  });

  els.photoCodeValue.addEventListener('input', () => {
    if (!state.syncCode) return;
    const newCode = (els.photoCodeValue.textContent || '').trim();
    const currentRight = els.verticalVerifiedText.textContent || '';
    const parts = currentRight.trim().split(/\s{2,}|\s+(?=Photomark|Timemark)/);
    if (parts.length >= 2) {
      els.verticalVerifiedText.textContent = `${newCode}  ${parts.slice(1).join(' ')}`;
    } else {
      els.verticalVerifiedText.textContent = `${newCode}  Photomark Verified`;
    }
  });

  btnRandomCode.addEventListener('click', () => {
    if (state.activeTheme === 'theme2') {
      const mag = (485 + Math.random() * 55).toFixed(2);
      els.t2MagnetText.textContent = `${mag} uT`;
      showToast(`Medan magnet diacak: ${mag} uT`);
    } else {
      const code = generateRandomPhotoCode();
      THEME_CONFIGS.theme1.texts.photoCodeValue = code;
      THEME_CONFIGS.theme1.texts.verticalVerifiedText = `${code}  Photomark Verified`;
      els.photoCodeValue.textContent = code;
      els.verticalVerifiedText.textContent = `${code}  Photomark Verified`;
      showToast(`Photo Code baru: ${code}`);
    }
  });

  function applyThemeConfigTextsToDom() {
    Object.values(THEME_CONFIGS).forEach((cfg) => {
      Object.entries(cfg.texts).forEach(([id, val]) => {
        if (els[id]) els[id].textContent = val;
      });
    });
  }

  btnReset.addEventListener('click', () => {
    const picked = pickAndApplyRandomInternationalPreset();
    applyThemeConfigTextsToDom();
    state.userOverrodeLocation = false;
    state.dayLang = 'en';
    dayLangSelect.value = 'en';

    const cfg = THEME_CONFIGS[state.activeTheme];
    state.lat = cfg.lat;
    state.lon = cfg.lon;
    state.zoom = cfg.zoom;
    state.coneAngle = cfg.coneAngle;
    state.mapMode = cfg.mapMode;

    customDateInput.value = cfg.customDateVal;
    customTimeInput.value = cfg.customTimeVal;
    mapZoomInput.value = String(state.zoom);
    mapZoomVal.textContent = String(state.zoom);
    coneAngleInput.value = String(state.coneAngle);
    coneAngleVal.textContent = `${state.coneAngle}°`;
    searchResults.hidden = true;
    placeSearchInput.value = '';

    updateMapModeButtons();
    loadMapTilesFromApi(true);
    showToast(`Lokasi default diacak: ${picked.city}, ${picked.country}`);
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
    if (!maxLongEdge || maxLongEdge <= 0) return { outW: natW, outH: natH };
    const longest = Math.max(natW, natH);
    if (longest <= maxLongEdge) return { outW: natW, outH: natH };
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
      if (mobileCompressLabel) mobileCompressLabel.textContent = 'PNG';
    } else if (state.outTargetKbEnabled) {
      compressSummaryBadge.textContent = `${fmtLabel} • ≤${state.outTargetKb}KB`;
      if (mobileCompressLabel) mobileCompressLabel.textContent = `≤${state.outTargetKb}KB`;
    } else {
      compressSummaryBadge.textContent = `${fmtLabel} • ${state.outQuality}%`;
      if (mobileCompressLabel) mobileCompressLabel.textContent = `${fmtLabel} ${state.outQuality}%`;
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

  presetBtns.forEach((btn) => btn.addEventListener('click', () => applyCompressionPreset(btn.dataset.preset)));
  fmtBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.outFormat = btn.dataset.format;
      if (state.outFormat === 'png') state.outTargetKbEnabled = false;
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
    state.outTargetKb = Math.max(25, Math.min(10000, Number(targetKbInput.value) || 250));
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
  // HIGH-RES VECTOR-SHARP CANVAS EXPORTER FOR ALL 5 THEMES!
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

    const shield = new Path2D('M12 2.4L20 5.8V11.6C20 16.7 16.55 20.45 12 22C7.45 20.45 4 16.7 4 11.6V5.8L12 2.4Z');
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

  function drawWrappedTextCanvas(ctx, text, x, topY, maxW, lineHeight, font, color) {
    if (!text) return;
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const words = text.split(/\s+/);
    const lines = [];
    let current = '';
    words.forEach((word) => {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxW && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    });
    if (current) lines.push(current);

    lines.forEach((ln, idx) => {
      ctx.fillText(ln, x, topY + idx * lineHeight);
    });
    ctx.restore();
  }

  function renderMarkedCanvasAtSize(outW, outH) {
    const stageRect = photoImg.getBoundingClientRect();
    const scaleX = outW / stageRect.width;
    const scaleY = outH / stageRect.height;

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

    ctx.drawImage(photoImg, 0, 0, outW, outH);

    const drawCenteredLine = (text, x, centerY, font, color, shadowBlurPx = 0, align = 'left', letterSp = 0) => {
      if (!text) return;
      ctx.save();
      ctx.font = font;
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${letterSp}px`;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      const metrics = ctx.measureText(text);
      if (shadowBlurPx > 0) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
        ctx.shadowBlur = shadowBlurPx;
        ctx.shadowOffsetY = Math.max(1, shadowBlurPx * 0.28);
      }
      if (typeof metrics.actualBoundingBoxAscent === 'number') {
        ctx.textBaseline = 'alphabetic';
        const baselineY = centerY + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
        ctx.fillText(text, x, baselineY);
      } else {
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, centerY);
      }
      ctx.restore();
    };

    // =====================================================================
    // EXPORT TEMA 2 (GPS MAP CAMERA)
    // =====================================================================
    if (state.activeTheme === 'theme2') {
      const U2 = Math.min(outW, outH) / 701;

      const badgeR = toOutRect(document.getElementById('gmcBadge'));
      ctx.fillStyle = 'rgba(54, 54, 54, 0.68)';
      ctx.fillRect(badgeR.x, badgeR.y, badgeR.w, badgeR.h);

      const badgeIconR = toOutRect(gmcBadgeIconCanvas);
      const hiIconS = Math.max(32, Math.round(badgeIconR.w));
      const hiIconC = document.createElement('canvas');
      hiIconC.width = hiIconS;
      hiIconC.height = hiIconS;
      drawGmcBadgeIconToContext(hiIconC.getContext('2d'), hiIconS);
      ctx.drawImage(hiIconC, badgeIconR.x, badgeIconR.y, badgeIconR.w, badgeIconR.h);

      const bTopR = toOutRect(els.t2BadgeTop);
      drawCenteredLine(els.t2BadgeTop.textContent, bTopR.x, bTopR.y + bTopR.h * 0.5, `600 ${14 * U2}px -apple-system, BlinkMacSystemFont, "Roboto", sans-serif`, '#ffffff', 0, 'left', 0.45 * U2);

      const bBotR = toOutRect(els.t2BadgeBottom);
      drawCenteredLine(els.t2BadgeBottom.textContent, bBotR.x, bBotR.y + bBotR.h * 0.5, `400 ${10.8 * U2}px -apple-system, BlinkMacSystemFont, "Roboto", sans-serif`, '#f1f1f1', 0, 'left', 0.4 * U2);

      const cardR = toOutRect(document.getElementById('gmcCard'));
      ctx.fillStyle = 'rgba(34, 34, 34, 0.62)';
      ctx.fillRect(cardR.x, cardR.y, cardR.w, cardR.h);

      const mapWrapR = toOutRect(gmcMapWrap);
      const hiMapW = Math.max(32, Math.round(mapWrapR.w));
      const hiMapH = Math.max(32, Math.round(mapWrapR.h));
      const hiMapC = document.createElement('canvas');
      hiMapC.width = hiMapW;
      hiMapC.height = hiMapH;
      renderTheme2MapToContext(hiMapC.getContext('2d'), hiMapW, hiMapH);
      ctx.drawImage(hiMapC, mapWrapR.x, mapWrapR.y, mapWrapR.w, mapWrapR.h);

      const legalR = toOutRect(els.t2LegalText);
      const legalTxt = els.t2LegalText.textContent || '';
      if (legalTxt) {
        const lFont = `400 ${11.5 * U2}px -apple-system, BlinkMacSystemFont, "Roboto", sans-serif`;
        drawCenteredLine(legalTxt, legalR.x, legalR.y + legalR.h * 0.5, lFont, 'rgba(255, 255, 255, 0.82)', 2 * U2);
        ctx.save();
        ctx.font = lFont;
        const lw = ctx.measureText(legalTxt).width;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
        ctx.lineWidth = Math.max(1, 0.9 * U2);
        ctx.beginPath();
        ctx.moveTo(legalR.x, legalR.y + legalR.h * 0.92);
        ctx.lineTo(legalR.x + lw, legalR.y + legalR.h * 0.92);
        ctx.stroke();
        ctx.restore();
      }

      const hdrR = toOutRect(document.getElementById('gmcHeaderBox'));
      ctx.save();
      drawRoundedRectPath(ctx, hdrR.x, hdrR.y, hdrR.w, hdrR.h, 6 * U2);
      ctx.fillStyle = 'rgba(24, 24, 24, 0.46)';
      ctx.fill();
      ctx.restore();

      const titleR = toOutRect(els.t2TitleText);
      drawCenteredLine(els.t2TitleText.textContent, titleR.x, titleR.y + titleR.h * 0.5, `500 ${22 * U2}px -apple-system, BlinkMacSystemFont, "Roboto", sans-serif`, '#ffb602');

      const addrR = toOutRect(els.t2AddressText);
      drawWrappedTextCanvas(ctx, els.t2AddressText.textContent, addrR.x, addrR.y + 1 * U2, Math.max(50, hdrR.w - 16 * U2), 14.9 * 1.3 * U2, `400 ${14.9 * U2}px -apple-system, BlinkMacSystemFont, "Roboto", sans-serif`, '#ffffff');

      const llR = toOutRect(els.t2LatLongText);
      drawCenteredLine(els.t2LatLongText.textContent, llR.x, llR.y + llR.h * 0.5, `400 ${15.2 * U2}px -apple-system, BlinkMacSystemFont, "Roboto", sans-serif`, '#ffffff');

      const dtR = toOutRect(els.t2DateTimeText);
      drawCenteredLine(els.t2DateTimeText.textContent, dtR.x, dtR.y + dtR.h * 0.5, `400 ${15.2 * U2}px -apple-system, BlinkMacSystemFont, "Roboto", sans-serif`, '#ffffff');

      document.querySelectorAll('.gmc-sensor-icon').forEach((iconEl) => {
        const ir = toOutRect(iconEl);
        const sPx = Math.max(24, Math.round(ir.w));
        const ic = document.createElement('canvas');
        ic.width = sPx;
        ic.height = sPx;
        drawSensorIconToContext(ic.getContext('2d'), iconEl.dataset.sensorIcon, sPx);
        ctx.drawImage(ic, ir.x, ir.y, ir.w, ir.h);
      });

      ['t2WindText', 't2HumidityText', 't2MagnetText', 't2TempText', 't2CompassText', 't2AltitudeText'].forEach((id) => {
        const vr = toOutRect(els[id]);
        drawCenteredLine(els[id].textContent, vr.x, vr.y + vr.h * 0.5, `400 ${15 * U2}px -apple-system, BlinkMacSystemFont, "Roboto", sans-serif`, '#ffffff');
      });

      const tagR = toOutRect(els.t2TagText);
      drawCenteredLine(els.t2TagText.textContent, tagR.x + tagR.w, tagR.y + tagR.h * 0.5, `400 ${13.8 * U2}px -apple-system, BlinkMacSystemFont, "Roboto", sans-serif`, 'rgba(255, 255, 255, 0.94)', 0, 'right');

      return outCanvas;
    }

    // =====================================================================
    // EXPORT TEMA 3 (JOURNEY STAMP)
    // =====================================================================
    if (state.activeTheme === 'theme3') {
      const U3 = Math.min(outW, outH) / 576;

      // Top-Right App Icon + Pill
      const iconR = toOutRect(jsAppIconCanvas);
      const hiIconS = Math.max(28, Math.round(iconR.w));
      const hiIconC = document.createElement('canvas');
      hiIconC.width = hiIconS;
      hiIconC.height = hiIconS;
      drawJourneyAppIconToContext(hiIconC.getContext('2d'), hiIconS);
      ctx.drawImage(hiIconC, iconR.x, iconR.y, iconR.w, iconR.h);

      const pillR = toOutRect(document.getElementById('jsPill'));
      ctx.save();
      drawRoundedRectPath(ctx, pillR.x, pillR.y, pillR.w, pillR.h, 4 * U3);
      ctx.fillStyle = 'rgba(56, 54, 52, 0.80)';
      ctx.fill();
      ctx.restore();

      const pillTxtR = toOutRect(els.t3BadgeText);
      drawCenteredLine(els.t3BadgeText.textContent, pillTxtR.x, pillTxtR.y + pillTxtR.h * 0.5, `500 ${11.4 * U3}px "Poppins", "Roboto", sans-serif`, '#ffffff');

      // Main Dark Rounded Card
      const cardR = toOutRect(document.getElementById('jsCard'));
      ctx.save();
      drawRoundedRectPath(ctx, cardR.x, cardR.y, cardR.w, cardR.h, 19 * U3);
      ctx.fillStyle = 'rgba(28, 27, 26, 0.90)';
      ctx.fill();
      ctx.restore();

      // Title
      const titleR = toOutRect(els.t3TitleText);
      drawCenteredLine(els.t3TitleText.textContent, titleR.x, titleR.y + titleR.h * 0.5, `700 ${20.5 * U3}px "Poppins", "Roboto", sans-serif`, '#ffffff', 0, 'left', -0.2 * U3);

      // Left Multi-line Address
      const addrR = toOutRect(els.t3AddressText);
      drawWrappedTextCanvas(ctx, els.t3AddressText.textContent, addrR.x, addrR.y + 1 * U3, Math.max(40, addrR.w + 4 * U3), 11.6 * 1.3 * U3, `500 ${11.6 * U3}px "Poppins", "Roboto", sans-serif`, '#f3f4f6');

      // Center Rounded Map + Pink Pushpin Balloon + Legal
      const mapR = toOutRect(jsMapWrap);
      const hiMapW = Math.max(32, Math.round(mapR.w));
      const hiMapH = Math.max(32, Math.round(mapR.h));
      const hiMapC = document.createElement('canvas');
      hiMapC.width = hiMapW;
      hiMapC.height = hiMapH;
      renderTheme3MapToContext(hiMapC.getContext('2d'), hiMapW, hiMapH);

      ctx.save();
      drawRoundedRectPath(ctx, mapR.x, mapR.y, mapR.w, mapR.h, 9 * U3);
      ctx.clip();
      ctx.drawImage(hiMapC, mapR.x, mapR.y, mapR.w, mapR.h);

      const legalR = toOutRect(els.t3LegalText);
      const legalTxt = els.t3LegalText.textContent || '';
      if (legalTxt) {
        const lFont = `400 ${9.2 * U3}px "Poppins", "Roboto", sans-serif`;
        drawCenteredLine(legalTxt, legalR.x, legalR.y + legalR.h * 0.5, lFont, 'rgba(255, 255, 255, 0.8)', 2 * U3);
        ctx.font = lFont;
        const lw = ctx.measureText(legalTxt).width;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = Math.max(1, 0.8 * U3);
        ctx.beginPath();
        ctx.moveTo(legalR.x, legalR.y + legalR.h * 0.92);
        ctx.lineTo(legalR.x + lw, legalR.y + legalR.h * 0.92);
        ctx.stroke();
      }
      ctx.restore();

      // Right Column: Date, Time, Lat, Long
      const dR = toOutRect(els.t3DateText);
      drawCenteredLine(els.t3DateText.textContent, dR.x, dR.y + dR.h * 0.5, `500 ${13.6 * U3}px "Poppins", "Roboto", sans-serif`, '#ffffff');

      ['t3TimeText', 't3LatText', 't3LongText'].forEach((id) => {
        const r = toOutRect(els[id]);
        drawCenteredLine(els[id].textContent, r.x, r.y + r.h * 0.5, `500 ${13.1 * U3}px "Poppins", "Roboto", sans-serif`, '#ffffff');
      });

      return outCanvas;
    }

    // =====================================================================
    // EXPORT TEMA 4 (TIMESTAMP CAMERA CLASSIC + COMPASS ROSE)
    // =====================================================================
    if (state.activeTheme === 'theme4') {
      const U3 = Math.min(outW, outH) / 576;

      // Top-Left Compass Rose
      const compR = toOutRect(tcCompassBox);
      const hiCompS = Math.max(40, Math.round(compR.w));
      const hiCompC = document.createElement('canvas');
      hiCompC.width = hiCompS;
      hiCompC.height = hiCompS;
      renderTheme4CompassToContext(hiCompC.getContext('2d'), hiCompS);
      ctx.drawImage(hiCompC, compR.x, compR.y, compR.w, compR.h);

      // Bottom-Right Right-Aligned Camera Stack
      const dtR = toOutRect(els.t4DateTimeText);
      drawCenteredLine(els.t4DateTimeText.textContent, dtR.x + dtR.w, dtR.y + dtR.h * 0.5, `700 ${18.5 * U3}px "Roboto Mono", monospace`, '#ffbe2e', 4 * U3, 'right');

      ['t4CoordText', 't4TelemetryText', 't4StreetText'].forEach((id) => {
        const r = toOutRect(els[id]);
        drawCenteredLine(els[id].textContent, r.x + r.w, r.y + r.h * 0.5, `500 ${15.2 * U3}px "Roboto Condensed", "Roboto", sans-serif`, '#ffffff', 4 * U3, 'right');
      });

      const cityR = toOutRect(els.t4CityText);
      drawCenteredLine(els.t4CityText.textContent, cityR.x + cityR.w, cityR.y + cityR.h * 0.5, `700 ${17.5 * U3}px "Roboto Condensed", "Roboto", sans-serif`, '#ffffff', 4 * U3, 'right');

      return outCanvas;
    }

    // =====================================================================
    // EXPORT TEMA 5 (GEOCAM MODERN DARK GLASS RADAR)
    // =====================================================================
    if (state.activeTheme === 'theme5') {
      const U3 = Math.min(outW, outH) / 576;

      // Glass Card Background + Border
      const cardR = toOutRect(document.getElementById('gcCard'));
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
      ctx.shadowBlur = 18 * U3;
      ctx.shadowOffsetY = 5 * U3;
      drawRoundedRectPath(ctx, cardR.x, cardR.y, cardR.w, cardR.h, 16 * U3);
      ctx.fillStyle = 'rgba(15, 22, 34, 0.78)';
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRectPath(ctx, cardR.x, cardR.y, cardR.w, cardR.h, 16 * U3);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = Math.max(1, 1 * U3);
      ctx.stroke();
      ctx.restore();

      // Circular Radar Map + Cyan Border
      const radR = toOutRect(gcRadarWrap);
      const hiRadS = Math.max(40, Math.round(radR.w));
      const hiRadC = document.createElement('canvas');
      hiRadC.width = hiRadS;
      hiRadC.height = hiRadS;
      renderTheme5RadarToContext(hiRadC.getContext('2d'), hiRadS);

      ctx.save();
      ctx.beginPath();
      ctx.arc(radR.x + radR.w / 2, radR.y + radR.h / 2, radR.w / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(hiRadC, radR.x, radR.y, radR.w, radR.h);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(radR.x + radR.w / 2, radR.y + radR.h / 2, radR.w / 2 - 1 * U3, 0, Math.PI * 2);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2 * U3;
      ctx.stroke();
      ctx.restore();

      // Vertical Cyan-Emerald Accent Bar
      const accR = toOutRect(document.getElementById('gcAccentBar'));
      const accG = ctx.createLinearGradient(0, accR.y, 0, accR.y + accR.h);
      accG.addColorStop(0, '#38bdf8');
      accG.addColorStop(1, '#10b981');
      ctx.save();
      drawRoundedRectPath(ctx, accR.x, accR.y, accR.w, accR.h, accR.w / 2);
      ctx.fillStyle = accG;
      ctx.fill();
      ctx.restore();

      // Time Pill
      const tpR = toOutRect(els.t5TimePill);
      ctx.save();
      drawRoundedRectPath(ctx, tpR.x, tpR.y, tpR.w, tpR.h, 5 * U3);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = Math.max(1, 0.9 * U3);
      ctx.stroke();
      ctx.restore();
      drawCenteredLine(els.t5TimePill.textContent, tpR.x + tpR.w / 2, tpR.y + tpR.h * 0.5, `700 ${11.8 * U3}px "Roboto Mono", monospace`, '#7dd3fc', 0, 'center');

      // Date, City, Street
      const dR = toOutRect(els.t5DateText);
      drawCenteredLine(els.t5DateText.textContent, dR.x, dR.y + dR.h * 0.5, `500 ${11.6 * U3}px "Poppins", "Roboto", sans-serif`, '#cbd5e1');

      const cR = toOutRect(els.t5CityText);
      drawCenteredLine(els.t5CityText.textContent, cR.x, cR.y + cR.h * 0.5, `700 ${17.5 * U3}px "Poppins", "Roboto", sans-serif`, '#ffffff');

      const sR = toOutRect(els.t5StreetText);
      drawCenteredLine(els.t5StreetText.textContent, sR.x, sR.y + sR.h * 0.5, `400 ${12.2 * U3}px "Roboto", sans-serif`, '#e2e8f0');

      // 3 Telemetry Chips
      ['t5CoordChip', 't5AltChip', 't5WeatherChip'].forEach((id) => {
        const chR = toOutRect(els[id]);
        ctx.save();
        drawRoundedRectPath(ctx, chR.x, chR.y, chR.w, chR.h, 5 * U3);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
        ctx.fill();
        ctx.restore();
        drawCenteredLine(els[id].textContent, chR.x + chR.w / 2, chR.y + chR.h * 0.5, `500 ${11.4 * U3}px "Roboto Condensed", "Roboto", sans-serif`, '#f1f5f9', 0, 'center');
      });

      return outCanvas;
    }

    // =====================================================================
    // EXPORT TEMA 1 (TIMEMARK)
    // =====================================================================
    const U = Math.min(outW, outH) / 564;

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
    renderTheme1MiniMapToContext(hiMapCanvas.getContext('2d'), innerS);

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

    const timeR = toOutRect(els.timeText);
    drawCenteredLine(els.timeText.textContent, timeR.x, timeR.y + timeR.h * 0.5, `400 ${68 * U}px "Oswald", "Arial Narrow", sans-serif`, '#ffffff', 3.5 * U);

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
    drawCenteredLine(els.dateText.textContent, dateR.x, dateR.y + dateR.h * 0.5, `500 ${20.5 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, '#ffffff', 3 * U);

    const dayR = toOutRect(els.dayText);
    drawCenteredLine(els.dayText.textContent, dayR.x, dayR.y + dayR.h * 0.5, `500 ${20.5 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, '#ffffff', 3 * U);

    const addrR = toOutRect(els.addressText);
    drawCenteredLine(els.addressText.textContent, addrR.x, addrR.y + addrR.h * 0.5, `400 ${21.5 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, '#ffffff', 3 * U);

    const cardR = toOutRect(document.getElementById('tmCoordCard'));
    ctx.save();
    drawRoundedRectPath(ctx, cardR.x, cardR.y, cardR.w, cardR.h, 3 * U);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.125)';
    ctx.fill();
    ctx.restore();

    const coordR = toOutRect(els.coordText);
    drawCenteredLine(els.coordText.textContent, coordR.x, coordR.y + coordR.h * 0.5, `400 ${21 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, '#ffffff', 2.5 * U);

    const altR = toOutRect(els.altitudeText);
    drawCenteredLine(els.altitudeText.textContent, altR.x, altR.y + altR.h * 0.5, `400 ${21 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, '#ffffff', 2.5 * U);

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
    drawCenteredLine(els.photoCodeLabel.textContent, codeLabelR.x, codeLabelR.y + codeLabelR.h * 0.5, `400 ${16.2 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, 'rgba(255, 255, 255, 0.76)', 2.5 * U);

    const codeValR = toOutRect(els.photoCodeValue);
    drawCenteredLine(els.photoCodeValue.textContent, codeValR.x, codeValR.y + codeValR.h * 0.5, `700 ${16.2 * U}px "Roboto Condensed", "Arial Narrow", sans-serif`, 'rgba(255, 255, 255, 0.88)', 2.5 * U);

    const vertWrapR = toOutRect(document.getElementById('tmRightVertical'));
    const vertCenterX = vertWrapR.x + vertWrapR.w / 2;
    const vertCenterY = vertWrapR.y + vertWrapR.h / 2;

    ctx.save();
    ctx.translate(vertCenterX, vertCenterY);
    ctx.rotate(-Math.PI / 2);

    const vFont = `500 ${14.4 * U}px "Roboto", sans-serif`;
    ctx.font = vFont;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${0.55 * U}px`;
    const vText = els.verticalVerifiedText.textContent || '';
    const vIconSize = 15 * U;
    const vGap = 5 * U;
    const vTextWidth = ctx.measureText(vText).width;
    const totalLen = vIconSize + vGap + vTextWidth;
    const startX = -totalLen / 2;

    drawShieldIconCanvas(ctx, startX, -vIconSize / 2, vIconSize, 'rgba(255, 255, 255, 0.82)');
    drawCenteredLine(vText, startX + vIconSize + vGap, 0, vFont, 'rgba(255, 255, 255, 0.82)', 3 * U, 'left', 0.55 * U);
    ctx.restore();

    const photoByR = toOutRect(els.photoByText);
    drawCenteredLine(els.photoByText.textContent, photoByR.x + photoByR.w, photoByR.y + photoByR.h * 0.5, `400 ${13.8 * U}px "Roboto", sans-serif`, 'rgba(255, 255, 255, 0.86)', 3 * U, 'right');

    const yellowR = toOutRect(els.brandYellowText);
    const whiteR = toOutRect(els.brandWhiteText);
    const brandFont = `700 ${23.5 * U}px "Roboto", sans-serif`;
    drawCenteredLine(els.brandYellowText.textContent, yellowR.x, yellowR.y + yellowR.h * 0.5, brandFont, '#fff05a', 3.5 * U, 'left');
    drawCenteredLine(els.brandWhiteText.textContent, whiteR.x, whiteR.y + whiteR.h * 0.5, brandFont, '#ffffff', 3.5 * U, 'left');

    return outCanvas;
  }

  function canvasToBlobAsync(canvas, mime, quality) {
    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), mime, quality));
  }

  async function generateOutputBlob() {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;

    const natW = photoImg.naturalWidth;
    const natH = photoImg.naturalHeight;
    const mime = getMimeType(state.outFormat);
    let { outW, outH } = computeScaledDimensions(natW, natH, state.outMaxRes);

    if (state.outFormat === 'png' || !state.outTargetKbEnabled) {
      const canvas = renderMarkedCanvasAtSize(outW, outH);
      const q = state.outFormat === 'png' ? undefined : state.outQuality / 100;
      const blob = await canvasToBlobAsync(canvas, mime, q);
      return { blob, outW, outH, usedQuality: state.outQuality };
    }

    const targetBytes = state.outTargetKb * 1024;
    let bestBlob = null;
    let bestQuality = 85;

    for (let scaleAttempt = 0; scaleAttempt < 4; scaleAttempt++) {
      const canvas = renderMarkedCanvasAtSize(outW, outH);
      const hiBlob = await canvasToBlobAsync(canvas, mime, 0.9);
      if (hiBlob && hiBlob.size <= targetBytes) {
        return { blob: hiBlob, outW, outH, usedQuality: 90 };
      }

      const minQ = scaleAttempt < 3 && Math.max(outW, outH) > 850 ? 0.28 : 0.14;
      const loBlob = await canvasToBlobAsync(canvas, mime, minQ);

      if (loBlob && loBlob.size <= targetBytes) {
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

      if (Math.max(outW, outH) <= 720) break;
      outW = Math.max(480, Math.round(outW * 0.78));
      outH = Math.max(360, Math.round(outH * 0.78));
    }

    return { blob: bestBlob, outW, outH, usedQuality: bestQuality };
  }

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
  // INLINE LIVE CAMERA PREVIEW DIRECTLY UNDER MARKER OVERLAY
  // =========================================================================
  const btnOpenCamera = document.getElementById('btnOpenCamera');
  const nativeCameraInput = document.getElementById('nativeCameraInput');
  const inlineCamBar = document.getElementById('inlineCamBar');
  const cameraFlash = document.getElementById('cameraFlash');
  const btnCloseCamera = document.getElementById('btnCloseCamera');
  const btnNativeCameraFallback = document.getElementById('btnNativeCameraFallback');
  const btnCameraCapture = document.getElementById('btnCameraCapture');
  const btnCameraFlip = document.getElementById('btnCameraFlip');

  let activeCameraStream = null;
  let cameraFacing = 'environment';

  function stopCameraStream() {
    if (activeCameraStream) {
      activeCameraStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      activeCameraStream = null;
    }
    if (liveCameraVideo) {
      liveCameraVideo.srcObject = null;
    }
  }

  function closeInlineCamera() {
    stopCameraStream();
    cameraOrientOverride = null;
    if (liveCameraVideo) {
      liveCameraVideo.hidden = true;
      liveCameraVideo.classList.remove('cam-orient-portrait', 'cam-orient-landscape');
    }
    if (inlineCamBar) inlineCamBar.hidden = true;
    photoImg.hidden = false;
    photoStage.classList.remove('is-camera-live');
    stageLoading.hidden = true;
    requestAnimationFrame(() => updateMarkerScale());
  }

  async function startInlineCamera(facing = 'environment') {
    stopCameraStream();
    closeAllPopovers();
    cameraFacing = facing;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Browser tidak mendukung live kamera. Membuka kamera bawaan HP...');
      if (nativeCameraInput) nativeCameraInput.click();
      return;
    }

    photoImg.hidden = true;
    liveCameraVideo.hidden = false;
    liveCameraVideo.classList.toggle('is-mirrored', facing === 'user');
    inlineCamBar.hidden = false;
    photoStage.classList.add('is-camera-live');
    stageLoadingText.textContent = 'Membuka kamera live...';
    stageLoading.hidden = false;

    try {
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }

      if (liveCameraVideo.hidden) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      activeCameraStream = stream;
      liveCameraVideo.srcObject = stream;
      await liveCameraVideo.play();
      stageLoading.hidden = true;
      updateMarkerScale();
      showToast('Kamera aktif! Posisi marker langsung terlihat — tekan tombol putih untuk jepret.');
    } catch (err) {
      closeInlineCamera();
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      showToast(
        denied
          ? 'Izin kamera ditolak. Membuka kamera bawaan perangkat...'
          : 'Kamera live tidak tersedia. Membuka kamera bawaan perangkat...',
        3500
      );
      if (nativeCameraInput) nativeCameraInput.click();
    }
  }

  function captureFromInlineCamera() {
    if (!activeCameraStream || !liveCameraVideo.videoWidth || !liveCameraVideo.videoHeight) {
      showToast('Kamera belum siap.');
      return;
    }

    cameraFlash.classList.add('active');
    setTimeout(() => cameraFlash.classList.remove('active'), 110);

    const vw = liveCameraVideo.videoWidth;
    const vh = liveCameraVideo.videoHeight;

    // Match crop aspect ratio if user toggled Portrait/Landscape override while camera is live
    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;
    if (cameraOrientOverride) {
      const targetRatio = cameraOrientOverride === 'portrait' ? 3 / 4 : 4 / 3;
      const srcRatio = vw / vh;
      if (srcRatio > targetRatio) {
        sw = Math.round(vh * targetRatio);
        sx = Math.round((vw - sw) / 2);
      } else if (srcRatio < targetRatio) {
        sh = Math.round(vw / targetRatio);
        sy = Math.round((vh - sh) / 2);
      }
    }

    const c = document.createElement('canvas');
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext('2d');

    if (cameraFacing === 'user') {
      ctx.translate(sw, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(liveCameraVideo, sx, sy, sw, sh, 0, 0, sw, sh);

    // Auto stamp exact capture time
    applyDateObjectToMarker(new Date());

    c.toBlob(
      (blob) => {
        if (!blob) return;
        const now = new Date();
        const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
        state.fileNameBase = `IMG_${stamp}-marked`;
        state.isUsingSamplePhoto = false;

        const url = URL.createObjectURL(blob);
        photoImg.onload = () => {
          if (state.currentObjectUrl) URL.revokeObjectURL(state.currentObjectUrl);
          state.currentObjectUrl = url;
          closeInlineCamera();
          refreshAllMapsAndIcons();
          const orient = state.orientation === 'portrait' ? 'Portrait' : 'Landscape';
          showToast(`Foto dijepret (${sw}×${sh} • ${orient})! Siap edit / Download.`);
        };
        photoImg.src = url;
      },
      'image/jpeg',
      0.95
    );
  }

  if (btnOpenCamera) {
    btnOpenCamera.addEventListener('click', () => {
      if (activeCameraStream && !liveCameraVideo.hidden) {
        closeInlineCamera();
      } else {
        startInlineCamera(cameraFacing);
      }
    });
  }
  if (btnCloseCamera) btnCloseCamera.addEventListener('click', closeInlineCamera);
  if (btnCameraCapture) btnCameraCapture.addEventListener('click', captureFromInlineCamera);
  if (btnCameraFlip) {
    btnCameraFlip.addEventListener('click', () => {
      const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
      startInlineCamera(nextFacing);
    });
  }

  if (btnNativeCameraFallback) {
    btnNativeCameraFallback.addEventListener('click', () => {
      closeInlineCamera();
      if (nativeCameraInput) nativeCameraInput.click();
    });
  }

  if (nativeCameraInput) {
    nativeCameraInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        applyDateObjectToMarker(new Date());
        handleImageFile(file);
      }
      nativeCameraInput.value = '';
    });
  }

  photoInput.addEventListener('click', () => {
    if (activeCameraStream) closeInlineCamera();
  });

  window.addEventListener('keydown', (e) => {
    if (!activeCameraStream || liveCameraVideo.hidden) return;
    if (document.activeElement && document.activeElement.isContentEditable) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeInlineCamera();
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      captureFromInlineCamera();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && activeCameraStream) {
      closeInlineCamera();
    }
  });

  // =========================================================================
  // NATIVE MOBILE WEB SHARE API & PWA SERVICE WORKER / INSTALL PROMPT
  // =========================================================================
  const shareGroup = document.getElementById('shareGroup');
  const btnShareMain = document.getElementById('btnShareMain');
  const btnInstallApp = document.getElementById('btnInstallApp');

  if (shareGroup && btnShareMain && typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
    try {
      const probeFile = new File([new Uint8Array([1])], 'test.jpg', { type: 'image/jpeg' });
      if (navigator.canShare({ files: [probeFile] })) {
        shareGroup.hidden = false;
      }
    } catch {}

    btnShareMain.addEventListener('click', async () => {
      btnShareMain.disabled = true;
      btnShareMain.textContent = 'Menyiapkan...';
      try {
        const { blob } = await generateOutputBlob();
        if (!blob) return;
        const ext = state.outFormat === 'png' ? 'png' : state.outFormat === 'webp' ? 'webp' : 'jpg';
        const mime = getMimeType(state.outFormat);
        const file = new File([blob], `${state.fileNameBase}.${ext}`, { type: mime });
        await navigator.share({ files: [file], title: 'Photo Marker' });
      } catch (err) {
        if (err && err.name !== 'AbortError') {
          showToast('Gagal membagikan foto, silakan gunakan tombol Download.');
        }
      } finally {
        btnShareMain.disabled = false;
        btnShareMain.textContent = 'Bagikan Langsung (WhatsApp / Galeri)';
      }
    });
  }

  // Register Service Worker for Offline & Native Installable PWA
  if ('serviceWorker' in navigator) {
    const registerSw = () => navigator.serviceWorker.register('./sw.js').catch(() => {});
    if (document.readyState === 'complete') registerSw();
    else window.addEventListener('load', registerSw);
  }

  // Handle Install Prompt (Android Chrome / Desktop Chrome / Edge) + iOS Safari Tip
  let deferredInstallPrompt = null;
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

  if (!isStandalone && isIos && btnInstallApp) {
    btnInstallApp.hidden = false;
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (btnInstallApp && !isStandalone) btnInstallApp.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (btnInstallApp) btnInstallApp.hidden = true;
    showToast('Photo Marker berhasil di-install di perangkat Anda!');
  });

  if (btnInstallApp) {
    btnInstallApp.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          btnInstallApp.hidden = true;
        }
        deferredInstallPrompt = null;
      } else if (isIos) {
        showToast('Di iPhone/iPad: ketuk tombol Share (kotak panah ke atas) → "Add to Home Screen".', 5000);
      }
    });
  }

  // =========================================================================
  // INITIALIZATION
  // =========================================================================
  pickAndApplyRandomInternationalPreset();
  applyThemeConfigTextsToDom();
  syncCompressionUi();
  renderAllStaticIcons();

  photoImg.onload = () => {
    updateMarkerScale();
    refreshAllMapsAndIcons();
  };
  photoImg.src = createSamplePhotoDataUrl(false);
  loadMapTilesFromApi(false);
})();
