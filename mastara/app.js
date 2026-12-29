/**
 * مسطرة الورشة v2 (Mastara El-Warsha) — Application Controller
 * Pure ES module (zero external dependencies)
 * Handles PWA lifecycle, Web Share Target, Preloaded Real Client Workspaces & Master Briefs,
 * One-Handed Quick Capture (Voice Note + Arabic ar-EG STT + 1-4 Compressed Screenshots),
 * Analysis Board, Trend Radar Hub (6Ps + Live Launchers + IndexedDB v2),
 * Mahmoud OS Brain Vault (Identity, Proof Firewall, Workshop Cheat Sheet, 12-Point Checklist,
 * Mobile Remote Guide) & Super Hoda Prompt Exporter.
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
  MAHMOUD_PROFILE,
  MAHMOUD_THINKING_OS,
  MY_FOLLOWING_AND_INTERESTS,
  PRELOADED_CLIENTS,
  COPY_DNA_CHECKLIST,
  WORKSHOP_CHEATSHEET,
  RADAR_CHANNELS,
  RADAR_URGENCY_LEVELS,
  RADAR_STARTER_SIGNALS,
  MOBILE_WORKFLOW_GUIDE,
  getRadarChannelById,
  getRadarUrgencyById,
} from './mahmoud-vault.js';

import {
  initDB,
  listClients,
  saveClient,
  deleteClient,
  seedPreloadedClients,
  listEntries,
  getEntry,
  saveEntry,
  deleteEntry,
  seedStarterRadarSignals,
  listRadarSignals,
  getRadarSignal,
  saveRadarSignal,
  deleteRadarSignal,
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
  buildClientBriefMarkdown,
  buildRadarSignalPrompt,
  buildRadarDigestMarkdown,
  buildSuperHodaPrompt,
  buildPersonalBrandPostAndDesignPrompt,
  buildNotionCSV,
  downloadTextFile,
  copyTextToClipboard,
  buildSafeExportFilename,
} from './export.js';

/* ==========================================================================
   CONSTANTS & STATE
   ========================================================================== */

const STORAGE_ACTIVE_CLIENT_KEY = 'mastara_active_client_id';
const STORAGE_CHECKLIST_KEY = 'mastara_checklist_v2';
const MAX_SCREENSHOTS = 4;

const CHECKLIST_CATEGORIES = [
  { id: 'copy_dna', titleAr: '1. قواعد Copy DNA و Fact-To-Copy Firewall' },
  { id: 'buyer_shoes', titleAr: '2. اختبار عين المشتري (Buyer-Shoes)' },
  { id: 'reader_sim', titleAr: '3. محاكاة القارئ المصري (KNOW-0107) و 6Ps' },
];

const RADAR_STATUS_OPTIONS = [
  { id: 'new', labelAr: 'جديد' },
  { id: 'written', labelAr: 'اتكتب' },
  { id: 'published', labelAr: 'اتنشر' },
];

