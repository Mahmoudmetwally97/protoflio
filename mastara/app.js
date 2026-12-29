/**
 * مسطرة الورشة (Mastara El-Warsha) — Application Controller
 * Pure ES module (zero external dependencies)
 * Handles PWA lifecycle, Web Share Target, Client & Competitor workspaces,
 * One-Handed Quick Capture, Voice Note Studio (MediaRecorder + Arabic STT),
 * Multi-Screenshot IndexedDB pipeline, Analysis Board, Lightbox & Hoda OS Export Hub.
 */

import {
  SOP_DIMENSIONS,
  PLATFORMS,
  AWARENESS_STAGES,
  DEFAULT_STARTER_CLIENT,
  getDimensionById,
  getPlatformById,
  getAwarenessStageById,
} from './sop-schema.js';

import {
  initDB,
  listClients,
  saveClient,
  deleteClient,
  listEntries,
  getEntry,
  saveEntry,
  deleteEntry,
  saveMediaBlob,
  getMediaBlob,
  getEntryMedia,
  compressImageFile,
  computeSopCoverage,
  exportFullBackupJSON,
  importFullBackupJSON,
  generateId,
} from './db.js';

import {
  buildHodaMarkdown,
  buildNotionCSV,
  downloadTextFile,
  copyTextToClipboard,
  buildSafeExportFilename,
} from './export.js';

/* ==========================================================================
   CONSTANTS & STATE
   ========================================================================== */

const STORAGE_ACTIVE_CLIENT_KEY = 'mastara_active_client_id';
const MAX_SCREENSHOTS = 4;

const state = {
  activeView: 'board',
  clients: [],
  activeClientId: '',
  allClientEntries: [],
  filteredEntries: [],
  filters: {
    dimensionId: '',
    competitorName: '',
    query: '',
  },
  pendingDeleteClientId: null,
  pendingDeleteEntryId: null,
  deferredInstallPrompt: null,
};

const captureState = {
  editingEntryId: '',
  editingTranscript: '',
  selectedDimensions: new Set(),
  lastSelectedDimensionId: '',
  // Items: { key, existingMediaId, blob, objectUrl, isNew }
  screenshots: [],
  // null or { existingMediaId, blob, objectUrl, durationSec, isNew }
  audio: null,
  // Voice recorder runtime
  mediaRecorder: null,
  mediaStream: null,
  audioChunks: [],
  isRecording: false,
  isStartingRecording: false,
  recordStartedAt: 0,
  recordTimerInterval: null,
  discardOnStop: false,
  // In-flight image compression queue so rapid Save never drops a screenshot
  imageProcessingPromise: Promise.resolve(),
  // Arabic Speech-to-Text runtime
  recognition: null,
  isDictating: false,
  dictationBaseNote: '',
  dictationFinalText: '',
};

let boardObjectUrls = [];
let lightboxObjectUrl = null;
let entriesRenderToken = 0;
let searchDebounceTimer = null;
let lastFocusedBeforeModal = null;

/* ==========================================================================
   DOM REFERENCES
   ========================================================================== */

const dom = {
  // Header
  btnClientSwitcher: document.getElementById('btn-client-switcher'),
  activeClientName: document.getElementById('active-client-name'),
  btnInstallPwa: document.getElementById('btn-install-pwa'),
  btnToggleSearch: document.getElementById('btn-toggle-search'),

  // Views & Bottom Nav
  viewBoard: document.getElementById('view-board'),
  viewCompetitors: document.getElementById('view-competitors'),
  viewExport: document.getElementById('view-export'),
  navButtons: Array.from(document.querySelectorAll('.nav-item[data-view]')),
  btnOpenCapture: document.getElementById('btn-open-capture'),

  // Board
  sopCoverageBar: document.getElementById('sop-coverage-bar'),
  sopCoverageTrack: document.getElementById('sop-coverage-track'),
  sopCoveragePct: document.getElementById('sop-coverage-pct'),
  sopCoverageCount: document.getElementById('sop-coverage-count'),
  sopMissingWrap: document.getElementById('sop-missing-wrap'),
  sopMissingLabel: document.querySelector('#sop-missing-wrap .sop-missing-label'),
  sopMissingPills: document.getElementById('sop-missing-pills'),
  boardSearchWrap: document.getElementById('board-search-wrap'),
  searchEntries: document.getElementById('search-entries'),
  btnClearSearch: document.getElementById('btn-clear-search'),
  filterCompetitor: document.getElementById('filter-competitor'),
  entriesCountBadge: document.getElementById('entries-count-badge'),
  filterDimensions: document.getElementById('filter-dimensions'),
  entriesList: document.getElementById('entries-list'),
  emptyState: document.getElementById('empty-state'),
  emptyTitle: document.querySelector('#empty-state .empty-title'),
  emptyDesc: document.querySelector('#empty-state .empty-desc'),
  btnEmptyCapture: document.getElementById('btn-empty-capture'),

  // Competitors
  formAddCompetitor: document.getElementById('form-add-competitor'),
  inputNewCompetitor: document.getElementById('input-new-competitor'),
  btnAddCompetitor: document.getElementById('btn-add-competitor'),
  competitorsGrid: document.getElementById('competitors-grid'),

  // Export
  btnCopyMd: document.getElementById('btn-copy-md'),
  btnDownloadMd: document.getElementById('btn-download-md'),
  btnDownloadCsv: document.getElementById('btn-download-csv'),
  btnBackupJson: document.getElementById('btn-backup-json'),
  inputRestoreJson: document.getElementById('input-restore-json'),
  restoreJsonLabel: document.querySelector('label[for="input-restore-json"]'),
  mdPreview: document.getElementById('md-preview'),
  mdPreviewMeta: document.getElementById('md-preview-meta'),
  pwaInstallStatus: document.getElementById('pwa-install-status'),

  // Capture Modal
  modalCapture: document.getElementById('modal-capture'),
  captureModalTitle: document.getElementById('capture-modal-title'),
  btnCloseCaptureX: document.getElementById('btn-close-capture-x'),
  btnCloseCapture: document.getElementById('btn-close-capture'),
  formCapture: document.getElementById('form-capture'),
  entryId: document.getElementById('entry-id'),
  inputCompetitor: document.getElementById('input-competitor'),
  datalistCompetitors: document.getElementById('datalist-competitors'),
  inputPlatform: document.getElementById('input-platform'),
  captureDimensions: document.getElementById('capture-dimensions'),
  dimensionHintBox: document.getElementById('dimension-hint-box'),
  inputUrl: document.getElementById('input-url'),
  btnPasteUrl: document.getElementById('btn-paste-url'),
  btnRecordAudio: document.getElementById('btn-record-audio'),
  recordStatus: document.getElementById('record-status'),
  recordTimer: document.getElementById('record-timer'),
  btnDictateAr: document.getElementById('btn-dictate-ar'),
  audioPreviewWrap: document.getElementById('audio-preview-wrap'),
  inputNote: document.getElementById('input-note'),
  inputScreenshots: document.getElementById('input-screenshots'),
  screenshotsDropzone: document.querySelector('label[for="input-screenshots"]'),
  screenshotsPreview: document.getElementById('screenshots-preview'),
  inputAwareness: document.getElementById('input-awareness'),
  inputRating: document.getElementById('input-rating'),
  btnSaveEntry: document.getElementById('btn-save-entry'),

  // Clients Modal
  modalClients: document.getElementById('modal-clients'),
  btnCloseClients: document.getElementById('btn-close-clients'),
  clientsList: document.getElementById('clients-list'),
  formAddClient: document.getElementById('form-add-client'),
  inputClientName: document.getElementById('input-client-name'),
  inputClientNiche: document.getElementById('input-client-niche'),
  btnAddClient: document.getElementById('btn-add-client'),

  // Lightbox & Toasts
  modalLightbox: document.getElementById('modal-lightbox'),
  lightboxImg: document.getElementById('lightbox-img'),
  lightboxClose: document.getElementById('lightbox-close'),
  toastContainer: document.getElementById('toast-container'),
};

/* ==========================================================================
   INLINE SVG ICONS (Zero Emoji UI Chrome)
   ========================================================================== */

const ICONS = {
  check: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  plus: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg>`,
  close: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
  edit: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>`,
  trash: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`,
  externalLink: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>`,
  mic: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>`,
  stop: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>`,
  wave: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/></svg>`,
  filter: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`,
};

/* ==========================================================================
   SECURITY, NORMALIZATION & FORMATTING HELPERS
   ========================================================================== */

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeArabicKey(value) {
  if (!value) return '';
  return String(value)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeExternalUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
    ? trimmed
    : /^[^\s]+\.[^\s]+/.test(trimmed)
      ? `https://${trimmed}`
      : '';
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return '';
  } catch {
    return '';
  }
}

function extractFirstUrlFromText(text) {
  const match = String(text || '').match(/https?:\/\/[^\s<>"']+/i);
  return match ? match[0].replace(/[),.;]+$/, '') : '';
}

function detectPlatformFromUrl(rawUrl) {
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) return '';
  try {
    const host = new URL(safe).hostname.toLowerCase();
    if (host.includes('facebook.com') || host.includes('fb.watch') || host.includes('fb.com')) {
      return 'facebook';
    }
    if (host.includes('instagram.com') || host.includes('instagr.am')) {
      return 'instagram';
    }
    if (host.includes('tiktok.com')) {
      return 'tiktok';
    }
    if (host.includes('linkedin.com') || host.includes('lnkd.in')) {
      return 'linkedin';
    }
    if (host === 'x.com' || host.endsWith('.x.com') || host.includes('twitter.com') || host.includes('t.co')) {
      return 'x';
    }
    return 'website';
  } catch {
    return '';
  }
}

