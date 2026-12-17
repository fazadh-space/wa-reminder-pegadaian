// ==================== PENGHUBUNG TOMBOL (tanpa handler inline) ====================
// Agar aman dengan Content-Security-Policy, tombol tidak lagi memakai onclick="..." langsung.
// Atribut data-onclick / data-onchange / data-oninput berisi panggilan fungsi sederhana,
// misalnya: fungsiA('teks', true); fungsiB(this.dataset.key, this.value)
// Panggilan itu dibaca oleh pengurai kecil di bawah ini (TANPA eval), lalu dijalankan.
const INLINE_ACTION_CACHE = new Map();

function splitInlineArgs(src) {
  const out = [];
  let cur = '';
  let quote = null;
  let depth = 0;
  for (const ch of src) {
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      cur += ch;
    } else if (ch === '[') {
      depth++;
      cur += ch;
    } else if (ch === ']') {
      depth--;
      cur += ch;
    } else if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function parseInlineArg(token) {
  // Daftar sederhana, mis. ['main', 'dataset']
  if (/^\[[\s\S]*\]$/.test(token)) {
    const items = splitInlineArgs(token.slice(1, -1)).map(parseInlineArg);
    return (el, e) => items.map(fn => fn(el, e));
  }
  if (/^'.*'$/.test(token) || /^".*"$/.test(token)) {
    const lit = token.slice(1, -1);
    return () => lit;
  }
  if (token === 'true') return () => true;
  if (token === 'false') return () => false;
  if (/^-?\d+(\.\d+)?$/.test(token)) {
    const num = Number(token);
    return () => num;
  }
  if (token === 'event') return (el, e) => e;
  if (token === 'this') return (el) => el;
  if (token === 'this.value') return (el) => el.value;
  if (token === 'this.checked') return (el) => el.checked;
  const ds = token.match(/^this\.dataset\.([A-Za-z_$][\w$]*)$/);
  if (ds) return (el) => el.dataset[ds[1]];
  throw new Error('Argumen tidak dikenal: ' + token);
}

function parseInlineAction(src) {
  if (INLINE_ACTION_CACHE.has(src)) return INLINE_ACTION_CACHE.get(src);
  const steps = src.split(';').map(t => t.trim()).filter(Boolean).map(stmt => {
    let selfOnly = false;
    const cond = stmt.match(/^if\s*\(\s*event\.target\s*===\s*this\s*\)\s*(.+)$/);
    if (cond) {
      selfOnly = true;
      stmt = cond[1].trim();
    }
    if (stmt === 'event.stopPropagation()') return { stop: true, selfOnly };
    const call = stmt.match(/^([A-Za-z_$][\w$]*)\s*\(([\s\S]*)\)$/);
    if (!call) throw new Error('Aksi tidak dikenal: ' + stmt);
    return { fn: call[1], args: splitInlineArgs(call[2]).map(parseInlineArg), selfOnly };
  });
  INLINE_ACTION_CACHE.set(src, steps);
  return steps;
}

// Menjalankan aksi; mengembalikan true jika aksi meminta event berhenti merambat ke atas
function runInlineAction(src, el, e) {
  let stopped = false;
  let steps;
  try {
    steps = parseInlineAction(src);
  } catch (err) {
    console.error(err);
    return false;
  }
  for (const step of steps) {
    if (step.selfOnly && e.target !== el) continue;
    if (step.stop) { stopped = true; continue; }
    const fn = window[step.fn];
    if (typeof fn !== 'function') {
      console.error('Fungsi tidak ditemukan:', step.fn);
      continue;
    }
    fn.apply(el, step.args.map(a => a(el, e)));
  }
  return stopped;
}

['click', 'change', 'input'].forEach(type => {
  const attr = 'data-on' + type;
  document.addEventListener(type, (e) => {
    let node = e.target instanceof Element ? e.target : (e.target && e.target.parentElement);
    while (node && node !== document.documentElement) {
      if (node.hasAttribute(attr)) {
        if (runInlineAction(node.getAttribute(attr), node, e)) break;
      }
      node = node.parentElement;
    }
  });
});

// ==================== DUKUNGAN PWA & MODAL INSTALL HP ====================
let deferredInstallPrompt = null;
const pwaIconCache = {
  192: '',
  512: ''
};

function generatePwaPngDataUrl(size) {
  if (pwaIconCache[size]) return pwaIconCache[size];

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const radius = Math.round(size * 0.22);
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#143326');
  grad.addColorStop(0.55, '#116947');
  grad.addColorStop(1, '#22a46d');

  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.lineTo(size - radius, 0);
  ctx.quadraticCurveTo(size, 0, size, radius);
  ctx.lineTo(size, size - radius);
  ctx.quadraticCurveTo(size, size, size - radius, size);
  ctx.lineTo(radius, size);
  ctx.quadraticCurveTo(0, size, 0, size - radius);
  ctx.lineTo(0, radius);
  ctx.quadraticCurveTo(0, 0, radius, 0);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(size * 0.82, size * 0.18, size * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.restore();

  const bx = size * 0.18;
  const by = size * 0.21;
  const bw = size * 0.64;
  const bh = size * 0.50;
  const br = size * 0.12;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = size * 0.05;
  ctx.shadowOffsetY = size * 0.025;

  ctx.beginPath();
  ctx.moveTo(bx + br, by);
  ctx.lineTo(bx + bw - br, by);
  ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + br);
  ctx.lineTo(bx + bw, by + bh - br);
  ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - br, by + bh);
  ctx.lineTo(bx + size * 0.22, by + bh);
  ctx.lineTo(bx + size * 0.08, by + bh + size * 0.11);
  ctx.lineTo(bx + size * 0.11, by + bh);
  ctx.lineTo(bx + br, by + bh);
  ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - br);
  ctx.lineTo(bx, by + br);
  ctx.quadraticCurveTo(bx, by, bx + br, by);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#116947';
  ctx.font = `700 ${Math.round(size * 0.23)}px Inter, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PG', size * 0.47, by + bh * 0.52);

  const cx = size * 0.74;
  const cy = size * 0.68;
  const cr = size * 0.13;

  ctx.beginPath();
  ctx.arc(cx, cy, cr, 0, Math.PI * 2);
  ctx.fillStyle = '#facc15';
  ctx.fill();
  ctx.lineWidth = Math.max(2, size * 0.02);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - cr * 0.42, cy + cr * 0.04);
  ctx.lineTo(cx - cr * 0.1, cy + cr * 0.36);
  ctx.lineTo(cx + cr * 0.48, cy - cr * 0.32);
  ctx.lineWidth = Math.max(2.5, size * 0.026);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#143326';
  ctx.stroke();

  const dataUrl = canvas.toDataURL('image/png');
  pwaIconCache[size] = dataUrl;
  return dataUrl;
}

async function initPwaSupport() {
  const isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';

  // Favicon tab memakai ikon PWA yang sama (icon-192.png). Jika dibuka lokal (file://),
  // gunakan ikon yang digambar di canvas sebagai cadangan.
  const icon192Url = isHttp ? './icon-192.png?v=3' : generatePwaPngDataUrl(192);
  const favEl = document.getElementById('favicon-link');
  const appleEl = document.getElementById('apple-touch-icon-link');
  if (favEl) favEl.href = icon192Url;
  if (appleEl) appleEl.href = icon192Url;
  if (isHttp && 'serviceWorker' in navigator) {
    try {
      const swCheck = await fetch('./sw.js', { method: 'HEAD', cache: 'no-store' });
      if (swCheck.ok) {
        const reg = await navigator.serviceWorker.register('./sw.js');
        watchServiceWorkerUpdates(reg);
      }
    } catch (err) {
      // Abaikan jika sw.js belum ditambahkan di repository
    }
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    refreshInstallBannerState();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    refreshInstallBannerState();
    showToast('Aplikasi berhasil terpasang di layar utama perangkat Anda!', 'success');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeInstallModal();
      closeSecurityModal();
      document.getElementById('update-whatsnew')?.classList.add('hidden');
    }
  });

  // Otomatis pilih tab Safari jika dibuka dari iPhone / iPad
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua) && !window.MSStream) {
    switchInstallGuideTab('safari');
  }
  refreshInstallBannerState();
}

function refreshInstallBannerState() {
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const nativeBtn = document.getElementById('btn-trigger-native-install');
  const titleEl = document.getElementById('pwa-banner-title');
  const descEl = document.getElementById('pwa-banner-desc');
  if (!nativeBtn || !titleEl || !descEl) return;

  if (isStandalone) {
    nativeBtn.classList.add('hidden');
    titleEl.textContent = 'Aplikasi Sudah Terpasang';
    descEl.textContent = 'Anda sedang menjalankan aplikasi dalam mode layar utama (Standalone).';
  } else if (deferredInstallPrompt) {
    nativeBtn.classList.remove('hidden');
    titleEl.textContent = 'Instalasi Otomatis Tersedia!';
    descEl.textContent = 'Browser Anda mendukung pemasangan langsung 1-klik ke layar utama.';
  } else {
    nativeBtn.classList.add('hidden');
    titleEl.textContent = 'Pasang Seperti Aplikasi Asli';
    descEl.textContent = 'Ikuti panduan singkat di bawah sesuai browser HP Anda (Chrome atau Safari).';
  }
}

function openInstallModal() {
  refreshInstallBannerState();
  const modal = document.getElementById('install-pwa-modal');
  if (modal) modal.classList.remove('hidden');
}

function closeInstallModal() {
  const modal = document.getElementById('install-pwa-modal');
  if (modal) modal.classList.add('hidden');
}

function switchInstallGuideTab(browser) {
  const tabChrome = document.getElementById('guide-tab-chrome');
  const tabSafari = document.getElementById('guide-tab-safari');
  const panelChrome = document.getElementById('guide-panel-chrome');
  const panelSafari = document.getElementById('guide-panel-safari');
  if (!tabChrome || !tabSafari || !panelChrome || !panelSafari) return;

  if (browser === 'safari') {
    tabSafari.className = 'flex-1 py-2 px-3 text-xs font-bold rounded-lg bg-white text-pegadaian-800 shadow-sm transition cursor-pointer';
    tabChrome.className = 'flex-1 py-2 px-3 text-xs font-bold rounded-lg text-slate-600 hover:text-slate-900 transition cursor-pointer';
    panelSafari.classList.remove('hidden');
    panelChrome.classList.add('hidden');
  } else {
    tabChrome.className = 'flex-1 py-2 px-3 text-xs font-bold rounded-lg bg-white text-pegadaian-800 shadow-sm transition cursor-pointer';
    tabSafari.className = 'flex-1 py-2 px-3 text-xs font-bold rounded-lg text-slate-600 hover:text-slate-900 transition cursor-pointer';
    panelChrome.classList.remove('hidden');
    panelSafari.classList.add('hidden');
  }
}

async function triggerNativePwaInstall() {
  if (!deferredInstallPrompt) {
    showToast('Gunakan menu browser (Chrome/Safari) sesuai panduan di bawah.', 'info');
    return;
  }
  deferredInstallPrompt.prompt();
  const choiceResult = await deferredInstallPrompt.userChoice;
  if (choiceResult && choiceResult.outcome === 'accepted') {
    deferredInstallPrompt = null;
    refreshInstallBannerState();
    closeInstallModal();
  }
}

// ==================== PENYIMPANAN LOKAL (INDEXEDDB) ====================
const IDB_NAME = 'PegadaianWATrackerDB';
const IDB_STORE = 'sessions';

function openLocalIndexedDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const idb = e.target.result;
      if (!idb.objectStoreNames.contains(IDB_STORE)) {
        idb.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(key, val) {
  const idb = await openLocalIndexedDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(val, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGetAll() {
  const idb = await openLocalIndexedDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const result = {};
    const req = store.openCursor();
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        result[cursor.key] = cursor.value;
        cursor.continue();
      } else {
        resolve(result);
      }
    };
    req.onerror = () => reject(req.error);
  });
}

const AppStorage = {
  ready: true,
  async saveSection(sectionKey, payload) {
    await idbPut(sectionKey, payload);
    return true;
  },
  async loadAllSections() {
    return await idbGetAll();
  }
};

// ==================== NOTIFIKASI "VERSI BARU TERSEDIA" ====================
// Service worker versi baru tidak langsung aktif. Ia menunggu sampai petugas menekan
// "Muat ulang sekarang", agar pekerjaan yang sedang berjalan tidak berubah tiba-tiba.
let waitingServiceWorker = null;
let updateReloadRequested = false;

function watchServiceWorkerUpdates(reg) {
  if (!reg) return;
  // Halaman pertama kali dibuka (belum ada service worker): tidak perlu notifikasi.
  const hadController = !!navigator.serviceWorker.controller;

  const offerUpdate = (worker) => {
    if (!worker || !navigator.serviceWorker.controller) return;
    waitingServiceWorker = worker;
    showUpdateBanner(worker);
  };

  if (reg.waiting) offerUpdate(reg.waiting);

  reg.addEventListener('updatefound', () => {
    const incoming = reg.installing;
    if (!incoming) return;
    incoming.addEventListener('statechange', () => {
      if (incoming.state === 'installed') offerUpdate(incoming);
    });
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Muat ulang hanya bila petugas meminta (atau tab lain sudah memasang versi baru),
    // bukan saat service worker pertama kali dipasang.
    if (!hadController && !updateReloadRequested) return;
    if (window.__swReloading) return;
    window.__swReloading = true;
    window.location.reload();
  });

  // Periksa pembaruan saat aplikasi dibuka lagi dan setiap 1 jam selama terbuka
  const checkUpdate = () => { reg.update().catch(() => {}); };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkUpdate();
  });
  setInterval(checkUpdate, 60 * 60 * 1000);
}

function askServiceWorkerInfo(worker) {
  return new Promise((resolve) => {
    try {
      const channel = new MessageChannel();
      const timer = setTimeout(() => resolve(null), 1500);
      channel.port1.onmessage = (ev) => { clearTimeout(timer); resolve(ev.data || null); };
      worker.postMessage({ type: 'GET_INFO' }, [channel.port2]);
    } catch (e) {
      resolve(null);
    }
  });
}

async function showUpdateBanner(worker) {
  const banner = document.getElementById('update-banner');
  if (!banner) return;
  const info = await askServiceWorkerInfo(worker);
  const titleEl = document.getElementById('update-banner-title');
  const listEl = document.getElementById('update-whatsnew-list');
  const linkEl = document.getElementById('update-whatsnew-link');
  const titleMobEl = document.getElementById('update-toast-title');
  const versionTxt = info && info.version ? ` (Versi ${info.version})` : '';
  if (titleEl) titleEl.textContent = `Versi baru tersedia${versionTxt}.`;
  if (titleMobEl) titleMobEl.textContent = `Versi baru tersedia${versionTxt}`;

  const items = (info && Array.isArray(info.whatsNew)) ? info.whatsNew : [];
  if (listEl) {
    listEl.innerHTML = items.map(t => `<li class="flex gap-2"><span class="text-pegadaian-600 shrink-0">✓</span><span>${escapeHtml(t)}</span></li>`).join('');
  }
  const whatsNewTitle = document.getElementById('update-whatsnew-title');
  if (whatsNewTitle) whatsNewTitle.textContent = info && info.version ? `Apa yang baru di Versi ${info.version}` : 'Apa yang baru';
  if (linkEl) linkEl.classList.toggle('hidden', items.length === 0);

  banner.classList.remove('hidden');
  document.getElementById('update-toast')?.classList.remove('hidden');
}

function toggleWhatsNew() {
  document.getElementById('update-whatsnew')?.classList.toggle('hidden');
}

function dismissUpdateBanner() {
  document.getElementById('update-banner')?.classList.add('hidden');
  document.getElementById('update-toast')?.classList.add('hidden');
  document.getElementById('update-whatsnew')?.classList.add('hidden');
  showToast('Pembaruan akan ditawarkan lagi saat aplikasi dibuka berikutnya.', 'info');
}

function applyAppUpdate() {
  if (!waitingServiceWorker) {
    window.location.reload();
    return;
  }
  updateReloadRequested = true;
  document.querySelectorAll('.update-apply-btn').forEach(b => {
    b.disabled = true;
    b.textContent = 'Memuat ulang...';
  });
  // Beri waktu penyimpanan otomatis (jeda 300 md) selesai sebelum halaman dimuat ulang
  setTimeout(() => {
    waitingServiceWorker.postMessage({ type: 'SKIP_WAITING' });
    // Cadangan: bila controllerchange tidak terpicu, muat ulang manual
    setTimeout(() => { if (!window.__swReloading) window.location.reload(); }, 3000);
  }, 600);
}

// ==================== PDF.JS WORKER SAFE INIT ====================
const PDFJS_WORKER_URL = './assets/vendor/pdf.worker.min.js';
let pdfWorkerReady = false;

async function initPdfJsWorkerSafely() {
  if (typeof pdfjsLib === 'undefined') return;
  try {
    const resp = await fetch(PDFJS_WORKER_URL);
    if (resp.ok) {
      const workerCode = await resp.text();
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
      pdfWorkerReady = true;
      return;
    }
  } catch (e) {
    // Fallback tanpa worker jika dibuka secara offline / file://
  }
  pdfWorkerReady = false;
}
initPdfJsWorkerSafely();

// ==================== 3 PRESET TEMPLATE PRODUK ====================
const PRESET_CONFIGS = {
  kca: {
    label: 'Gadai KCA',
    productText: 'Gadai KCA',
    hasBatasAkhir: true,
    defaultBatasDays: 3,
    template:
`Selamat {Sapaan} Bapak/Ibu *{Nama}*

Kami dari {Unit} mau menginformasikan dan mengingatkan bahwa kredit {Produk} bapak/ibu {StatusJT} *{JatuhTempo}*.

{DaftarKredit}

Mohon segera dilakukan pembayaran atau perpanjang. Batas akhir pembayaran online *{BatasAkhir}*, jika tidak ada konfirmasi maka kami anggap barang bersedia dilelang.

Terima kasih.

_Abaikan jika sudah melakukan pembayaran_`
  },
  fleksi: {
    label: 'Gadai Fleksi',
    productText: 'Gadai Fleksi',
    hasBatasAkhir: true,
    defaultBatasDays: 15,
    template:
`Selamat {Sapaan} Bapak/Ibu *{Nama}*

Kami dari {Unit} mau menginformasikan dan mengingatkan bahwa kredit {Produk} bapak/ibu {StatusJT} *{JatuhTempo}*.

{DaftarKredit}

Mohon segera dilakukan pembayaran atau perpanjang. Batas akhir pembayaran online *{BatasAkhir}*, jika tidak ada konfirmasi maka kami anggap barang bersedia dilelang.

Terima kasih.

_Abaikan jika sudah melakukan pembayaran_`
  },
  emas: {
    label: 'Gadai Tabungan Emas',
    productText: 'Gadai Tabungan Emas',
    hasBatasAkhir: false,
    defaultBatasDays: 0,
    template:
`Selamat {Sapaan} Bapak/Ibu *{Nama}*

Kami dari {Unit} menginformasikan dan mengingatkan bahwa kredit Gadai Tabungan Emas bapak/ibu {StatusJT} *{JatuhTempo}*.