const state = {
  activeView: 'board',
  activeBrainSubtab: 'identity',
  exportPreviewMode: 'super',
  clients: [],
  activeClientId: '',
  allClientEntries: [],
  filteredEntries: [],
  filters: {
    dimensionId: '',
    competitorName: '',
    query: '',
  },
  allRadarSignals: [],
  filteredRadarSignals: [],
  radarFilters: {
    channelId: '',
    urgency: '',
    status: '',
    query: '',
  },
  checkedChecklistIds: new Set(),
  pendingDeleteClientId: null,
  pendingDeleteEntryId: null,
  pendingDeleteRadarId: null,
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

const radarModalState = {
  editingRadarId: '',
  urgency: 'soon',
  status: 'new',
};

let boardObjectUrls = [];
let lightboxObjectUrl = null;
let entriesRenderToken = 0;
let searchDebounceTimer = null;
let radarSearchDebounceTimer = null;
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
  viewRadar: document.getElementById('view-radar'),
  viewCompetitors: document.getElementById('view-competitors'),
  viewBrain: document.getElementById('view-brain'),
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

  // Radar View
  btnOpenRadarModal: document.getElementById('btn-open-radar-modal'),
  radarChannelChips: document.getElementById('radar-channel-chips'),
  radarLaunchersCard: document.getElementById('radar-launchers-card'),
  searchRadar: document.getElementById('search-radar'),
  btnClearRadarSearch: document.getElementById('btn-clear-radar-search'),
  filterRadarUrgency: document.getElementById('filter-radar-urgency'),
  filterRadarStatus: document.getElementById('filter-radar-status'),
  radarCountBadge: document.getElementById('radar-count-badge'),
  radarList: document.getElementById('radar-list'),
  radarEmptyState: document.getElementById('radar-empty-state'),
  radarEmptyTitle: document.getElementById('radar-empty-title'),
  radarEmptyDesc: document.getElementById('radar-empty-desc'),
  btnEmptyRadar: document.getElementById('btn-empty-radar'),

  // Radar Modal
  modalRadar: document.getElementById('modal-radar'),
  radarModalTitle: document.getElementById('radar-modal-title'),
  btnCloseRadarX: document.getElementById('btn-close-radar-x'),
  btnCloseRadar: document.getElementById('btn-close-radar'),
  formRadar: document.getElementById('form-radar'),
  radarId: document.getElementById('radar-id'),
  inputRadarUrgency: document.getElementById('input-radar-urgency'),
  inputRadarStatus: document.getElementById('input-radar-status'),
  inputRadarTitle: document.getElementById('input-radar-title'),
  inputRadarChannel: document.getElementById('input-radar-channel'),
  inputRadarClient: document.getElementById('input-radar-client'),
  radarUrgencyGroup: document.getElementById('radar-urgency-group'),
  inputRadarUrl: document.getElementById('input-radar-url'),
  btnPasteRadarUrl: document.getElementById('btn-paste-radar-url'),
  inputRadarSource: document.getElementById('input-radar-source'),
  inputRadarTargetSeries: document.getElementById('input-radar-target-series'),
  inputRadarAngle: document.getElementById('input-radar-angle'),
  radarSixpsDetails: document.getElementById('radar-sixps-details'),
  inputRadarPurpose: document.getElementById('input-radar-purpose'),
  inputRadarPerson: document.getElementById('input-radar-person'),
  inputRadarPoint: document.getElementById('input-radar-point'),
  inputRadarTrigger: document.getElementById('input-radar-trigger'),
  inputRadarNote: document.getElementById('input-radar-note'),
  btnSaveRadar: document.getElementById('btn-save-radar'),

  // Master Brief & Competitors View
  clientBriefCard: document.getElementById('client-brief-card'),
  formAddCompetitor: document.getElementById('form-add-competitor'),
  inputNewCompetitor: document.getElementById('input-new-competitor'),
  btnAddCompetitor: document.getElementById('btn-add-competitor'),
  competitorsGrid: document.getElementById('competitors-grid'),

  // Brain OS View & Subtabs
  brainSubtabButtons: Array.from(document.querySelectorAll('#brain-subtabs .subtab-btn[data-subtab]')),
  subtabIdentity: document.getElementById('subtab-identity'),
  subtabChecklist: document.getElementById('subtab-checklist'),
  subtabGuide: document.getElementById('subtab-guide'),
  subtabExport: document.getElementById('subtab-export'),

  // Brain Identity
  mahmoudProfileCard: document.getElementById('mahmoud-profile-card'),
  mahmoudThinkingCard: document.getElementById('mahmoud-thinking-card'),
  mahmoudInterestsList: document.getElementById('mahmoud-interests-list'),
  mahmoudFollowingList: document.getElementById('mahmoud-following-list'),
  formAddFollowing: document.getElementById('form-add-following'),
  inputFollowingName: document.getElementById('input-following-name'),
  inputFollowingType: document.getElementById('input-following-type'),
  inputFollowingUrl: document.getElementById('input-following-url'),
  inputFollowingWhy: document.getElementById('input-following-why'),
  factorySeries: document.getElementById('factory-series'),
  factoryPlatform: document.getElementById('factory-platform'),
  factoryRadarSignal: document.getElementById('factory-radar-signal'),
  factoryTopic: document.getElementById('factory-topic'),
  btnCopyBrandFactory: document.getElementById('btn-copy-brand-factory'),
  mahmoudLinksGrid: document.getElementById('mahmoud-links-grid'),
  verifiedProofList: document.getElementById('verified-proof-list'),
  workshopCheatsheetWrap: document.getElementById('workshop-cheatsheet-wrap'),

  // Brain Checklist
  checklistProgressCount: document.getElementById('checklist-progress-count'),
  checklistProgressPct: document.getElementById('checklist-progress-pct'),
  checklistProgressTrack: document.getElementById('checklist-progress-track'),
  checklistProgressBar: document.getElementById('checklist-progress-bar'),
  checklistStatusLabel: document.getElementById('checklist-status-label'),
  btnResetChecklist: document.getElementById('btn-reset-checklist'),
  checklistItems: document.getElementById('checklist-items'),

  // Brain Mobile Guide
  mobileGuideHero: document.getElementById('mobile-guide-hero'),
  mobileGuideRoutines: document.getElementById('mobile-guide-routines'),
  mobileInstallTips: document.getElementById('mobile-install-tips'),
  pwaInstallStatus: document.getElementById('pwa-install-status'),

  // Brain Export
  superPromptSummary: document.getElementById('super-prompt-summary'),
  btnCopySuperPrompt: document.getElementById('btn-copy-super-prompt'),
  btnCopyMd: document.getElementById('btn-copy-md'),
  btnCopyRadarMd: document.getElementById('btn-copy-radar-md'),
  btnDownloadMd: document.getElementById('btn-download-md'),
  btnDownloadCsv: document.getElementById('btn-download-csv'),
  btnBackupJson: document.getElementById('btn-backup-json'),
  inputRestoreJson: document.getElementById('input-restore-json'),
  restoreJsonLabel: document.querySelector('label[for="input-restore-json"]'),
  exportPreviewTabs: document.getElementById('export-preview-tabs'),
  mdPreview: document.getElementById('md-preview'),
  mdPreviewMeta: document.getElementById('md-preview-meta'),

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
  copy: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`,
  spark: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>`,
  chevronDown: `<svg class="collapsible-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,
  mic: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>`,
  stop: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>`,
  wave: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/></svg>`,
  filter: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`,
  arrowLeft: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>`,
  shield: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/></svg>`,
};

/* ==========================================================================
   SECURITY, NORMALIZATION, SAFE MARKDOWN & FORMATTING HELPERS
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

/**
 * XSS-safe Markdown-to-HTML renderer for Client Master Briefs.
 * Escapes every input line with `escapeHtml` BEFORE transforming safe Markdown syntax.
 */
function formatInlineMarkdownSafe(rawLine) {
  let text = escapeHtml(rawLine);

  // Inline code: `token`
  text = text.replace(/`([^`]+)`/g, '<code class="md-inline-code">$1</code>');

  // Bold: **text**
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Safe HTTP/HTTPS links styled as >=44px touch-friendly pills
  text = text.replace(/(https?:\/\/[^\s<>()]+)/g, (match) => {
    const cleaned = match.replace(/[.,;،]+$/, '');
    const trailing = match.slice(cleaned.length);
    const unescapedForUrl = cleaned.replace(/&amp;/g, '&');
    const safeHref = sanitizeExternalUrl(unescapedForUrl);
    if (!safeHref) return match;
    let displayText = safeHref.replace(/^https?:\/\//i, '');
    if (displayText.length > 42) {
      displayText = `${displayText.slice(0, 39)}...`;
    }
    return `<a class="md-link-pill" href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${ICONS.externalLink}<span dir="ltr">${escapeHtml(displayText)}</span></a>${trailing}`;
  });

  return text;
}

function renderSafeMarkdownToHtml(markdownText) {
  const lines = String(markdownText || '').split(/\r?\n/);
  const out = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      out.push('</ol>');
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeLists();
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      closeLists();
      out.push('<hr class="sheet-divider">');
      continue;
    }

    if (trimmed.startsWith('### ')) {
      closeLists();
      out.push(`<h5>${formatInlineMarkdownSafe(trimmed.slice(4))}</h5>`);
      continue;
    }

    if (trimmed.startsWith('## ')) {
      closeLists();
      out.push(`<h4>${formatInlineMarkdownSafe(trimmed.slice(3))}</h4>`);
      continue;
    }

    if (trimmed.startsWith('# ')) {
      closeLists();
      out.push(`<h3>${formatInlineMarkdownSafe(trimmed.slice(2))}</h3>`);
      continue;
    }

    if (trimmed.startsWith('> ')) {
      closeLists();
      out.push(`<blockquote>${formatInlineMarkdownSafe(trimmed.slice(2))}</blockquote>`);
      continue;
    }

    const ulMatch = rawLine.match(/^\s*[-*]\s+(.*)$/);
    if (ulMatch) {
      if (inOl) {
        out.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        out.push('<ul>');
        inUl = true;
      }
      out.push(`<li>${formatInlineMarkdownSafe(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = rawLine.match(/^\s*\d+\.\s+(.*)$/);
    if (olMatch) {
      if (inUl) {
        out.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        out.push('<ol>');
        inOl = true;
      }
      out.push(`<li>${formatInlineMarkdownSafe(olMatch[1])}</li>`);
      continue;
    }

    closeLists();
    out.push(`<p>${formatInlineMarkdownSafe(trimmed)}</p>`);
  }

  closeLists();
  return out.join('');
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

function getClientById(clientId) {
  if (!clientId) return null;
  return state.clients.find((c) => c.id === clientId) || null;
}

function getActiveClientRadarSignals() {
  const activeClient = getActiveClient();
  if (!activeClient) return state.allRadarSignals.slice();
  return state.allRadarSignals.filter(
    (sig) => sig.clientId === activeClient.id || !sig.clientId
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
        // Gracefully ignore SW registration failures in restricted environments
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
    (dom.modalRadar && !dom.modalRadar.hidden) ||
    (dom.modalClients && !dom.modalClients.hidden) ||
    (dom.modalLightbox && !dom.modalLightbox.hidden);
  document.body.classList.toggle('modal-open', Boolean(anyOpen));
}

function switchBrainSubtab(subtabName) {
  const target = ['identity', 'checklist', 'guide', 'export'].includes(subtabName)
    ? subtabName
    : 'identity';
  state.activeBrainSubtab = target;

  const panelMap = {
    identity: dom.subtabIdentity,
    checklist: dom.subtabChecklist,
    guide: dom.subtabGuide,
    export: dom.subtabExport,
  };

  for (const [key, panel] of Object.entries(panelMap)) {
    if (!panel) continue;
    const isActive = key === target;
    panel.hidden = !isActive;
    panel.classList.toggle('is-active', isActive);
  }

  for (const btn of dom.brainSubtabButtons) {
    const isActive = btn.dataset.subtab === target;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  }

  if (target === 'export') {
    renderExportPreview();
  } else if (target === 'guide') {
    updateInstallStatusUI();
  } else if (target === 'checklist') {
    renderChecklistView();
  }
}

function switchView(viewName, options = {}) {
  let target = viewName;
  let subtabOverride = options.subtab || '';

  if (target === 'export') {
    target = 'brain';
    subtabOverride = subtabOverride || 'export';
  }

  if (!['board', 'radar', 'competitors', 'brain'].includes(target)) {
    target = 'board';
  }
  state.activeView = target;

  const viewMap = {
    board: dom.viewBoard,
    radar: dom.viewRadar,
    competitors: dom.viewCompetitors,
    brain: dom.viewBrain,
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

  if (target === 'competitors') {
    renderClientMasterBrief();
    renderCompetitorsView();
  } else if (target === 'radar') {
    renderRadarChannelChips();
    renderRadarLaunchers();
    renderRadarSignalsList();
  } else if (target === 'brain') {
    switchBrainSubtab(subtabOverride || state.activeBrainSubtab);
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

async function refreshRadarData() {
  state.allRadarSignals = await listRadarSignals();
  state.filteredRadarSignals = await listRadarSignals({
    channelId: state.radarFilters.channelId || undefined,
    urgency: state.radarFilters.urgency || undefined,
    status: state.radarFilters.status || undefined,
    query: state.radarFilters.query || undefined,
  });

  renderRadarChannelChips();
  renderRadarLaunchers();
  renderRadarSignalsList();
  renderExportPreview();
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
    dom.activeClientName.textContent = activeClient ? activeClient.name : 'ورشة محمود متولي';
  }

  state.allClientEntries = await listEntries({ clientId: state.activeClientId });
  state.allRadarSignals = await listRadarSignals();
  state.filteredRadarSignals = await listRadarSignals({
    channelId: state.radarFilters.channelId || undefined,
    urgency: state.radarFilters.urgency || undefined,
    status: state.radarFilters.status || undefined,
    query: state.radarFilters.query || undefined,
  });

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
  syncRadarClientOptions();
  renderSopCoverage();
  renderFilterDimensions();
  await applyEntryFiltersAndRender();
  renderRadarChannelChips();
  renderRadarLaunchers();
  renderRadarSignalsList();
  syncBrandFactoryRadarOptions();
  renderClientMasterBrief();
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
   RENDERERS: VIEW 1 — BOARD, SOP COVERAGE, FILTERS & ENTRY CARDS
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

  const mediaList = await Promise.all(
    entries.map((entry) =>
      getEntryMedia(entry.id).catch(() => ({ screenshots: [], audio: null }))
    )
  );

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

  revokeBoardObjectUrls();
  boardObjectUrls = nextObjectUrls;
  dom.entriesList.innerHTML = cardsHtml.join('');
}

/* ==========================================================================
   RENDERERS: VIEW 2 — TREND RADAR HUB & RADAR MODAL (NEW v2)
   ========================================================================== */

function populateRadarStaticControls() {
  if (dom.inputRadarChannel) {
    dom.inputRadarChannel.innerHTML = RADAR_CHANNELS.map(
      (ch) => `<option value="${escapeHtml(ch.id)}">${escapeHtml(ch.labelAr)}</option>`
    ).join('');
  }

  if (dom.filterRadarUrgency) {
    dom.filterRadarUrgency.innerHTML = [
      `<option value="">كل الأولويات</option>`,
      ...RADAR_URGENCY_LEVELS.map(
        (u) => `<option value="${escapeHtml(u.id)}">${escapeHtml(u.labelAr)}</option>`
      ),
    ].join('');
  }

  renderRadarUrgencyButtons();
}

function syncRadarClientOptions() {
  if (!dom.inputRadarClient) return;
  const currentValue = dom.inputRadarClient.value;
  const options = [
    `<option value="">عام / بدون عميل محدد</option>`,
    ...state.clients.map(
      (c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`
    ),
  ];
  dom.inputRadarClient.innerHTML = options.join('');
  if (currentValue && state.clients.some((c) => c.id === currentValue)) {
    dom.inputRadarClient.value = currentValue;
  }
}

function renderRadarUrgencyButtons() {
  if (!dom.radarUrgencyGroup) return;
  dom.radarUrgencyGroup.innerHTML = RADAR_URGENCY_LEVELS.map((u) => {
    const isActive = radarModalState.urgency === u.id;
    return `
      <button
        type="button"
        class="urgency-btn${isActive ? ' is-active' : ''}"
        data-urgency="${escapeHtml(u.id)}"
        aria-pressed="${isActive ? 'true' : 'false'}"
      >
        <span class="urgency-btn-label">${escapeHtml(u.labelAr)}</span>
        <span class="urgency-btn-sub">${escapeHtml(u.subAr)}</span>
      </button>
    `;
  }).join('');

  if (dom.inputRadarUrgency) {
    dom.inputRadarUrgency.value = radarModalState.urgency;
  }
}

function renderRadarChannelChips() {
  if (!dom.radarChannelChips) return;
  const activeChannel = state.radarFilters.channelId || '';

  const counts = {};
  for (const sig of state.allRadarSignals) {
    counts[sig.channelId] = (counts[sig.channelId] || 0) + 1;
  }

  const allChip = `
    <button
      type="button"
      class="chip${activeChannel === '' ? ' is-active' : ''}"
      data-radar-channel=""
      aria-pressed="${activeChannel === '' ? 'true' : 'false'}"
    >
      <span>الكل</span>
      <span class="mono-stat">(${state.allRadarSignals.length})</span>
    </button>
  `;

  const channelChips = RADAR_CHANNELS.map((ch) => {
    const isActive = activeChannel === ch.id;
    const count = counts[ch.id] || 0;
    return `
      <button
        type="button"
        class="chip${isActive ? ' is-active' : ''}"
        data-radar-channel="${escapeHtml(ch.id)}"
        aria-pressed="${isActive ? 'true' : 'false'}"
      >
        <span>${escapeHtml(ch.labelAr)}</span>
        ${count > 0 ? `<span class="mono-stat">(${count})</span>` : ''}
      </button>
    `;
  });

  dom.radarChannelChips.innerHTML = [allChip, ...channelChips].join('');
}

function renderRadarLaunchers() {
  if (!dom.radarLaunchersCard) return;

  const activeChannelId = state.radarFilters.channelId || '';
  const selectedChannel = activeChannelId ? getRadarChannelById(activeChannelId) : null;

  if (selectedChannel) {
    const linksHtml = (selectedChannel.quickLinks || [])
      .map((item) => {
        const safeUrl = sanitizeExternalUrl(item.url);
        if (!safeUrl) return '';
        return `
          <a class="launcher-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">
            <span>${escapeHtml(item.labelAr)}</span>
            ${ICONS.externalLink}
          </a>
        `;
      })
      .join('');

    const watchHtml = (selectedChannel.watchForAr || [])
      .map(
        (tip) =>
          `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(tip)}</span></li>`
      )
      .join('');

    dom.radarLaunchersCard.innerHTML = `
      <div class="radar-launcher-head">
        <div>
          <h3 class="card-title">${escapeHtml(selectedChannel.labelAr)}</h3>
          <p class="radar-launcher-desc">${escapeHtml(selectedChannel.descriptionAr)}</p>
        </div>
      </div>

      <div class="launcher-links-grid">${linksHtml}</div>

      <details class="collapsible-panel" open>
        <summary class="collapsible-summary">
          <span class="collapsible-summary-title">إيه اللي تدور عليه في القناة دي؟</span>
          ${ICONS.chevronDown}
        </summary>
        <div class="collapsible-body">
          <ul class="watch-list">${watchHtml}</ul>
        </div>
      </details>
    `;
    return;
  }

  // All 4 Radar channels compact overview (keeps saved 6Ps signals visible above the fold on 390x844)
  let totalLinksCount = 0;
  const quickSpotlightHtml = RADAR_CHANNELS.map((ch) => {
    const links = Array.isArray(ch.quickLinks) ? ch.quickLinks : [];
    totalLinksCount += links.length;
    const spotlightLink =
      ch.id === 'radar_clients'
        ? links.find((l) => String(l.url || '').includes('tiktok')) || links[0]
        : links[0];
    if (!spotlightLink) return '';
    const safeUrl = sanitizeExternalUrl(spotlightLink.url);
    if (!safeUrl) return '';
    return `
      <a class="launcher-quick-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">
        <span>${escapeHtml(spotlightLink.labelAr)}</span>
        ${ICONS.externalLink}
      </a>
    `;
  }).join('');

  const blocksHtml = RADAR_CHANNELS.map((ch) => {
    const linksHtml = (ch.quickLinks || [])
      .map((item) => {
        const safeUrl = sanitizeExternalUrl(item.url);
        if (!safeUrl) return '';
        return `
          <a class="launcher-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">
            <span>${escapeHtml(item.labelAr)}</span>
            ${ICONS.externalLink}
          </a>
        `;
      })
      .join('');

    const watchHtml = (ch.watchForAr || [])
      .map(
        (tip) =>
          `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(tip)}</span></li>`
      )
      .join('');

    return `
      <div class="launcher-channel-block">
        <div class="section-card-head">
          <h4 class="launcher-channel-title">${escapeHtml(ch.labelAr)}</h4>
        </div>
        <div class="launcher-links-grid">${linksHtml}</div>
        <details class="collapsible-panel">
          <summary class="collapsible-summary">
            <span class="collapsible-summary-title">إيه اللي تدور عليه؟</span>
            ${ICONS.chevronDown}
          </summary>
          <div class="collapsible-body">
            <ul class="watch-list">${watchHtml}</ul>
          </div>
        </details>
      </div>
    `;
  }).join('');

  dom.radarLaunchersCard.innerHTML = `
    <div class="section-card-head">
      <h3 class="card-title">إطلاق الرادار المباشر · 4 قنوات</h3>
      <span class="muted-meta">إطلاق بضغطة</span>
    </div>
    <div class="launcher-quick-grid">${quickSpotlightHtml}</div>
    <details id="radar-all-launchers-details" class="collapsible-panel">
      <summary class="collapsible-summary">
        <span class="collapsible-summary-title">كل روابط القنوات الأربع ونصائح الرصد · ${totalLinksCount} رابط</span>
        ${ICONS.chevronDown}
      </summary>
      <div class="collapsible-body">
        <div class="launcher-channels-stack">${blocksHtml}</div>
      </div>
    </details>
  `;
}

function renderRadarSignalsList() {
  if (!dom.radarList) return;

  const signals = state.filteredRadarSignals;
  const totalCount = state.allRadarSignals.length;
  const hasFilters = Boolean(
    state.radarFilters.channelId ||
      state.radarFilters.urgency ||
      state.radarFilters.status ||
      state.radarFilters.query
  );

  if (dom.radarCountBadge) {
    dom.radarCountBadge.textContent = hasFilters
      ? `${signals.length} من ${totalCount} إشارة`
      : `${signals.length} إشارة`;
  }

  if (signals.length === 0) {
    dom.radarList.innerHTML = '';
    if (dom.radarEmptyState) {
      dom.radarEmptyState.hidden = false;
      if (dom.radarEmptyTitle && dom.radarEmptyDesc) {
        if (hasFilters && totalCount > 0) {
          dom.radarEmptyTitle.textContent = 'لا توجد إشارات مطابقة للفلاتر الحالية';
          dom.radarEmptyDesc.textContent = 'جرّب اختيار «الكل» أو سجّل إشارة رادار جديدة لهذه القناة';
        } else {
          dom.radarEmptyTitle.textContent = 'رادار الفرص جاهز لأول إشارة';
          dom.radarEmptyDesc.textContent = 'افتح روابط الإطلاق السريع فوق وسجّل أول تريند أو فرصة بمصدر وتاريخ حقيقي';
        }
      }
    }
    return;
  }

  if (dom.radarEmptyState) dom.radarEmptyState.hidden = true;

  dom.radarList.innerHTML = signals
    .map((sig) => {
      const urgObj = getRadarUrgencyById(sig.urgency) || RADAR_URGENCY_LEVELS[1];
      const chObj = getRadarChannelById(sig.channelId);
      const linkedClient = getClientById(sig.clientId);
      const safeUrl = sanitizeExternalUrl(sig.url);
      const six = sig.sixPs && typeof sig.sixPs === 'object' ? sig.sixPs : {};
      const hasSixPs = Boolean(six.purpose || six.person || six.point || six.valueTrigger);
      const isPendingDelete = state.pendingDeleteRadarId === sig.id;
      const urgencyClass =
        sig.urgency === 'hot' ? 'is-hot' : sig.urgency === 'vault' ? 'is-vault' : 'is-soon';

      const statusButtonsHtml = RADAR_STATUS_OPTIONS.map((st) => {
        const isCurrent = (sig.status || 'new') === st.id;
        return `
          <button
            type="button"
            class="status-toggle-btn${isCurrent ? ' is-active' : ''}${st.id === 'published' ? ' is-published' : ''}"
            data-action="set-radar-status"
            data-radar-id="${escapeHtml(sig.id)}"
            data-status="${escapeHtml(st.id)}"
            aria-pressed="${isCurrent ? 'true' : 'false'}"
          >
            ${isCurrent ? ICONS.check : ''}
            <span>${escapeHtml(st.labelAr)}</span>
          </button>
        `;
      }).join('');

      const manageActionsHtml = isPendingDelete
        ? `
          <button type="button" class="btn btn-danger btn-compact" data-action="confirm-delete-radar" data-radar-id="${escapeHtml(sig.id)}">تأكيد الحذف</button>
          <button type="button" class="btn btn-ghost btn-compact" data-action="cancel-delete-radar">إلغاء</button>
        `
        : `
          <button type="button" class="btn btn-primary btn-grow" data-action="copy-radar-prompt" data-radar-id="${escapeHtml(sig.id)}">
            ${ICONS.spark}
            <span>نسخ برومبت للبوست</span>
          </button>
          <button type="button" class="icon-btn" data-action="edit-radar" data-radar-id="${escapeHtml(sig.id)}" aria-label="تعديل إشارة الرادار">
            ${ICONS.edit}
          </button>
          <button type="button" class="icon-btn is-danger" data-action="request-delete-radar" data-radar-id="${escapeHtml(sig.id)}" aria-label="حذف إشارة الرادار">
            ${ICONS.trash}
          </button>
        `;

      return `
        <article class="radar-card" data-radar-id="${escapeHtml(sig.id)}">
          <div class="radar-card-badges">
            <span class="urgency-badge ${urgencyClass}">${escapeHtml(urgObj.badgeAr || urgObj.labelAr)}</span>
            <span class="channel-tag">${escapeHtml(chObj ? chObj.labelAr : sig.channelId || 'رادار')}</span>
            ${linkedClient ? `<span class="platform-tag">${escapeHtml(linkedClient.name)}</span>` : ''}
            ${sig.targetSeries ? `<span class="series-tag">${escapeHtml(sig.targetSeries)}</span>` : ''}
          </div>

          <h3 class="radar-card-title">${escapeHtml(sig.title)}</h3>

          ${sig.angle ? `<div class="radar-angle-box">${escapeHtml(sig.angle)}</div>` : ''}

          ${sig.note ? `<p class="entry-note">${escapeHtml(sig.note)}</p>` : ''}

          ${
            hasSixPs
              ? `
                <div class="radar-sixps-grid">
                  ${six.purpose ? `<div class="sixp-row"><strong>Purpose:</strong> ${escapeHtml(six.purpose)}</div>` : ''}
                  ${six.person ? `<div class="sixp-row"><strong>Person:</strong> ${escapeHtml(six.person)}</div>` : ''}
                  ${six.point ? `<div class="sixp-row"><strong>Point:</strong> ${escapeHtml(six.point)}</div>` : ''}
                  ${six.valueTrigger ? `<div class="sixp-row"><strong>Trigger:</strong> ${escapeHtml(six.valueTrigger)}</div>` : ''}
                </div>
              `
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

          ${
            sig.source
              ? `<span class="muted-meta">المصدر: ${escapeHtml(sig.source)}</span>`
              : ''
          }

          <div class="radar-status-row" role="group" aria-label="حالة تنفيذ الإشارة">
            ${statusButtonsHtml}
          </div>

          <div class="radar-card-actions">
            ${manageActionsHtml}
          </div>
        </article>
      `;
    })
    .join('');
}

function getSuggestedChannelForClient(clientId) {
  if (state.radarFilters.channelId) return state.radarFilters.channelId;
  const matched = RADAR_CHANNELS.find(
    (ch) => Array.isArray(ch.clientIds) && ch.clientIds.includes(clientId)
  );
  return matched ? matched.id : RADAR_CHANNELS[0]?.id || 'radar_marketing';
}

async function openRadarModal(editRadarId = '') {
  if (!dom.modalRadar) return;

  lastFocusedBeforeModal = document.activeElement;
  syncRadarClientOptions();

  if (dom.formRadar) dom.formRadar.reset();
  radarModalState.editingRadarId = '';
  radarModalState.urgency = 'soon';
  radarModalState.status = 'new';

  if (dom.radarId) dom.radarId.value = '';
  if (dom.inputRadarStatus) dom.inputRadarStatus.value = 'new';
  if (dom.radarSixpsDetails) dom.radarSixpsDetails.open = false;

  if (editRadarId) {
    const existing = await getRadarSignal(editRadarId);
    if (!existing) {
      showToast('لم يتم العثور على إشارة الرادار المطلوبة', 'error');
      return;
    }

    radarModalState.editingRadarId = existing.id;
    radarModalState.urgency = existing.urgency || 'soon';
    radarModalState.status = existing.status || 'new';

    if (dom.radarModalTitle) dom.radarModalTitle.textContent = 'تعديل إشارة الرادار';
    if (dom.btnSaveRadar) dom.btnSaveRadar.textContent = 'حفظ التعديلات';
    if (dom.radarId) dom.radarId.value = existing.id;
    if (dom.inputRadarStatus) dom.inputRadarStatus.value = existing.status || 'new';
    if (dom.inputRadarTitle) dom.inputRadarTitle.value = existing.title || '';
    if (dom.inputRadarChannel) dom.inputRadarChannel.value = existing.channelId || 'radar_marketing';
    if (dom.inputRadarClient) dom.inputRadarClient.value = existing.clientId || '';
    if (dom.inputRadarUrl) dom.inputRadarUrl.value = existing.url || '';
    if (dom.inputRadarSource) dom.inputRadarSource.value = existing.source || '';
    if (dom.inputRadarTargetSeries) dom.inputRadarTargetSeries.value = existing.targetSeries || '';
    if (dom.inputRadarAngle) dom.inputRadarAngle.value = existing.angle || '';
    if (dom.inputRadarNote) dom.inputRadarNote.value = existing.note || '';

    const six = existing.sixPs && typeof existing.sixPs === 'object' ? existing.sixPs : {};
    if (dom.inputRadarPurpose) dom.inputRadarPurpose.value = six.purpose || '';
    if (dom.inputRadarPerson) dom.inputRadarPerson.value = six.person || '';
    if (dom.inputRadarPoint) dom.inputRadarPoint.value = six.point || '';
    if (dom.inputRadarTrigger) dom.inputRadarTrigger.value = six.valueTrigger || '';
    if (dom.radarSixpsDetails && (six.purpose || six.person || six.point || six.valueTrigger)) {
      dom.radarSixpsDetails.open = true;
    }
  } else {
    if (dom.radarModalTitle) dom.radarModalTitle.textContent = 'رصد تريند أو إشارة جديدة';
    if (dom.btnSaveRadar) dom.btnSaveRadar.textContent = 'حفظ في الرادار';
    if (dom.inputRadarClient) dom.inputRadarClient.value = state.activeClientId || '';
    if (dom.inputRadarChannel) {
      dom.inputRadarChannel.value = getSuggestedChannelForClient(state.activeClientId);
    }
  }

  renderRadarUrgencyButtons();
  dom.modalRadar.hidden = false;
  syncBodyModalLock();
  dom.inputRadarTitle?.focus();
}

function closeRadarModal() {
  if (!dom.modalRadar || dom.modalRadar.hidden) return;
  dom.modalRadar.hidden = true;
  radarModalState.editingRadarId = '';
  syncBodyModalLock();
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
  }
}