function formatTimer(totalSec) {
  const secs = Math.max(0, Math.floor(Number(totalSec) || 0));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatEntryDate(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const diffMin = Math.floor((now.getTime() - date.getTime()) / 60000);
  if (diffMin >= 0 && diffMin < 1) return 'الآن';
  if (diffMin >= 1 && diffMin < 60) return `منذ ${diffMin} د`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr >= 1 && diffHr < 24 && now.toDateString() === date.toDateString()) {
    return `منذ ${diffHr} س`;
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} · ${hh}:${mm}`;
}

function getRatingMeta(rating) {
  const num = Number(rating);
  if (num === 3) return { label: 'عينة ذهبية', isGold: true };
  if (num === 1) return { label: 'سريعة', isGold: false };
  return { label: 'مهمة', isGold: false };
}

function getActiveClient() {
  return (
    state.clients.find((c) => c.id === state.activeClientId) ||
    state.clients[0] ||
    null
  );
}

function getUniqueClientCompetitors(client, entries) {
  const seen = new Set();
  const list = [];

  const addName = (raw) => {
    const clean = String(raw || '').trim();
    if (!clean) return;
    const key = normalizeArabicKey(clean);
    if (!key || seen.has(key)) return;
    seen.add(key);
    list.push(clean);
  };

  if (client && Array.isArray(client.competitors)) {
    for (const c of client.competitors) addName(c);
  }
  for (const e of entries || []) {
    addName(e.competitorName);
  }

  return list;
}

/* ==========================================================================
   TOAST NOTIFICATIONS
   ========================================================================== */

function showToast(message, type = 'info', durationMs = 3200) {
  if (!dom.toastContainer || !message) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = String(message);
  dom.toastContainer.appendChild(toast);

  // Keep stack lean on small mobile screens
  while (dom.toastContainer.children.length > 3) {
    dom.toastContainer.firstElementChild?.remove();
  }

  window.setTimeout(() => {
    toast.remove();
  }, durationMs);
}

/* ==========================================================================
   PWA LIFECYCLE, INSTALL & WEB SHARE TARGET
   ========================================================================== */

function isStandaloneMode() {
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    window.navigator.standalone === true
  );
}

function isIosSafari() {
  const ua = window.navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|OPiOS|EdgiOS/i.test(ua);
  return isIos && isSafari;
}

function updateInstallStatusUI() {
  if (!dom.pwaInstallStatus) return;

  if (isStandaloneMode()) {
    dom.pwaInstallStatus.textContent = 'يعمل كتطبيق مثبّت';
    dom.pwaInstallStatus.classList.add('is-installed');
    if (dom.btnInstallPwa) dom.btnInstallPwa.hidden = true;
    return;
  }

  dom.pwaInstallStatus.classList.remove('is-installed');

  if (state.deferredInstallPrompt) {
    dom.pwaInstallStatus.textContent = 'جاهز للتثبيت بضغطة';
    if (dom.btnInstallPwa) dom.btnInstallPwa.hidden = false;
  } else if (isIosSafari()) {
    dom.pwaInstallStatus.textContent = 'آيفون — أضف للشاشة الرئيسية';
    if (dom.btnInstallPwa) dom.btnInstallPwa.hidden = true;
  } else {
    dom.pwaInstallStatus.textContent = 'جاهز للتثبيت';
    if (dom.btnInstallPwa) dom.btnInstallPwa.hidden = true;
  }
}

function initPwaLifecycle() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Gracefully ignore SW registration failures in restricted or non-HTTPS environments
      });
    });
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    state.deferredInstallPrompt = event;
    updateInstallStatusUI();
  });

  window.addEventListener('appinstalled', () => {
    state.deferredInstallPrompt = null;
    updateInstallStatusUI();
    showToast('تم تثبيت مسطرة الورشة على جهازك بنجاح', 'success');
  });

  if (dom.btnInstallPwa) {
    dom.btnInstallPwa.addEventListener('click', async () => {
      const promptEvent = state.deferredInstallPrompt;
      if (!promptEvent) {
        showToast('استخدم قائمة المتصفح لاختيار إضافة إلى الشاشة الرئيسية', 'info');
        return;
      }
      try {
        promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        state.deferredInstallPrompt = null;
        updateInstallStatusUI();
        if (choice && choice.outcome === 'accepted') {
          showToast('جاري تثبيت مسطرة الورشة...', 'success');
        }
      } catch {
        state.deferredInstallPrompt = null;
        updateInstallStatusUI();
      }
    });
  }

  updateInstallStatusUI();
}

function consumeShareTargetParams() {
  const params = new URLSearchParams(window.location.search);
  const rawTitle = (params.get('shared_title') || '').trim();
  const rawText = (params.get('shared_text') || '').trim();
  const rawUrl = (params.get('shared_url') || '').trim();

  if (!rawTitle && !rawText && !rawUrl) {
    return null;
  }

  // Clean query parameters immediately so page reloads never re-trigger Share Target
  const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
  try {
    window.history.replaceState({}, document.title, cleanUrl);
  } catch {
    // Ignore history API restrictions
  }

  let resolvedUrl = sanitizeExternalUrl(rawUrl);
  let remainingText = rawText;

  if (!resolvedUrl && rawText) {
    const extracted = extractFirstUrlFromText(rawText);
    if (extracted) {
      resolvedUrl = sanitizeExternalUrl(extracted);
      remainingText = rawText.replace(extracted, '').trim();
    }
  }

  const noteParts = [];
  if (rawTitle && rawTitle !== resolvedUrl) {
    noteParts.push(rawTitle);
  }
  if (remainingText && remainingText !== rawTitle && remainingText !== resolvedUrl) {
    noteParts.push(remainingText);
  }

  return {
    url: resolvedUrl || rawUrl,
    note: noteParts.join('\n'),
    platform: detectPlatformFromUrl(resolvedUrl || rawUrl) || 'facebook',
  };
}

/* ==========================================================================
   MODAL & VIEW NAVIGATION
   ========================================================================== */

function syncBodyModalLock() {
  const anyOpen =
    (dom.modalCapture && !dom.modalCapture.hidden) ||
    (dom.modalClients && !dom.modalClients.hidden) ||
    (dom.modalLightbox && !dom.modalLightbox.hidden);
  document.body.classList.toggle('modal-open', Boolean(anyOpen));
}

function switchView(viewName) {
  const target = ['board', 'competitors', 'export'].includes(viewName)
    ? viewName
    : 'board';
  state.activeView = target;

  const viewMap = {
    board: dom.viewBoard,
    competitors: dom.viewCompetitors,
    export: dom.viewExport,
  };

  for (const [key, section] of Object.entries(viewMap)) {
    if (!section) continue;
    const isActive = key === target;
    section.hidden = !isActive;
    section.classList.toggle('is-active', isActive);
  }

  for (const btn of dom.navButtons) {
    const isActive = btn.dataset.view === target;
    btn.classList.toggle('is-active', isActive);
    if (isActive) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  }

  if (target === 'export') {
    renderExportPreview();
    updateInstallStatusUI();
  } else if (target === 'competitors') {
    renderCompetitorsView();
  }
}

/* ==========================================================================
   DATA LOADING & FULL WORKSPACE REFRESH
   ========================================================================== */

async function ensureActiveClientLoaded() {
  let clients = await listClients();
  if (clients.length === 0) {
    const seeded = await saveClient({
      ...DEFAULT_STARTER_CLIENT,
      createdAt: new Date().toISOString(),
    });
    clients = [seeded];
  }
  state.clients = clients;

  let savedId = '';
  try {
    savedId = localStorage.getItem(STORAGE_ACTIVE_CLIENT_KEY) || '';
  } catch {
    savedId = '';
  }

  const matched = clients.find((c) => c.id === savedId);
  state.activeClientId = matched ? matched.id : clients[0].id;

  try {
    localStorage.setItem(STORAGE_ACTIVE_CLIENT_KEY, state.activeClientId);
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

async function setActiveClient(clientId, { announce = true } = {}) {
  const target = state.clients.find((c) => c.id === clientId);
  if (!target) return;

  state.activeClientId = target.id;
  state.filters.dimensionId = '';
  state.filters.competitorName = '';
  state.filters.query = '';
  state.pendingDeleteEntryId = null;

  if (dom.searchEntries) dom.searchEntries.value = '';
  if (dom.btnClearSearch) dom.btnClearSearch.hidden = true;

  try {
    localStorage.setItem(STORAGE_ACTIVE_CLIENT_KEY, target.id);
  } catch {
    // Ignore
  }

  await refreshWorkspaceData();
  if (announce) {
    showToast(`تم التبديل إلى: ${target.name}`, 'info');
  }
}

async function refreshWorkspaceData() {
  state.clients = await listClients();
  if (state.clients.length === 0) {
    await ensureActiveClientLoaded();
  } else if (!state.clients.some((c) => c.id === state.activeClientId)) {
    state.activeClientId = state.clients[0].id;
    try {
      localStorage.setItem(STORAGE_ACTIVE_CLIENT_KEY, state.activeClientId);
    } catch {
      // Ignore
    }
  }

  const activeClient = getActiveClient();
  if (dom.activeClientName) {
    dom.activeClientName.textContent = activeClient ? activeClient.name : 'مساحة تجريبية';
  }

  state.allClientEntries = await listEntries({ clientId: state.activeClientId });

  const knownCompetitors = getUniqueClientCompetitors(activeClient, state.allClientEntries);
  if (
    state.filters.competitorName &&
    !knownCompetitors.some(
      (c) => normalizeArabicKey(c) === normalizeArabicKey(state.filters.competitorName)
    )
  ) {
    state.filters.competitorName = '';
  }

  syncCompetitorSelectors(knownCompetitors);
  renderSopCoverage();
  renderFilterDimensions();
  await applyEntryFiltersAndRender();
  renderCompetitorsView();
  renderExportPreview();
  renderClientsList();
}

async function applyEntryFiltersAndRender() {
  state.filteredEntries = await listEntries({
    clientId: state.activeClientId,
    competitorName: state.filters.competitorName || undefined,
    dimensionId: state.filters.dimensionId || undefined,
    query: state.filters.query || undefined,
  });

  await renderEntriesList();
}

/* ==========================================================================
   RENDERERS: BOARD, SOP COVERAGE, FILTERS & ENTRY CARDS
   ========================================================================== */

function syncCompetitorSelectors(competitors) {
  if (dom.datalistCompetitors) {
    dom.datalistCompetitors.innerHTML = competitors
      .map((name) => `<option value="${escapeHtml(name)}"></option>`)
      .join('');
  }

  if (dom.filterCompetitor) {
    const currentVal = state.filters.competitorName || '';
    const options = [
      `<option value="">كل المنافسين</option>`,
      ...competitors.map(
        (name) =>
          `<option value="${escapeHtml(name)}"${
            normalizeArabicKey(name) === normalizeArabicKey(currentVal) ? ' selected' : ''
          }>${escapeHtml(name)}</option>`
      ),
    ];
    dom.filterCompetitor.innerHTML = options.join('');
  }
}

function renderSopCoverage() {
  const coverage = computeSopCoverage(state.allClientEntries);

  if (dom.sopCoverageBar) {
    dom.sopCoverageBar.style.width = `${coverage.percent}%`;
    dom.sopCoverageBar.classList.toggle('is-complete', coverage.percent === 100);
  }
  if (dom.sopCoverageTrack) {
    dom.sopCoverageTrack.setAttribute('aria-valuenow', String(coverage.percent));
  }
  if (dom.sopCoveragePct) {
    dom.sopCoveragePct.textContent = `${coverage.percent}%`;
  }
  if (dom.sopCoverageCount) {
    dom.sopCoverageCount.textContent = `${coverage.coveredCount} / ${coverage.totalDimensions}`;
  }

  if (!dom.sopMissingPills) return;

  if (coverage.missingIds.length === 0) {
    if (dom.sopMissingLabel) dom.sopMissingLabel.hidden = true;
    dom.sopMissingPills.innerHTML = `
      <div class="sop-complete-badge">
        ${ICONS.check}
        <span>تغطية مسطرة التحليل مكتملة 100% عبر الثمان أبعاد</span>
      </div>
    `;
    return;
  }

  if (dom.sopMissingLabel) dom.sopMissingLabel.hidden = false;

  dom.sopMissingPills.innerHTML = coverage.missingIds
    .map((dimId) => {
      const dim = getDimensionById(dimId);
      if (!dim) return '';
      return `
        <button
          type="button"
          class="missing-pill"
          data-missing-dim="${escapeHtml(dim.id)}"
          aria-label="إضافة ملاحظة لبُعد ${escapeHtml(dim.labelAr)}"
        >
          <span class="missing-pill-plus" aria-hidden="true">+</span>
          <span>${escapeHtml(dim.labelAr)}</span>
        </button>
      `;
    })
    .join('');
}

function renderFilterDimensions() {
  if (!dom.filterDimensions) return;
  const coverage = computeSopCoverage(state.allClientEntries);
  const activeDim = state.filters.dimensionId || '';

  const allChip = `
    <button
      type="button"
      class="chip${activeDim === '' ? ' is-active' : ''}"
      data-filter-dim=""
      aria-pressed="${activeDim === '' ? 'true' : 'false'}"
    >
      <span>الكل</span>
      <span class="mono-stat">(${state.allClientEntries.length})</span>
    </button>
  `;

  const dimChips = SOP_DIMENSIONS.map((dim) => {
    const count = coverage.countsByDimension[dim.id] || 0;
    const isActive = activeDim === dim.id;
    return `
      <button
        type="button"
        class="chip${isActive ? ' is-active' : ''}"
        data-filter-dim="${escapeHtml(dim.id)}"
        aria-pressed="${isActive ? 'true' : 'false'}"
        style="--chip-color: ${escapeHtml(dim.color)}"
      >
        <span class="chip-dot" aria-hidden="true"></span>
        <span>${escapeHtml(dim.labelAr)}</span>
        ${count > 0 ? `<span class="mono-stat">(${count})</span>` : ''}
      </button>
    `;
  });

  dom.filterDimensions.innerHTML = [allChip, ...dimChips].join('');
}

function revokeBoardObjectUrls() {
  for (const url of boardObjectUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore
    }
  }
  boardObjectUrls = [];
}

async function renderEntriesList() {
  if (!dom.entriesList) return;

  const renderToken = ++entriesRenderToken;
  const entries = state.filteredEntries;
  const totalCount = state.allClientEntries.length;
  const hasFilters = Boolean(
    state.filters.dimensionId || state.filters.competitorName || state.filters.query
  );

  if (dom.entriesCountBadge) {
    dom.entriesCountBadge.textContent = hasFilters
      ? `${entries.length} من ${totalCount} ملاحظة`
      : `${entries.length} ملاحظة`;
  }

  if (entries.length === 0) {
    revokeBoardObjectUrls();
    dom.entriesList.innerHTML = '';
    if (dom.emptyState) {
      dom.emptyState.hidden = false;
      if (dom.emptyTitle && dom.emptyDesc) {
        if (hasFilters && totalCount > 0) {
          dom.emptyTitle.textContent = 'لا توجد ملاحظات مطابقة للبحث';
          dom.emptyDesc.textContent = 'جرّب مسح الفلاتر أو التقط ملاحظة جديدة لهذا المنافس أو البُعد';
        } else {
          dom.emptyTitle.textContent = 'مسطرة التحليل جاهزة لأول عينة';
          dom.emptyDesc.textContent = 'التقط بوست منافس أو جملة زبون بالصوت أو لقطة شاشة في أقل من 10 ثواني';
        }
      }
    }
    return;
  }

  if (dom.emptyState) dom.emptyState.hidden = true;

  // Fetch media for all visible entries concurrently
  const mediaList = await Promise.all(
    entries.map((entry) =>
      getEntryMedia(entry.id).catch(() => ({ screenshots: [], audio: null }))
    )
  );

  // Abort if a newer render superseded this one
  if (renderToken !== entriesRenderToken) {
    return;
  }

  const nextObjectUrls = [];
  const cardsHtml = entries.map((entry, idx) => {
    const media = mediaList[idx] || { screenshots: [], audio: null };
    const platformObj = getPlatformById(entry.platform);
    const awarenessObj = getAwarenessStageById(entry.awarenessStage);
    const ratingMeta = getRatingMeta(entry.rating);
    const safeUrl = sanitizeExternalUrl(entry.url);
    const isPendingDelete = state.pendingDeleteEntryId === entry.id;

    const dimsHtml = (Array.isArray(entry.dimensions) ? entry.dimensions : [])
      .map((dimId) => {
        const dim = getDimensionById(dimId);
        if (!dim) return '';
        return `
          <span class="dim-pill">
            <span class="chip-dot" style="--chip-color: ${escapeHtml(dim.color)}" aria-hidden="true"></span>
            <span>${escapeHtml(dim.labelAr)}</span>
          </span>
        `;
      })
      .join('');

    let audioHtml = '';
    if (media.audio && media.audio.blob instanceof Blob) {
      const audioUrl = URL.createObjectURL(media.audio.blob);
      nextObjectUrls.push(audioUrl);
      audioHtml = `
        <div class="entry-audio-wrap">
          <audio class="entry-audio" controls preload="metadata" src="${audioUrl}"></audio>
        </div>
      `;
    }

    let thumbsHtml = '';
    if (Array.isArray(media.screenshots) && media.screenshots.length > 0) {
      const thumbItems = media.screenshots
        .filter((shot) => shot && shot.blob instanceof Blob)
        .map((shot, sIdx) => {
          const shotUrl = URL.createObjectURL(shot.blob);
          nextObjectUrls.push(shotUrl);
          return `
            <button
              type="button"
              class="entry-thumb-btn"
              data-action="open-lightbox"
              data-media-id="${escapeHtml(shot.id)}"
              aria-label="عرض لقطة الشاشة رقم ${sIdx + 1} بالحجم الكامل"
            >
              <img src="${shotUrl}" alt="لقطة شاشة لمنافس ${escapeHtml(entry.competitorName || 'عام')}" loading="lazy">
            </button>
          `;
        })
        .join('');

      if (thumbItems) {
        thumbsHtml = `<div class="entry-thumbs">${thumbItems}</div>`;
      }
    }

    const actionsHtml = isPendingDelete
      ? `
        <button type="button" class="btn btn-danger btn-compact" data-action="confirm-delete-entry" data-entry-id="${escapeHtml(entry.id)}">تأكيد الحذف</button>
        <button type="button" class="btn btn-ghost btn-compact" data-action="cancel-delete-entry" data-entry-id="${escapeHtml(entry.id)}">إلغاء</button>
      `
      : `
        <button type="button" class="icon-btn" data-action="edit-entry" data-entry-id="${escapeHtml(entry.id)}" aria-label="تعديل الملاحظة">
          ${ICONS.edit}
        </button>
        <button type="button" class="icon-btn is-danger" data-action="request-delete-entry" data-entry-id="${escapeHtml(entry.id)}" aria-label="حذف الملاحظة">
          ${ICONS.trash}
        </button>
      `;

    return `
      <article class="entry-card" data-entry-id="${escapeHtml(entry.id)}">
        <div class="entry-card-top">
          <div class="entry-meta-badges">
            <span class="competitor-badge">${escapeHtml(entry.competitorName || 'ملاحظة عامة')}</span>
            <span class="platform-tag">${escapeHtml(platformObj ? platformObj.labelAr : entry.platform || 'منصة')}</span>
            ${awarenessObj ? `<span class="awareness-tag">${escapeHtml(awarenessObj.shortAr)}</span>` : ''}
            <span class="rating-badge${ratingMeta.isGold ? ' is-gold' : ''}">${escapeHtml(ratingMeta.label)}</span>
          </div>
        </div>

        ${dimsHtml ? `<div class="entry-dims">${dimsHtml}</div>` : ''}

        ${entry.note ? `<p class="entry-note">${escapeHtml(entry.note)}</p>` : ''}

        ${
          entry.transcript
            ? `<div class="entry-transcript"><span class="entry-transcript-label">تفريغ الملاحظة الصوتية</span>${escapeHtml(entry.transcript)}</div>`
            : ''
        }

        ${
          safeUrl
            ? `
              <a class="entry-url" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">
                ${ICONS.externalLink}
                <span class="entry-url-text">${escapeHtml(safeUrl)}</span>
              </a>
            `
            : ''
        }

        ${audioHtml}
        ${thumbsHtml}

        <div class="entry-card-footer">
          <time class="entry-time mono-stat" datetime="${escapeHtml(entry.createdAt || '')}">
            ${escapeHtml(formatEntryDate(entry.createdAt))}
          </time>
          <div class="entry-actions">${actionsHtml}</div>
        </div>
      </article>
    `;
  });

  // Revoke old Object URLs right before swapping DOM
  revokeBoardObjectUrls();
  boardObjectUrls = nextObjectUrls;
  dom.entriesList.innerHTML = cardsHtml.join('');
}

/* ==========================================================================
   RENDERER: COMPETITORS MATRIX VIEW
   ========================================================================== */

function renderCompetitorsView() {
  if (!dom.competitorsGrid) return;
  const activeClient = getActiveClient();
  const knownCompetitors = getUniqueClientCompetitors(activeClient, state.allClientEntries);

  const grouped = new Map();
  for (const name of knownCompetitors) {
    grouped.set(normalizeArabicKey(name), { name, entries: [] });
  }

  for (const entry of state.allClientEntries) {
    const cleanName = String(entry.competitorName || '').trim() || 'ملاحظات عامة للبراند';
    const key = normalizeArabicKey(cleanName);
    if (!grouped.has(key)) {
      grouped.set(key, { name: cleanName, entries: [] });
    }
    grouped.get(key).entries.push(entry);
  }

  const items = Array.from(grouped.values()).sort(
    (a, b) => b.entries.length - a.entries.length
  );

  if (items.length === 0) {
    dom.competitorsGrid.innerHTML = `
      <div class="card empty-state">
        <h3 class="empty-title">لا يوجد منافسين مضافين بعد</h3>
        <p class="empty-desc">أضف أول منافس بالأعلى أو التقط ملاحظة مباشرة من زر الإضافة</p>
      </div>
    `;
    return;
  }

  dom.competitorsGrid.innerHTML = items
    .map(({ name, entries }) => {
      const coveredDimIds = new Set();
      for (const e of entries) {
        for (const d of e.dimensions || []) coveredDimIds.add(d);
      }

      const dimsHtml =
        coveredDimIds.size > 0
          ? Array.from(coveredDimIds)
              .map((dimId) => {
                const dim = getDimensionById(dimId);
                if (!dim) return '';
                return `
                  <span class="dim-pill">
                    <span class="chip-dot" style="--chip-color: ${escapeHtml(dim.color)}" aria-hidden="true"></span>
                    <span>${escapeHtml(dim.labelAr)}</span>
                  </span>
                `;
              })
              .join('')
          : `<span class="muted-meta">لم تُرصد أبعاد لهذا المنافس بعد</span>`;

      const isGeneralBucket = name === 'ملاحظات عامة للبراند';

      return `
        <article class="competitor-card">
          <div class="competitor-card-head">
            <h3 class="competitor-card-name">${escapeHtml(name)}</h3>
            <span class="competitor-count-pill mono-stat">${entries.length} ملاحظة</span>
          </div>

          <div class="competitor-dims">${dimsHtml}</div>

          <div class="competitor-card-actions">
            <button
              type="button"
              class="btn btn-primary btn-grow"
              data-action="capture-for-competitor"
              data-competitor="${escapeHtml(isGeneralBucket ? '' : name)}"
            >
              ${ICONS.plus}
              <span>إضافة ملاحظة لهذا المنافس</span>
            </button>
            ${
              entries.length > 0 && !isGeneralBucket
                ? `
                  <button
                    type="button"
                    class="icon-btn"
                    data-action="filter-by-competitor"
                    data-competitor="${escapeHtml(name)}"
                    aria-label="عرض ملاحظات ${escapeHtml(name)} في اللوحة"
                    title="عرض في اللوحة"
                  >
                    ${ICONS.filter}
                  </button>
                `
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');
}

/* ==========================================================================
   RENDERER: EXPORT & SYNC HUB
   ========================================================================== */

function renderExportPreview() {
  if (!dom.mdPreview) return;
  const activeClient = getActiveClient();
  const markdown = buildHodaMarkdown(activeClient, state.allClientEntries);
  const coverage = computeSopCoverage(state.allClientEntries);

  dom.mdPreview.textContent = markdown;
  if (dom.mdPreviewMeta) {
    dom.mdPreviewMeta.textContent = `${state.allClientEntries.length} ملاحظة · ${coverage.percent}% SOP`;
  }
}

/* ==========================================================================
   CLIENT SWITCHER MODAL
   ========================================================================== */

function renderClientsList() {
  if (!dom.clientsList) return;

  dom.clientsList.innerHTML = state.clients
    .map((client) => {
      const isActive = client.id === state.activeClientId;
      const isPendingDelete = state.pendingDeleteClientId === client.id;

      const actionsHtml = isPendingDelete
        ? `
          <button type="button" class="btn btn-danger btn-compact" data-action="confirm-delete-client" data-client-id="${escapeHtml(client.id)}">تأكيد الحذف</button>
          <button type="button" class="btn btn-ghost btn-compact" data-action="cancel-delete-client">إلغاء</button>
        `
        : `
          ${isActive ? `<span class="client-active-tag">نشط</span>` : ''}
          <button type="button" class="icon-btn is-danger" data-action="request-delete-client" data-client-id="${escapeHtml(client.id)}" aria-label="حذف مساحة ${escapeHtml(client.name)}">
            ${ICONS.trash}
          </button>
        `;

      return `
        <div class="client-item${isActive ? ' is-active' : ''}" data-client-id="${escapeHtml(client.id)}">
          <button
            type="button"
            class="client-item-select"
            data-action="select-client"
            data-client-id="${escapeHtml(client.id)}"
          >
            <span class="client-item-name">${escapeHtml(client.name)}</span>
            ${
              client.niche
                ? `<span class="client-item-niche">${escapeHtml(client.niche)}</span>`
                : ''
            }
          </button>
          <div class="client-item-actions">${actionsHtml}</div>
        </div>
      `;
    })
    .join('');
}

function openClientsModal() {
  if (!dom.modalClients) return;
  lastFocusedBeforeModal = document.activeElement;
  state.pendingDeleteClientId = null;
  renderClientsList();
  dom.modalClients.hidden = false;
  syncBodyModalLock();
  dom.inputClientName?.focus();
}

function closeClientsModal() {
  if (!dom.modalClients || dom.modalClients.hidden) return;
  state.pendingDeleteClientId = null;
  dom.modalClients.hidden = true;
  syncBodyModalLock();
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
  }
}