{DaftarKredit}

Mohon untuk segera dilakukan pembayaran atau perpanjang sebelum tanggal jatuh tempo. Jika tidak ada konfirmasi maka kami anggap saldo tabungan emas bersedia dilelang.

Terima kasih.

_Abaikan jika sudah melakukan pembayaran_`
  }
};

// ==================== APPLICATION STATE ====================
let state = {
  activeMainTab: 'converter',
  activeSourceSubTab: 'pdf',
  converter: {
    targetType: 'kca', // 'kca' | 'fleksi' | 'emas'
    fileNames: [],
    rows: []
  },
  importedSheetHeaders: [],
  importedSheetRows: [],
  sourceLabel: '',
  detectedPreset: null,
  rawHeaders: [],
  rawRows: [],
  mapping: {
    noSbg: -1,
    rubrik: -1,
    nama: -1,
    alamat: -1,
    telp: -1,
    tglKredit: -1,
    jatuhTempo: -1,
    barangJaminan: -1,
    taksiran: -1,
    pinjaman: -1,
    sm: -1,
    batasAkhir: -1,
    pakaiHp2: -1,
    checklist: -1
  },
  groupedItems: [],
  phoneChoiceMap: {},     // groupKey -> 0 atau 1
  batasOverrideMap: {},   // groupKey -> 'dd-mm-yyyy'
  sentStatusMap: {},      // groupKey -> timestamp string
  noWaMap: {},            // nomor WA (62...) -> tanggal ditandai "Tidak ada WA" (disimpan terpisah, tidak ikut terhapus)
  selectedGroupKey: null,
  activePreset: 'kca'
};

let saveTimer = null;
let pendingSections = new Set();
let appBootstrapped = false;
let clearSenderConfirmPending = false;
let clearSenderConfirmTimer = null;

// ==================== TOAST & CLIPBOARD HELPERS ====================
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  let colors = 'bg-slate-800 text-white border-slate-700';
  if (type === 'error') colors = 'bg-rose-600 text-white border-rose-500';
  if (type === 'warning') colors = 'bg-amber-600 text-white border-amber-500';
  if (type === 'info') colors = 'bg-pegadaian-700 text-white border-pegadaian-600';

  toast.className = `pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-lg border text-xs font-medium transition-all duration-300 transform translate-y-2 opacity-0 ${colors}`;
  toast.innerHTML = `<span class="leading-snug">${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.remove('translate-y-2', 'opacity-0');
  });

  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

function copyTextToClipboard(text, successMsg = 'Teks berhasil disalin ke clipboard!') {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  try {
    document.execCommand('copy');
    showToast(successMsg, 'success');
  } catch (err) {
    showToast('Gagal menyalin teks.', 'error');
  }
  document.body.removeChild(textarea);
}

// ==================== UTILITY FORMATTING & DATE HELPERS ====================
const BULAN_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseRupiahNumber(val) {
  if (typeof val === 'number') return isNaN(val) ? 0 : Math.round(val);
  if (val === null || val === undefined) return 0;

  let s = String(val).trim().replace(/[^0-9,.-]/g, '');
  if (!s) return 0;

  const hasDot = s.includes('.');
  const hasComma = s.includes(',');

  if (hasDot && hasComma) {
    if (s.lastIndexOf('.') > s.lastIndexOf(',')) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(/\./g, '').replace(',', '.');
    }
  } else if (hasComma) {
    const commaCount = (s.match(/,/g) || []).length;
    if (commaCount > 1 || /^-?\d{1,3},\d{3}$/.test(s)) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
  } else if (hasDot) {
    const dotCount = (s.match(/\./g) || []).length;
    if (dotCount > 1 || /^-?\d{1,3}\.\d{3}$/.test(s)) {
      s = s.replace(/\./g, '');
    }
  }

  const num = parseFloat(s);
  return isNaN(num) ? 0 : Math.round(num);
}

function formatRupiah(num) {
  const n = parseRupiahNumber(num);
  return 'Rp ' + n.toLocaleString('id-ID');
}

function formatThousands(num) {
  const n = parseRupiahNumber(num);
  return n.toLocaleString('id-ID');
}

function parseFlexibleDate(val) {
  if (!val && val !== 0) return null;
  if (val instanceof Date && !isNaN(val.getTime())) {
    return new Date(val.getFullYear(), val.getMonth(), val.getDate());
  }
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    const utcDays = Math.floor(val - 25569);
    const utcValue = utcDays * 86400;
    const dateInfo = new Date(utcValue * 1000);
    return new Date(dateInfo.getUTCFullYear(), dateInfo.getUTCMonth(), dateInfo.getUTCDate());
  }
  const s = String(val).trim();
  if (!s) return null;

  // Format DD-MM-YYYY atau DD/MM/YYYY atau DD.MM.YYYY
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmy) {
    let day = parseInt(dmy[1], 10);
    let month = parseInt(dmy[2], 10) - 1;
    let year = parseInt(dmy[3], 10);
    if (year < 100) year += 2000;
    const d = new Date(year, month, day);
    if (!isNaN(d.getTime())) return d;
  }

  // Format YYYY-MM-DD
  const ymd = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) {
    const year = parseInt(ymd[1], 10);
    const month = parseInt(ymd[2], 10) - 1;
    const day = parseInt(ymd[3], 10);
    const d = new Date(year, month, day);
    if (!isNaN(d.getTime())) return d;
  }

  // Format "2 Desember 2026"
  const textMonth = s.match(/^(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})$/);
  if (textMonth) {
    const day = parseInt(textMonth[1], 10);
    const mIdx = BULAN_ID.findIndex(b => b.toLowerCase() === textMonth[2].toLowerCase());
    const year = parseInt(textMonth[3], 10);
    if (mIdx !== -1) {
      const d = new Date(year, mIdx, day);
      if (!isNaN(d.getTime())) return d;
    }
  }

  return null;
}

function formatDateID(dateObj) {
  if (!dateObj || !(dateObj instanceof Date) || isNaN(dateObj.getTime())) return '';
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const yyyy = dateObj.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function formatDateLongID(val) {
  if (!val) return '';
  const dateObj = (val instanceof Date && !isNaN(val.getTime()))
    ? val
    : parseFlexibleDate(val);
  if (!dateObj || isNaN(dateObj.getTime())) {
    return String(val).trim();
  }
  const day = dateObj.getDate();
  const monthName = BULAN_ID[dateObj.getMonth()] || '';
  const year = dateObj.getFullYear();
  return `${day} ${monthName} ${year}`;
}

function addDaysToDateStr(dateStr, daysToAdd) {
  const d = parseFlexibleDate(dateStr);
  if (!d) return '';
  const res = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (parseInt(daysToAdd, 10) || 0));
  return formatDateID(res);
}

function getAutoSapaan() {
  const mode = document.getElementById('setting-sapaan')?.value || 'auto';
  if (mode !== 'auto') return mode;
  const hr = new Date().getHours();
  if (hr < 11) return 'pagi';
  if (hr < 15) return 'siang';
  return 'sore';
}

function extractPhoneNumbers(rawTelp) {
  if (!rawTelp) return [];
  const parts = String(rawTelp)
    .split(/[/,;|\\\n]+/)
    .map(p => p.trim())
    .filter(Boolean)
    // Dua nomor yang hanya dipisah spasi (mis. "0812xxx 0813xxx") dipecah,
    // tanpa memecah satu nomor yang ditulis berspasi (mis. "0812 3456 7890").
    .flatMap(p => {
      if (p.replace(/\D/g, '').length <= 15) return [p];
      const chunks = p.split(/\s+/).filter(Boolean);
      const allLookLikePhones = chunks.length > 1 && chunks.every(c => c.replace(/\D/g, '').length >= 9);
      return allLookLikePhones ? chunks : [p];
    });

  const results = [];
  for (const part of parts) {
    const digits = part.replace(/\D/g, '');
    if (!digits || digits.length < 7) continue;

    const info = classifyIndonesianPhone(digits);
    if (!results.some(r => r.wa === info.wa)) {
      results.push({
        raw: part,
        wa: info.wa,
        display: info.local ? ('0' + info.local) : part,
        isMobile: !info.issue,
        issue: info.issue,
        warn: info.warn
      });
    }
  }
  return results;
}

// ==================== VALIDASI NOMOR HP INDONESIA ====================
// Awalan seluler yang dikenal (3 digit setelah angka 0): Telkomsel, Indosat, XL, Axis, Tri, Smartfren, Net1.
// Nomor dengan awalan lain tetap bisa dikirim, hanya diberi peringatan.
const KNOWN_MOBILE_PREFIXES = new Set([
  '811', '812', '813', '821', '822', '823', '851', '852', '853',
  '814', '815', '816', '855', '856', '857', '858',
  '817', '818', '819', '859', '877', '878',
  '831', '832', '833', '838',
  '895', '896', '897', '898', '899',
  '881', '882', '883', '884', '885', '886', '887', '888', '889',
  '828'
]);

function hasSequentialRun(str, runLen) {
  let up = 1;
  let down = 1;
  for (let i = 1; i < str.length; i++) {
    const diff = Number(str[i]) - Number(str[i - 1]);
    up = diff === 1 ? up + 1 : 1;
    down = diff === -1 ? down + 1 : 1;
    if (up >= runLen || down >= runLen) return true;
  }
  return false;
}

// Mengembalikan { wa, local, issue, warn }.
// issue = alasan nomor tidak bisa dikirim (null jika format HP valid); warn = peringatan ringan.
function classifyIndonesianPhone(digits) {
  let local;
  if (digits.startsWith('62')) local = digits.slice(2);
  else if (digits.startsWith('0')) local = digits.slice(1);
  else local = digits;

  if (!local.startsWith('8')) {
    const looksLocal = digits.startsWith('0') || digits.startsWith('62');
    return {
      wa: digits,
      local: null,
      issue: looksLocal ? 'Telp rumah/kantor (bukan HP)' : 'Format nomor tidak dikenal',
      warn: null
    };
  }

  const wa = '62' + local;
  // Nomor HP Indonesia: 10–13 digit jika ditulis dengan awalan 0 (08xx...)
  const totalLen = local.length + 1;
  if (totalLen < 10 || totalLen > 13) {
    return { wa, local, issue: `Panjang nomor tidak wajar (${totalLen} digit)`, warn: null };
  }
  if (local.startsWith('80')) {
    return { wa, local, issue: 'Nomor bebas pulsa / layanan (bukan HP)', warn: null };
  }
  const afterPrefix = local.slice(3);
  if (/(\d)\1{5,}/.test(local) || hasSequentialRun(afterPrefix, 7)) {
    return { wa, local, issue: 'Nomor contoh / tidak wajar', warn: null };
  }

  const prefix = local.slice(0, 3);
  const warn = KNOWN_MOBILE_PREFIXES.has(prefix) ? null : `Awalan 0${prefix} tidak dikenal`;
  return { wa, local, issue: null, warn };
}

// Nomor fiktif untuk "Muat Contoh": lolos validasi, tetapi tombol Kirim tidak membuka WhatsApp
const DEMO_PHONES = new Set(['6281290001001', '6285790002002', '6281390003003', '6287890004004']);
function isDemoGroup(grp) {
  return Boolean(grp && grp.activePhone && DEMO_PHONES.has(grp.activePhone.wa) &&
    String(grp.nama || '').toUpperCase().startsWith('NASABAH SIMULASI'));
}

function isPhoneSendable(phone) {
  return Boolean(phone && phone.isMobile && !state.noWaMap[phone.wa]);
}

function describePhoneStatus(phones) {
  const primary = phones.find(isPhoneSendable) || phones[0] || null;
  if (!primary) return { ok: false, label: 'Nomor kosong' };
  if (primary.isMobile && state.noWaMap[primary.wa]) return { ok: false, label: 'Tidak ada WA' };
  if (primary.issue) return { ok: false, label: primary.issue };
  return { ok: true, label: 'Siap Kirim' };
}

// Parsing struktur Nomor Kredit:
// 5 digit pertama (0..4) = kode outlet
// 2 digit berikutnya (5..6) = kode tahun
// 2 digit berikutnya (7..8) = kode produk ('01' = Gadai KCA, '12' = Gadai Fleksi, '32' = Gadai Tabungan Emas)
function parseCreditNumberInfo(noSurat) {
  const digits = String(noSurat || '').replace(/\D/g, '');
  if (digits.length < 9) {
    return {
      outletCode: '',
      yearCode: '',
      productCode: '',
      productKey: 'unknown',
      productLabel: ''
    };
  }
  const outletCode = digits.slice(0, 5);
  const yearCode = digits.slice(5, 7);
  const productCode = digits.slice(7, 9);

  let productKey = 'unknown';
  let productLabel = `Kode ${productCode}`;
  if (productCode === '01') {
    productKey = 'kca';
    productLabel = 'Gadai KCA';
  } else if (productCode === '12') {
    productKey = 'fleksi';
    productLabel = 'Gadai Fleksi';
  } else if (productCode === '32') {
    productKey = 'emas';
    productLabel = 'Gadai Tabungan Emas';
  }

  return {
    outletCode,
    yearCode,
    productCode,
    productKey,
    productLabel
  };
}

// ==================== AUTO-SAVE WORKSPACE ====================
function updateSaveStatusBadge(status, detailText = '') {
  const dots = document.querySelectorAll('.save-status-dot');
  const texts = document.querySelectorAll('.save-status-text');
  let dotColor = 'bg-emerald-300';
  let label = detailText ? `Tersimpan ${detailText.replace(':', '.')}` : 'Tersimpan otomatis';
  if (status === 'saving') { dotColor = 'bg-amber-300 animate-ping'; label = 'Menyimpan...'; }
  else if (status === 'error') { dotColor = 'bg-rose-400'; label = 'Gagal menyimpan'; }
  dots.forEach(d => {
    const size = d.classList.contains('w-1.5') ? 'w-1.5 h-1.5' : 'w-2 h-2';
    d.className = `save-status-dot ${size} rounded-full ${dotColor}`;
  });
  texts.forEach(t => { t.textContent = label; });
}

function scheduleSaveWorkspace(sections = ['main']) {
  if (!appBootstrapped) return;
  sections.forEach(s => pendingSections.add(s));
  updateSaveStatusBadge('saving');

  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const toSave = Array.from(pendingSections);
    pendingSections.clear();

    try {
      if (toSave.includes('main')) {
        const mainPayload = {
          cabang: document.getElementById('input-cabang').value,
          activePreset: state.activePreset,
          template: document.getElementById('template-editor').value,
          sapaanMode: document.getElementById('setting-sapaan').value,
          batasMode: document.getElementById('setting-batas-mode').value,
          batasDays: document.getElementById('setting-batas-days').value,
          batasDate: document.getElementById('setting-batas-date').value,
          mergeCredits: document.getElementById('setting-merge-credits').checked,
          activeMainTab: state.activeMainTab,
          sortMode: document.getElementById('sort-jatuh-tempo')?.value || 'default',
          produkFilter: document.getElementById('filter-produk')?.value || 'all',
          sourceLabel: state.sourceLabel || '',
          detectedPreset: state.detectedPreset || '',
          mapping: state.mapping,
          sentStatusMap: state.sentStatusMap,
          phoneChoiceMap: state.phoneChoiceMap,
          batasOverrideMap: state.batasOverrideMap,
          selectedGroupKey: state.selectedGroupKey || '',
          updatedAt: Date.now()
        };
        await AppStorage.saveSection('main', mainPayload);
      }

      if (toSave.includes('dataset')) {
        const datasetPayload = {
          hasDataset: state.rawRows.length > 0,
          rawHeadersJson: JSON.stringify(state.rawHeaders),
          rawRowsJson: JSON.stringify(state.rawRows),
          updatedAt: Date.now()
        };
        await AppStorage.saveSection('dataset', datasetPayload);
      }

      if (toSave.includes('nowa')) {
        await AppStorage.saveSection('nowa', { map: state.noWaMap, updatedAt: Date.now() });
      }

      if (toSave.includes('converter')) {
        const converterPayload = {
          activeSourceSubTab: state.activeSourceSubTab,
          targetType: state.converter.targetType,
          fileNames: state.converter.fileNames,
          rowsJson: JSON.stringify(state.converter.rows),
          importedHeadersJson: JSON.stringify(state.importedSheetHeaders),
          importedRowsJson: JSON.stringify(state.importedSheetRows),
          updatedAt: Date.now()
        };
        await AppStorage.saveSection('converter', converterPayload);
      }

      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      updateSaveStatusBadge('saved', timeStr);
    } catch (err) {
      console.error('Gagal menyimpan sesi:', err);
      updateSaveStatusBadge('error');
    }
  }, 300);
}

function saveSettingsToStorage() {
  scheduleSaveWorkspace(['main']);
}

function saveSentToStorage() {
  scheduleSaveWorkspace(['main']);
}

// ==================== KEAMANAN DATA DI PERANGKAT ====================
// Pengaturan disimpan di IndexedDB (bagian 'security'), terpisah dari data nasabah.
const SECURITY_DEFAULTS = { autoDeleteDays: 30, remindClear: true, lastActiveAt: 0 };
const AUTO_DELETE_CHOICES = [0, 7, 15, 30];
let securitySettings = { ...SECURITY_DEFAULTS };
let wipeConfirmPending = false;
let wipeConfirmTimer = null;
let lastClearPromptSig = '';

function saveSecuritySettings() {
  AppStorage.saveSection('security', { ...securitySettings }).catch(err => console.error('Gagal menyimpan pengaturan keamanan:', err));
}

function touchLastActive() {
  securitySettings.lastActiveAt = Date.now();
  saveSecuritySettings();
}

function isAutoDeleteDue(lastActive) {
  const days = Number(securitySettings.autoDeleteDays) || 0;
  if (days <= 0 || !lastActive) return false;
  return (Date.now() - lastActive) > days * 24 * 60 * 60 * 1000;
}

function savedSectionsHaveCustomerData(dataset, converter, main) {
  const hasDataset = !!(dataset && dataset.hasDataset && dataset.rawRowsJson && dataset.rawRowsJson !== '[]');
  const hasConverter = !!(converter && ((converter.rowsJson && converter.rowsJson !== '[]') ||
    (converter.importedRowsJson && converter.importedRowsJson !== '[]')));
  const hasSent = !!(main && main.sentStatusMap && Object.keys(main.sentStatusMap).length);
  return hasDataset || hasConverter || hasSent;
}

// Data contoh "Muat Contoh" (nama diawali NASABAH SIMULASI) tidak dihitung sebagai data nasabah asli
function isSimulationGroup(g) {
  return String((g && g.nama) || '').toUpperCase().startsWith('NASABAH SIMULASI');
}

function currentCustomerDataCounts() {
  const realGroups = state.groupedItems.filter(g => !isSimulationGroup(g));
  return {
    page1: state.converter.rows.length,
    page2: realGroups.length,
    demo: state.groupedItems.length - realGroups.length
  };
}