async function handleSaveRadarSubmit(event) {
  event.preventDefault();

  const title = (dom.inputRadarTitle?.value || '').trim();
  if (!title) {
    showToast('اكتب عنوان التريند أو الإشارة الأول', 'error');
    dom.inputRadarTitle?.focus();
    return;
  }

  const rawUrl = (dom.inputRadarUrl?.value || '').trim();
  let safeUrl = '';
  if (rawUrl) {
    safeUrl = sanitizeExternalUrl(rawUrl);
    if (!safeUrl) {
      showToast('الرابط غير صالح — استخدم رابط يبدأ بـ https:// أو http://', 'error');
      dom.inputRadarUrl?.focus();
      return;
    }
  }

  if (dom.btnSaveRadar) dom.btnSaveRadar.disabled = true;

  try {
    const isEdit = Boolean(radarModalState.editingRadarId);
    await saveRadarSignal({
      id: isEdit ? radarModalState.editingRadarId : undefined,
      clientId: dom.inputRadarClient?.value || '',
      title,
      channelId: dom.inputRadarChannel?.value || 'radar_marketing',
      source: (dom.inputRadarSource?.value || '').trim(),
      url: safeUrl,
      angle: (dom.inputRadarAngle?.value || '').trim(),
      urgency: radarModalState.urgency || 'soon',
      sixPs: {
        purpose: (dom.inputRadarPurpose?.value || '').trim(),
        person: (dom.inputRadarPerson?.value || '').trim(),
        point: (dom.inputRadarPoint?.value || '').trim(),
        valueTrigger: (dom.inputRadarTrigger?.value || '').trim(),
      },
      targetSeries: (dom.inputRadarTargetSeries?.value || '').trim(),
      status: radarModalState.status || 'new',
      note: (dom.inputRadarNote?.value || '').trim(),
    });

    closeRadarModal();
    await refreshRadarData();
    showToast(isEdit ? 'تم تحديث إشارة الرادار' : 'تم حفظ الإشارة في الرادار بنجاح', 'success');
  } catch (err) {
    showToast(err?.message || 'حدث خطأ أثناء حفظ إشارة الرادار', 'error');
  } finally {
    if (dom.btnSaveRadar) dom.btnSaveRadar.disabled = false;
  }
}