/* ==========================================================================
   QUICK CAPTURE MODAL — FORM, CHIPS, VOICE STUDIO & SCREENSHOTS
   ========================================================================== */

function populateCaptureStaticSelects() {
  if (dom.inputPlatform) {
    dom.inputPlatform.innerHTML = PLATFORMS.map(
      (p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.labelAr)} · ${escapeHtml(p.labelEn)}</option>`
    ).join('');
  }

  if (dom.inputAwareness) {
    dom.inputAwareness.innerHTML = [
      `<option value="">غير محددة</option>`,
      ...AWARENESS_STAGES.map(
        (s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.labelAr)}</option>`
      ),
    ].join('');
  }
}

function renderCaptureDimensions() {
  if (!dom.captureDimensions) return;

  dom.captureDimensions.innerHTML = SOP_DIMENSIONS.map((dim) => {
    const isSelected = captureState.selectedDimensions.has(dim.id);
    return `
      <button
        type="button"
        class="chip${isSelected ? ' is-active' : ''}"
        data-capture-dim="${escapeHtml(dim.id)}"
        aria-pressed="${isSelected ? 'true' : 'false'}"
        style="--chip-color: ${escapeHtml(dim.color)}"
      >
        <span class="chip-dot" aria-hidden="true"></span>
        <span>${escapeHtml(dim.labelAr)}</span>
      </button>
    `;
  }).join('');

  renderCaptureDimensionHint();
}