function renderSecuritySummary() {
  const el = document.getElementById('sec-data-summary');
  if (!el) return;
  const c = currentCustomerDataCounts();
  const parts = [];
  if (c.page2) parts.push(`${c.page2} nasabah di Halaman 2`);
  if (c.page1) parts.push(`${c.page1} baris pratinjau di Halaman 1`);
  if (c.demo && !c.page2) parts.push(`${c.demo} nasabah contoh (simulasi)`);
  let txt = parts.length ? `${parts.join(' · ')}.` : 'Tidak ada data nasabah tersimpan.';
  if (securitySettings.lastActiveAt) {
    const d = new Date(securitySettings.lastActiveAt);
    txt += ` Terakhir dibuka ${formatDateID(d)} pukul ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}.`;
  }
  el.textContent = txt;
}

function openSecurityModal() {
  const sel = document.getElementById('sec-auto-delete');
  const chk = document.getElementById('sec-remind-clear');
  const days = Number(securitySettings.autoDeleteDays);
  if (sel) sel.value = String(AUTO_DELETE_CHOICES.includes(days) ? days : SECURITY_DEFAULTS.autoDeleteDays);
  if (chk) chk.checked = !!securitySettings.remindClear;
  resetWipeConfirmButton();
  renderSecuritySummary();
  document.getElementById('security-modal')?.classList.remove('hidden');
}

function closeSecurityModal() {
  document.getElementById('security-modal')?.classList.add('hidden');
  resetWipeConfirmButton();
}

function updateSecuritySetting(changed) {
  const days = Number(document.getElementById('sec-auto-delete')?.value);
  securitySettings.autoDeleteDays = AUTO_DELETE_CHOICES.includes(days) ? days : SECURITY_DEFAULTS.autoDeleteDays;
  securitySettings.remindClear = !!document.getElementById('sec-remind-clear')?.checked;
  saveSecuritySettings();
  if (changed === 'remind') {
    showToast(securitySettings.remindClear
      ? 'Pengingat kosongkan data diaktifkan.'
      : 'Pengingat kosongkan data dinonaktifkan.', 'info');
  } else {
    showToast(securitySettings.autoDeleteDays
      ? `Data nasabah akan dihapus otomatis setelah ${securitySettings.autoDeleteDays} hari aplikasi tidak dibuka.`
      : 'Hapus otomatis dinonaktifkan.', 'info');
  }
}

// Hapus semua data nasabah (Halaman 1 & 2). Template, unit, pengaturan, dan daftar "Tidak ada WA" tetap.
function wipeCustomerData() {
  state.rawHeaders = [];
  state.rawRows = [];
  state.sourceLabel = '';
  state.detectedPreset = null;
  state.groupedItems = [];
  state.phoneChoiceMap = {};
  state.batasOverrideMap = {};
  state.sentStatusMap = {};
  state.selectedGroupKey = null;
  clearConverterStagingUI(true);
  recomputeAndRender();
  scheduleSaveWorkspace(['main', 'dataset', 'converter']);
  lastClearPromptSig = '';
  hideClearPrompt();
}

function resetWipeConfirmButton() {
  wipeConfirmPending = false;
  if (wipeConfirmTimer) clearTimeout(wipeConfirmTimer);
  const btn = document.getElementById('btn-wipe-customer-data');
  if (!btn) return;
  btn.querySelector('span').textContent = 'Hapus data nasabah sekarang';
  btn.classList.remove('bg-rose-600', 'text-white', 'hover:bg-rose-700');
  btn.classList.add('bg-rose-50', 'text-rose-700', 'hover:bg-rose-100');
}

function wipeCustomerDataConfirm() {
  const btn = document.getElementById('btn-wipe-customer-data');
  if (!wipeConfirmPending) {
    wipeConfirmPending = true;
    if (btn) {
      btn.querySelector('span').textContent = 'Klik lagi untuk menghapus';
      btn.classList.remove('bg-rose-50', 'text-rose-700', 'hover:bg-rose-100');
      btn.classList.add('bg-rose-600', 'text-white', 'hover:bg-rose-700');
    }
    if (wipeConfirmTimer) clearTimeout(wipeConfirmTimer);
    wipeConfirmTimer = setTimeout(resetWipeConfirmButton, 3500);
    return;
  }
  resetWipeConfirmButton();
  wipeCustomerData();
  renderSecuritySummary();
  showToast('Data nasabah di perangkat ini telah dihapus.');
}

// ---- Pengingat setelah semua pesan terkirim ----
function maybeShowClearPrompt() {
  if (!securitySettings.remindClear) return;
  const groups = state.groupedItems.filter(g => !isSimulationGroup(g));
  if (!groups.length) return;
  const sendable = groups.filter(g => g.isValidMobile);
  if (!sendable.length) return;
  const sentCount = sendable.filter(g => state.sentStatusMap[g.key]).length;
  if (sentCount < sendable.length) return;

  const sig = `${state.sourceLabel}|${groups.length}|${sendable.length}`;
  if (sig === lastClearPromptSig) return;
  lastClearPromptSig = sig;

  const title = document.getElementById('clear-prompt-title');
  if (title) title.textContent = `Semua pesan terkirim (${sentCount}/${sendable.length}).`;
  const note = document.getElementById('clear-prompt-note');
  const skipped = groups.length - sendable.length;
  if (note) {
    note.textContent = skipped ? `${skipped} nasabah tanpa nomor WA valid tercatat di laporan.` : '';
    note.classList.toggle('hidden', !skipped);
  }
  document.getElementById('clear-prompt')?.classList.remove('hidden');
}

function hideClearPrompt() {
  document.getElementById('clear-prompt')?.classList.add('hidden');
}

function dismissClearPrompt() {
  hideClearPrompt();
}

function exportAndClearCustomerData() {
  if (typeof XLSX === 'undefined') {
    showToast('Library Excel belum siap, data tidak dikosongkan.', 'error');
    return;
  }
  try {
    exportExcelBlast();
  } catch (err) {
    console.error(err);
    showToast('Ekspor laporan gagal, data tidak dikosongkan.', 'error');
    return;
  }
  wipeCustomerData();
  showToast('Laporan diunduh dan data nasabah dikosongkan dari perangkat ini.');
}

// Bila aplikasi dibiarkan terbuka berhari-hari lalu dibuka lagi, terapkan hapus otomatis juga
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !appBootstrapped) return;
  if (isAutoDeleteDue(securitySettings.lastActiveAt) && currentCustomerDataCounts().page1 + currentCustomerDataCounts().page2 > 0) {
    const days = securitySettings.autoDeleteDays;
    wipeCustomerData();
    showToast(`Data nasabah lama dihapus otomatis karena aplikasi tidak dibuka lebih dari ${days} hari.`, 'info');
  }
  touchLastActive();
});

// ==================== INITIALIZATION ====================
window.addEventListener('DOMContentLoaded', () => {
  initPwaSupport();
  setupEventListeners();
  initializeWorkspaceFromStorage();
});

async function initializeWorkspaceFromStorage() {
  if (appBootstrapped) return;
  try {
    const saved = await AppStorage.loadAllSections();
    const main = saved.main || null;
    let dataset = saved.dataset || null;
    let converter = saved.converter || null;
    state.noWaMap = (saved.nowa && saved.nowa.map) || {};

    // 0. Pengaturan keamanan & hapus otomatis data nasabah yang lama tidak dibuka
    securitySettings = { ...SECURITY_DEFAULTS, ...(saved.security || {}) };
    const lastActive = securitySettings.lastActiveAt ||
      Math.max(main?.updatedAt || 0, dataset?.updatedAt || 0, converter?.updatedAt || 0);
    let autoDeletedDays = 0;
    if (isAutoDeleteDue(lastActive) && savedSectionsHaveCustomerData(dataset, converter, main)) {
      autoDeletedDays = Number(securitySettings.autoDeleteDays);
      if (main) {
        main.sentStatusMap = {};
        main.phoneChoiceMap = {};
        main.batasOverrideMap = {};
        main.selectedGroupKey = '';
        main.sourceLabel = '';
        main.detectedPreset = '';
      }
      dataset = { hasDataset: false };
      if (converter) {
        converter = { ...converter, fileNames: [], rowsJson: '[]', importedHeadersJson: '[]', importedRowsJson: '[]' };
      }
    }

    // 1. Pulihkan pengaturan & template pesan
    if (main) {
      if (main.cabang) document.getElementById('input-cabang').value = main.cabang;
      if (main.activePreset && PRESET_CONFIGS[main.activePreset]) {
        state.activePreset = main.activePreset;
      }
      updatePresetUI(state.activePreset);
      document.getElementById('template-editor').value = main.template || PRESET_CONFIGS[state.activePreset].template;

      if (main.sapaanMode) document.getElementById('setting-sapaan').value = main.sapaanMode;
      if (main.batasMode) {
        document.getElementById('setting-batas-mode').value = main.batasMode;
        handleBatasModeChange(true);
      }
      if (main.batasDays !== undefined) document.getElementById('setting-batas-days').value = main.batasDays;
      if (main.batasDate) document.getElementById('setting-batas-date').value = main.batasDate;
      if (main.mergeCredits !== undefined) document.getElementById('setting-merge-credits').checked = main.mergeCredits;
      if (main.sortMode && document.getElementById('sort-jatuh-tempo')) {
        document.getElementById('sort-jatuh-tempo').value = main.sortMode;
      }
      if (main.produkFilter && document.getElementById('filter-produk')) {
        document.getElementById('filter-produk').value = main.produkFilter;
      }

      state.sentStatusMap = main.sentStatusMap || {};
      state.phoneChoiceMap = main.phoneChoiceMap || {};
      state.batasOverrideMap = main.batasOverrideMap || {};
      state.selectedGroupKey = main.selectedGroupKey || null;
      state.sourceLabel = main.sourceLabel || '';
      state.detectedPreset = main.detectedPreset || null;
    } else {
      updatePresetUI('kca');
      document.getElementById('template-editor').value = PRESET_CONFIGS.kca.template;
    }

    // 2. Pulihkan pratinjau Sumber Data Nasabah (Halaman 1) jika masih ada yang belum dipindahkan
    if (converter) {
      state.converter.targetType = converter.targetType || 'kca';
      state.converter.fileNames = converter.fileNames || [];
      state.converter.rows = converter.rowsJson ? JSON.parse(converter.rowsJson) : [];
      state.importedSheetHeaders = converter.importedHeadersJson ? JSON.parse(converter.importedHeadersJson) : [];
      state.importedSheetRows = converter.importedRowsJson ? JSON.parse(converter.importedRowsJson) : [];

      if (converter.activeSourceSubTab) {
        switchSourceInputTab(converter.activeSourceSubTab, true);
      }

      if (state.importedSheetHeaders.length > 0) {
        populateColumnMapperDropdowns();
      }

      selectConverterTarget(state.converter.targetType, true);

      if (state.converter.rows.length > 0) {
        const labelTxt = state.converter.fileNames.join(', ') || 'Data Pratinjau';
        updateActiveSourceBadge(labelTxt, state.converter.rows.length);
        document.getElementById('conv-file-status').textContent =
          `Dipulihkan ${state.converter.rows.length} baris dari ${labelTxt} • Klik "Lanjut ke Generator & Pengirim WA" untuk memindahkannya ke Halaman 2.`;
      }
    } else {
      renderConverterTable();
    }

    // 3. Pulihkan daftar aktif Generator & Pengirim WA (Halaman 2) jika ada
    let restoredDataset = false;
    if (dataset && dataset.hasDataset && dataset.rawRowsJson) {
      const headers = JSON.parse(dataset.rawHeadersJson || '[]');
      const rows = JSON.parse(dataset.rawRowsJson || '[]');
      if (rows.length > 0) {
        state.rawHeaders = headers;
        state.rawRows = rows;

        if (main && main.mapping && main.mapping.nama >= 0) {
          state.mapping = main.mapping;
        } else {
          autoDetectColumnMapping(headers);
        }
        recomputeAndRender();
        restoredDataset = true;
      }
    }

    // Sinkronkan tampilan pengaturan Batas Akhir Halaman 2 (sembunyikan input hari pada mode otomatis)
    handleBatasModeChange(true);
    // Gaya awal tab halaman (sebelum ada perpindahan tab)
    setMainTabStyle(document.getElementById('main-tab-btn-converter'), getActiveMainTab() === 'converter');
    setMainTabStyle(document.getElementById('main-tab-btn-sender'), getActiveMainTab() === 'sender');
    appBootstrapped = true;

    // Jika sesi baru pertama kali (belum ada dataset maupun converter tersimpan), muat contoh simulasi ke Halaman 2
    if (!restoredDataset && (!dataset || dataset.hasDataset === undefined) && state.converter.rows.length === 0) {
      loadDemoData(true);
    } else if (!restoredDataset) {
      recomputeAndRender();
    }

    if (main && main.activeMainTab && (main.activeMainTab === 'converter' || main.activeMainTab === 'sender')) {
      switchMainTab(main.activeMainTab, true);
    }

    maybeAutoStartTour();

    if (autoDeletedDays) {
      scheduleSaveWorkspace(['main', 'dataset', 'converter']);
      showToast(`Data nasabah lama dihapus otomatis karena aplikasi tidak dibuka lebih dari ${autoDeletedDays} hari.`, 'info');
    }
    touchLastActive();

    if (main && main.updatedAt) {
      const d = new Date(main.updatedAt);
      const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      updateSaveStatusBadge('saved', timeStr);
    } else {
      updateSaveStatusBadge('saved');
    }
  } catch (e) {
    console.error('Gagal memulihkan sesi tersimpan:', e);
    appBootstrapped = true;
    updatePresetUI('kca');
    document.getElementById('template-editor').value = PRESET_CONFIGS.kca.template;
    renderConverterTable();
    loadDemoData(true);
  }
}

// ==================== TUR PANDUAN ====================
const TOUR_DONE_KEY = 'pegadaian-wa-tour-done-v1';
const TOUR_STEPS = [
  { title: 'Tur singkat: dari laporan ke WhatsApp',
    text: 'Ikuti 8 langkah singkat untuk mengirim pengingat jatuh tempo ke nasabah. Tur ini bisa dibuka lagi kapan saja lewat tombol <b>Panduan</b> di kanan atas.' },
  { target: '[data-tour="unit"]', page: 'converter', title: '1. Isi nama unit',
    text: 'Nama unit muncul di setiap pesan: <i>“Kami dari … mau menginformasikan…”</i>. Cukup diisi sekali, otomatis tersimpan.' },
  { target: '[data-tour="upload"]', page: 'converter', title: '2. Unggah laporan PDF',
    text: 'Klik atau seret file <b>Daftar Jatuh Tempo (PDF)</b> ke kotak ini, bisa beberapa file sekaligus. File Excel/CSV atau tabel salinan juga bisa lewat tab di atasnya. Jenis produk (KCA, Fleksi, Tabungan Emas) dikenali otomatis.' },
  { target: '[data-tour="preview-table"]', page: 'converter', title: '3. Periksa hasil ekstraksi',
    text: 'Data nasabah tampil di tabel ini. Jika ada yang keliru, klik sel lalu ubah langsung, termasuk tanggal Batas Akhir per baris.' },
  { target: '[data-tour="transfer"]', page: 'converter', title: '4. Lanjut ke pengirim WA',
    text: 'Klik tombol ini untuk memindahkan data ke Halaman 2. Pesan untuk setiap nasabah langsung tersusun otomatis.' },
  { target: '[data-tour="template"]', page: 'sender', title: '5. Cek template & batas akhir',
    text: 'Template dipilih otomatis sesuai produk nasabah. Di sini Anda bisa menyesuaikan isi pesan, sapaan, dan Batas Akhir pembayaran online.' },
  { target: '[data-tour="list"]', page: 'sender', title: '6. Pilih nasabah',
    text: 'Klik baris untuk melihat pesannya. Nomor bermasalah (telepon rumah, nomor palsu) diberi tanda dan tidak bisa dikirim. Jika WhatsApp menyatakan nomor tidak terdaftar, tekan <b>Tidak ada WA</b>.' },
  { target: '[data-tour="send"]', page: 'sender', title: '7. Kirim ke nasabah',
    text: 'Periksa pratinjau, lalu tekan <b>Kirim via WhatsApp</b>. WhatsApp terbuka dengan pesan sudah terisi, tinggal tekan kirim. Status nasabah otomatis tercentang beserta jamnya.' },
  { target: '[data-tour="report"]', page: 'sender', title: '8. Pantau & laporkan',
    text: 'Lihat jumlah yang belum dan sudah terkirim, cari atau saring nasabah, lalu tekan <b>Ekspor Excel</b> di akhir hari untuk laporan ke atasan.' },
  { title: 'Selesai, Anda siap mengirim!',
    text: 'Mulai dengan mengunggah laporan Daftar Jatuh Tempo hari ini, atau coba dulu dengan data contoh. Data contoh tidak membuka WhatsApp, jadi aman untuk latihan.', last: true }
];
const tourState = { active: false, index: 0, startTab: 'converter' };

function getActiveMainTab() {
  return document.getElementById('main-panel-sender').classList.contains('hidden') ? 'converter' : 'sender';
}

function startTour() {
  tourState.active = true;
  tourState.index = 0;
  tourState.startTab = getActiveMainTab();
  document.getElementById('tour-root').classList.remove('tour-hidden');
  document.addEventListener('keydown', handleTourKey);
  window.addEventListener('resize', positionTourStep);
  window.addEventListener('scroll', positionTourStep, { passive: true });
  showTourStep();
}

function endTour(loadDemo = false) {
  tourState.active = false;
  document.getElementById('tour-root').classList.add('tour-hidden');
  document.removeEventListener('keydown', handleTourKey);
  window.removeEventListener('resize', positionTourStep);
  window.removeEventListener('scroll', positionTourStep);
  try { localStorage.setItem(TOUR_DONE_KEY, '1'); } catch (e) { /* penyimpanan browser tidak tersedia */ }
  if (loadDemo) {
    switchMainTab('converter');
    loadDemoData(false);
    window.scrollTo({ top: 0 });
  } else if (getActiveMainTab() !== tourState.startTab) {
    switchMainTab(tourState.startTab, true);
  }
}

function tourNext() {
  if (tourState.index >= TOUR_STEPS.length - 1) { endTour(); return; }
  tourState.index++;
  showTourStep();
}

function tourPrev() {
  if (tourState.index === 0) return;
  tourState.index--;
  showTourStep();
}

function handleTourKey(e) {
  if (e.key === 'Escape') endTour();
  else if (e.key === 'ArrowRight') tourNext();
  else if (e.key === 'ArrowLeft') tourPrev();
}