/* ==========================================================================
   RENDERERS: VIEW 3 — CLIENT MASTER BRIEF & COMPETITORS MATRIX
   ========================================================================== */

function renderClientMasterBrief() {
  if (!dom.clientBriefCard) return;
  const client = getActiveClient();
  if (!client) {
    dom.clientBriefCard.innerHTML = '';
    return;
  }

  const hasRichBrief = Boolean(
    client.role ||
      client.positioning ||
      client.audience ||
      client.tone ||
      (Array.isArray(client.pillars) && client.pillars.length > 0) ||
      client.verifiedProof ||
      client.proofBoundary ||
      (Array.isArray(client.quickAngles) && client.quickAngles.length > 0) ||
      client.masterBriefMd
  );

  const pillarsHtml =
    Array.isArray(client.pillars) && client.pillars.length > 0
      ? `
        <div class="brief-block">
          <span class="brief-block-label">محاور المحتوى (Content Pillars)</span>
          <ul class="brief-list">
            ${client.pillars
              .map((p) => `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(p)}</span></li>`)
              .join('')}
          </ul>
        </div>
      `
      : '';

  const anglesHtml =
    Array.isArray(client.quickAngles) && client.quickAngles.length > 0
      ? `
        <div class="brief-block">
          <span class="brief-block-label">زوايا سريعة مجرّبة للكتابة</span>
          <ul class="brief-list">
            ${client.quickAngles
              .map((a) => `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(a)}</span></li>`)
              .join('')}
          </ul>
        </div>
      `
      : '';

  const fullBriefDetailsHtml = client.masterBriefMd
    ? `
      <details id="client-brief-details" class="collapsible-panel">
        <summary id="btn-toggle-brief-full" class="collapsible-summary">
          <span class="collapsible-summary-title">عرض المرجع التشغيلي الكامل (Full Master Brief)</span>
          ${ICONS.chevronDown}
        </summary>
        <div class="collapsible-body">
          <div id="client-brief-full" class="brief-md-view" dir="rtl">
            ${renderSafeMarkdownToHtml(client.masterBriefMd)}
          </div>
        </div>
      </details>
    `
    : `<div id="client-brief-full" class="brief-md-view" hidden></div>`;

  dom.clientBriefCard.innerHTML = `
    <div class="brief-head">
      <div class="brief-title-row">
        <h3 class="brief-client-title">${escapeHtml(client.name)}</h3>
        ${
          client.isPreloaded
            ? `<span class="status-pill is-verified">بريف موثّق</span>`
            : `<span class="status-pill">مساحة مخصصة</span>`
        }
      </div>
      ${client.niche ? `<p class="muted-meta">${escapeHtml(client.niche)}</p>` : ''}
    </div>

    <button type="button" id="btn-copy-client-brief" class="btn btn-primary btn-block" data-action="copy-client-brief">
      ${ICONS.copy}
      <span>نسخ بريف العميل لـ Gemini / Hoda</span>
    </button>

    ${
      hasRichBrief
        ? `
          <div class="brief-grid">
            ${
              client.role
                ? `<div class="brief-block"><span class="brief-block-label">الدور والمسؤولية</span><p class="brief-block-text">${escapeHtml(client.role)}</p></div>`
                : ''
            }
            ${
              client.positioning
                ? `<div class="brief-block"><span class="brief-block-label">التموضع (Positioning)</span><p class="brief-block-text">${escapeHtml(client.positioning)}</p></div>`
                : ''
            }
            ${
              client.audience
                ? `<div class="brief-block"><span class="brief-block-label">الجمهور المستهدف</span><p class="brief-block-text">${escapeHtml(client.audience)}</p></div>`
                : ''
            }
            ${
              client.tone
                ? `<div class="brief-block"><span class="brief-block-label">نبرة الصوت (Brand Voice)</span><p class="brief-block-text">${escapeHtml(client.tone)}</p></div>`
                : ''
            }
            ${pillarsHtml}
            ${
              client.verifiedProof
                ? `<div class="proof-highlight-box"><span class="brief-block-label">الإثبات والنتائج الموثّقة</span><p class="brief-block-text">${escapeHtml(client.verifiedProof)}</p></div>`
                : ''
            }
            ${
              client.proofBoundary
                ? `<div class="boundary-warning-box"><span class="brief-block-label">حد الإثبات الصارم · Fact-To-Copy Firewall</span><p class="brief-block-text">${escapeHtml(client.proofBoundary)}</p></div>`
                : ''
            }
            ${anglesHtml}
          </div>
          ${fullBriefDetailsHtml}
        `
        : `
          <div class="brief-block">
            <span class="brief-block-label">ملخص المساحة</span>
            <p class="brief-block-text">المساحة دي مخصصة لعميل جديد — أضف منافسين وسجّل ملاحظاتك على مسطرة التحليل، وانسخ البريف + التحليل الكامل لـ Hoda OS في أي وقت.</p>
          </div>
          ${fullBriefDetailsHtml}
        `
    }
  `;
}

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
   RENDERERS: VIEW 4 — BRAIN OS (IDENTITY, CHECKLIST, GUIDE & SUPER EXPORT)
   ========================================================================== */