function renderCaptureDimensionHint() {
  if (!dom.dimensionHintBox) return;

  const selectedIds = Array.from(captureState.selectedDimensions);
  if (selectedIds.length === 0) {
    dom.dimensionHintBox.hidden = true;
    dom.dimensionHintBox.textContent = '';
    return;
  }

  const focusId =
    captureState.lastSelectedDimensionId &&
    captureState.selectedDimensions.has(captureState.lastSelectedDimensionId)
      ? captureState.lastSelectedDimensionId
      : selectedIds[selectedIds.length - 1];

  const dim = getDimensionById(focusId);
  if (!dim) {
    dom.dimensionHintBox.hidden = true;
    return;
  }

  dom.dimensionHintBox.hidden = false;
  dom.dimensionHintBox.innerHTML = `<strong>${escapeHtml(dim.labelAr)}:</strong> ${escapeHtml(dim.promptHintAr)}`;
}

function clearCaptureMediaUrls() {
  for (const item of captureState.screenshots) {
    if (item && item.objectUrl) {
      try {
        URL.revokeObjectURL(item.objectUrl);
      } catch {
        // Ignore
      }
    }
  }
  captureState.screenshots = [];

  if (captureState.audio && captureState.audio.objectUrl) {
    try {
      URL.revokeObjectURL(captureState.audio.objectUrl);
    } catch {
      // Ignore
    }
  }
  captureState.audio = null;
}