function showTourStep() {
  const step = TOUR_STEPS[tourState.index];
  const total = TOUR_STEPS.length - 2; // tanpa layar pembuka & penutup
  if (step.page && getActiveMainTab() !== step.page) switchMainTab(step.page, true);

  document.getElementById('tour-progress').textContent = step.target ? `Langkah ${tourState.index} dari ${total}` : 'Panduan';
  document.getElementById('tour-title').textContent = step.title;
  document.getElementById('tour-text').innerHTML = step.text; // teks statis milik aplikasi
  document.getElementById('tour-dots').innerHTML = TOUR_STEPS.map((_, i) =>
    `<span class="h-1.5 rounded-full ${i === tourState.index ? 'w-5 bg-pegadaian-600' : 'w-1.5 bg-slate-200'}"></span>`).join('');
  document.getElementById('tour-btn-prev').style.visibility = tourState.index === 0 ? 'hidden' : 'visible';
  document.getElementById('tour-btn-next').textContent = step.last ? 'Selesai' : (tourState.index === 0 ? 'Mulai tur →' : 'Lanjut →');
  document.getElementById('tour-btn-demo').classList.toggle('hidden', !step.last);

  const el = step.target ? document.querySelector(step.target) : null;
  if (el && el.offsetParent !== null) {
    const r = el.getBoundingClientRect();
    const tall = r.height > window.innerHeight * 0.55;
    const top = window.scrollY + r.top - (tall ? 90 : (window.innerHeight - r.height) / 2 + 60);
    window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
  }
  requestAnimationFrame(positionTourStep);
  document.getElementById('tour-btn-next').focus({ preventScroll: true });
}

function positionTourStep() {
  if (!tourState.active) return;
  const root = document.getElementById('tour-root');
  const spot = document.getElementById('tour-spot');
  const card = document.getElementById('tour-card');
  const step = TOUR_STEPS[tourState.index];
  const el = step.target ? document.querySelector(step.target) : null;

  if (!el || el.offsetParent === null) {
    root.classList.add('tour-center');
    card.style.left = '';
    card.style.top = '';
    return;
  }
  root.classList.remove('tour-center');

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = 8;
  const r = el.getBoundingClientRect();
  const sTop = Math.max(6, r.top - pad);
  const sBottom = Math.min(vh - 6, r.bottom + pad);
  const sLeft = Math.max(6, r.left - pad);
  const sRight = Math.min(vw - 6, r.right + pad);
  Object.assign(spot.style, {
    left: `${sLeft}px`, top: `${sTop}px`,
    width: `${Math.max(0, sRight - sLeft)}px`, height: `${Math.max(0, sBottom - sTop)}px`
  });

  const cw = card.offsetWidth;
  const ch = card.offsetHeight;
  const gap = 14;
  const clampTop = (t) => Math.min(Math.max(12, t), vh - ch - 12);
  let top;
  let left = Math.min(Math.max(12, r.left), vw - cw - 12);
  if (vh - sBottom >= ch + gap + 8) {
    top = sBottom + gap;                                           // di bawah sorotan
  } else if (sTop >= ch + gap + 8) {
    top = sTop - ch - gap;                                         // di atas sorotan
  } else if (sLeft - gap - 12 >= cw) {
    left = sLeft - cw - gap;                                       // di kiri sorotan (bagian sempit & tinggi)
    top = clampTop(sBottom - ch);
  } else if (vw - sRight - gap - 12 >= cw) {
    left = sRight + gap;                                           // di kanan sorotan
    top = clampTop(sBottom - ch);
  } else {
    top = vh - ch - 12;                                            // sorotan selebar layar: kartu di bawah
    if (vw >= 900) left = vw - cw - 24;
  }
  card.style.left = `${left}px`;
  card.style.top = `${Math.max(12, top)}px`;
}

function maybeAutoStartTour() {
  let done = false;
  try { done = localStorage.getItem(TOUR_DONE_KEY) === '1'; } catch (e) { done = true; }
  if (!done) setTimeout(startTour, 700);
}

function setupEventListeners() {
  document.getElementById('input-cabang').addEventListener('input', () => {
    saveSettingsToStorage();
    recomputeAndRender();
  });

  document.getElementById('template-editor').addEventListener('input', () => {
    saveSettingsToStorage();
    recomputeAndRender();
  });

  document.getElementById('btn-load-demo').addEventListener('click', () => loadDemoData(false));

  // Halaman 1: Excel / CSV File Input & Drag-Drop
  const fileInput = document.getElementById('file-input');
  const dropZone = document.getElementById('drop-zone');

  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      handleUploadedFile(e.target.files[0]);
    }
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('border-pegadaian-500', 'bg-pegadaian-50');
  });

  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('border-pegadaian-500', 'bg-pegadaian-50');
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('border-pegadaian-500', 'bg-pegadaian-50');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleUploadedFile(e.dataTransfer.files[0]);
    }
  });

  // Halaman 1: PDF Input & Drag-Drop (Mendukung Multiple PDF)
  const pdfInput = document.getElementById('pdf-file-input');
  const pdfDropZone = document.getElementById('pdf-drop-zone');

  pdfInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length > 0) {
      handleConverterPdfUpload(e.target.files);
    }
  });

  pdfDropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    pdfDropZone.classList.add('border-pegadaian-500', 'bg-pegadaian-50');
  });

  pdfDropZone.addEventListener('dragleave', () => {
    pdfDropZone.classList.remove('border-pegadaian-500', 'bg-pegadaian-50');
  });

  pdfDropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    pdfDropZone.classList.remove('border-pegadaian-500', 'bg-pegadaian-50');
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleConverterPdfUpload(e.dataTransfer.files);
    }
  });

  // Import Template JSON
  document.getElementById('import-template-input').addEventListener('change', handleImportTemplateJSON);
}

// ==================== MAIN & SUB TAB SWITCHERS ====================
// Tab gaya map: tab aktif menyatu dengan latar halaman di bawah header
function setMainTabStyle(btn, active) {
  if (!btn) return;
  btn.className = 'inline-flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2.5 rounded-t-xl whitespace-nowrap transition cursor-pointer ' +
    (active ? 'bg-slate-50 text-pegadaian-800' : 'text-pegadaian-100 hover:bg-white/10');
  btn.setAttribute('aria-current', active ? 'page' : 'false');
  const num = btn.querySelector('.tab-num');
  if (num) num.className = 'tab-num w-5 h-5 rounded-full text-[11px] grid place-items-center shrink-0 ' +
    (active ? 'bg-pegadaian-700 text-white' : 'bg-white/15 text-white');
  const cnt = btn.querySelector('.tab-count');
  if (cnt) cnt.className = 'tab-count text-[11px] px-1.5 rounded-full font-bold ' +
    (active ? 'bg-pegadaian-100 text-pegadaian-800' : 'bg-white/15 text-white');
}

function switchMainTab(tabName, skipSave = false) {
  state.activeMainTab = tabName;
  const btnConv = document.getElementById('main-tab-btn-converter');
  const btnSend = document.getElementById('main-tab-btn-sender');
  const panelConv = document.getElementById('main-panel-converter');
  const panelSend = document.getElementById('main-panel-sender');

  setMainTabStyle(btnConv, tabName === 'converter');
  setMainTabStyle(btnSend, tabName === 'sender');
  if (tabName === 'converter') {
    panelConv.classList.remove('hidden');
    panelSend.classList.add('hidden');
  } else {
    panelSend.classList.remove('hidden');
    panelConv.classList.add('hidden');
    renderTable();
    renderPreview();
  }
  if (!skipSave) scheduleSaveWorkspace(['main']);
}

function switchSourceInputTab(tabName, skipSave = false) {
  state.activeSourceSubTab = tabName;
  ['pdf', 'excel', 'paste'].forEach(t => {
    const panel = document.getElementById(`source-panel-${t}`);
    const btn = document.getElementById(`source-tab-btn-${t}`);
    if (!panel || !btn) return;
    if (t === tabName) {
      panel.classList.remove('hidden');
      btn.className = 'flex-1 py-1.5 px-2 text-xs font-semibold rounded-lg bg-white text-pegadaian-700 shadow-sm transition cursor-pointer';
    } else {
      panel.classList.add('hidden');
      btn.className = 'flex-1 py-1.5 px-2 text-xs font-semibold rounded-lg text-slate-600 hover:text-slate-800 transition cursor-pointer';
    }
  });
  if (!skipSave) scheduleSaveWorkspace(['converter']);
}

function updateActiveSourceBadge(labelText, rowCount) {
  const badge = document.getElementById('file-info-badge');
  const disp = document.getElementById('file-name-display');
  if (!badge || !disp) return;

  if (!labelText || rowCount <= 0) {
    badge.classList.add('hidden');
    disp.textContent = '';
  } else {
    badge.classList.remove('hidden');
    disp.textContent = `${labelText} (${rowCount} baris)`;
  }
}

function toggleColumnMapper() {
  const panel = document.getElementById('column-mapper-panel');
  const chev = document.getElementById('mapper-chevron');
  if (panel.classList.contains('hidden')) {
    panel.classList.remove('hidden');
    chev.textContent = '▲';
  } else {
    panel.classList.add('hidden');
    chev.textContent = '▼';
  }
}

function handleBatasModeChange(skipSave = false) {
  const mode = document.getElementById('setting-batas-mode').value;
  const daysInput = document.getElementById('setting-batas-days');
  const dateInput = document.getElementById('setting-batas-date');
  if (mode === 'fixed_date') {
    daysInput.classList.add('hidden');
    dateInput.classList.remove('hidden');
    if (!dateInput.value) {
      const d = new Date();
      d.setDate(d.getDate() + 3);
      dateInput.value = d.toISOString().split('T')[0];
    }
  } else {
    // Mode otomatis: KCA +3 hari, Fleksi +15 hari dari Halaman 1, jadi input hari hanya tampil untuk "Semua +N Hari"
    daysInput.classList.toggle('hidden', mode !== 'plus_days');
    dateInput.classList.add('hidden');
  }
  const autoHint = document.getElementById('setting-batas-auto-hint');
  if (autoHint) autoHint.classList.toggle('hidden', mode !== 'from_file');
  if (!skipSave) {
    recomputeAndRender();
    scheduleSaveWorkspace(['main']);
  }
}

// ==================== HALAMAN 1: SUMBER DATA NASABAH & PDF CONVERTER ====================
// ==================== DETEKSI JENIS PRODUK (dari kode produk No. Surat) ====================
const CONVERTER_PRODUCT_KEYS = ['kca', 'fleksi', 'emas'];

function getRowProductKey(row) {
  const info = parseCreditNumberInfo(row && row.noSbg);
  return info.productKey !== 'unknown' ? info.productKey : state.converter.targetType;
}

function countConverterProducts(rows) {
  const counts = { kca: 0, fleksi: 0, emas: 0, unknown: 0 };
  rows.forEach(r => {
    const key = parseCreditNumberInfo(r && r.noSbg).productKey;
    if (counts[key] !== undefined) counts[key]++;
    else counts.unknown++;
  });
  return counts;
}

// Urutan prioritas: mayoritas kode produk di No. Surat → kata kunci nama file → rubrik/barang jaminan → KCA
function detectConverterProduct(rows, sourceNames = []) {
  const counts = countConverterProducts(rows);
  const known = CONVERTER_PRODUCT_KEYS.filter(k => counts[k] > 0);
  if (known.length > 0) {
    return known.reduce((best, k) => (counts[k] > counts[best] ? k : best), known[0]);
  }

  const names = sourceNames.join(' ').toLowerCase();
  if (names.includes('flexy') || names.includes('fleksi')) return 'fleksi';
  if (names.includes('emas') || names.includes('gte')) return 'emas';
  if (names.includes('kca')) return 'kca';

  const emasLike = rows.filter(r =>
    String(r.rubrik || '').trim().toUpperCase() === 'GTE' ||
    String(r.barangJaminan || '').toUpperCase().includes('TABUNGAN EMAS')
  ).length;
  if (rows.length > 0 && emasLike > rows.length / 2) return 'emas';
  return 'kca';
}

function applyConverterProductDetection(sourceNames = []) {
  const detected = detectConverterProduct(state.converter.rows, sourceNames);
  selectConverterTarget(detected, true);
  return detected;
}

// Kolom Batas Akhir ditampilkan jika ada minimal satu baris produk yang punya batas akhir
function converterHasBatas() {
  const rows = state.converter.rows;
  if (rows.length === 0) return state.converter.targetType !== 'emas';
  return rows.some(r => PRESET_CONFIGS[getRowProductKey(r)]?.hasBatasAkhir);
}

function isConverterMixed() {
  const counts = countConverterProducts(state.converter.rows);
  return CONVERTER_PRODUCT_KEYS.filter(k => counts[k] > 0).length > 1;
}

function renderConverterProductDetected() {
  const el = document.getElementById('conv-product-detected');
  if (!el) return;
  const rows = state.converter.rows;
  if (rows.length === 0) {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  const chipClass = {
    kca: 'text-pegadaian-800 bg-pegadaian-50 border-pegadaian-200',
    fleksi: 'text-sky-800 bg-sky-50 border-sky-200',
    emas: 'text-amber-800 bg-amber-50 border-amber-200'
  };
  const counts = countConverterProducts(rows);
  const chips = CONVERTER_PRODUCT_KEYS
    .filter(k => counts[k] > 0)
    .map(k => `<span class="font-semibold border rounded-md px-2 py-0.5 ${chipClass[k]}">${escapeHtml(PRESET_CONFIGS[k].label)}: ${counts[k]}</span>`);
  if (counts.unknown > 0) {
    const fallbackLabel = PRESET_CONFIGS[state.converter.targetType]?.label || 'Gadai KCA';
    chips.push(`<span class="font-semibold border border-slate-200 bg-slate-50 text-slate-600 rounded-md px-2 py-0.5" title="No. Surat tidak memuat kode produk 01/12/32, dianggap ${escapeHtml(fallbackLabel)}">Tanpa kode produk: ${counts.unknown} (dianggap ${escapeHtml(fallbackLabel)})</span>`);
  }
  el.innerHTML = `<span>Produk terdeteksi:</span>${chips.join('')}`;
  el.classList.remove('hidden');
}

function computeConverterRowBatasAkhir(row) {
  const productCfg = PRESET_CONFIGS[getRowProductKey(row)] || PRESET_CONFIGS.kca;
  if (!productCfg.hasBatasAkhir) return '';
  // Otomatis per produk: KCA +3 hari, Fleksi +15 hari, kecuali diubah manual per baris / ada di file.
  // Pilihan mode batas akhir (Semua +N hari / Tgl tetap) diatur di Halaman 2.
  return row.batasAkhirOverride || addDaysToDateStr(row.tglJatuhTempo, productCfg.defaultBatasDays);
}

// Jenis produk utama (mayoritas) hasil deteksi otomatis; dipakai untuk template awal Halaman 2 & nama file ekspor
function selectConverterTarget(targetKey, skipSave = false) {
  state.converter.targetType = PRESET_CONFIGS[targetKey] ? targetKey : 'kca';
  recalculateConverterRows(skipSave);
}

function recalculateConverterRows(skipSave = false) {
  renderConverterTable();
  if (!skipSave) {
    scheduleSaveWorkspace(['converter']);
  }
}

async function handleConverterPdfUpload(fileList) {
  const files = Array.from(fileList).filter(f => f.name.toLowerCase().endsWith('.pdf'));
  if (files.length === 0) {
    showToast('Harap pilih file berformat .pdf', 'warning');
    return;
  }

  const statusEl = document.getElementById('conv-file-status');
  statusEl.textContent = `Memproses ${files.length} file PDF secara lokal...`;

  try {
    let combinedRows = [];
    const loadedNames = [];

    for (const file of files) {
      const rows = await parsePegadaianDatabasePdf(file);
      combinedRows = combinedRows.concat(rows);
      loadedNames.push(file.name);
    }

    combinedRows.forEach((r, idx) => {
      r.no = String(idx + 1);
    });

    state.importedSheetHeaders = [];
    state.importedSheetRows = [];
    state.converter.fileNames = loadedNames;
    state.converter.rows = combinedRows;

    // Deteksi otomatis jenis produk dari kode produk pada No. Surat (cadangan: nama file PDF)
    applyConverterProductDetection(loadedNames);

    if (combinedRows.length === 0) {
      updateActiveSourceBadge('', 0);
      statusEl.textContent = `Selesai membaca ${loadedNames.join(', ')}, namun tidak ditemukan baris tabel nasabah.`;
      showToast('Tidak ditemukan baris data nasabah di dalam PDF tersebut.', 'warning');
    } else {
      const labelTxt = loadedNames.join(', ');
      updateActiveSourceBadge(labelTxt, combinedRows.length);
      statusEl.textContent = `Berhasil mengekstrak ${combinedRows.length} baris dari ${loadedNames.length} file PDF (${labelTxt}) • Klik "Lanjut ke Generator & Pengirim WA" untuk memindahkan ke Halaman 2.`;
      showToast(`Berhasil mengekstrak ${combinedRows.length} data dari PDF ke pratinjau!`, 'success');
    }

    renderConverterTable();
    scheduleSaveWorkspace(['converter']);
  } catch (err) {
    console.error('Error parsing PDF:', err);
    statusEl.textContent = 'Terjadi kesalahan saat membaca file PDF.';
    showToast(`Gagal membaca PDF: ${err.message || err}`, 'error');
  } finally {
    document.getElementById('pdf-file-input').value = '';
  }
}

// Mesin Pembaca Koordinat PDF Presisi Tinggi (Sesuai struktur RPT_rptDaftarJatuhTempo_*.pdf)
async function parsePegadaianDatabasePdf(file) {
  if (typeof pdfjsLib === 'undefined') {
    throw new Error('Library PDF.js belum termuat. Muat ulang halaman (Ctrl+Shift+R) lalu coba lagi.');
  }

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: arrayBuffer,
    disableWorker: !pdfWorkerReady,
    // Mitigasi CVE-2024-4367 (eksekusi JavaScript via font PDF berbahaya) pada PDF.js 3.x
    isEvalSupported: false
  });
  const pdf = await loadingTask.promise;

  const allExtractedRows = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();

    // Kumpulkan seluruh fragmen teks beserta koordinat (x, y) dalam satuan PDF point
    const parts = [];
    for (const item of textContent.items) {
      if (!item.str) continue;
      const t = item.str.trim();
      if (!t) continue;
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const x = Math.round(tx[4] * 10) / 10;
      const y = Math.round((viewport.height - tx[5]) * 10) / 10;
      parts.push({ y, x, t });
    }

    if (parts.length === 0) continue;

    // Deteksi jangkar nomor urut baris di sisi kiri tabel (x < 35)
    const rawAnchors = parts
      .filter(p => p.x < 35 && p.y >= 50 && p.y <= 520 && /^\d+$/.test(p.t))
      .filter(anc => {
        // Pastikan sejajar dengan kolom No. SBG agar tidak tertukar dengan angka footer
        return parts.some(p => p.x >= 35 && p.x < 130 && Math.abs(anc.y - p.y) <= 12 && /\d{8,}/.test(p.t));
      })
      .sort((a, b) => b.y - a.y);

    const rowAnchors = [];
    for (const anc of rawAnchors) {
      if (!rowAnchors.some(existing => Math.abs(existing.y - anc.y) < 8)) {
        rowAnchors.push(anc);
      }
    }

    for (let idx = 0; idx < rowAnchors.length; idx++) {
      const yStart = rowAnchors[idx].y;
      const rowNo = parseInt(rowAnchors[idx].t, 10);
      const nextAnchor = rowAnchors[idx + 1];

      const yTop = yStart + 3.0;
      const yBot = nextAnchor
        ? Math.max(yStart - 33.0, nextAnchor.y + 3.2)
        : (yStart - 33.0);

      const rowItems = parts
        .filter(p => p.y >= yBot && p.y <= yTop)
        .sort((a, b) => (b.y !== a.y ? b.y - a.y : a.x - b.x));

      const noSbgParts = [];
      const noSbgSiscaduParts = [];
      const rubrikParts = [];
      const namaParts = [];
      const alamatParts = [];
      const telpTopParts = [];
      const telpBotParts = [];
      const tglKreditParts = [];
      const tglJtParts = [];
      const bjParts = [];
      let taksiranRaw = '';
      let uangPinjamanRaw = '';
      let smRaw = '';

      for (const item of rowItems) {
        const { y, x, t } = item;
        const dy = Math.round((yStart - y) * 10) / 10;

        if (x < 35) {
          continue;
        } else if (x >= 35 && x < 130) {
          if (dy < 10) {
            noSbgParts.push({ x, t });
          } else {
            noSbgSiscaduParts.push({ x, t });
          }
        } else if (x >= 130 && x < 175) {
          rubrikParts.push({ dy, x, t });
        } else if (x >= 175 && x < 275) {
          // Dalam laporan Pegadaian, Nama berada pada dy < 15 dan Alamat pada dy >= 15
          if (dy < 15) {
            namaParts.push({ dy, x, t });
          } else {
            alamatParts.push({ dy, x, t });
          }
        } else if (x >= 275 && x < 355) {
          if (dy < 10) {
            telpTopParts.push({ x, t });
          } else {
            telpBotParts.push({ x, t });
          }
        } else if (x >= 355 && x < 425) {
          if (dy < 10) {
            tglKreditParts.push({ x, t });
          } else {
            tglJtParts.push({ x, t });
          }
        } else if (x >= 425 && x < 635) {
          bjParts.push({ dy, x, t });
        } else if (x >= 635 && x < 710) {
          taksiranRaw = t;
        } else if (x >= 710 && x < 775) {
          uangPinjamanRaw = t;
        } else if (x >= 775) {
          smRaw = t;
        }
      }

      const sortReading = (arr) => arr.sort((a, b) => {
        if (Math.abs((a.dy ?? 0) - (b.dy ?? 0)) > 2.5) return (a.dy ?? 0) - (b.dy ?? 0);
        return a.x - b.x;
      });

      const noSbg = noSbgParts.sort((a, b) => a.x - b.x).map(i => i.t).join('').trim();
      const noSbgSiscadu = noSbgSiscaduParts.sort((a, b) => a.x - b.x).map(i => i.t).join('').trim();
      const rubrik = sortReading(rubrikParts).map(i => i.t).join(' ').replace(/\s+/g, ' ').trim();
      const nama = sortReading(namaParts).map(i => i.t).join(' ').replace(/\s+/g, ' ').trim();
      const alamat = sortReading(alamatParts).map(i => i.t).join(' ').replace(/\s+/g, ' ').trim();

      const telpTop = telpTopParts.sort((a, b) => a.x - b.x).map(i => i.t).join(' ').trim();
      const telpBot = telpBotParts.sort((a, b) => a.x - b.x).map(i => i.t).join(' ').trim();
      const telpsUniq = [];
      for (const tp of [telpTop, telpBot]) {
        if (tp && !telpsUniq.includes(tp)) {
          telpsUniq.push(tp);
        }
      }
      const telp = telpsUniq.join(' / ');

      const tglKreditRaw = tglKreditParts.sort((a, b) => a.x - b.x).map(i => i.t).join(' ').trim();
      const tglJtRaw = tglJtParts.sort((a, b) => a.x - b.x).map(i => i.t).join(' ').trim();
      const parsedKredit = parseFlexibleDate(tglKreditRaw);
      const parsedJt = parseFlexibleDate(tglJtRaw);
      const tglKredit = parsedKredit ? formatDateID(parsedKredit) : tglKreditRaw;
      const tglJatuhTempo = parsedJt ? formatDateID(parsedJt) : tglJtRaw;

      const barangJaminan = sortReading(bjParts).map(i => i.t).join(' ').replace(/\s+/g, ' ').trim();
      const taksiran = String(parseRupiahNumber(taksiranRaw));
      const uangPinjaman = String(parseRupiahNumber(uangPinjamanRaw));
      const sm = String(parseRupiahNumber(smRaw));

      if (!noSbg && !nama) continue;

      allExtractedRows.push({
        no: String(rowNo || (allExtractedRows.length + 1)),
        noSbg,
        noSbgSiscadu,
        rubrik,
        nama,
        alamat,
        telp,
        tglKredit,
        tglJatuhTempo,
        barangJaminan,
        taksiran,
        uangPinjaman,
        sm,
        batasAkhirOverride: '',
        pakaiHp2: 'Tidak',
        checklist: ''
      });
    }
  }

  return allExtractedRows;
}