function renderMahmoudIdentityVault() {
  if (dom.mahmoudProfileCard) {
    dom.mahmoudProfileCard.innerHTML = `
      <div class="brief-head">
        <div class="brief-title-row">
          <div>
            <h3 class="profile-name-ar">${escapeHtml(MAHMOUD_PROFILE.nameAr)}</h3>
            <p class="profile-title">${escapeHtml(MAHMOUD_PROFILE.nameEn)} · ${escapeHtml(MAHMOUD_PROFILE.title)}</p>
          </div>
          <span class="status-pill is-verified">Hoda OS</span>
        </div>
        <p class="muted-meta">${escapeHtml(MAHMOUD_PROFILE.location)}</p>
      </div>

      <div class="profile-quote-box">
        <p class="profile-philosophy">${escapeHtml(MAHMOUD_PROFILE.philosophy)}</p>
        <span class="profile-creed">${escapeHtml(MAHMOUD_PROFILE.creed)}</span>
      </div>

      <p class="brief-block-text">${escapeHtml(MAHMOUD_PROFILE.bioShortAr)}</p>
      <p class="muted-meta">${escapeHtml(MAHMOUD_PROFILE.background)}</p>

      <div class="profile-actions-row">
        <button type="button" id="btn-copy-wa-pitch" class="btn btn-primary" data-action="copy-wa-pitch">
          ${ICONS.copy}
          <span>نسخ رسالة الإغلاق لواتساب</span>
        </button>
        <button type="button" id="btn-copy-bio" class="btn btn-secondary" data-action="copy-bio">
          ${ICONS.copy}
          <span>نسخ البايو التعريفي</span>
        </button>
      </div>
    `;
  }

  if (dom.mahmoudLinksGrid) {
    dom.mahmoudLinksGrid.innerHTML = (MAHMOUD_PROFILE.links || [])
      .map((link) => {
        const safeUrl = sanitizeExternalUrl(link.url);
        if (!safeUrl) return '';
        return `
          <div class="link-row-card">
            <div class="link-row-meta">
              <span class="link-row-label">${escapeHtml(link.labelAr)}</span>
              <span class="link-row-handle mono-stat">${escapeHtml(link.handle || safeUrl)}</span>
            </div>
            <div class="link-row-actions">
              <button
                type="button"
                class="btn btn-secondary btn-compact"
                data-action="copy-profile-link"
                data-url="${escapeHtml(safeUrl)}"
                data-label="${escapeHtml(link.labelAr)}"
              >
                ${ICONS.copy}
                <span>نسخ</span>
              </button>
              <a
                class="icon-btn"
                href="${escapeHtml(safeUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="فتح ${escapeHtml(link.labelAr)}"
              >
                ${ICONS.externalLink}
              </a>
            </div>
          </div>
        `;
      })
      .join('');
  }

  if (dom.verifiedProofList) {
    dom.verifiedProofList.innerHTML = (MAHMOUD_PROFILE.verifiedProof || [])
      .map(
        (item) => `
          <article class="proof-card">
            <h4 class="proof-card-title">${escapeHtml(item.title)}</h4>
            <div class="proof-metric-pill">${escapeHtml(item.metric)}</div>
            <p class="proof-context">${escapeHtml(item.context)}</p>
            <div class="proof-boundary-box">
              <span class="proof-boundary-label">حد الإثبات · Fact-To-Copy Firewall</span>
              <span>${escapeHtml(item.boundary)}</span>
            </div>
            <button
              type="button"
              class="btn btn-secondary btn-block"
              data-action="copy-proof-item"
              data-proof-id="${escapeHtml(item.id)}"
            >
              ${ICONS.copy}
              <span>نسخ الإثبات الموثّق للرد السريع</span>
            </button>
          </article>
        `
      )
      .join('');
  }

  if (dom.workshopCheatsheetWrap) {
    const seriesHtml = (WORKSHOP_CHEATSHEET.series || [])
      .map(
        (s) => `
          <article class="series-card">
            <div class="section-card-head">
              <span class="series-tag-title">${escapeHtml(s.tag)}</span>
              <span class="platform-tag">Home: ${escapeHtml(s.homeTurf)}</span>
            </div>
            <p class="brief-block-text">${escapeHtml(s.titleAr)}</p>
            <div class="meta-kv-list">
              <div><strong>الثانوي والمضاعف:</strong> ${escapeHtml(s.secondary)} · ${escapeHtml(s.multiplier)}</div>
              <div><strong>KPI:</strong> ${escapeHtml(s.kpi)}</div>
              <div><strong>الفورمات:</strong> ${escapeHtml(s.format)}</div>
              <div><strong>الصوت:</strong> ${escapeHtml(s.voice)}</div>
            </div>
          </article>
        `
      )
      .join('');

    const platformsHtml = (WORKSHOP_CHEATSHEET.platforms || [])
      .map(
        (p) => `
          <article class="platform-card">
            <h4 class="proof-card-title">${escapeHtml(p.nameAr)}</h4>
            <div class="meta-kv-list">
              <div><strong>أقوى إشارة خوارزمية:</strong> ${escapeHtml(p.topSignal)}</div>
              <div><strong>النبرة:</strong> ${escapeHtml(p.voice)}</div>
              <div><strong>الفورمات:</strong> ${escapeHtml(p.format)}</div>
              <div><strong>القيود والمحاذير:</strong> ${escapeHtml(p.limits)}</div>
              <div><strong>أفضل أوقات النشر:</strong> ${escapeHtml(p.bestTimes)}</div>
            </div>
          </article>
        `
      )
      .join('');

    dom.workshopCheatsheetWrap.innerHTML = `
      <div class="card vault-section-card">
        <div class="section-card-head">
          <h3 class="card-title">سلاسل الورشة الثلاث (2026)</h3>
          <span class="status-pill">${escapeHtml(WORKSHOP_CHEATSHEET.modelName)}</span>
        </div>
        <p class="muted-meta">${escapeHtml(WORKSHOP_CHEATSHEET.weeklyBudget)}</p>
        <div class="hint-box">${escapeHtml(WORKSHOP_CHEATSHEET.designHack)}</div>
        ${seriesHtml}
      </div>

      <div class="card vault-section-card">
        <div class="section-card-head">
          <h3 class="card-title">ورقة غش خوارزميات 2026 (FB / LI / IG / X)</h3>
          <span class="muted-meta">4 منصات</span>
        </div>
        ${platformsHtml}
      </div>
    `;
  }

  renderThinkingAndFollowing();
}