function renderCaptureScreenshots() {
  if (!dom.screenshotsPreview) return;

  dom.screenshotsPreview.innerHTML = captureState.screenshots
    .map(
      (item, idx) => `
        <div class="thumb-preview-item">
          <img src="${item.objectUrl}" alt="لقطة شاشة مرفقة ${idx + 1}">
          <button
            type="button"
            class="thumb-remove-btn"
            data-action="remove-capture-shot"
            data-shot-key="${escapeHtml(item.key)}"
            aria-label="حذف لقطة الشاشة ${idx + 1}"
          >
            ${ICONS.close}
          </button>
        </div>
      `
    )
    .join('');
}

function renderCaptureAudioPreview() {
  if (!dom.audioPreviewWrap) return;

  if (!captureState.audio || !captureState.audio.objectUrl) {
    dom.audioPreviewWrap.hidden = true;
    dom.audioPreviewWrap.innerHTML = '';
    return;
  }

  dom.audioPreviewWrap.hidden = false;
  dom.audioPreviewWrap.innerHTML = `
    <div class="audio-preview-card">
      <audio controls preload="metadata" src="${captureState.audio.objectUrl}"></audio>
      <button
        type="button"
        class="icon-btn is-danger"
        data-action="remove-capture-audio"
        aria-label="حذف التسجيل الصوتي وإعادة التسجيل"
        title="حذف الصوت"
      >
        ${ICONS.trash}
      </button>
    </div>
  `;
}

function setVoiceRecordUI({ recording, statusText, durationSec }) {
  if (dom.btnRecordAudio) {
    dom.btnRecordAudio.classList.toggle('is-recording', Boolean(recording));
    dom.btnRecordAudio.setAttribute('aria-pressed', recording ? 'true' : 'false');
    dom.btnRecordAudio.innerHTML = recording
      ? `${ICONS.stop}<span>إيقاف التسجيل</span>`
      : `${ICONS.mic}<span>${captureState.audio ? 'إعادة التسجيل' : 'تسجيل صوتي'}</span>`;
  }

  if (dom.recordStatus && typeof statusText === 'string') {
    dom.recordStatus.textContent = statusText;
    dom.recordStatus.classList.toggle('is-live', Boolean(recording || captureState.isDictating));
  }

  if (dom.recordTimer && typeof durationSec === 'number') {
    dom.recordTimer.textContent = formatTimer(durationSec);
  }
}

function setDictateUI({ dictating, statusText }) {
  if (dom.btnDictateAr) {
    dom.btnDictateAr.classList.toggle('is-dictating', Boolean(dictating));
    dom.btnDictateAr.setAttribute('aria-pressed', dictating ? 'true' : 'false');
    dom.btnDictateAr.innerHTML = dictating
      ? `${ICONS.stop}<span>إيقاف الإملاء</span>`
      : `${ICONS.wave}<span>إملاء عربي مباشر</span>`;
  }

  if (dom.recordStatus && typeof statusText === 'string') {
    dom.recordStatus.textContent = statusText;
    dom.recordStatus.classList.toggle('is-live', Boolean(dictating || captureState.isRecording));
  }
}

function pickSupportedAudioMimeType() {
  if (
    typeof window.MediaRecorder === 'undefined' ||
    typeof window.MediaRecorder.isTypeSupported !== 'function'
  ) {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/aac',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => window.MediaRecorder.isTypeSupported(type)) || '';
}

function cleanupMediaStream() {
  if (captureState.recordTimerInterval) {
    window.clearInterval(captureState.recordTimerInterval);
    captureState.recordTimerInterval = null;
  }
  if (captureState.mediaStream) {
    for (const track of captureState.mediaStream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore
      }
    }
    captureState.mediaStream = null;
  }
}

function stopAudioRecording({ discard = false } = {}) {
  captureState.discardOnStop = Boolean(discard);

  if (captureState.mediaRecorder && captureState.mediaRecorder.state !== 'inactive') {
    try {
      captureState.mediaRecorder.stop();
    } catch {
      cleanupMediaStream();
      captureState.isRecording = false;
      setVoiceRecordUI({ recording: false, statusText: 'جاهز', durationSec: 0 });
    }
  } else {
    cleanupMediaStream();
    captureState.isRecording = false;
  }
}

async function toggleAudioRecording() {
  if (captureState.isStartingRecording) {
    return;
  }

  if (captureState.isRecording) {
    stopAudioRecording({ discard: false });
    return;
  }

  // Stop live dictation before starting mic recording to avoid hardware conflict on mobile
  if (captureState.isDictating) {
    stopArabicDictation();
  }

  if (
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function' ||
    typeof window.MediaRecorder === 'undefined'
  ) {
    setVoiceRecordUI({ recording: false, statusText: 'الصوت غير مدعوم هنا', durationSec: 0 });
    showToast('التسجيل الصوتي غير مدعوم في هذا المتصفح', 'error');
    return;
  }

  captureState.isStartingRecording = true;
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    captureState.isStartingRecording = false;
    const isPermission =
      err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
    const isMissingDevice =
      err && (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError');

    const msg = isPermission
      ? 'تم رفض صلاحية المايكروفون — اسمح بها من إعدادات المتصفح'
      : isMissingDevice
        ? 'لم يتم العثور على مايكروفون متصل على هذا الجهاز'
        : 'تعذر تشغيل المايكروفون في هذا المتصفح';

    setVoiceRecordUI({ recording: false, statusText: 'تعذر تشغيل المايك', durationSec: 0 });
    showToast(msg, 'error');
    return;
  }

  captureState.isStartingRecording = false;

  // If the capture modal was closed while awaiting microphone permission, release tracks immediately
  if (!dom.modalCapture || dom.modalCapture.hidden) {
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore
      }
    }
    return;
  }

  try {
    const mimeType = pickSupportedAudioMimeType();
    const recorder = mimeType
      ? new window.MediaRecorder(stream, { mimeType })
      : new window.MediaRecorder(stream);

    captureState.mediaStream = stream;
    captureState.mediaRecorder = recorder;
    captureState.audioChunks = [];
    captureState.isRecording = true;
    captureState.discardOnStop = false;
    captureState.recordStartedAt = Date.now();

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        captureState.audioChunks.push(event.data);
      }
    };

    recorder.onerror = () => {
      cleanupMediaStream();
      captureState.isRecording = false;
      captureState.mediaRecorder = null;
      setVoiceRecordUI({ recording: false, statusText: 'فشل التسجيل', durationSec: 0 });
      showToast('حدث خطأ أثناء التسجيل الصوتي — حاول مرة أخرى', 'error');
    };

    recorder.onstop = () => {
      const elapsedSec = Math.max(
        1,
        Math.round((Date.now() - captureState.recordStartedAt) / 1000)
      );
      const shouldDiscard = captureState.discardOnStop;
      const chunks = captureState.audioChunks.slice();
      const finalMime = recorder.mimeType || mimeType || 'audio/webm';

      cleanupMediaStream();
      captureState.isRecording = false;
      captureState.mediaRecorder = null;
      captureState.audioChunks = [];
      captureState.discardOnStop = false;

      if (shouldDiscard || chunks.length === 0) {
        setVoiceRecordUI({
          recording: false,
          statusText: captureState.audio ? 'تم حفظ التسجيل' : 'جاهز',
          durationSec: captureState.audio ? captureState.audio.durationSec : 0,
        });
        return;
      }

      const blob = new Blob(chunks, { type: finalMime });
      if (captureState.audio && captureState.audio.objectUrl) {
        try {
          URL.revokeObjectURL(captureState.audio.objectUrl);
        } catch {
          // Ignore
        }
      }

      captureState.audio = {
        existingMediaId: null,
        blob,
        objectUrl: URL.createObjectURL(blob),
        durationSec: elapsedSec,
        isNew: true,
      };

      renderCaptureAudioPreview();
      setVoiceRecordUI({
        recording: false,
        statusText: 'التسجيل جاهز للمعاينة',
        durationSec: elapsedSec,
      });
      showToast('تم حفظ التسجيل الصوتي في الملاحظة', 'success');
    };

    recorder.start();
    setVoiceRecordUI({ recording: true, statusText: 'جاري التسجيل...', durationSec: 0 });

    captureState.recordTimerInterval = window.setInterval(() => {
      const sec = Math.floor((Date.now() - captureState.recordStartedAt) / 1000);
      if (dom.recordTimer) dom.recordTimer.textContent = formatTimer(sec);
    }, 250);
  } catch {
    cleanupMediaStream();
    captureState.isRecording = false;
    captureState.mediaRecorder = null;
    setVoiceRecordUI({ recording: false, statusText: 'تعذر بدء التسجيل', durationSec: 0 });
    showToast('المتصفح لا يدعم صيغة التسجيل الصوتي المتاحة', 'error');
  }
}

function getSpeechRecognitionCtor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function stopArabicDictation() {
  if (captureState.recognition) {
    try {
      captureState.recognition.onresult = null;
      captureState.recognition.onerror = null;
      captureState.recognition.onend = null;
      captureState.recognition.stop();
    } catch {
      // Ignore
    }
    captureState.recognition = null;
  }
  captureState.isDictating = false;
  setDictateUI({
    dictating: false,
    statusText: captureState.audio ? 'التسجيل جاهز' : 'جاهز',
  });
}