// Header lengkap (17/18 kolom) untuk ekspor Excel/CSV dan transfer ke Pengirim WA
function getConverterHeaders() {
  const base = [
    'No',
    'No. Surat',
    'No. Surat Siscadu',
    'Rubrik',
    'Nama',
    'Alamat',
    'Telp/HP.',
    'Tgl. Kredit',
    'Tgl. Jatuh Tempo',
    'Barang Jaminan',
    'Taksiran',
    'Uang Pinjaman',
    'SM',
    'Status'
  ];
  if (!converterHasBatas()) {
    return [...base, 'Kirim', 'Pakai No HP Kedua?', 'Checklist'];
  }
  return [...base, 'Batas Akhir', 'Kirim', 'Pakai No HP Kedua?', 'Checklist'];
}

// Header ringkas untuk tabel pratinjau UI
function getConverterPreviewHeaders() {
  const base = [
    'No',
    'No. Surat',
    'Rubrik',
    'Nama',
    'Alamat',
    'Telp/HP.',
    'Tgl. Kredit',
    'Tgl. Jatuh Tempo',
    'Barang Jaminan',
    'Taksiran',
    'Uang Pinjaman',
    'SM',
    'Status'
  ];
  if (!converterHasBatas()) {
    return base;
  }
  return [...base, 'Batas Akhir'];
}

function renderConverterTable() {
  const thead = document.getElementById('conv-thead');
  const tbody = document.getElementById('conv-tbody');
  const previewHeaders = getConverterPreviewHeaders();
  const hasBatas = converterHasBatas();
  renderConverterProductDetected();
  document.getElementById('column-mapper-wrapper')?.classList.toggle('hidden', state.importedSheetHeaders.length === 0);

  thead.innerHTML = `
    <tr>
      ${previewHeaders.map(h => `<th class="py-2.5 px-2.5 whitespace-nowrap">${escapeHtml(h)}</th>`).join('')}
      <th class="py-2.5 px-2.5 text-center">Aksi</th>
    </tr>
  `;

  const rows = state.converter.rows;
  document.getElementById('conv-row-badge').textContent = `${rows.length} baris`;
  const navSourceBadge = document.getElementById('nav-source-badge-count');
  if (navSourceBadge) navSourceBadge.textContent = String(rows.length);

  let sumTaksiran = 0;
  let sumUp = 0;
  let sumSm = 0;
  rows.forEach(r => {
    sumTaksiran += parseRupiahNumber(r.taksiran);
    sumUp += parseRupiahNumber(r.uangPinjaman);
    sumSm += parseRupiahNumber(r.sm);
  });

  document.getElementById('conv-stat-count').textContent = rows.length.toLocaleString('id-ID');
  document.getElementById('conv-stat-taksiran').textContent = formatRupiah(sumTaksiran);
  document.getElementById('conv-stat-up').textContent = formatRupiah(sumUp);
  document.getElementById('conv-stat-sm').textContent = formatRupiah(sumSm);

  if (rows.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${previewHeaders.length + 1}" class="py-12 px-4 text-center text-slate-400">
          Belum ada data nasabah di tabel pratinjau. Silakan unggah file PDF/Excel/CSV atau tempel data di atas.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = rows.map((r, idx) => {
    const computedBatas = computeConverterRowBatasAkhir(r);
    const phones = extractPhoneNumbers(r.telp);
    const phoneStatus = describePhoneStatus(phones);
    const statusLabel = phoneStatus.label;

    return `
      <tr class="hover:bg-slate-50/90 transition">
        <td class="py-2 px-2.5 font-semibold text-slate-500">${idx + 1}</td>
        <td class="py-1.5 px-2"><input type="text" value="${escapeHtml(r.noSbg)}" data-onchange="updateConvCell(${idx}, 'noSbg', this.value)" class="w-36 text-xs font-mono bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-pegadaian-500 rounded px-1.5 py-1" /></td>
        <td class="py-1.5 px-2"><input type="text" value="${escapeHtml(r.rubrik)}" data-onchange="updateConvCell(${idx}, 'rubrik', this.value)" class="w-16 text-xs bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-pegadaian-500 rounded px-1.5 py-1" /></td>
        <td class="py-1.5 px-2"><input type="text" value="${escapeHtml(r.nama)}" data-onchange="updateConvCell(${idx}, 'nama', this.value)" class="w-44 text-xs font-semibold bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-pegadaian-500 rounded px-1.5 py-1" /></td>
        <td class="py-1.5 px-2"><input type="text" value="${escapeHtml(r.alamat)}" data-onchange="updateConvCell(${idx}, 'alamat', this.value)" class="w-48 text-xs bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-pegadaian-500 rounded px-1.5 py-1" /></td>
        <td class="py-1.5 px-2"><input type="text" value="${escapeHtml(r.telp)}" data-onchange="updateConvCell(${idx}, 'telp', this.value)" class="w-36 text-xs font-mono bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-pegadaian-500 rounded px-1.5 py-1" /></td>
        <td class="py-1.5 px-2"><input type="text" value="${escapeHtml(r.tglKredit)}" data-onchange="updateConvCell(${idx}, 'tglKredit', this.value)" class="w-24 text-xs bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-pegadaian-500 rounded px-1.5 py-1" /></td>
        <td class="py-1.5 px-2"><input type="text" value="${escapeHtml(r.tglJatuhTempo)}" data-onchange="updateConvCell(${idx}, 'tglJatuhTempo', this.value)" class="w-24 text-xs font-semibold text-pegadaian-800 bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-pegadaian-500 rounded px-1.5 py-1" /></td>
        <td class="py-1.5 px-2"><input type="text" value="${escapeHtml(r.barangJaminan)}" data-onchange="updateConvCell(${idx}, 'barangJaminan', this.value)" class="w-44 text-xs bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-pegadaian-500 rounded px-1.5 py-1" /></td>
        <td class="py-1.5 px-2"><input type="text" value="${escapeHtml(r.taksiran)}" data-onchange="updateConvCell(${idx}, 'taksiran', this.value)" class="w-24 text-xs text-right font-mono bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-pegadaian-500 rounded px-1.5 py-1" /></td>
        <td class="py-1.5 px-2"><input type="text" value="${escapeHtml(r.uangPinjaman)}" data-onchange="updateConvCell(${idx}, 'uangPinjaman', this.value)" class="w-24 text-xs text-right font-mono font-semibold bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-pegadaian-500 rounded px-1.5 py-1" /></td>
        <td class="py-1.5 px-2"><input type="text" value="${escapeHtml(r.sm)}" data-onchange="updateConvCell(${idx}, 'sm', this.value)" class="w-20 text-xs text-right font-mono bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-pegadaian-500 rounded px-1.5 py-1" /></td>
        <td class="py-2 px-2.5 whitespace-nowrap">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${phoneStatus.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}">
            ${escapeHtml(statusLabel)}
          </span>
        </td>
        ${hasBatas ? `
          <td class="py-1.5 px-2">
            ${PRESET_CONFIGS[getRowProductKey(r)]?.hasBatasAkhir ? `
              <input type="text" value="${escapeHtml(computedBatas)}" data-onchange="updateConvCell(${idx}, 'batasAkhirOverride', this.value)" class="w-24 text-xs font-semibold text-rose-700 bg-rose-50/50 hover:bg-white focus:bg-white border border-rose-200 focus:border-pegadaian-500 rounded px-1.5 py-1" />
            ` : `<span class="text-[11px] text-slate-400 px-1.5" title="Tabungan Emas tidak memakai batas akhir">—</span>`}
          </td>
        ` : ''}
        <td class="py-2 px-2.5 text-center">
          <button type="button" data-onclick="deleteConverterRow(${idx})" title="Hapus baris" class="text-rose-500 hover:text-rose-700 font-bold px-1.5 py-0.5 rounded hover:bg-rose-50 cursor-pointer">✕</button>
        </td>
      </tr>
    `;
  }).join('');
}

function updateConvCell(rowIndex, field, value) {
  if (!state.converter.rows[rowIndex]) return;
  state.converter.rows[rowIndex][field] = value.trim();
  renderConverterTable();
  scheduleSaveWorkspace(['converter']);
}

function deleteConverterRow(rowIndex) {
  state.converter.rows.splice(rowIndex, 1);
  renderConverterTable();
  scheduleSaveWorkspace(['converter']);
  showToast('Baris dihapus dari pratinjau.');
}

function clearConverterStagingUI(silent = false) {
  state.converter.fileNames = [];
  state.converter.rows = [];
  state.importedSheetHeaders = [];
  state.importedSheetRows = [];

  const pasteEl = document.getElementById('paste-textarea');
  if (pasteEl) pasteEl.value = '';

  updateActiveSourceBadge('', 0);
  const statusEl = document.getElementById('conv-file-status');
  if (statusEl) {
    statusEl.textContent = 'Unggah file PDF/Excel/CSV atau tempel data di atas. Klik "Lanjut ke Generator & Pengirim WA" untuk memindahkan data ke Halaman 2.';
  }
  renderConverterTable();
  if (!silent) {
    scheduleSaveWorkspace(['converter']);
    showToast('Tabel pratinjau Halaman 1 telah dikosongkan.');
  }
}

function clearConverterData() {
  clearConverterStagingUI(false);
}

function addEmptyConverterRow() {
  const nextNo = String(state.converter.rows.length + 1);
  state.converter.rows.push({
    no: nextNo,
    noSbg: '',
    noSbgSiscadu: '',
    rubrik: state.converter.targetType === 'emas' ? 'GTE' : 'KT',
    nama: '',
    alamat: '',
    telp: '',
    tglKredit: '',
    tglJatuhTempo: '',
    barangJaminan: state.converter.targetType === 'emas' ? 'TABUNGAN EMAS' : '',
    taksiran: '0',
    uangPinjaman: '0',
    sm: '0',
    batasAkhirOverride: '',
    pakaiHp2: 'Tidak',
    checklist: ''
  });
  renderConverterTable();
  scheduleSaveWorkspace(['converter']);
}

function buildConverterExportMatrix() {
  const headers = getConverterHeaders();
  const hasBatas = converterHasBatas();

  const matrix = [headers];
  state.converter.rows.forEach((r, idx) => {
    const computedBatas = computeConverterRowBatasAkhir(r);
    const phones = extractPhoneNumbers(r.telp);
    const phoneStatus = describePhoneStatus(phones);
    const statusLabel = phoneStatus.label;

    const baseRow = [
      idx + 1,
      r.noSbg,
      r.noSbgSiscadu || '',
      r.rubrik,
      r.nama,
      r.alamat,
      r.telp,
      r.tglKredit,
      r.tglJatuhTempo,
      r.barangJaminan,
      parseRupiahNumber(r.taksiran),
      parseRupiahNumber(r.uangPinjaman),
      parseRupiahNumber(r.sm),
      statusLabel
    ];

    if (hasBatas) {
      matrix.push([...baseRow, computedBatas, '', r.pakaiHp2 || 'Tidak', r.checklist || '']);
    } else {
      matrix.push([...baseRow, '', r.pakaiHp2 || 'Tidak', r.checklist || '']);
    }
  });

  return matrix;
}

function downloadConverterExcel() {
  if (state.converter.rows.length === 0) {
    showToast('Belum ada data di tabel pratinjau untuk diunduh.', 'warning');
    return;
  }
  if (typeof XLSX === 'undefined') {
    showToast('Library Excel belum siap.', 'error');
    return;
  }
  const matrix = buildConverterExportMatrix();
  const ws = XLSX.utils.aoa_to_sheet(matrix);
  const wb = XLSX.utils.book_new();
  const mixed = isConverterMixed();
  const label = mixed ? 'Jatuh Tempo Campuran' : PRESET_CONFIGS[state.converter.targetType].label;
  XLSX.utils.book_append_sheet(wb, ws, label);
  const todayTag = formatDateID(new Date());
  const fileTag = mixed ? 'CAMPURAN' : state.converter.targetType.toUpperCase();
  XLSX.writeFile(wb, `Data_Jatuh_Tempo_${fileTag}_${todayTag}.xlsx`);
  showToast('File Excel (.xlsx) berhasil diunduh!');
}

function downloadConverterCSV() {
  if (state.converter.rows.length === 0) {
    showToast('Belum ada data di tabel pratinjau untuk diunduh.', 'warning');
    return;
  }
  const matrix = buildConverterExportMatrix();
  const csvLines = matrix.map(row =>
    row.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')
  );
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Data_Jatuh_Tempo_${isConverterMixed() ? 'CAMPURAN' : state.converter.targetType.toUpperCase()}_${formatDateID(new Date())}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('File CSV berhasil diunduh!');
}

function transferConverterToSender() {
  if (state.converter.rows.length === 0) {
    if (state.groupedItems.length > 0) {
      switchMainTab('sender');
      showToast('Membuka Generator & Pengirim Pesan WA.', 'info');
    } else {
      showToast('Masukkan data nasabah terlebih dahulu (unggah PDF, Excel/CSV, atau tempel data).', 'warning');
    }
    return;
  }

  const matrix = buildConverterExportMatrix();
  const incomingRows = matrix.slice(1);
  const targetPreset = state.converter.targetType;

  const standardHeaders18 = [
    'No', 'No. Surat', 'No. Surat Siscadu', 'Rubrik', 'Nama', 'Alamat', 'Telp/HP.',
    'Tgl. Kredit', 'Tgl. Jatuh Tempo', 'Barang Jaminan', 'Taksiran',
    'Uang Pinjaman', 'SM', 'Status', 'Batas Akhir', 'Kirim', 'Pakai No HP Kedua?', 'Checklist'
  ];

  const normalizedIncoming = incomingRows.map(r => {
    if (r.length === 17) {
      return [...r.slice(0, 14), '', ...r.slice(14)];
    }
    return r;
  });

  // Bawa status checklist yang mungkin sudah terisi dari file Excel/CSV yang diunggah
  normalizedIncoming.forEach(r => {
    const chkVal = String(r[17] ?? '').trim().toLowerCase();
    if (chkVal && chkVal !== 'belum' && chkVal !== 'false' && chkVal !== '0' && chkVal !== 'tidak') {
      const namaNorm = String(r[4] ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
      const jtNorm = formatDateID(parseFlexibleDate(r[8])) || String(r[8] ?? '').trim();
      const phones = extractPhoneNumbers(r[6]);
      const pKey = phones[0]?.wa || 'NO_PHONE';
      const creditInfo = parseCreditNumberInfo(r[1]);
      const prodTag = creditInfo.productKey !== 'unknown' ? creditInfo.productKey : targetPreset;
      const gKey = `${namaNorm}|${pKey}|${jtNorm}|${prodTag}`;
      state.sentStatusMap[gKey] = chkVal.includes(':') ? chkVal : 'Terkirim';
    }
  });

  const isUntouchedDemo =
    state.sourceLabel === 'Data Contoh Simulasi' &&
    Object.keys(state.sentStatusMap).length === 0 &&
    Object.keys(state.phoneChoiceMap).length === 0 &&
    Object.keys(state.batasOverrideMap).length === 0;

  const incomingLabel = state.converter.fileNames.length > 0
    ? state.converter.fileNames.join(', ')
    : `Sumber Data (${PRESET_CONFIGS[targetPreset].label})`;

  let addedCount = 0;
  let skippedDuplicateCount = 0;

  if (state.rawRows.length === 0 || isUntouchedDemo) {
    state.rawHeaders = standardHeaders18;
    state.rawRows = normalizedIncoming;
    state.sourceLabel = incomingLabel;
    state.detectedPreset = targetPreset;
    addedCount = normalizedIncoming.length;

    // Pengaturan Batas Akhir hanya ada di Halaman 2: pertahankan pilihan petugas (Semua +N hari / Tgl tetap)
    const batasModeEl = document.getElementById('setting-batas-mode');
    const batasDaysEl = document.getElementById('setting-batas-days');
    const keptBatasMode = batasModeEl.value;
    const keptBatasDays = batasDaysEl.value;
    selectPreset(targetPreset, false);
    if (keptBatasMode === 'plus_days') batasDaysEl.value = keptBatasDays;
    handleBatasModeChange(true);
    autoDetectColumnMapping(standardHeaders18);
  } else {
    // Gabungkan (append) batch baru ke daftar nasabah yang sudah ada di Halaman 2 tanpa menimpa data lama
    const existingNormalized = normalizeExistingRowsTo18(state.rawHeaders, state.rawRows);
    const existingKeys = new Set(
      existingNormalized.map(r => `${String(r[1] ?? '').trim()}|${String(r[8] ?? '').trim()}`)
    );

    normalizedIncoming.forEach(row => {
      const dupKey = `${String(row[1] ?? '').trim()}|${String(row[8] ?? '').trim()}`;
      if (row[1] && existingKeys.has(dupKey)) {
        skippedDuplicateCount++;
      } else {
        existingNormalized.push(row);
        if (row[1]) existingKeys.add(dupKey);
        addedCount++;
      }
    });

    existingNormalized.forEach((r, idx) => {
      r[0] = idx + 1;
    });

    state.rawHeaders = standardHeaders18;
    state.rawRows = existingNormalized;
    if (state.sourceLabel && !state.sourceLabel.includes(incomingLabel)) {
      state.sourceLabel = `${state.sourceLabel} + ${incomingLabel}`;
    } else if (!state.sourceLabel) {
      state.sourceLabel = incomingLabel;
    }
    autoDetectColumnMapping(standardHeaders18);
  }

  // Otomatis kosongkan tabel pratinjau di Halaman 1 setelah dipindahkan ke Halaman 2
  clearConverterStagingUI(true);

  recomputeAndRender();
  switchMainTab('sender', true);
  scheduleSaveWorkspace(['main', 'dataset', 'converter']);

  if (skippedDuplicateCount > 0) {
    showToast(`Ditambahkan ${addedCount} baris baru (${skippedDuplicateCount} duplikat dilewati). Tabel Halaman 1 dikosongkan.`, 'success');
  } else {
    showToast(`Ditambahkan ${addedCount} data ke Generator WA (Total: ${state.rawRows.length} baris). Tabel Halaman 1 dikosongkan.`, 'success');
  }
}

function normalizeExistingRowsTo18(headers, rows) {
  const m = state.mapping;
  return rows.map((r, idx) => {
    if (headers.length === 18 && headers[14] === 'Batas Akhir') {
      return [...r];
    }
    return [
      idx + 1,
      m.noSbg >= 0 ? (r[m.noSbg] ?? '') : '',
      r[2] ?? '',
      r[3] ?? '',
      m.nama >= 0 ? (r[m.nama] ?? '') : '',
      m.alamat >= 0 ? (r[m.alamat] ?? '') : '',
      m.telp >= 0 ? (r[m.telp] ?? '') : '',
      r[7] ?? '',
      m.jatuhTempo >= 0 ? (r[m.jatuhTempo] ?? '') : '',
      r[9] ?? '',
      r[10] ?? 0,
      m.pinjaman >= 0 ? (r[m.pinjaman] ?? 0) : 0,
      r[12] ?? 0,
      r[13] ?? 'Siap Kirim',
      m.batasAkhir >= 0 ? (r[m.batasAkhir] ?? '') : '',
      '',
      m.pakaiHp2 >= 0 ? (r[m.pakaiHp2] ?? 'Tidak') : 'Tidak',
      m.checklist >= 0 ? (r[m.checklist] ?? '') : ''
    ];
  });
}

// ==================== PARSER EXCEL, CSV & COPY-PASTE (KE PRATINJAU HALAMAN 1) ====================
async function handleUploadedFile(file) {
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith('.pdf')) {
      await handleConverterPdfUpload([file]);
      return;
    }

    if (typeof XLSX === 'undefined') {
      showToast('Library pembaca Excel belum termuat.', 'error');
      return;
    }

    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const matrix = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });

    let headerRowIdx = 0;
    for (let i = 0; i < Math.min(10, matrix.length); i++) {
      const joined = matrix[i].map(c => String(c).toLowerCase()).join(' ');
      if (joined.includes('nama') && (joined.includes('surat') || joined.includes('sbg') || joined.includes('tempo') || joined.includes('telp'))) {
        headerRowIdx = i;
        break;
      }
    }

    const headers = matrix[headerRowIdx].map((h, i) => String(h || `Kolom ${i + 1}`).trim());
    const rows = matrix.slice(headerRowIdx + 1).filter(r => r.some(cell => String(cell ?? '').trim() !== ''));

    if (rows.length === 0) {
      showToast('File Excel/CSV kosong atau tidak memiliki baris data.', 'warning');
      return;
    }

    loadSheetToStagingPreview(headers, rows, file.name);
    showToast(`Berhasil memuat ${rows.length} baris dari ${file.name} ke pratinjau!`);
  } catch (err) {
    console.error(err);
    showToast(`Gagal memproses file: ${err.message || err}`, 'error');
  } finally {
    document.getElementById('file-input').value = '';
  }
}