const STORAGE_CUSTOM_FOLLOWING_KEY = 'mastara_custom_following_v1';
const STORAGE_CUSTOM_INTERESTS_KEY = 'mastara_custom_interests_v1';

function loadCustomFollowing() {
  try {
    const raw = localStorage.getItem(STORAGE_CUSTOM_FOLLOWING_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomFollowing(list) {
  try {
    localStorage.setItem(STORAGE_CUSTOM_FOLLOWING_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
}

function loadCustomInterests() {
  try {
    const raw = localStorage.getItem(STORAGE_CUSTOM_INTERESTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomInterests(list) {
  try {
    localStorage.setItem(STORAGE_CUSTOM_INTERESTS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
}

function syncBrandFactoryRadarOptions() {
  if (!dom.factoryRadarSignal) return;
  const prev = dom.factoryRadarSignal.value;
  const opts = ['<option value="">بدون إشارة — هكتب الفكرة بنفسي</option>'];
  for (const sig of state.allRadarSignals || []) {
    opts.push(
      `<option value="${escapeHtml(sig.id)}">${escapeHtml(sig.title || 'إشارة بدون عنوان')}</option>`
    );
  }
  dom.factoryRadarSignal.innerHTML = opts.join('');
  if (prev && (state.allRadarSignals || []).some((s) => s.id === prev)) {
    dom.factoryRadarSignal.value = prev;
  }
}

function renderThinkingAndFollowing() {
  if (dom.mahmoudThinkingCard) {
    const pillarsHtml = (MAHMOUD_THINKING_OS.mindsetPillars || [])
      .map(
        (p) => `
        <div class="thinking-pillar">
          <div class="thinking-pillar-title">${escapeHtml(p.titleAr)}</div>
          <div class="thinking-pillar-desc">${escapeHtml(p.detailAr)}</div>
        </div>`
      )
      .join('');

    const antiHtml = (MAHMOUD_THINKING_OS.antiPatterns || [])
      .map((item) => `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(item)}</span></li>`)
      .join('');

    dom.mahmoudThinkingCard.innerHTML = `
      <div class="section-card-head">
        <h3 class="card-title">${escapeHtml(MAHMOUD_THINKING_OS.headlineAr)}</h3>
        <span class="status-pill" dir="ltr">Thinking OS</span>
      </div>
      <div class="following-list">${pillarsHtml}</div>
      <details class="collapsible-panel">
        <summary class="collapsible-summary">أعداء الفكرة ومواصفات Design Brief البراند</summary>
        <div class="collapsible-body">
          <ul class="watch-list">${antiHtml}</ul>
          <div class="hint-box"><strong>Design Brief:</strong> ${escapeHtml(MAHMOUD_THINKING_OS.designBriefSpec.ratio)} · ${escapeHtml(MAHMOUD_THINKING_OS.designBriefSpec.palette)} · ${escapeHtml(MAHMOUD_THINKING_OS.designBriefSpec.engineRule)}</div>
        </div>
      </details>
    `;
  }

  if (dom.mahmoudInterestsList) {
    const allInterests = [
      ...(MY_FOLLOWING_AND_INTERESTS.defaultInterests || []),
      ...loadCustomInterests(),
    ];
    dom.mahmoudInterestsList.innerHTML = allInterests
      .map((item) => `<span class="interest-pill">${escapeHtml(item)}</span>`)
      .join('');
  }

  if (dom.mahmoudFollowingList) {
    const customList = loadCustomFollowing();
    const combined = [
      ...(MY_FOLLOWING_AND_INTERESTS.defaultFollowing || []).map((x) => ({ ...x, isCustom: false })),
      ...customList.map((x) => ({ ...x, isCustom: true })),
    ];

    dom.mahmoudFollowingList.innerHTML = combined
      .map((item) => {
        const safeUrl = sanitizeUrl(item.url);
        return `
        <div class="following-item">
          <div class="following-item-head">
            <span class="following-item-name">${escapeHtml(item.nameAr)}</span>
            <span class="platform-tag">${escapeHtml(item.category || item.platform || 'متابعة')}</span>
          </div>
          ${item.whyFollowAr ? `<p class="following-item-why">${escapeHtml(item.whyFollowAr)}</p>` : ''}
          <div class="following-item-actions">
            ${
              safeUrl
                ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">فتح المصدر</a>`
                : ''
            }
            ${
              item.isCustom
                ? `<button type="button" class="btn btn-secondary btn-sm" data-action="remove-following" data-id="${escapeHtml(item.id)}">حذف</button>`
                : ''
            }
          </div>
        </div>`;
      })
      .join('');
  }
}

/* ---------- SUB-TAB 2: INTERACTIVE 12-POINT CHECKLIST ---------- */

function loadChecklistState() {
  state.checkedChecklistIds = new Set();
  try {
    const raw = localStorage.getItem(STORAGE_CHECKLIST_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const validIds = new Set(COPY_DNA_CHECKLIST.map((item) => item.id));
      for (const id of parsed) {
        if (validIds.has(id)) state.checkedChecklistIds.add(id);
      }
    }
  } catch {
    // Ignore storage read errors
  }
}

function saveChecklistState() {
  try {
    localStorage.setItem(
      STORAGE_CHECKLIST_KEY,
      JSON.stringify(Array.from(state.checkedChecklistIds))
    );
  } catch {
    // Ignore storage write errors
  }
}

function renderChecklistView() {
  const total = COPY_DNA_CHECKLIST.length;
  const checkedCount = state.checkedChecklistIds.size;
  const pct = total > 0 ? Math.round((checkedCount / total) * 100) : 0;

  if (dom.checklistProgressCount) {
    dom.checklistProgressCount.textContent = `${checkedCount} / ${total}`;
  }
  if (dom.checklistProgressPct) {
    dom.checklistProgressPct.textContent = `${pct}%`;
  }
  if (dom.checklistProgressBar) {
    dom.checklistProgressBar.style.width = `${pct}%`;
    dom.checklistProgressBar.classList.toggle('is-complete', checkedCount === total && total > 0);
  }
  if (dom.checklistProgressTrack) {
    dom.checklistProgressTrack.setAttribute('aria-valuenow', String(pct));
  }
  if (dom.checklistStatusLabel) {
    dom.checklistStatusLabel.textContent =
      checkedCount === total && total > 0
        ? 'النص جاهز للنشر بثقة 100% — مرّ بكل بوابات الورشة'
        : `متبقي ${total - checkedCount} نقطة فحص قبل النشر`;
  }

  if (!dom.checklistItems) return;

  dom.checklistItems.innerHTML = CHECKLIST_CATEGORIES.map((cat) => {
    const items = COPY_DNA_CHECKLIST.filter((item) => item.category === cat.id);
    if (items.length === 0) return '';

    const itemsHtml = items
      .map((item) => {
        const isChecked = state.checkedChecklistIds.has(item.id);
        return `
          <button
            type="button"
            class="check-item${isChecked ? ' is-checked' : ''}"
            role="checkbox"
            aria-checked="${isChecked ? 'true' : 'false'}"
            data-check-id="${escapeHtml(item.id)}"
          >
            <span class="check-box" aria-hidden="true">${isChecked ? ICONS.check : ''}</span>
            <span class="check-item-body">
              <span class="check-item-label">${escapeHtml(item.labelAr)}</span>
              <span class="check-item-detail">${escapeHtml(item.detailAr)}</span>
            </span>
          </button>
        `;
      })
      .join('');

    return `
      <div class="card checklist-group-card">
        <h4 class="card-title">${escapeHtml(cat.titleAr)}</h4>
        ${itemsHtml}
      </div>
    `;
  }).join('');
}

/* ---------- SUB-TAB 3: MOBILE REMOTE WORKFLOW GUIDE ---------- */

function renderMobileWorkflowGuide() {
  if (dom.mobileGuideHero) {
    dom.mobileGuideHero.innerHTML = `
      <span class="export-hero-badge" dir="ltr">MOBILE REMOTE PLAYBOOK</span>
      <h3 class="card-title">${escapeHtml(MOBILE_WORKFLOW_GUIDE.headlineAr)}</h3>
      <p class="muted-meta">${escapeHtml(MOBILE_WORKFLOW_GUIDE.subtitleAr)}</p>
    `;
  }

  if (dom.mobileGuideRoutines) {
    const actionLabelMap = {
      morning_radar: 'افتح تبويب الرادار الآن',
      scroll_capture: 'افتح شاشة الالتقاط السريع',
      mobile_writing_factory: 'افتح تبويب السوبر تصدير',
      whatsapp_closing: 'افتح هويتي وروابط واتساب',
    };

    dom.mobileGuideRoutines.innerHTML = (MOBILE_WORKFLOW_GUIDE.routines || [])
      .map((routine) => {
        const stepsHtml = (routine.steps || [])
          .map(
            (step, sIdx) =>
              `<li><span class="step-num mono-stat">${sIdx + 1}</span><span>${escapeHtml(step)}</span></li>`
          )
          .join('');

        return `
          <article class="card routine-card">
            <div class="routine-head">
              <span class="routine-num mono-stat">0${escapeHtml(routine.order)}</span>
              <div class="routine-head-meta">
                <div class="routine-pills">
                  <span class="platform-tag">${escapeHtml(routine.timeLabelAr)}</span>
                  <span class="series-tag">${escapeHtml(routine.durationAr)}</span>
                </div>
                <h4 class="card-title">${escapeHtml(routine.titleAr)}</h4>
              </div>
            </div>

            <p class="muted-meta">${escapeHtml(routine.goalAr)}</p>

            <ol class="guide-steps">${stepsHtml}</ol>

            <div class="routine-tip-box">
              <strong>نصيحة الورشة:</strong> ${escapeHtml(routine.proTipAr)}
            </div>

            <button
              type="button"
              class="btn btn-secondary btn-block"
              data-action="guide-jump"
              data-routine-id="${escapeHtml(routine.id)}"
            >
              <span>${escapeHtml(actionLabelMap[routine.id] || 'افتح الأداة الآن')}</span>
              ${ICONS.arrowLeft}
            </button>
          </article>
        `;
      })
      .join('');
  }

  if (dom.mobileInstallTips) {
    dom.mobileInstallTips.innerHTML = (MOBILE_WORKFLOW_GUIDE.installTipsAr || [])
      .map((tip) => `<div class="install-tip-item">${escapeHtml(tip)}</div>`)
      .join('');
  }
}

/* ---------- SUB-TAB 4: SUPER EXPORT & SYNC HUB ---------- */

function renderExportPreview() {
  const activeClient = getActiveClient();
  const clientSignals = getActiveClientRadarSignals();
  const coverage = computeSopCoverage(state.allClientEntries);

  if (dom.superPromptSummary) {
    const clientLabel = activeClient ? activeClient.name : 'العميل النشط';
    dom.superPromptSummary.textContent = `يجمع هويتك و Copy DNA + بريف ${clientLabel} + ${state.allClientEntries.length} ملاحظة تحليل + ${clientSignals.length} إشارة رادار في ضغطة واحدة`;
  }

  if (dom.exportPreviewTabs) {
    const modeButtons = dom.exportPreviewTabs.querySelectorAll('[data-preview-mode]');
    for (const btn of modeButtons) {
      const isActive = btn.dataset.previewMode === state.exportPreviewMode;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
  }

  if (!dom.mdPreview) return;

  let previewText = '';
  let metaText = '';

  if (state.exportPreviewMode === 'dossier') {
    previewText = buildHodaMarkdown(activeClient, state.allClientEntries);
    metaText = `${state.allClientEntries.length} ملاحظة · ${coverage.percent}% SOP`;
  } else if (state.exportPreviewMode === 'radar') {
    previewText = buildRadarDigestMarkdown(state.allRadarSignals, state.clients);
    metaText = `${state.allRadarSignals.length} إشارة رادار`;
  } else {
    previewText = buildSuperHodaPrompt(
      activeClient,
      state.allClientEntries,
      clientSignals,
      MAHMOUD_PROFILE
    );
    metaText = `Super Prompt · ${state.allClientEntries.length} SOP · ${clientSignals.length} رادار`;
  }

  dom.mdPreview.textContent = previewText;
  if (dom.mdPreviewMeta) {
    dom.mdPreviewMeta.textContent = metaText;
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
   QUICK CAPTURE MODAL — FORM, CHIPS, VOICE STUDIO & SCREENSHOTS (v1 Preserved)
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

    const screenshotIds = [];
    for (const shot of captureState.screenshots) {
      if (shot.existingMediaId) {
        screenshotIds.push(shot.existingMediaId);
      } else if (shot.blob instanceof Blob) {
        const mediaId = await saveMediaBlob(entryId, 'image', shot.blob);
        screenshotIds.push(mediaId);
      }
    }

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

  // Brain OS 4 segmented sub-tabs
  for (const btn of dom.brainSubtabButtons) {
    btn.addEventListener('click', () => {
      switchBrainSubtab(btn.dataset.subtab);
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
    if (state.activeView === 'radar') {
      dom.searchRadar?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      dom.searchRadar?.focus();
    } else {
      if (state.activeView !== 'board') {
        switchView('board');
      }
      dom.boardSearchWrap?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      dom.searchEntries?.focus();
    }
    dom.btnToggleSearch.setAttribute('aria-expanded', 'true');
  });

  // Client Switcher Modal triggers
  dom.btnClientSwitcher?.addEventListener('click', openClientsModal);
  dom.btnCloseClients?.addEventListener('click', closeClientsModal);
  dom.modalClients?.addEventListener('click', (event) => {
    if (event.target === dom.modalClients) closeClientsModal();
  });

  // Clients list delegation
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

  // Missing SOP Dimension pill -> Quick Capture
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

  // Entries list delegation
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

  /* ---------- RADAR HUB EVENTS ---------- */

  dom.btnOpenRadarModal?.addEventListener('click', () => {
    openRadarModal();
  });
  dom.btnEmptyRadar?.addEventListener('click', () => {
    openRadarModal();
  });

  dom.radarChannelChips?.addEventListener('click', async (event) => {
    const chip = event.target.closest('[data-radar-channel]');
    if (!chip) return;
    const chId = chip.dataset.radarChannel || '';
    state.radarFilters.channelId =
      state.radarFilters.channelId === chId && chId !== '' ? '' : chId;
    await refreshRadarData();
  });

  dom.filterRadarUrgency?.addEventListener('change', async () => {
    state.radarFilters.urgency = dom.filterRadarUrgency.value || '';
    await refreshRadarData();
  });

  dom.filterRadarStatus?.addEventListener('change', async () => {
    state.radarFilters.status = dom.filterRadarStatus.value || '';
    await refreshRadarData();
  });

  dom.searchRadar?.addEventListener('input', () => {
    const val = dom.searchRadar.value || '';
    if (dom.btnClearRadarSearch) dom.btnClearRadarSearch.hidden = !val.trim();
    if (radarSearchDebounceTimer) window.clearTimeout(radarSearchDebounceTimer);
    radarSearchDebounceTimer = window.setTimeout(async () => {
      state.radarFilters.query = val.trim();
      await refreshRadarData();
    }, 100);
  });

  dom.btnClearRadarSearch?.addEventListener('click', async () => {
    if (dom.searchRadar) {
      dom.searchRadar.value = '';
      dom.searchRadar.focus();
    }
    dom.btnClearRadarSearch.hidden = true;
    state.radarFilters.query = '';
    await refreshRadarData();
  });

  // Radar Signals Feed delegation
  dom.radarList?.addEventListener('click', async (event) => {
    const trigger = event.target.closest('[data-action]');
    if (!trigger) return;
    const action = trigger.dataset.action;
    const radarId = trigger.dataset.radarId || '';

    if (action === 'set-radar-status' && radarId) {
      const nextStatus = trigger.dataset.status || 'new';
      try {
        await saveRadarSignal({ id: radarId, status: nextStatus });
        await refreshRadarData();
        const labelObj = RADAR_STATUS_OPTIONS.find((s) => s.id === nextStatus);
        showToast(`تم تحديث حالة الإشارة إلى: ${labelObj ? labelObj.labelAr : nextStatus}`, 'info');
      } catch (err) {
        showToast(err?.message || 'تعذر تحديث الحالة', 'error');
      }
      return;
    }

    if (action === 'copy-radar-prompt' && radarId) {
      const signal = state.allRadarSignals.find((s) => s.id === radarId);
      if (!signal) return;
      const linkedClient = getClientById(signal.clientId) || getActiveClient();
      const promptText = buildRadarSignalPrompt(signal, linkedClient, MAHMOUD_PROFILE);
      const ok = await copyTextToClipboard(promptText);
      showToast(
        ok ? 'تم نسخ برومبت البوست الجاهز لـ Hoda / Gemini' : 'تعذر النسخ التلقائي للحافظة',
        ok ? 'success' : 'error'
      );
      return;
    }

    if (action === 'edit-radar' && radarId) {
      await openRadarModal(radarId);
      return;
    }

    if (action === 'request-delete-radar' && radarId) {
      state.pendingDeleteRadarId = radarId;
      renderRadarSignalsList();
      return;
    }

    if (action === 'cancel-delete-radar') {
      state.pendingDeleteRadarId = null;
      renderRadarSignalsList();
      return;
    }

    if (action === 'confirm-delete-radar' && radarId) {
      try {
        await deleteRadarSignal(radarId);
        state.pendingDeleteRadarId = null;
        await refreshRadarData();
        showToast('تم حذف إشارة الرادار', 'info');
      } catch (err) {
        showToast(err?.message || 'تعذر حذف الإشارة', 'error');
      }
    }
  });

  // Radar Modal Controls
  dom.btnCloseRadar?.addEventListener('click', closeRadarModal);
  dom.btnCloseRadarX?.addEventListener('click', closeRadarModal);
  dom.modalRadar?.addEventListener('click', (event) => {
    if (event.target === dom.modalRadar) closeRadarModal();
  });
  dom.formRadar?.addEventListener('submit', handleSaveRadarSubmit);

  dom.radarUrgencyGroup?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-urgency]');
    if (!btn) return;
    radarModalState.urgency = btn.dataset.urgency || 'soon';
    renderRadarUrgencyButtons();
  });

  dom.btnPasteRadarUrl?.addEventListener('click', async () => {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      dom.inputRadarUrl?.focus();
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
      if (dom.inputRadarUrl) dom.inputRadarUrl.value = extracted;
      showToast('تم لصق رابط الرادار بنجاح', 'success');
    } catch {
      dom.inputRadarUrl?.focus();
      showToast('المتصفح منع القراءة التلقائية — الصق الرابط يدوياً في الخانة', 'info');
    }
  });

  /* ---------- MASTER BRIEF & COMPETITORS EVENTS ---------- */

  dom.clientBriefCard?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-action="copy-client-brief"]');
    if (!btn) return;
    const activeClient = getActiveClient();
    if (!activeClient) return;
    const briefMd = buildClientBriefMarkdown(activeClient);
    const ok = await copyTextToClipboard(briefMd);
    showToast(
      ok ? `تم نسخ بريف ${activeClient.name} جاهز لـ Gemini / Hoda` : 'تعذر النسخ التلقائي للحافظة',
      ok ? 'success' : 'error'
    );
  });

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

  /* ---------- BRAIN OS VAULT EVENTS (IDENTITY, CHECKLIST, GUIDE, EXPORT) ---------- */

  dom.subtabIdentity?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'copy-wa-pitch') {
      const ok = await copyTextToClipboard(MAHMOUD_PROFILE.whatsappPitchAr);
      showToast(
        ok ? 'تم نسخ رسالة التعريف والإغلاق لواتساب' : 'تعذر النسخ التلقائي للحافظة',
        ok ? 'success' : 'error'
      );
      return;
    }

    if (action === 'copy-bio') {
      const ok = await copyTextToClipboard(MAHMOUD_PROFILE.bioShortAr);
      showToast(
        ok ? 'تم نسخ البايو التعريفي لمحمود متولي' : 'تعذر النسخ التلقائي للحافظة',
        ok ? 'success' : 'error'
      );
      return;
    }

    if (action === 'copy-profile-link') {
      const url = btn.dataset.url || '';
      const label = btn.dataset.label || 'الرابط';
      const ok = await copyTextToClipboard(url);
      showToast(
        ok ? `تم نسخ رابط ${label}` : 'تعذر النسخ التلقائي للحافظة',
        ok ? 'success' : 'error'
      );
      return;
    }

    if (action === 'copy-proof-item') {
      const proofId = btn.dataset.proofId || '';
      const item = (MAHMOUD_PROFILE.verifiedProof || []).find((p) => p.id === proofId);
      if (!item) return;
      const snippet = `${item.title}\n${item.metric}\n${item.context}\nملاحظة الإثبات: ${item.boundary}`;
      const ok = await copyTextToClipboard(snippet);
      showToast(
        ok ? `تم نسخ إثبات ${item.title}` : 'تعذر النسخ التلقائي للحافظة',
        ok ? 'success' : 'error'
      );
    }
  });

  // Checklist toggle & reset
  dom.checklistItems?.addEventListener('click', (event) => {
    const itemBtn = event.target.closest('[data-check-id]');
    if (!itemBtn) return;
    const id = itemBtn.dataset.checkId || '';
    if (!id) return;

    if (state.checkedChecklistIds.has(id)) {
      state.checkedChecklistIds.delete(id);
    } else {
      state.checkedChecklistIds.add(id);
    }
    saveChecklistState();
    renderChecklistView();
  });

  dom.btnResetChecklist?.addEventListener('click', () => {
    state.checkedChecklistIds.clear();
    saveChecklistState();
    renderChecklistView();
    showToast('تم تصفير قائمة الفحص لبوست جديد', 'info');
  });

  // Mobile Guide quick jumps
  dom.mobileGuideRoutines?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action="guide-jump"]');
    if (!btn) return;
    const routineId = btn.dataset.routineId || '';
    if (routineId === 'morning_radar') {
      switchView('radar');
    } else if (routineId === 'scroll_capture') {
      openCaptureModal();
    } else if (routineId === 'mobile_writing_factory') {
      switchView('brain', { subtab: 'export' });
    } else if (routineId === 'whatsapp_closing') {
      switchView('brain', { subtab: 'identity' });
    }
  });

  // Export preview mode switcher
  dom.exportPreviewTabs?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-preview-mode]');
    if (!btn) return;
    state.exportPreviewMode = btn.dataset.previewMode || 'super';
    renderExportPreview();
  });

  // Super Export & v1 Export Hub actions
  dom.btnCopySuperPrompt?.addEventListener('click', async () => {
    const activeClient = getActiveClient();
    const superText = buildSuperHodaPrompt(
      activeClient,
      state.allClientEntries,
      getActiveClientRadarSignals(),
      MAHMOUD_PROFILE
    );
    const ok = await copyTextToClipboard(superText);
    if (ok) {
      showToast('تم نسخ السوبر برومبت الكامل جاهز لـ Hoda OS / Gemini', 'success');
    } else {
      showToast('تعذر النسخ التلقائي — يمكنك التحديد من المعاينة بالأسفل', 'error');
    }
  });

  dom.btnCopyMd?.addEventListener('click', async () => {
    const activeClient = getActiveClient();
    const md = buildHodaMarkdown(activeClient, state.allClientEntries);
    const ok = await copyTextToClipboard(md);
    if (ok) {
      showToast('تم نسخ ملف Markdown التحليل جاهز لـ Hoda OS / Gemini', 'success');
    } else {
      showToast('تعذر النسخ التلقائي — يمكنك التحديد من المعاينة بالأسفل', 'error');
    }
  });

  dom.btnCopyRadarMd?.addEventListener('click', async () => {
    const radarMd = buildRadarDigestMarkdown(state.allRadarSignals, state.clients);
    const ok = await copyTextToClipboard(radarMd);
    if (ok) {
      showToast('تم نسخ ملخص الرادار الكامل Markdown', 'success');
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
      showToast('تم تحميل النسخة الاحتياطية الكاملة بالصور والصوتيات والرادار', 'success');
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
      const radarCount = Number(summary.importedRadarSignals || 0);
      showToast(
        `تمت الاستعادة: ${summary.importedClients} عميل · ${summary.importedEntries} ملاحظة · ${radarCount} إشارة رادار · ${summary.importedMedia} مرفق`,
        'success',
        4500
      );
    } catch (err) {
      showToast(err?.message || 'ملف النسخة الاحتياطية غير صالح', 'error', 4200);
    } finally {
      dom.inputRestoreJson.value = '';
    }
  });

  /* ---------- QUICK CAPTURE MODAL EVENTS ---------- */

  dom.btnCloseCapture?.addEventListener('click', closeCaptureModal);
  dom.btnCloseCaptureX?.addEventListener('click', closeCaptureModal);
  dom.modalCapture?.addEventListener('click', (event) => {
    if (event.target === dom.modalCapture) closeCaptureModal();
  });

  dom.formCapture?.addEventListener('submit', handleSaveCaptureSubmit);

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

  dom.inputUrl?.addEventListener('change', () => {
    const detected = detectPlatformFromUrl(dom.inputUrl.value);
    if (detected && dom.inputPlatform) {
      dom.inputPlatform.value = detected;
    }
  });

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

  // Brand Factory + Custom Following & Interests
  dom.btnCopyBrandFactory?.addEventListener('click', async () => {
    const seriesId = dom.factorySeries?.value || 'warshat_ellaham';
    const platformMode = dom.factoryPlatform?.value || 'all_4';
    const topic = dom.factoryTopic?.value || '';
    const sigId = dom.factoryRadarSignal?.value || '';
    const radarSignal = sigId
      ? (state.allRadarSignals || []).find((s) => s.id === sigId) || null
      : null;

    const promptText = buildPersonalBrandPostAndDesignPrompt({
      seriesId,
      platformMode,
      topic,
      radarSignal,
      customFollowing: loadCustomFollowing(),
      customInterests: loadCustomInterests(),
    });
    const ok = await copyTextToClipboard(promptText);
    showToast(
      ok
        ? 'تم نسخ برومبت البوست + Design Brief — الصقه في Gemini / Hoda OS فوراً'
        : 'تعذر النسخ التلقائي — حاول مرة أخرى',
      ok ? 'success' : 'error'
    );
  });

  dom.formAddFollowing?.addEventListener('submit', (event) => {
    event.preventDefault();
    const nameAr = (dom.inputFollowingName?.value || '').trim();
    const itemType = dom.inputFollowingType?.value || 'person';
    const url = (dom.inputFollowingUrl?.value || '').trim();
    const whyFollowAr = (dom.inputFollowingWhy?.value || '').trim();
    if (!nameAr) {
      showToast('اكتب الاسم أو الاهتمام أولاً', 'error');
      return;
    }

    if (itemType === 'interest') {
      const list = loadCustomInterests();
      if (!list.includes(nameAr)) {
        list.push(nameAr);
        saveCustomInterests(list);
      }
      showToast(`تمت إضافة الاهتمام: ${nameAr}`, 'success');
    } else {
      const list = loadCustomFollowing();
      list.unshift({
        id: generateId('fol'),
        nameAr,
        platform: 'متابعة خاصة',
        category: 'متابعاتي',
        url,
        whyFollowAr,
      });
      saveCustomFollowing(list);
      showToast(`تمت إضافة ${nameAr} لقائمة متابعاتك`, 'success');
    }

    dom.formAddFollowing.reset();
    renderThinkingAndFollowing();
  });

  dom.mahmoudFollowingList?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-action="remove-following"]');
    if (!btn) return;
    const id = btn.dataset.id;
    const next = loadCustomFollowing().filter((x) => x.id !== id);
    saveCustomFollowing(next);
    renderThinkingAndFollowing();
    showToast('تم الحذف من قائمتك', 'info');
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
    } else if (dom.modalRadar && !dom.modalRadar.hidden) {
      closeRadarModal();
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
  populateRadarStaticControls();
  renderCaptureDimensions();
  loadChecklistState();
  renderMahmoudIdentityVault();
  renderChecklistView();
  renderMobileWorkflowGuide();
  bindEvents();

  const sharedPayload = consumeShareTargetParams();

  try {
    await initDB();
    await seedPreloadedClients(PRELOADED_CLIENTS);
    await seedStarterRadarSignals(RADAR_STARTER_SIGNALS);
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