function toggleArabicDictation() {
  if (captureState.isDictating) {
    stopArabicDictation();
    showToast('تم إيقاف الإملاء العربي', 'info');
    return;
  }

  const SpeechRecognitionCtor = getSpeechRecognitionCtor();
  if (!SpeechRecognitionCtor) {
    setDictateUI({ dictating: false, statusText: 'الإملاء غير مدعوم هنا' });
    showToast(
      'الإملاء العربي المباشر غير مدعوم في هذا المتصفح — يمكنك استخدام التسجيل الصوتي أو الكتابة مباشرة',
      'info',
      4200
    );
    return;
  }

  if (captureState.isRecording) {
    stopAudioRecording({ discard: false });
  }

  try {
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'ar-EG';
    recognition.continuous = true;
    recognition.interimResults = true;

    captureState.recognition = recognition;
    captureState.isDictating = true;
    captureState.dictationBaseNote = (dom.inputNote?.value || '').trim();
    captureState.dictationFinalText = '';

    recognition.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const transcript = (res[0]?.transcript || '').trim();
        if (!transcript) continue;
        if (res.isFinal) {
          finalChunk += (finalChunk ? ' ' : '') + transcript;
        } else {
          interimChunk += (interimChunk ? ' ' : '') + transcript;
        }
      }

      if (finalChunk) {
        captureState.dictationFinalText = captureState.dictationFinalText
          ? `${captureState.dictationFinalText} ${finalChunk}`
          : finalChunk;
      }

      const combinedDictation = [captureState.dictationFinalText, interimChunk]
        .filter(Boolean)
        .join(' ');

      if (dom.inputNote) {
        dom.inputNote.value = [captureState.dictationBaseNote, combinedDictation]
          .filter(Boolean)
          .join(captureState.dictationBaseNote ? '\n' : '');
      }
    };

    recognition.onerror = (event) => {
      const code = event?.error || '';
      stopArabicDictation();
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        showToast('تم رفض صلاحية المايكروفون للإملاء العربي', 'error');
      } else if (code !== 'aborted' && code !== 'no-speech') {
        showToast('توقف الإملاء العربي — يمكنك الاستمرار بالكتابة أو التسجيل الصوتي', 'info');
      }
    };

    recognition.onend = () => {
      if (captureState.isDictating) {
        captureState.isDictating = false;
        captureState.recognition = null;
        setDictateUI({ dictating: false, statusText: 'تم تحويل الكلام لنص' });
      }
    };

    recognition.start();
    setDictateUI({ dictating: true, statusText: 'يستمع للعربية الآن...' });
  } catch {
    stopArabicDictation();
    showToast('تعذر تشغيل الإملاء العربي في هذا المتصفح', 'error');
  }
}

function handleAddScreenshotFiles(fileList) {
  const files = Array.from(fileList || []).filter(
    (f) => f instanceof Blob && (!f.type || f.type.startsWith('image/'))
  );
  if (files.length === 0) return captureState.imageProcessingPromise;

  const task = captureState.imageProcessingPromise.then(async () => {
    const remaining = MAX_SCREENSHOTS - captureState.screenshots.length;
    if (remaining <= 0) {
      showToast(`الحد الأقصى ${MAX_SCREENSHOTS} لقطات شاشة لكل ملاحظة`, 'info');
      return;
    }

    const batch = files.slice(0, remaining);
    if (files.length > remaining) {
      showToast(`تم قبول ${remaining} صور فقط — الحد الأقصى ${MAX_SCREENSHOTS} صور`, 'info');
    }

    for (const file of batch) {
      try {
        const compressed = await compressImageFile(file, 1280, 0.8);
        if (!dom.modalCapture || dom.modalCapture.hidden) {
          return;
        }
        const objectUrl = URL.createObjectURL(compressed);
        captureState.screenshots.push({
          key: generateId('shot'),
          existingMediaId: null,
          blob: compressed,
          objectUrl,
          isNew: true,
        });
      } catch {
        showToast('تعذر معالجة إحدى الصور المرفقة', 'error');
      }
    }

    renderCaptureScreenshots();
  });

  captureState.imageProcessingPromise = task.catch(() => {});
  return captureState.imageProcessingPromise;
}

function resetCaptureFormState() {
  stopAudioRecording({ discard: true });
  stopArabicDictation();
  clearCaptureMediaUrls();

  captureState.editingEntryId = '';
  captureState.editingTranscript = '';
  captureState.selectedDimensions = new Set();
  captureState.lastSelectedDimensionId = '';

  if (dom.formCapture) dom.formCapture.reset();
  if (dom.entryId) dom.entryId.value = '';
  if (dom.inputPlatform) dom.inputPlatform.value = PLATFORMS[0]?.id || 'facebook';
  if (dom.inputAwareness) dom.inputAwareness.value = '';
  if (dom.inputRating) dom.inputRating.value = '2';
  if (dom.inputScreenshots) dom.inputScreenshots.value = '';

  renderCaptureDimensions();
  renderCaptureScreenshots();
  renderCaptureAudioPreview();
  setVoiceRecordUI({ recording: false, statusText: 'جاهز', durationSec: 0 });
  setDictateUI({ dictating: false });
}

async function openCaptureModal(options = {}) {
  if (!dom.modalCapture) return;

  lastFocusedBeforeModal = document.activeElement;
  resetCaptureFormState();

  const {
    editEntryId = '',
    prefillCompetitor = '',
    prefillDimension = '',
    prefillUrl = '',
    prefillNote = '',
    prefillPlatform = '',
  } = options;

  if (editEntryId) {
    const entry = await getEntry(editEntryId);
    if (!entry) {
      showToast('لم يتم العثور على الملاحظة المطلوبة', 'error');
      return;
    }

    captureState.editingEntryId = entry.id;
    captureState.editingTranscript = entry.transcript || '';

    if (dom.captureModalTitle) dom.captureModalTitle.textContent = 'تعديل الملاحظة';
    if (dom.btnSaveEntry) dom.btnSaveEntry.textContent = 'حفظ التعديلات';
    if (dom.entryId) dom.entryId.value = entry.id;
    if (dom.inputCompetitor) dom.inputCompetitor.value = entry.competitorName || '';
    if (dom.inputPlatform) dom.inputPlatform.value = entry.platform || 'facebook';
    if (dom.inputUrl) dom.inputUrl.value = entry.url || '';
    if (dom.inputNote) dom.inputNote.value = entry.note || '';
    if (dom.inputAwareness) dom.inputAwareness.value = entry.awarenessStage || '';
    if (dom.inputRating) dom.inputRating.value = String(entry.rating || 2);

    for (const dimId of entry.dimensions || []) {
      captureState.selectedDimensions.add(dimId);
      captureState.lastSelectedDimensionId = dimId;
    }

    const media = await getEntryMedia(entry.id).catch(() => ({
      screenshots: [],
      audio: null,
    }));

    for (const shot of media.screenshots || []) {
      if (shot && shot.blob instanceof Blob) {
        captureState.screenshots.push({
          key: generateId('shot'),
          existingMediaId: shot.id,
          blob: shot.blob,
          objectUrl: URL.createObjectURL(shot.blob),
          isNew: false,
        });
      }
    }

    if (media.audio && media.audio.blob instanceof Blob) {
      captureState.audio = {
        existingMediaId: media.audio.id,
        blob: media.audio.blob,
        objectUrl: URL.createObjectURL(media.audio.blob),
        durationSec: entry.audioDurationSec || 0,
        isNew: false,
      };
      setVoiceRecordUI({
        recording: false,
        statusText: 'تسجيل صوتي مرفق',
        durationSec: entry.audioDurationSec || 0,
      });
    }

    renderCaptureDimensions();
    renderCaptureScreenshots();
    renderCaptureAudioPreview();
  } else {
    if (dom.captureModalTitle) dom.captureModalTitle.textContent = 'التقاط ملاحظة سريعة';
    if (dom.btnSaveEntry) dom.btnSaveEntry.textContent = 'حفظ الملاحظة';

    if (prefillCompetitor && dom.inputCompetitor) {
      dom.inputCompetitor.value = prefillCompetitor;
    }
    if (prefillUrl && dom.inputUrl) {
      dom.inputUrl.value = prefillUrl;
    }
    if (prefillNote && dom.inputNote) {
      dom.inputNote.value = prefillNote;
    }
    if (prefillPlatform && dom.inputPlatform) {
      dom.inputPlatform.value = prefillPlatform;
    }
    if (prefillDimension && getDimensionById(prefillDimension)) {
      captureState.selectedDimensions.add(prefillDimension);
      captureState.lastSelectedDimensionId = prefillDimension;
      renderCaptureDimensions();
    }
  }

  dom.modalCapture.hidden = false;
  syncBodyModalLock();

  // Focus the first unfilled essential field
  if (dom.inputCompetitor && !dom.inputCompetitor.value.trim()) {
    dom.inputCompetitor.focus();
  } else {
    dom.inputNote?.focus();
  }
}

function closeCaptureModal() {
  if (!dom.modalCapture || dom.modalCapture.hidden) return;
  resetCaptureFormState();
  dom.modalCapture.hidden = true;
  syncBodyModalLock();
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
  }
}