function processPastedText() {
  const raw = document.getElementById('paste-textarea').value.trim();
  if (!raw) {
    showToast('Tempel data tabel terlebih dahulu.', 'warning');
    return;
  }

  const lines = raw.split(/\r?\n/).filter(l => l.trim() !== '');
  if (lines.length < 2) {
    showToast('Minimal harus ada 1 baris header dan 1 baris data.', 'warning');
    return;
  }

  const delimiter = lines[0].includes('\t') ? '\t' : (lines[0].includes(';') ? ';' : ',');
  const matrix = lines.map(line => line.split(delimiter).map(c => c.trim().replace(/^"|"$/g, '')));
  const headers = matrix[0];
  const rows = matrix.slice(1);

  loadSheetToStagingPreview(headers, rows, 'Data Tempelan (Copy-Paste)');
  showToast(`Berhasil memuat ${rows.length} baris dari teks tempelan ke pratinjau!`);
}

function mapSheetRowsToConverterRows(headers, rows, m) {
  return rows
    .map((r, idx) => {
      const nama = m.nama >= 0 ? String(r[m.nama] ?? '').trim() : '';
      const noSbg = m.noSbg >= 0 ? String(r[m.noSbg] ?? '').trim() : '';
      if (!nama && !noSbg) return null;

      const rawKredit = m.tglKredit >= 0 ? r[m.tglKredit] : '';
      const parsedKredit = parseFlexibleDate(rawKredit);
      const tglKredit = parsedKredit ? formatDateID(parsedKredit) : String(rawKredit ?? '').trim();

      const rawJt = m.jatuhTempo >= 0 ? r[m.jatuhTempo] : '';
      const parsedJt = parseFlexibleDate(rawJt);
      const tglJatuhTempo = parsedJt ? formatDateID(parsedJt) : String(rawJt ?? '').trim();

      const rawBatas = m.batasAkhir >= 0 ? r[m.batasAkhir] : '';
      const parsedBatas = parseFlexibleDate(rawBatas);
      const batasAkhirOverride = parsedBatas ? formatDateID(parsedBatas) : String(rawBatas ?? '').trim();

      const hp2Val = m.pakaiHp2 >= 0 ? String(r[m.pakaiHp2] ?? '').trim() : 'Tidak';
      const chkVal = m.checklist >= 0 ? String(r[m.checklist] ?? '').trim() : '';

      return {
        no: String(idx + 1),
        noSbg,
        noSbgSiscadu: '',
        rubrik: m.rubrik >= 0 ? String(r[m.rubrik] ?? '').trim() : '',
        nama,
        alamat: m.alamat >= 0 ? String(r[m.alamat] ?? '').trim() : '',
        telp: m.telp >= 0 ? String(r[m.telp] ?? '').trim() : '',
        tglKredit,
        tglJatuhTempo,
        barangJaminan: m.barangJaminan >= 0 ? String(r[m.barangJaminan] ?? '').trim() : '',
        taksiran: String(m.taksiran >= 0 ? parseRupiahNumber(r[m.taksiran]) : 0),
        uangPinjaman: String(m.pinjaman >= 0 ? parseRupiahNumber(r[m.pinjaman]) : 0),
        sm: String(m.sm >= 0 ? parseRupiahNumber(r[m.sm]) : 0),
        batasAkhirOverride,
        pakaiHp2: hp2Val || 'Tidak',
        checklist: chkVal
      };
    })
    .filter(Boolean);
}

function loadSheetToStagingPreview(headers, rows, sourceLabel) {
  state.importedSheetHeaders = headers;
  state.importedSheetRows = rows;

  autoDetectColumnMapping(headers);
  populateColumnMapperDropdowns();

  const mappedRows = mapSheetRowsToConverterRows(headers, rows, state.mapping);
  state.converter.fileNames = [sourceLabel];
  state.converter.rows = mappedRows;

  applyConverterProductDetection([sourceLabel]);
  updateActiveSourceBadge(sourceLabel, mappedRows.length);

  const statusEl = document.getElementById('conv-file-status');
  if (statusEl) {
    statusEl.textContent = `Berhasil memuat ${mappedRows.length} baris dari ${sourceLabel} • Klik "Lanjut ke Generator & Pengirim WA" untuk memindahkan ke Halaman 2.`;
  }

  renderConverterTable();
  scheduleSaveWorkspace(['converter']);
}

function autoDetectColumnMapping(headers) {
  const findIdx = (patterns) => {
    for (const pat of patterns) {
      const idx = headers.findIndex(h => pat.test(h.toLowerCase().trim()));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  state.mapping = {
    noSbg: findIdx([/^no\.?\s*surat$/, /^no\.?\s*sbg$/, /surat/, /sbg/]),
    rubrik: findIdx([/rubrik/]),
    nama: findIdx([/^nama/, /nasabah/]),
    alamat: findIdx([/alamat/]),
    telp: findIdx([/telp/, /hp/, /telepon/, /nomor\s*wa/]),
    tglKredit: findIdx([/tgl\.?\s*kredit/, /tanggal\s*kredit/]),
    jatuhTempo: findIdx([/jatuh\s*tempo/, /tgl\.?\s*jt/, /^jt$/]),
    barangJaminan: findIdx([/barang\s*jaminan/, /jaminan/, /agunan/]),
    taksiran: findIdx([/taksiran/]),
    pinjaman: findIdx([/uang\s*pinjaman/, /pokok\s*pinjaman/, /nominal\s*pinjaman/, /pinjaman/, /\bup\b/]),
    sm: findIdx([/^sm$/, /sewa\s*modal/]),
    batasAkhir: findIdx([/batas\s*akhir/, /batas/]),
    pakaiHp2: findIdx([/hp\s*kedua/, /hp\s*ke-?2/, /kedua/]),
    checklist: findIdx([/checklist/, /status\s*kirim/])
  };
}

function populateColumnMapperDropdowns() {
  const mapFields = [
    ['map-no-sbg', 'noSbg'],
    ['map-rubrik', 'rubrik'],
    ['map-nama', 'nama'],
    ['map-alamat', 'alamat'],
    ['map-telp', 'telp'],
    ['map-tgl-kredit', 'tglKredit'],
    ['map-jt', 'jatuhTempo'],
    ['map-bj', 'barangJaminan'],
    ['map-taksiran', 'taksiran'],
    ['map-pinjaman', 'pinjaman'],
    ['map-sm', 'sm'],
    ['map-batas', 'batasAkhir'],
    ['map-hp2', 'pakaiHp2'],
    ['map-checklist', 'checklist']
  ];

  const sourceHeaders = state.importedSheetHeaders.length > 0 ? state.importedSheetHeaders : state.rawHeaders;
  const optionsHtml = `<option value="-1">-- Tidak Ada --</option>` +
    sourceHeaders.map((h, i) => `<option value="${i}">${escapeHtml(h)}</option>`).join('');

  mapFields.forEach(([elId, key]) => {
    const el = document.getElementById(elId);
    if (!el) return;
    el.innerHTML = optionsHtml;
    el.value = String(state.mapping[key] ?? -1);
  });
}

function applyColumnMapping() {
  state.mapping = {
    noSbg: parseInt(document.getElementById('map-no-sbg').value, 10),
    rubrik: parseInt(document.getElementById('map-rubrik').value, 10),
    nama: parseInt(document.getElementById('map-nama').value, 10),
    alamat: parseInt(document.getElementById('map-alamat').value, 10),
    telp: parseInt(document.getElementById('map-telp').value, 10),
    tglKredit: parseInt(document.getElementById('map-tgl-kredit').value, 10),
    jatuhTempo: parseInt(document.getElementById('map-jt').value, 10),
    barangJaminan: parseInt(document.getElementById('map-bj').value, 10),
    taksiran: parseInt(document.getElementById('map-taksiran').value, 10),
    pinjaman: parseInt(document.getElementById('map-pinjaman').value, 10),
    sm: parseInt(document.getElementById('map-sm').value, 10),
    batasAkhir: parseInt(document.getElementById('map-batas').value, 10),
    pakaiHp2: parseInt(document.getElementById('map-hp2').value, 10),
    checklist: parseInt(document.getElementById('map-checklist').value, 10)
  };

  if (state.importedSheetHeaders.length > 0 && state.importedSheetRows.length > 0) {
    state.converter.rows = mapSheetRowsToConverterRows(state.importedSheetHeaders, state.importedSheetRows, state.mapping);
    applyConverterProductDetection(state.converter.fileNames);
    scheduleSaveWorkspace(['converter']);
  }
}

// Kosongkan daftar nasabah di Halaman 2 (dengan konfirmasi 2-klik)
function clearAllData() {
  const btn = document.getElementById('btn-clear-sender-data');
  if (!clearSenderConfirmPending) {
    clearSenderConfirmPending = true;
    if (btn) {
      btn.textContent = 'Klik Lagi untuk Hapus';
      btn.className = 'text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 px-3 py-2 rounded-xl transition cursor-pointer';
    }
    if (clearSenderConfirmTimer) clearTimeout(clearSenderConfirmTimer);
    clearSenderConfirmTimer = setTimeout(() => {
      clearSenderConfirmPending = false;
      if (btn) {
        btn.textContent = 'Kosongkan Daftar';
        btn.className = 'text-xs font-medium text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-2 rounded-xl transition cursor-pointer';
      }
    }, 3500);
    return;
  }

  clearSenderConfirmPending = false;
  if (clearSenderConfirmTimer) clearTimeout(clearSenderConfirmTimer);
  if (btn) {
    btn.textContent = 'Kosongkan Daftar';
    btn.className = 'text-xs font-medium text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-2 rounded-xl transition cursor-pointer';
  }

  state.rawHeaders = [];
  state.rawRows = [];
  state.sourceLabel = '';
  state.detectedPreset = null;
  state.groupedItems = [];
  state.phoneChoiceMap = {};
  state.batasOverrideMap = {};
  state.sentStatusMap = {};
  state.selectedGroupKey = null;

  recomputeAndRender();
  scheduleSaveWorkspace(['main', 'dataset']);
  showToast('Seluruh daftar nasabah di Generator WA telah dikosongkan.');
}

function loadDemoData(isSilent = false) {
  const today = new Date();
  const fmtOffset = (offsetDays) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offsetDays);
    return formatDateID(d);
  };

  const headers = [
    'No', 'No. Surat', 'No. Surat Siscadu', 'Rubrik', 'Nama', 'Alamat', 'Telp/HP.',
    'Tgl. Kredit', 'Tgl. Jatuh Tempo', 'Barang Jaminan', 'Taksiran',
    'Uang Pinjaman', 'SM', 'Status', 'Batas Akhir', 'Kirim', 'Pakai No HP Kedua?', 'Checklist'
  ];

  const rows = [
    [1, '1000126010000001', '9900000001', 'KT', 'NASABAH SIMULASI A', 'JL. CONTOH SIMULASI NO. 01', '081290001001 / 085790002002', fmtOffset(-120), fmtOffset(0), '1 BARANG JAMINAN CONTOH A', 6000000, 5000000, 60000, 'Siap Kirim', fmtOffset(3), '', 'Tidak', ''],
    [2, '1000126010000002', '9900000002', 'KT', 'NASABAH SIMULASI A', 'JL. CONTOH SIMULASI NO. 01', '081290001001 / 085790002002', fmtOffset(-120), fmtOffset(0), '1 BARANG JAMINAN CONTOH B', 9000000, 7500000, 90000, 'Siap Kirim', fmtOffset(3), '', 'Tidak', ''],
    [3, '1000126120000003', '9900000003', 'KF', 'NASABAH SIMULASI B', 'JL. CONTOH SIMULASI NO. 02', '081390003003', fmtOffset(-122), fmtOffset(-2), '1 BARANG JAMINAN CONTOH C', 4000000, 3500000, 42000, 'Siap Kirim', fmtOffset(13), '', 'Tidak', ''],
    [4, '1000126320000004', '9900000004', 'GTE', 'NASABAH SIMULASI C', 'JL. CONTOH SIMULASI NO. 03', '087890004004', fmtOffset(-118), fmtOffset(2), 'SALDO TABUNGAN EMAS', 5000000, 4000000, 48000, 'Siap Kirim', '', '', 'Tidak', ''],
    [5, '1000126010000005', '9900000005', 'KT', 'NASABAH SIMULASI D', 'JL. CONTOH SIMULASI NO. 04', '021-0000000', fmtOffset(-119), fmtOffset(1), '1 BARANG JAMINAN CONTOH E', 2500000, 2000000, 24000, 'Siap Kirim', fmtOffset(4), '', 'Tidak', '']
  ];

  if (isSilent) {
    state.rawHeaders = headers;
    state.rawRows = rows;
    state.sourceLabel = 'Data Contoh Simulasi';
    state.detectedPreset = 'kca';
    autoDetectColumnMapping(headers);
    recomputeAndRender();
  } else {
    loadSheetToStagingPreview(headers, rows, 'Data Contoh Simulasi');
    showToast('Data contoh simulasi dimuat ke pratinjau! Klik "Lanjut ke Generator & Pengirim WA" untuk memindahkannya.');
  }
}