async function handleSaveCaptureSubmit(event) {
  event.preventDefault();

  if (captureState.isRecording) {
    showToast('أوقف التسجيل الصوتي الأول قبل الحفظ', 'info');
    return;
  }
  if (captureState.isDictating) {
    stopArabicDictation();
  }

  // Wait for any in-flight screenshot compression to finish before validating/saving
  await captureState.imageProcessingPromise;

  const competitorName = (dom.inputCompetitor?.value || '').trim();
  if (!competitorName) {
    showToast('اكتب اسم المنافس الأول', 'error');
    dom.inputCompetitor?.focus();
    return;
  }

  const dimensions = Array.from(captureState.selectedDimensions);
  if (dimensions.length === 0) {
    showToast('اختر بُعد واحد على الأقل من أبعاد المسطرة', 'error');
    dom.captureDimensions?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  const rawUrl = (dom.inputUrl?.value || '').trim();
  let safeUrl = '';
  if (rawUrl) {
    safeUrl = sanitizeExternalUrl(rawUrl);
    if (!safeUrl) {
      showToast('الرابط غير صالح — استخدم رابط يبدأ بـ https:// أو http://', 'error');
      dom.inputUrl?.focus();
      return;
    }
  }

  const note = (dom.inputNote?.value || '').trim();
  const hasScreenshots = captureState.screenshots.length > 0;
  const hasAudio = Boolean(captureState.audio);

  if (!note && !safeUrl && !hasScreenshots && !hasAudio) {
    showToast('اكتب ملاحظة أو أضف رابط أو صوت أو لقطة شاشة قبل الحفظ', 'error');
    dom.inputNote?.focus();
    return;
  }

  if (dom.btnSaveEntry) dom.btnSaveEntry.disabled = true;

  try {
    const isEdit = Boolean(captureState.editingEntryId);
    const entryId = isEdit ? captureState.editingEntryId : generateId('entry');

    // Persist new screenshot blobs to IndexedDB media store
    const screenshotIds = [];
    for (const shot of captureState.screenshots) {
      if (shot.existingMediaId) {
        screenshotIds.push(shot.existingMediaId);
      } else if (shot.blob instanceof Blob) {
        const mediaId = await saveMediaBlob(entryId, 'image', shot.blob);
        screenshotIds.push(mediaId);
      }
    }

    // Persist new audio blob to IndexedDB media store
    let audioId = null;
    let audioDurationSec = 0;
    if (captureState.audio) {
      audioDurationSec = captureState.audio.durationSec || 0;
      if (captureState.audio.existingMediaId) {
        audioId = captureState.audio.existingMediaId;
      } else if (captureState.audio.blob instanceof Blob) {
        audioId = await saveMediaBlob(entryId, 'audio', captureState.audio.blob);
      }
    }

    await saveEntry({
      id: entryId,
      clientId: state.activeClientId,
      competitorName,
      platform: dom.inputPlatform?.value || 'facebook',
      dimensions,
      awarenessStage: dom.inputAwareness?.value || '',
      url: safeUrl,
      note,
      transcript: captureState.editingTranscript || '',
      screenshotIds,
      audioId,
      audioDurationSec,
      rating: Number(dom.inputRating?.value || 2),
    });

    // Ensure competitor name is registered on the active client profile
    const activeClient = getActiveClient();
    if (activeClient) {
      const existingComps = Array.isArray(activeClient.competitors)
        ? activeClient.competitors
        : [];
      const alreadyExists = existingComps.some(
        (c) => normalizeArabicKey(c) === normalizeArabicKey(competitorName)
      );
      if (!alreadyExists) {
        await saveClient({
          ...activeClient,
          competitors: [...existingComps, competitorName],
        });
      }
    }

    closeCaptureModal();
    await refreshWorkspaceData();
    showToast(isEdit ? 'تم تحديث الملاحظة بنجاح' : 'تم حفظ الملاحظة في مسطرة التحليل', 'success');
  } catch (err) {
    showToast(err?.message || 'حدث خطأ أثناء حفظ الملاحظة', 'error');
  } finally {
    if (dom.btnSaveEntry) dom.btnSaveEntry.disabled = false;
  }
}

/* ==========================================================================
   FULLSCREEN SCREENSHOT LIGHTBOX
   ========================================================================== */

async function openLightboxByMediaId(mediaId, fallbackSrc = '') {
  if (!dom.modalLightbox || !dom.lightboxImg) return;

  lastFocusedBeforeModal = document.activeElement;
  if (lightboxObjectUrl) {
    try {
      URL.revokeObjectURL(lightboxObjectUrl);
    } catch {
      // Ignore
    }
    lightboxObjectUrl = null;
  }

  let imgSrc = fallbackSrc;
  if (mediaId) {
    try {
      const mediaRec = await getMediaBlob(mediaId);
      if (mediaRec && mediaRec.blob instanceof Blob) {
        lightboxObjectUrl = URL.createObjectURL(mediaRec.blob);
        imgSrc = lightboxObjectUrl;
      }
    } catch {
      // Fall back cleanly to thumbnail src
    }
  }

  if (!imgSrc) {
    showToast('تعذر تحميل الصورة للمعاينة', 'error');
    return;
  }

  dom.lightboxImg.src = imgSrc;
  dom.modalLightbox.hidden = false;
  syncBodyModalLock();
  dom.lightboxClose?.focus();
}

function closeLightbox() {
  if (!dom.modalLightbox || dom.modalLightbox.hidden) return;
  dom.modalLightbox.hidden = true;
  if (dom.lightboxImg) dom.lightboxImg.removeAttribute('src');
  if (lightboxObjectUrl) {
    try {
      URL.revokeObjectURL(lightboxObjectUrl);
    } catch {
      // Ignore
    }
    lightboxObjectUrl = null;
  }
  syncBodyModalLock();
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
  }
}

/* ==========================================================================
   EVENT BINDINGS
   ========================================================================== */