function downloadBlankTemplateFix() {
  if (typeof XLSX === 'undefined') {
    showToast('Library Excel belum siap.', 'error');
    return;
  }
  const wb = XLSX.utils.book_new();
  const headers18 = [
    'No', 'No. Surat', 'No. Surat Siscadu', 'Rubrik', 'Nama', 'Alamat', 'Telp/HP.',
    'Tgl. Kredit', 'Tgl. Jatuh Tempo', 'Barang Jaminan', 'Taksiran',
    'Uang Pinjaman', 'SM', 'Status', 'Batas Akhir', 'Kirim', 'Pakai No HP Kedua?', 'Checklist'
  ];
  const headers17 = [
    'No', 'No. Surat', 'No. Surat Siscadu', 'Rubrik', 'Nama', 'Alamat', 'Telp/HP.',
    'Tgl. Kredit', 'Tgl. Jatuh Tempo', 'Barang Jaminan', 'Taksiran',
    'Uang Pinjaman', 'SM', 'Status', 'Kirim', 'Pakai No HP Kedua?', 'Checklist'
  ];

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers18]), 'Gadai KCA');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers18]), 'Gadai Fleksi');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers17]), 'Gadai Tabungan Emas');

  XLSX.writeFile(wb, 'Template_Pegadaian_3_Produk.xlsx');
  showToast('Template kosong 3 produk berhasil diunduh!');
}

// ==================== HALAMAN 2: PRESET & TEMPLATE EDITOR ====================
function updatePresetUI(presetKey) {
  ['kca', 'fleksi', 'emas'].forEach(k => {
    const btn = document.getElementById(`preset-btn-${k}`);
    if (!btn) return;
    if (k === presetKey) {
      btn.className = 'text-left p-2.5 rounded-xl border-2 border-pegadaian-600 bg-pegadaian-50/70 transition cursor-pointer';
    } else {
      btn.className = 'text-left p-2.5 rounded-xl border border-slate-200 hover:border-pegadaian-400 bg-white transition cursor-pointer';
    }
  });

  const cfg = PRESET_CONFIGS[presetKey];
  const chipBatas = document.getElementById('chip-batas-akhir');
  const senderBatas = document.getElementById('sender-batas-container');
  if (cfg && !cfg.hasBatasAkhir) {
    if (chipBatas) chipBatas.classList.add('hidden');
    if (senderBatas) senderBatas.classList.add('opacity-40', 'pointer-events-none');
  } else {
    if (chipBatas) chipBatas.classList.remove('hidden');
    if (senderBatas) senderBatas.classList.remove('opacity-40', 'pointer-events-none');
  }
}

function selectPreset(presetKey, overwriteEditor = true) {
  if (!PRESET_CONFIGS[presetKey]) return;
  state.activePreset = presetKey;
  updatePresetUI(presetKey);

  const cfg = PRESET_CONFIGS[presetKey];
  if (overwriteEditor) {
    document.getElementById('template-editor').value = cfg.template;
  }
  if (cfg.hasBatasAkhir) {
    document.getElementById('setting-batas-days').value = cfg.defaultBatasDays;
  }

  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
}

function insertVariable(varTag) {
  const editor = document.getElementById('template-editor');
  const start = editor.selectionStart || 0;
  const end = editor.selectionEnd || 0;
  const text = editor.value;
  editor.value = text.substring(0, start) + varTag + text.substring(end);
  editor.focus();
  editor.selectionStart = editor.selectionEnd = start + varTag.length;
  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
}

function copyTemplateCode() {
  const payload = {
    cabang: document.getElementById('input-cabang').value,
    activePreset: state.activePreset,
    template: document.getElementById('template-editor').value,
    sapaan: document.getElementById('setting-sapaan').value,
    batasMode: document.getElementById('setting-batas-mode').value,
    batasDays: document.getElementById('setting-batas-days').value
  };
  copyTextToClipboard(JSON.stringify(payload, null, 2), 'Kode konfigurasi template disalin ke clipboard!');
}