function bindEvents() {
  // Bottom navigation
  for (const btn of dom.navButtons) {
    btn.addEventListener('click', () => {
      switchView(btn.dataset.view);
    });
  }

  // Open Quick Capture FAB & Empty State button
  dom.btnOpenCapture?.addEventListener('click', () => {
    openCaptureModal();
  });
  dom.btnEmptyCapture?.addEventListener('click', () => {
    openCaptureModal();
  });

  // Header Quick Search button
  dom.btnToggleSearch?.addEventListener('click', () => {
    if (state.activeView !== 'board') {
      switchView('board');
    }
    dom.boardSearchWrap?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    dom.searchEntries?.focus();
    dom.btnToggleSearch.setAttribute('aria-expanded', 'true');
  });

  // Client Switcher Modal triggers
  dom.btnClientSwitcher?.addEventListener('click', openClientsModal);
  dom.btnCloseClients?.addEventListener('click', closeClientsModal);
  dom.modalClients?.addEventListener('click', (event) => {
    if (event.target === dom.modalClients) closeClientsModal();
  });

  // Clients list delegation (select / inline delete confirm)
  dom.clientsList?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const clientId = btn.dataset.clientId || '';

    if (action === 'select-client' && clientId) {
      await setActiveClient(clientId, { announce: true });
      closeClientsModal();
      return;
    }

    if (action === 'request-delete-client' && clientId) {
      state.pendingDeleteClientId = clientId;
      renderClientsList();
      return;
    }

    if (action === 'cancel-delete-client') {
      state.pendingDeleteClientId = null;
      renderClientsList();
      return;
    }

    if (action === 'confirm-delete-client' && clientId) {
      try {
        await deleteClient(clientId);
        state.pendingDeleteClientId = null;
        await ensureActiveClientLoaded();
        await refreshWorkspaceData();
        showToast('تم حذف مساحة العميل وكل ملاحظاتها', 'info');
      } catch (err) {
        showToast(err?.message || 'تعذر حذف العميل', 'error');
      }
    }
  });

  // Add new client form
  dom.formAddClient?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = (dom.inputClientName?.value || '').trim();
    const niche = (dom.inputClientNiche?.value || '').trim();

    if (!name) {
      showToast('اكتب اسم العميل أو البراند الأول', 'error');
      dom.inputClientName?.focus();
      return;
    }

    try {
      const created = await saveClient({ name, niche, competitors: [] });
      state.clients = await listClients();
      if (dom.formAddClient) dom.formAddClient.reset();
      await setActiveClient(created.id, { announce: false });
      closeClientsModal();
      showToast(`تم إنشاء وتفعيل مساحة: ${created.name}`, 'success');
    } catch (err) {
      showToast(err?.message || 'تعذر إنشاء العميل الجديد', 'error');
    }
  });

  // Missing SOP Dimension pill -> Quick Capture with that dimension pre-selected
  dom.sopMissingPills?.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-missing-dim]');
    if (!pill) return;
    const dimId = pill.dataset.missingDim || '';
    if (dimId) {
      openCaptureModal({ prefillDimension: dimId });
    }
  });

  // Board Dimension Filter chips
  dom.filterDimensions?.addEventListener('click', async (event) => {
    const chip = event.target.closest('[data-filter-dim]');
    if (!chip) return;
    const dimId = chip.dataset.filterDim || '';
    state.filters.dimensionId = state.filters.dimensionId === dimId && dimId !== '' ? '' : dimId;
    renderFilterDimensions();
    await applyEntryFiltersAndRender();
  });

  // Board Competitor dropdown filter
  dom.filterCompetitor?.addEventListener('change', async () => {
    state.filters.competitorName = dom.filterCompetitor.value || '';
    await applyEntryFiltersAndRender();
  });

  // Board live text search
  dom.searchEntries?.addEventListener('input', () => {
    const val = dom.searchEntries.value || '';
    if (dom.btnClearSearch) dom.btnClearSearch.hidden = !val.trim();
    if (searchDebounceTimer) window.clearTimeout(searchDebounceTimer);
    searchDebounceTimer = window.setTimeout(async () => {
      state.filters.query = val.trim();
      await applyEntryFiltersAndRender();
    }, 100);
  });

  dom.btnClearSearch?.addEventListener('click', async () => {
    if (dom.searchEntries) {
      dom.searchEntries.value = '';
      dom.searchEntries.focus();
    }
    dom.btnClearSearch.hidden = true;
    state.filters.query = '';
    await applyEntryFiltersAndRender();
  });

  // Entries list delegation (edit / inline delete / open lightbox)
  dom.entriesList?.addEventListener('click', async (event) => {
    const trigger = event.target.closest('[data-action]');
    if (!trigger) return;
    const action = trigger.dataset.action;

    if (action === 'open-lightbox') {
      const mediaId = trigger.dataset.mediaId || '';
      const img = trigger.querySelector('img');
      await openLightboxByMediaId(mediaId, img?.src || '');
      return;
    }

    const entryId = trigger.dataset.entryId || '';
    if (!entryId) return;

    if (action === 'edit-entry') {
      await openCaptureModal({ editEntryId: entryId });
      return;
    }

    if (action === 'request-delete-entry') {
      state.pendingDeleteEntryId = entryId;
      await renderEntriesList();
      return;
    }

    if (action === 'cancel-delete-entry') {
      state.pendingDeleteEntryId = null;
      await renderEntriesList();
      return;
    }

    if (action === 'confirm-delete-entry') {
      try {
        await deleteEntry(entryId);
        state.pendingDeleteEntryId = null;
        await refreshWorkspaceData();
        showToast('تم حذف الملاحظة', 'info');
      } catch (err) {
        showToast(err?.message || 'تعذر حذف الملاحظة', 'error');
      }
    }
  });

  // Competitors View: Add named competitor
  dom.formAddCompetitor?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const newName = (dom.inputNewCompetitor?.value || '').trim();
    if (!newName) {
      showToast('اكتب اسم المنافس الأول', 'error');
      dom.inputNewCompetitor?.focus();
      return;
    }

    const activeClient = getActiveClient();
    if (!activeClient) return;

    const existing = Array.isArray(activeClient.competitors)
      ? activeClient.competitors
      : [];
    if (existing.some((c) => normalizeArabicKey(c) === normalizeArabicKey(newName))) {
      showToast('المنافس ده مضاف بالفعل في المساحة الحالية', 'info');
      return;
    }

    try {
      await saveClient({
        ...activeClient,
        competitors: [...existing, newName],
      });
      if (dom.inputNewCompetitor) dom.inputNewCompetitor.value = '';
      await refreshWorkspaceData();
      showToast(`تمت إضافة المنافس: ${newName}`, 'success');
    } catch (err) {
      showToast(err?.message || 'تعذر إضافة المنافس', 'error');
    }
  });

  // Competitors Grid delegation
  dom.competitorsGrid?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const competitor = btn.dataset.competitor || '';

    if (action === 'capture-for-competitor') {
      await openCaptureModal({ prefillCompetitor: competitor });
      return;
    }

    if (action === 'filter-by-competitor' && competitor) {
      state.filters.competitorName = competitor;
      if (dom.filterCompetitor) dom.filterCompetitor.value = competitor;
      switchView('board');
      await applyEntryFiltersAndRender();
    }
  });

  // Quick Capture Modal controls
  dom.btnCloseCapture?.addEventListener('click', closeCaptureModal);
  dom.btnCloseCaptureX?.addEventListener('click', closeCaptureModal);
  dom.modalCapture?.addEventListener('click', (event) => {
    if (event.target === dom.modalCapture) closeCaptureModal();
  });

  dom.formCapture?.addEventListener('submit', handleSaveCaptureSubmit);

  // Quick Capture Dimension multi-select chips
  dom.captureDimensions?.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-capture-dim]');
    if (!chip) return;
    const dimId = chip.dataset.captureDim || '';
    if (!dimId) return;

    if (captureState.selectedDimensions.has(dimId)) {
      captureState.selectedDimensions.delete(dimId);
    } else {
      captureState.selectedDimensions.add(dimId);
      captureState.lastSelectedDimensionId = dimId;
    }
    renderCaptureDimensions();
  });

  // Auto-detect platform when typing/pasting URL manually
  dom.inputUrl?.addEventListener('change', () => {
    const detected = detectPlatformFromUrl(dom.inputUrl.value);
    if (detected && dom.inputPlatform) {
      dom.inputPlatform.value = detected;
    }
  });

  // Paste URL button
  dom.btnPasteUrl?.addEventListener('click', async () => {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      dom.inputUrl?.focus();
      showToast('اضغط مطولاً داخل خانة الرابط واعمل لصق يدوياً', 'info');
      return;
    }
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        showToast('الحافظة فاضية حالياً', 'info');
        return;
      }
      const extracted = extractFirstUrlFromText(text) || text;
      if (dom.inputUrl) dom.inputUrl.value = extracted;
      const detected = detectPlatformFromUrl(extracted);
      if (detected && dom.inputPlatform) dom.inputPlatform.value = detected;
      showToast('تم لصق الرابط بنجاح', 'success');
    } catch {
      dom.inputUrl?.focus();
      showToast('المتصفح منع القراءة التلقائية — الصق الرابط يدوياً في الخانة', 'info');
    }
  });

  // Voice Note Studio buttons
  dom.btnRecordAudio?.addEventListener('click', toggleAudioRecording);
  dom.btnDictateAr?.addEventListener('click', toggleArabicDictation);

  dom.audioPreviewWrap?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action="remove-capture-audio"]');
    if (!btn) return;
    if (captureState.audio && captureState.audio.objectUrl) {
      try {
        URL.revokeObjectURL(captureState.audio.objectUrl);
      } catch {
        // Ignore
      }
    }
    captureState.audio = null;
    renderCaptureAudioPreview();
    setVoiceRecordUI({ recording: false, statusText: 'جاهز', durationSec: 0 });
    showToast('تم حذف التسجيل الصوتي', 'info');
  });

  // Screenshots file picker, keyboard trigger & paste support
  dom.inputScreenshots?.addEventListener('change', async () => {
    await handleAddScreenshotFiles(dom.inputScreenshots.files);
    dom.inputScreenshots.value = '';
  });

  dom.screenshotsDropzone?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      dom.inputScreenshots?.click();
    }
  });

  dom.screenshotsPreview?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action="remove-capture-shot"]');
    if (!btn) return;
    const key = btn.dataset.shotKey;
    const idx = captureState.screenshots.findIndex((s) => s.key === key);
    if (idx === -1) return;
    const [removed] = captureState.screenshots.splice(idx, 1);
    if (removed && removed.objectUrl) {
      try {
        URL.revokeObjectURL(removed.objectUrl);
      } catch {
        // Ignore
      }
    }
    renderCaptureScreenshots();
  });

  // Allow pasting screenshots directly when Quick Capture modal is open
  window.addEventListener('paste', async (event) => {
    if (!dom.modalCapture || dom.modalCapture.hidden) return;
    const items = Array.from(event.clipboardData?.items || []);
    const imageFiles = items
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter(Boolean);
    if (imageFiles.length > 0) {
      event.preventDefault();
      await handleAddScreenshotFiles(imageFiles);
      showToast('تم إرفاق الصورة من الحافظة', 'success');
    }
  });

  // Export & Sync Hub actions
  dom.btnCopyMd?.addEventListener('click', async () => {
    const activeClient = getActiveClient();
    const md = buildHodaMarkdown(activeClient, state.allClientEntries);
    const ok = await copyTextToClipboard(md);
    if (ok) {
      showToast('تم نسخ ملف Markdown جاهز لـ Hoda OS / Gemini', 'success');
    } else {
      showToast('تعذر النسخ التلقائي — يمكنك التحديد من المعاينة بالأسفل', 'error');
    }
  });

  dom.btnDownloadMd?.addEventListener('click', () => {
    const activeClient = getActiveClient();
    const md = buildHodaMarkdown(activeClient, state.allClientEntries);
    const filename = buildSafeExportFilename(activeClient?.name || 'workshop', 'md');
    downloadTextFile(filename, md, 'text/markdown;charset=utf-8');
    showToast('تم تحميل ملف Markdown بنجاح', 'success');
  });

  dom.btnDownloadCsv?.addEventListener('click', () => {
    const activeClient = getActiveClient();
    const csv = buildNotionCSV(activeClient, state.allClientEntries);
    const filename = buildSafeExportFilename(activeClient?.name || 'notion', 'csv');
    downloadTextFile(filename, csv, 'text/csv;charset=utf-8');
    showToast('تم تصدير ملف CSV جاهز لـ Notion', 'success');
  });

  dom.btnBackupJson?.addEventListener('click', async () => {
    try {
      const json = await exportFullBackupJSON();
      const filename = buildSafeExportFilename('full-backup', 'json');
      downloadTextFile(filename, json, 'application/json;charset=utf-8');
      showToast('تم تحميل النسخة الاحتياطية الكاملة بالصور والصوتيات', 'success');
    } catch (err) {
      showToast(err?.message || 'تعذر إنشاء النسخة الاحتياطية', 'error');
    }
  });

  dom.restoreJsonLabel?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      dom.inputRestoreJson?.click();
    }
  });

  dom.inputRestoreJson?.addEventListener('change', async () => {
    const file = dom.inputRestoreJson.files?.[0];
    if (!file) return;

    try {
      const jsonText = await file.text();
      const summary = await importFullBackupJSON(jsonText, 'merge');
      await ensureActiveClientLoaded();
      await refreshWorkspaceData();
      showToast(
        `تمت الاستعادة بنجاح: ${summary.importedClients} عميل · ${summary.importedEntries} ملاحظة · ${summary.importedMedia} مرفق`,
        'success',
        4200
      );
    } catch (err) {
      showToast(err?.message || 'ملف النسخة الاحتياطية غير صالح', 'error', 4200);
    } finally {
      dom.inputRestoreJson.value = '';
    }
  });

  // Lightbox controls
  dom.lightboxClose?.addEventListener('click', closeLightbox);
  dom.modalLightbox?.addEventListener('click', (event) => {
    if (event.target === dom.modalLightbox) closeLightbox();
  });

  // Global Escape key handler (closes topmost modal cleanly)
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (dom.modalLightbox && !dom.modalLightbox.hidden) {
      closeLightbox();
    } else if (dom.modalCapture && !dom.modalCapture.hidden) {
      closeCaptureModal();
    } else if (dom.modalClients && !dom.modalClients.hidden) {
      closeClientsModal();
    }
  });

  // Clean up object URLs on page unload
  window.addEventListener('beforeunload', () => {
    revokeBoardObjectUrls();
    clearCaptureMediaUrls();
    if (lightboxObjectUrl) {
      try {
        URL.revokeObjectURL(lightboxObjectUrl);
      } catch {
        // Ignore
      }
    }
  });
}

/* ==========================================================================
   BOOT SEQUENCE
   ========================================================================== */

async function boot() {
  initPwaLifecycle();
  populateCaptureStaticSelects();
  renderCaptureDimensions();
  bindEvents();

  const sharedPayload = consumeShareTargetParams();

  try {
    await initDB();
    await ensureActiveClientLoaded();
    await refreshWorkspaceData();

    if (sharedPayload) {
      await openCaptureModal({
        prefillUrl: sharedPayload.url,
        prefillNote: sharedPayload.note,
        prefillPlatform: sharedPayload.platform,
      });
      showToast('تم استلام المشاركة — أكمل التصنيف واحفظ الملاحظة', 'info');
    }
  } catch (err) {
    showToast(
      err?.message || 'تعذر تهيئة قاعدة البيانات المحلية في هذا المتصفح',
      'error',
      5000
    );
  }
}

boot();