function exportTemplateJSON() {
  const payload = {
    cabang: document.getElementById('input-cabang').value,
    activePreset: state.activePreset,
    template: document.getElementById('template-editor').value,
    sapaan: document.getElementById('setting-sapaan').value,
    batasMode: document.getElementById('setting-batas-mode').value,
    batasDays: document.getElementById('setting-batas-days').value
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Template_WA_Pegadaian_${state.activePreset.toUpperCase()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('File konfigurasi template (.json) diunduh!');
}

function handleImportTemplateJSON(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const data = JSON.parse(ev.target.result);
      if (data.cabang) document.getElementById('input-cabang').value = data.cabang;
      if (data.activePreset && PRESET_CONFIGS[data.activePreset]) {
        state.activePreset = data.activePreset;
        updatePresetUI(data.activePreset);
      }
      if (data.template) document.getElementById('template-editor').value = data.template;
      if (data.sapaan) document.getElementById('setting-sapaan').value = data.sapaan;
      if (data.batasMode) {
        document.getElementById('setting-batas-mode').value = data.batasMode;
        handleBatasModeChange(true);
      }
      if (data.batasDays !== undefined) document.getElementById('setting-batas-days').value = data.batasDays;

      recomputeAndRender();
      scheduleSaveWorkspace(['main']);
      showToast('Konfigurasi template .JSON berhasil dimuat!');
    } catch (err) {
      showToast('File .JSON tidak valid.', 'error');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

// ==================== CORE GROUPING, MESSAGE RENDERING & SORTING ====================
function isDefaultPresetTemplate(tplText) {
  const normalized = String(tplText || '').trim();
  return Object.values(PRESET_CONFIGS).some(cfg => cfg.template.trim() === normalized);
}

function recomputeAndRender() {
  const m = state.mapping;
  const shouldMerge = document.getElementById('setting-merge-credits')?.checked ?? true;
  const presetCfg = PRESET_CONFIGS[state.activePreset] || PRESET_CONFIGS.kca;
  const cabang = document.getElementById('input-cabang')?.value.trim() || 'Pegadaian';
  const templateStr = document.getElementById('template-editor')?.value || presetCfg.template;
  const sapaan = getAutoSapaan();

  const batasMode = document.getElementById('setting-batas-mode')?.value || 'from_file';
  const batasDays = parseInt(document.getElementById('setting-batas-days')?.value || String(presetCfg.defaultBatasDays), 10) || 0;
  const fixedDateRaw = document.getElementById('setting-batas-date')?.value || '';
  const fixedDateFormatted = fixedDateRaw ? formatDateID(parseFlexibleDate(fixedDateRaw)) : '';

  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();

  const groups = [];
  const groupMap = new Map();

  state.rawRows.forEach((row, rowIdx) => {
    const namaRaw = m.nama >= 0 ? String(row[m.nama] ?? '').trim() : '';
    if (!namaRaw) return;

    const noSbg = m.noSbg >= 0 ? String(row[m.noSbg] ?? '').trim() : '-';
    const alamat = m.alamat >= 0 ? String(row[m.alamat] ?? '').trim() : '';
    const telpRaw = m.telp >= 0 ? String(row[m.telp] ?? '').trim() : '';
    const jtRaw = m.jatuhTempo >= 0 ? row[m.jatuhTempo] : '';
    const jtDate = parseFlexibleDate(jtRaw);
    const jtFormatted = jtDate ? formatDateID(jtDate) : String(jtRaw ?? '').trim();
    const jtLongFormatted = jtDate ? formatDateLongID(jtDate) : formatDateLongID(jtFormatted);
    const pinjamanVal = m.pinjaman >= 0 ? parseRupiahNumber(row[m.pinjaman]) : 0;
    const batasFileRaw = m.batasAkhir >= 0 ? row[m.batasAkhir] : '';
    const batasFileDate = parseFlexibleDate(batasFileRaw);
    const batasFileFormatted = batasFileDate ? formatDateID(batasFileDate) : String(batasFileRaw ?? '').trim();

    const phones = extractPhoneNumbers(telpRaw);
    const primaryWa = phones[0]?.wa || 'NO_PHONE';
    const normNama = namaRaw.toUpperCase().replace(/\s+/g, ' ');
    const creditInfo = parseCreditNumberInfo(noSbg);
    const prodTag = creditInfo.productKey !== 'unknown' ? creditInfo.productKey : state.activePreset;

    const gKey = shouldMerge
      ? `${normNama}|${primaryWa}|${jtFormatted}|${prodTag}`
      : `ROW_${rowIdx}|${normNama}|${noSbg}`;

    if (!groupMap.has(gKey)) {
      if (state.phoneChoiceMap[gKey] === undefined && m.pakaiHp2 >= 0) {
        const hp2Flag = String(row[m.pakaiHp2] ?? '').trim().toLowerCase();
        if (hp2Flag === 'ya' || hp2Flag === 'yes' || hp2Flag === 'true' || hp2Flag === '1') {
          state.phoneChoiceMap[gKey] = 1;
        }
      }

      const newGroup = {
        key: gKey,
        originalIndex: groups.length,
        nama: namaRaw,
        alamat,
        telpRaw,
        phones,
        jtDate,
        jtTime: jtDate ? jtDate.getTime() : Number.MAX_SAFE_INTEGER,
        jtFormatted,
        jtLongFormatted,
        batasFileFormatted,
        productKey: creditInfo.productKey,
        productCode: creditInfo.productCode,
        productLabel: creditInfo.productLabel,
        credits: [],
        totalPinjaman: 0
      };
      groupMap.set(gKey, newGroup);
      groups.push(newGroup);
    }

    const grp = groupMap.get(gKey);
    grp.credits.push({
      noSbg,
      pinjaman: pinjamanVal,
      creditInfo
    });
    grp.totalPinjaman += pinjamanVal;
  });

  groups.forEach((grp) => {
    // Pilihan manual (Pakai HP ke-2) diutamakan; jika belum dipilih, otomatis pakai nomor pertama yang bisa dikirim.
    const explicitChoice = state.phoneChoiceMap[grp.key];
    let choiceIdx = 0;
    if (explicitChoice === 1 && grp.phones.length > 1) choiceIdx = 1;
    else if (explicitChoice !== 0) {
      const autoIdx = grp.phones.findIndex(isPhoneSendable);
      choiceIdx = autoIdx >= 0 ? autoIdx : 0;
    }
    const activePhoneObj = grp.phones[choiceIdx] || grp.phones[0] || null;
    grp.activePhone = activePhoneObj;
    grp.activePhoneIdx = activePhoneObj ? grp.phones.indexOf(activePhoneObj) : -1;
    grp.noWaDate = activePhoneObj ? (state.noWaMap[activePhoneObj.wa] || '') : '';
    grp.isValidMobile = isPhoneSendable(activePhoneObj);
    grp.phoneProblem = !activePhoneObj
      ? 'Nomor kosong'
      : grp.noWaDate
        ? `Tidak terdaftar WA (ditandai ${grp.noWaDate})`
        : (activePhoneObj.issue || '');
    grp.phoneWarnings = activePhoneObj && activePhoneObj.warn ? [activePhoneObj.warn] : [];

    let diffDays = null;
    let statusJtText = 'akan jatuh tempo pada tanggal';
    if (grp.jtDate) {
      diffDays = Math.round((grp.jtTime - todayMidnight) / 86400000);
      if (diffDays < 0) {
        statusJtText = 'telah jatuh tempo pada tanggal';
      } else if (diffDays === 0) {
        statusJtText = 'jatuh tempo hari ini tanggal';
      } else {
        statusJtText = 'akan jatuh tempo pada tanggal';
      }
    }
    grp.diffDays = diffDays;

    let batasAkhirStr = '';
    if (state.batasOverrideMap[grp.key]) {
      const parsedOverride = parseFlexibleDate(state.batasOverrideMap[grp.key]);
      batasAkhirStr = parsedOverride ? formatDateID(parsedOverride) : state.batasOverrideMap[grp.key];
    } else if (batasMode === 'fixed_date' && fixedDateFormatted) {
      batasAkhirStr = fixedDateFormatted;
    } else if (batasMode === 'plus_days') {
      batasAkhirStr = addDaysToDateStr(grp.jtFormatted, batasDays);
    } else {
      batasAkhirStr = grp.batasFileFormatted || addDaysToDateStr(grp.jtFormatted, batasDays);
    }
    // Tabungan Emas tidak memakai batas akhir pembayaran
    if (grp.productKey && PRESET_CONFIGS[grp.productKey] && !PRESET_CONFIGS[grp.productKey].hasBatasAkhir) {
      batasAkhirStr = '';
    }
    grp.batasAkhir = batasAkhirStr;

    // Susun {DaftarKredit} dengan label No. Surat tanpa menotalkan Uang Pinjaman
    let daftarKreditStr = '';
    if (grp.credits.length === 1) {
      const c = grp.credits[0];
      daftarKreditStr = `• No. Surat: *${c.noSbg}* — Uang Pinjaman: *${formatRupiah(c.pinjaman)}*`;
    } else {
      daftarKreditStr = grp.credits
        .map((c, idx) => `${idx + 1}. No. Surat: *${c.noSbg}* — Uang Pinjaman: *${formatRupiah(c.pinjaman)}*`)
        .join('\n');
    }

    const grpPresetCfg = (grp.productKey && PRESET_CONFIGS[grp.productKey])
      ? PRESET_CONFIGS[grp.productKey]
      : presetCfg;
    const effectiveTemplate = (grp.productKey && PRESET_CONFIGS[grp.productKey] && isDefaultPresetTemplate(templateStr))
      ? PRESET_CONFIGS[grp.productKey].template
      : templateStr;

    const finalMessage = effectiveTemplate
      .replace(/\{Sapaan\}/gi, sapaan)
      .replace(/\{Nama\}/gi, grp.nama)
      .replace(/\{Unit\}/gi, cabang)
      .replace(/\{Produk\}/gi, grpPresetCfg.productText)
      .replace(/\{StatusJT\}/gi, statusJtText)
      .replace(/\{JatuhTempo\}/gi, grp.jtLongFormatted || grp.jtFormatted || '-')
      .replace(/\{BatasAkhir\}/gi, batasAkhirStr || '-')
      .replace(/\{DaftarKredit\}/gi, daftarKreditStr);

    grp.message = finalMessage;
    grp.waUrl = grp.isValidMobile
      ? `https://wa.me/${activePhoneObj.wa}?text=${encodeURIComponent(finalMessage)}`
      : '#';
  });

  // Peringatan: satu nomor dipakai beberapa nasabah berbeda
  const namesByWa = new Map();
  groups.forEach((grp) => {
    if (!grp.activePhone || !grp.activePhone.isMobile) return;
    const nm = String(grp.nama).toUpperCase().replace(/\s+/g, ' ').trim();
    if (!namesByWa.has(grp.activePhone.wa)) namesByWa.set(grp.activePhone.wa, new Set());
    namesByWa.get(grp.activePhone.wa).add(nm);
  });
  groups.forEach((grp) => {
    if (!grp.activePhone || !grp.activePhone.isMobile) return;
    const n = namesByWa.get(grp.activePhone.wa)?.size || 0;
    if (n > 1) grp.phoneWarnings.push(`Nomor dipakai ${n} nasabah berbeda`);
  });

  state.groupedItems = groups;

  if (groups.length === 0) {
    state.selectedGroupKey = null;
  } else if (!state.selectedGroupKey || !groups.some(g => g.key === state.selectedGroupKey)) {
    state.selectedGroupKey = groups[0].key;
  }

  updateSummaryStats();
  renderTable();
  renderPreview();
}

function updateSummaryStats() {
  const total = state.groupedItems.length;
  let sentCount = 0;
  let invalidCount = 0;
  let readyCount = 0;

  state.groupedItems.forEach(g => {
    if (!g.isValidMobile) {
      invalidCount++;
    } else if (state.sentStatusMap[g.key]) {
      sentCount++;
    } else {
      readyCount++;
    }
  });

  document.getElementById('stat-total').textContent = total;
  document.getElementById('stat-ready').textContent = readyCount;
  document.getElementById('stat-sent').textContent = sentCount;
  document.getElementById('stat-invalid').textContent = invalidCount;
  document.getElementById('nav-badge-count').textContent = total;
}

function renderTable() {
  const tbody = document.getElementById('nasabah-tbody');
  const query = (document.getElementById('search-input')?.value || '').trim().toLowerCase();
  const statusFilter = document.getElementById('filter-status')?.value || 'all';
  const produkFilter = document.getElementById('filter-produk')?.value || 'all';
  const sortMode = document.getElementById('sort-jatuh-tempo')?.value || 'default';
  const hasBatas = PRESET_CONFIGS[state.activePreset]?.hasBatasAkhir ?? true;

  const sortIcon = document.getElementById('jt-sort-icon');
  if (sortIcon) {
    if (sortMode === 'jt_asc') {
      sortIcon.textContent = '↑';
      sortIcon.className = 'text-[11px] font-bold text-pegadaian-700';
    } else if (sortMode === 'jt_desc') {
      sortIcon.textContent = '↓';
      sortIcon.className = 'text-[11px] font-bold text-pegadaian-700';
    } else if (sortMode === 'jt_nearest_today') {
      sortIcon.textContent = '◎';
      sortIcon.className = 'text-[11px] font-bold text-pegadaian-700';
    } else {
      sortIcon.textContent = '⇅';
      sortIcon.className = 'text-[10px] text-slate-400';
    }
  }

  let filtered = state.groupedItems.filter(g => {
    const isSent = Boolean(state.sentStatusMap[g.key]);
    if (statusFilter === 'ready' && (isSent || !g.isValidMobile)) return false;
    if (statusFilter === 'sent' && !isSent) return false;
    if (statusFilter === 'merged' && g.credits.length <= 1) return false;
    if (statusFilter === 'invalid' && g.isValidMobile) return false;

    if (produkFilter !== 'all') {
      const matchesProduct = g.productKey === produkFilter ||
        g.credits.some(c => c.creditInfo && c.creditInfo.productKey === produkFilter);
      if (!matchesProduct) return false;
    }

    if (query) {
      const sbgAll = g.credits.map(c => c.noSbg).join(' ').toLowerCase();
      const phoneAll = g.phones.map(p => p.display + ' ' + p.wa).join(' ').toLowerCase();
      const match = g.nama.toLowerCase().includes(query) ||
        sbgAll.includes(query) ||
        phoneAll.includes(query) ||
        g.jtFormatted.toLowerCase().includes(query) ||
        (g.jtLongFormatted || '').toLowerCase().includes(query);
      if (!match) return false;
    }
    return true;
  });

  if (sortMode === 'jt_asc') {
    filtered = [...filtered].sort((a, b) => a.jtTime - b.jtTime || a.originalIndex - b.originalIndex);
  } else if (sortMode === 'jt_desc') {
    filtered = [...filtered].sort((a, b) => {
      const aVal = a.jtTime === Number.MAX_SAFE_INTEGER ? -Number.MAX_SAFE_INTEGER : a.jtTime;
      const bVal = b.jtTime === Number.MAX_SAFE_INTEGER ? -Number.MAX_SAFE_INTEGER : b.jtTime;
      return bVal - aVal || a.originalIndex - b.originalIndex;
    });
  } else if (sortMode === 'jt_nearest_today') {
    filtered = [...filtered].sort((a, b) => {
      const distA = a.diffDays === null ? 999999 : Math.abs(a.diffDays);
      const distB = b.diffDays === null ? 999999 : Math.abs(b.diffDays);
      if (distA !== distB) return distA - distB;
      const prefA = (a.diffDays !== null && a.diffDays >= 0) ? 0 : 1;
      const prefB = (b.diffDays !== null && b.diffDays >= 0) ? 0 : 1;
      return prefA - prefB || a.originalIndex - b.originalIndex;
    });
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="py-10 px-4 text-center text-slate-400 text-xs">
          ${state.groupedItems.length === 0
            ? 'Belum ada data nasabah. Tambahkan data di Halaman 1 (1. Sumber Data Nasabah) lalu klik "Lanjut ke Generator & Pengirim WA".'
            : 'Tidak ada data nasabah yang sesuai dengan filter saat ini.'}
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(g => {
    const isSelected = g.key === state.selectedGroupKey;
    const sentTime = state.sentStatusMap[g.key];
    const isSent = Boolean(sentTime);
    const hasSecondPhone = g.phones.length > 1;
    const usingSecond = hasSecondPhone && g.activePhoneIdx === 1;

    let rowBg = 'hover:bg-slate-50';
    if (isSelected) rowBg = 'bg-pegadaian-50/80';
    else if (isSent) rowBg = 'bg-blue-50/30 hover:bg-blue-50/50';

    let jtBadgeHtml = '';
    if (g.diffDays !== null) {
      if (g.diffDays < 0) {
        jtBadgeHtml = `<span class="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">Lewat ${Math.abs(g.diffDays)} hari</span>`;
      } else if (g.diffDays === 0) {
        jtBadgeHtml = `<span class="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">Hari ini</span>`;
      } else {
        jtBadgeHtml = `<span class="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">H-${g.diffDays}</span>`;
      }
    }

    const formatProductPill = (info) => {
      if (!info || !info.productCode) return '';
      let colorCls = 'bg-slate-100 text-slate-600 border-slate-200';
      if (info.productKey === 'kca') colorCls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
      if (info.productKey === 'fleksi') colorCls = 'bg-sky-50 text-sky-700 border-sky-200';
      if (info.productKey === 'emas') colorCls = 'bg-amber-50 text-amber-800 border-amber-200';
      return `<span class="inline-block font-sans text-[10px] font-semibold px-1.5 py-0.2 rounded border ${colorCls}">${escapeHtml(info.productLabel)} (${escapeHtml(info.productCode)})</span>`;
    };

    const creditLinesHtml = g.credits.length > 1
      ? g.credits.map(c => `
          <div class="text-[11px] text-slate-500 mt-0.5 font-mono flex flex-wrap items-center gap-1.5">
            <span>No. Surat: ${escapeHtml(c.noSbg)}</span>
            ${formatProductPill(c.creditInfo)}
            <span class="font-sans font-semibold text-pegadaian-700">• Uang Pinjaman: ${formatRupiah(c.pinjaman)}</span>
          </div>
        `).join('')
      : `
          <div class="text-[11px] text-slate-500 mt-0.5 font-mono flex flex-wrap items-center gap-1.5">
            <span>No. Surat: ${escapeHtml(g.credits[0]?.noSbg || '-')}</span>
            ${formatProductPill(g.credits[0]?.creditInfo)}
          </div>
          <div class="text-[11px] font-semibold text-pegadaian-700 mt-0.5">
            Uang Pinjaman: ${formatRupiah(g.credits[0]?.pinjaman || 0)}
          </div>
        `;

    const showRowBatas = g.productKey === 'emas' ? false : (g.productKey === 'kca' || g.productKey === 'fleksi' ? true : hasBatas);

    return `
      <tr data-key="${escapeHtml(g.key)}" data-onclick="selectNasabah(this.dataset.key)" class="${rowBg} transition cursor-pointer">
        <!-- Checklist -->
        <td class="py-3 px-3 text-center align-top" data-onclick="event.stopPropagation()">
          <input
            type="checkbox"
            ${isSent ? 'checked' : ''}
            data-key="${escapeHtml(g.key)}" data-onchange="toggleChecklist(this.dataset.key, this.checked)"
            class="w-4 h-4 text-pegadaian-600 rounded border-slate-300 focus:ring-pegadaian-500 cursor-pointer mt-0.5"
          />
          ${isSent ? `<div class="text-[9px] text-blue-600 font-semibold mt-0.5 leading-tight">${escapeHtml(sentTime)}</div>` : ''}
        </td>

        <!-- Nasabah & Kredit -->
        <td class="py-3 px-3 align-top">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="font-bold text-slate-800 ${isSent ? 'line-through text-slate-500' : ''}">${escapeHtml(g.nama)}</span>
            ${g.credits.length > 1 ? `
              <span class="text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded-full">
                ${g.credits.length} Kredit Digabung
              </span>
            ` : ''}
          </div>
          ${creditLinesHtml}
        </td>

        <!-- Nomor WA -->
        <td class="py-3 px-3 align-top" data-onclick="event.stopPropagation()">
          ${g.activePhone ? `
            <div class="font-mono text-xs font-semibold ${g.isValidMobile ? 'text-slate-700' : 'text-amber-700'}">
              ${escapeHtml(g.activePhone.display)}
            </div>
            ${g.phoneProblem ? `<div class="text-[10px] text-amber-600 font-medium leading-tight mt-0.5">${escapeHtml(g.phoneProblem)}</div>` : ''}
            ${g.phoneWarnings.map(w => `<div class="text-[10px] text-slate-500 leading-tight mt-0.5">⚠ ${escapeHtml(w)}</div>`).join('')}
            ${g.activePhone.isMobile ? `
              <button
                type="button"
                data-key="${escapeHtml(g.key)}" data-onclick="toggleNoWa(this.dataset.key)"
                title="${g.noWaDate ? 'Hapus tanda: nomor ini ternyata terdaftar WhatsApp' : 'Tandai jika WhatsApp menyatakan nomor ini tidak terdaftar. Tanda diingat untuk laporan berikutnya.'}"
                class="mt-1 text-[10px] font-semibold ${g.noWaDate ? 'text-pegadaian-700 bg-pegadaian-50 border-pegadaian-200' : 'text-slate-500 bg-white border-slate-200 hover:text-rose-600 hover:border-rose-200'} border rounded px-1.5 py-0.5 cursor-pointer"
              >${g.noWaDate ? 'Batalkan tanda' : 'Tidak ada WA'}</button>
            ` : ''}
            ${hasSecondPhone ? `
              <label class="inline-flex items-center gap-1 mt-1 text-[10px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded cursor-pointer">
                <input
                  type="checkbox"
                  ${usingSecond ? 'checked' : ''}
                  data-key="${escapeHtml(g.key)}" data-onchange="toggleSecondPhone(this.dataset.key, this.checked)"
                  class="w-3 h-3 text-pegadaian-600 rounded"
                />
                <span>Pakai HP ke-2</span>
              </label>
            ` : ''}
          ` : `<span class="text-[11px] text-rose-500 font-medium">Kosong</span>`}
        </td>

        <!-- Jatuh Tempo & Batas Akhir -->
        <td class="py-3 px-3 align-top whitespace-nowrap" data-onclick="event.stopPropagation()">
          <div class="font-semibold text-slate-800">${escapeHtml(g.jtLongFormatted || g.jtFormatted || '-')}</div>
          <div class="mt-0.5">${jtBadgeHtml}</div>
          ${showRowBatas ? `
            <div class="mt-1.5 flex items-center gap-1">
              <span class="text-[10px] text-slate-400">Batas:</span>
              <input
                type="text"
                value="${escapeHtml(g.batasAkhir)}"
                data-key="${escapeHtml(g.key)}" data-onchange="updateRowBatasAkhir(this.dataset.key, this.value)"
                class="w-24 text-[10px] font-semibold text-rose-700 bg-rose-50/60 border border-rose-200 rounded px-1.5 py-0.5 focus:bg-white focus:border-pegadaian-500"
              />
            </div>
          ` : ''}
        </td>

        <!-- Aksi Kirim -->
        <td class="py-3 px-4 text-right align-top whitespace-nowrap" data-onclick="event.stopPropagation()">
          <div class="inline-flex flex-col sm:flex-row items-end sm:items-center gap-1.5">
            <button
              type="button"
              data-key="${escapeHtml(g.key)}" data-onclick="copyMessageByKey(this.dataset.key)"
              class="text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
            >
              Salin
            </button>
            ${g.isValidMobile ? `
              <a
                href="${escapeHtml(g.waUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                data-key="${escapeHtml(g.key)}" data-onclick="handleRowSendClick(event, this.dataset.key)"
                class="inline-flex items-center gap-1 text-[11px] font-semibold text-white ${isSent ? 'bg-blue-600 hover:bg-blue-700' : 'bg-pegadaian-600 hover:bg-pegadaian-700'} px-3 py-1.5 rounded-lg shadow-xs transition"
              >
                <span>${isSent ? 'Kirim Ulang' : 'Kirim WA'}</span>
              </a>
            ` : `
              <span class="text-[11px] font-medium text-slate-400 bg-slate-100 px-2.5 py-1.5 rounded-lg">${g.noWaDate ? 'Tidak Ada WA' : 'No. Tidak Valid'}</span>
            `}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function formatWhatsAppBubbleHtml(rawText) {
  let safe = escapeHtml(rawText);
  safe = safe.replace(/\*([^*]+)\*/g, '<strong>$1</strong>');
  safe = safe.replace(/_([^_]+)_/g, '<em>$1</em>');
  safe = safe.replace(/\n/g, '<br />');
  return safe;
}

function renderPreview() {
  const grp = state.groupedItems.find(g => g.key === state.selectedGroupKey) || null;
  const avatarEl = document.getElementById('preview-avatar');
  const nameEl = document.getElementById('preview-recipient-name');
  const phoneEl = document.getElementById('preview-recipient-phone');
  const bubbleEl = document.getElementById('preview-bubble-text');
  const timeEl = document.getElementById('preview-time');
  const sendBtn = document.getElementById('preview-btn-send');

  const now = new Date();
  timeEl.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} ✓✓`;

  if (!grp) {
    avatarEl.textContent = 'PG';
    nameEl.textContent = 'Pratinjau Pesan WhatsApp';
    phoneEl.textContent = 'Belum ada nasabah terpilih';
    bubbleEl.innerHTML = 'Silakan masukkan data nasabah di Halaman 1 (<strong>1. Sumber Data Nasabah</strong>) lalu klik <strong>"Lanjut ke Generator &amp; Pengirim WA"</strong>.';
    sendBtn.href = '#';
    sendBtn.classList.add('opacity-50', 'pointer-events-none');
    const noWaBtnEmpty = document.getElementById('preview-btn-nowa');
    if (noWaBtnEmpty) noWaBtnEmpty.disabled = true;
    return;
  }

  const initials = grp.nama
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0].toUpperCase())
    .join('') || 'PG';

  avatarEl.textContent = initials;
  nameEl.textContent = grp.nama;
  const chatArea = document.getElementById('preview-chat-area');
  if (chatArea && state.lastPreviewKey !== grp.key) {
    chatArea.scrollTop = 0;
    state.lastPreviewKey = grp.key;
  }

  phoneEl.textContent = grp.activePhone
    ? `${grp.activePhone.display}${grp.phoneProblem ? ' · ' + grp.phoneProblem : ''}`
    : 'Nomor telepon kosong';

  const noWaBtn = document.getElementById('preview-btn-nowa');
  if (noWaBtn) {
    const canMark = Boolean(grp.activePhone && grp.activePhone.isMobile);
    noWaBtn.disabled = !canMark;
    noWaBtn.textContent = grp.noWaDate ? 'Batalkan Tanda' : 'Tidak Ada WA';
  }

  bubbleEl.innerHTML = formatWhatsAppBubbleHtml(grp.message);

  if (grp.isValidMobile) {
    sendBtn.href = grp.waUrl;
    sendBtn.classList.remove('opacity-50', 'pointer-events-none');
  } else {
    sendBtn.href = '#';
    sendBtn.classList.add('opacity-50', 'pointer-events-none');
  }
}

// ==================== USER INTERACTIONS HALAMAN 2 ====================
function handleProdukFilterChange() {
  const val = document.getElementById('filter-produk')?.value || 'all';
  if (val !== 'all' && PRESET_CONFIGS[val]) {
    const editorText = document.getElementById('template-editor')?.value || '';
    selectPreset(val, isDefaultPresetTemplate(editorText));
  } else {
    renderTable();
  }
  scheduleSaveWorkspace(['main']);
}

function toggleJatuhTempoSort() {
  const select = document.getElementById('sort-jatuh-tempo');
  if (!select) return;
  if (select.value === 'jt_asc') {
    select.value = 'jt_desc';
  } else if (select.value === 'jt_desc') {
    select.value = 'default';
  } else {
    select.value = 'jt_asc';
  }
  renderTable();
  scheduleSaveWorkspace(['main']);
}

function selectNasabah(key) {
  state.selectedGroupKey = key;
  renderTable();
  renderPreview();
  scheduleSaveWorkspace(['main']);
}

function toggleSecondPhone(key, useSecond) {
  state.phoneChoiceMap[key] = useSecond ? 1 : 0;
  state.selectedGroupKey = key;
  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
  showToast(useSecond ? 'Beralih ke Nomor HP ke-2.' : 'Menggunakan Nomor HP ke-1.');
}

function updateRowBatasAkhir(key, newVal) {
  state.batasOverrideMap[key] = newVal.trim();
  state.selectedGroupKey = key;
  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
}

function toggleChecklist(key, isChecked) {
  if (isChecked) {
    const now = new Date();
    state.sentStatusMap[key] = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  } else {
    delete state.sentStatusMap[key];
  }
  updateSummaryStats();
  renderTable();
  scheduleSaveWorkspace(['main']);
  if (isChecked) maybeShowClearPrompt();
}

function toggleNoWa(key) {
  const grp = state.groupedItems.find(g => g.key === key);
  if (!grp || !grp.activePhone || !grp.activePhone.isMobile) return;
  const wa = grp.activePhone.wa;
  const display = grp.activePhone.display;
  if (state.noWaMap[wa]) {
    delete state.noWaMap[wa];
    showToast(`Tanda "Tidak ada WA" untuk ${display} dihapus.`);
  } else {
    state.noWaMap[wa] = formatDateID(new Date());
    delete state.sentStatusMap[key];
    const hasOther = grp.phones.some(p => p.wa !== wa && isPhoneSendable(p));
    showToast(hasOther
      ? `${display} ditandai "Tidak ada WA". Beralih ke nomor HP lain nasabah ini.`
      : `${display} ditandai "Tidak ada WA" dan akan dilewati di laporan berikutnya.`, 'warning');
  }
  state.selectedGroupKey = key;
  recomputeAndRender();
  scheduleSaveWorkspace(['main', 'nowa']);
}

function toggleNoWaSelected() {
  if (!state.selectedGroupKey) {
    showToast('Pilih nasabah terlebih dahulu.', 'warning');
    return;
  }
  toggleNoWa(state.selectedGroupKey);
}

function markSentOnSendClick(key) {
  const now = new Date();
  state.sentStatusMap[key] = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  state.selectedGroupKey = key;
  updateSummaryStats();
  renderTable();
  renderPreview();
  scheduleSaveWorkspace(['main']);
  maybeShowClearPrompt();
}

function resetSentHistory() {
  state.sentStatusMap = {};
  updateSummaryStats();
  renderTable();
  scheduleSaveWorkspace(['main']);
  showToast('Semua tanda Checklist telah direset.');
}

function copyMessageByKey(key) {
  const grp = state.groupedItems.find(g => g.key === key);
  if (!grp) return;
  copyTextToClipboard(grp.message, `Pesan untuk ${grp.nama} berhasil disalin!`);
}

function copySelectedMessage() {
  const grp = state.groupedItems.find(g => g.key === state.selectedGroupKey);
  if (!grp) {
    showToast('Pilih nasabah terlebih dahulu.', 'warning');
    return;
  }
  copyTextToClipboard(grp.message, `Pesan untuk ${grp.nama} berhasil disalin!`);
}

function handlePreviewSendClick(e) {
  const grp = state.groupedItems.find(g => g.key === state.selectedGroupKey);
  if (!grp || !grp.isValidMobile) {
    e.preventDefault();
    showToast('Nomor HP nasabah tidak valid untuk WhatsApp.', 'warning');
    return;
  }
  handleRowSendClick(e, grp.key);
}

function handleRowSendClick(e, key) {
  const grp = state.groupedItems.find(g => g.key === key);
  if (isDemoGroup(grp)) {
    // Data contoh: jangan buka WhatsApp ke nomor fiktif, cukup simulasikan checklist
    e.preventDefault();
    markSentOnSendClick(key);
    showToast('Ini data contoh: WhatsApp tidak dibuka, status ditandai terkirim sebagai simulasi.');
    return;
  }
  markSentOnSendClick(key);
}

function exportExcelBlast() {
  if (state.groupedItems.length === 0) {
    showToast('Belum ada data nasabah untuk diekspor.', 'warning');
    return;
  }
  if (typeof XLSX === 'undefined') {
    showToast('Library Excel belum siap.', 'error');
    return;
  }

  const headers = [
    'No', 'Nama Nasabah', 'No. Surat', 'Uang Pinjaman', 'Nomor WA Aktif',
    'Tgl. Jatuh Tempo', 'Batas Akhir', 'Status Nomor', 'Catatan Nomor', 'Checklist Terkirim',
    'Pesan WhatsApp', 'Link Direct WA'
  ];

  const matrix = [headers];
  state.groupedItems.forEach((g, idx) => {
    const upExport = g.credits.length === 1
      ? (g.credits[0]?.pinjaman || 0)
      : g.credits.map(c => formatRupiah(c.pinjaman)).join(', ');

    matrix.push([
      idx + 1,
      g.nama,
      g.credits.map(c => c.noSbg).join(', '),
      upExport,
      g.activePhone ? g.activePhone.display : '',
      g.jtLongFormatted || g.jtFormatted,
      g.batasAkhir || '-',
      g.isValidMobile ? 'Siap Kirim' : (g.noWaDate ? 'Tidak ada WA' : (g.phoneProblem || 'Bukan No. HP')),
      g.phoneWarnings.join('; '),
      state.sentStatusMap[g.key] ? `Sudah (${state.sentStatusMap[g.key]})` : 'Belum',
      g.message,
      g.isValidMobile ? g.waUrl : ''
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(matrix);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Laporan WA Blast');
  XLSX.writeFile(wb, `Laporan_WA_Pegadaian_${formatDateID(new Date())}.xlsx`);
  showToast('Laporan Excel (.xlsx) berhasil diekspor!');
}
