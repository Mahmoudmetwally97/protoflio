/**
 * مسطرة الورشة v7 (Mastara El-Warsha) — Guided Executive Application Controller
 * Pure ES module (zero external dependencies)
 * Features:
 * - Zero-Confusion Guided Today Home (`#view-today`) with 3 Action Tiles, Top 3 Live Picks & Pulse Strip
 * - Interactive 3-Step Guided Post + Design Brief Wizard (`#modal-wizard`) powered by `buildGuidedWizardPrompt`
 * - Live Instant Sync Engine (`fetchLiveInstantFeed`) + Custom Cloudflare Worker URL persistence
 * - Egypt Trends (`niche_egypt_trends`) + Dual Persona (`mahmoud_pro` / `mahmoud_human`) + Followed Voice Styles
 * - Verified Courses, 8 Core Frameworks & 7 Daily Work Tools (`MAHMOUD_COURSES_AND_TOOLKIT`)
 * - Full preservation of Idea Bank (4 Inline SVG Bento Charts), Master Briefs, v1 SOP Analysis Board
 *   (Voice Studio + Arabic Dictation + Compressed Screenshots + Lightbox), Web Share Target,
 *   12-Point Copy DNA Checklist, Super Hoda Prompt & IndexedDB v4 JSON Backup/Restore.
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
  MAHMOUD_COURSES_AND_TOOLKIT,
  MAHMOUD_DUAL_PERSONA,
  FOLLOWED_VOICE_STYLES,
  getRadarChannelById,
  getRadarUrgencyById,
  getFollowedVoiceStyleById,
  getFrameworkById,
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
  IDEA_STATUS_META,
  IDEA_FORMATS,
  listIdeas,
  getIdea,
  saveIdea,
  cycleIdeaStatus,
  deleteIdea,
  seedStarterIdeas,
  computeIdeaAnalytics,
  listAutoInbox,
  markAutoInboxStatus,
  promoteAutoItemToIdea,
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
  NICHES,
  getNicheById,
  classifyTextToBrandAndNiche,
  fetchLiveInstantFeed,
  getLastAutoFeedSyncMeta,
  getLiveWorkerUrl,
  setLiveWorkerUrl,
  hydrateAutoInboxItems,
} from './niche-classifier.js';

import {
  buildHodaMarkdown,
  buildClientBriefMarkdown,
  buildRadarSignalPrompt,
  buildRadarDigestMarkdown,
  buildSuperHodaPrompt,
  buildMonthlyCalendarPrompt,
  buildIdeaBankNotionCSV,
  buildNotionCSV,
  buildGuidedWizardPrompt,
  downloadTextFile,
  copyTextToClipboard,
  buildSafeExportFilename,
} from './export.js';

/* ==========================================================================
   CONSTANTS & STATE
   ========================================================================== */

const STORAGE_ACTIVE_CLIENT_KEY = 'mastara_active_client_id';
const STORAGE_CHECKLIST_KEY = 'mastara_checklist_v2';
const STORAGE_CUSTOM_FOLLOWING_KEY = 'mastara_custom_following_v1';
const STORAGE_CUSTOM_INTERESTS_KEY = 'mastara_custom_interests_v1';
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

const WIZARD_PLATFORM_LABELS = {
  all_4: 'كل الـ 4 منصات',
  facebook: 'فيسبوك',
  linkedin: 'لينكدإن',
  instagram: 'إنستجرام',
  x: 'إكس',
};

const SOURCE_MODE_META = {
  cloudflare_worker: { labelAr: 'Cloudflare Worker حي', isGreen: true },
  live_rss_plus_feed: { labelAr: 'سحب حي + Auto-Feed', isGreen: true },
  auto_feed_json: { labelAr: 'Auto-Feed JSON', isGreen: false },
  offline_cache: { labelAr: 'مخزون محلي Offline', isGreen: false },
};

const PERSONA_BADGE_META = {
  mahmoud_pro: { labelAr: 'محمود المهني', cls: 'is-pro' },
  mahmoud_human: { labelAr: 'محمود الإنسان', cls: 'is-human' },
  client_work: { labelAr: 'شغل عميل', cls: 'is-client' },
};

const state = {
  activeView: 'today',
  activeRadarSubtab: 'auto',
  activeClientsSubtab: 'brief',
  activeLibrarySubtab: 'courses',
  exportPreviewMode: 'super',
  clients: [],
  activeClientId: '',
  allIdeas: [],
  filteredIdeas: [],
  ideaFilters: {
    scope: 'all',
    status: '',
    monthKey: '',
    query: '',
  },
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
  allAutoInbox: [],
  filteredAutoInbox: [],
  autoInboxFilters: {
    personaTag: '',
    nicheId: '',
    clientId: '',
    status: '',
    query: '',
  },
  autoFeedSyncing: false,
  lastAutoSyncMeta: null,
  checkedChecklistIds: new Set(),
  pendingDeleteClientId: null,
  pendingDeleteEntryId: null,
  pendingDeleteRadarId: null,
  pendingDeleteIdeaId: null,
  deferredInstallPrompt: null,
};

const wizardState = {
  step: 1,
  personaMode: 'mahmoud_pro',
  clientId: '',
  seriesId: 'warshat_ellaham',
  platformMode: 'all_4',
  styleId: '',
  frameworkId: '',
  topic: '',
  liveItem: null,
  generatedPrompt: '',
};

const captureState = {
  editingEntryId: '',
  editingTranscript: '',
  selectedDimensions: new Set(),
  lastSelectedDimensionId: '',
  screenshots: [],
  audio: null,
  mediaRecorder: null,
  mediaStream: null,
  audioChunks: [],
  isRecording: false,
  isStartingRecording: false,
  recordStartedAt: 0,
  recordTimerInterval: null,
  discardOnStop: false,
  imageProcessingPromise: Promise.resolve(),
  recognition: null,
  isDictating: false,
  dictationBaseNote: '',
  dictationFinalText: '',
  lastClassification: null,
};

const radarModalState = {
  editingRadarId: '',
  urgency: 'soon',
  status: 'new',
};

const ideaModalState = {
  editingIdeaId: '',
  screenshot: null,
  imageProcessingPromise: Promise.resolve(),
  lastClassification: null,
};

let boardObjectUrls = [];
let ideaListObjectUrls = [];
let lightboxObjectUrl = null;
let entriesRenderToken = 0;
let ideasRenderToken = 0;
let searchDebounceTimer = null;
let radarSearchDebounceTimer = null;
let ideasSearchDebounceTimer = null;
let autoSearchDebounceTimer = null;
let ideaClassifyDebounceTimer = null;
let captureClassifyDebounceTimer = null;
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

  // 5 Main Views & Bottom Nav
  viewToday: document.getElementById('view-today'),
  viewIdeas: document.getElementById('view-ideas'),
  viewRadar: document.getElementById('view-radar'),
  viewClientsHub: document.getElementById('view-clients-hub'),
  viewLibrary: document.getElementById('view-library'),
  navButtons: Array.from(document.querySelectorAll('.nav-item[data-view]')),
  radarBadgeCount: document.getElementById('radar-badge-count'),
  btnOpenCapture: document.getElementById('btn-open-capture'),

  // VIEW 1: Today Guided Home
  todaySyncPulse: document.getElementById('today-sync-pulse'),
  btnTodayLiveSync: document.getElementById('btn-today-live-sync'),
  todayLiveSyncDesc: document.getElementById('today-live-sync-desc'),
  btnTodayOpenWizard: document.getElementById('btn-today-open-wizard'),
  btnTodayQuickIdea: document.getElementById('btn-today-quick-idea'),
  btnTodayViewAllRadar: document.getElementById('btn-today-view-all-radar'),
  todayTopPicks: document.getElementById('today-top-picks'),
  todayPulseStrip: document.getElementById('today-pulse-strip'),
  todayStatIdeas: document.getElementById('today-stat-ideas'),
  todayStatRadar: document.getElementById('today-stat-radar'),
  todayStatExec: document.getElementById('today-stat-exec'),
  todayStatClients: document.getElementById('today-stat-clients'),

  // MODAL WIZARD: 3-Step Guided Post & Design Brief
  modalWizard: document.getElementById('modal-wizard'),
  btnCloseWizardX: document.getElementById('btn-close-wizard-x'),
  wizardStepper: document.getElementById('wizard-stepper'),
  wizardLiveItemBanner: document.getElementById('wizard-live-item-banner'),
  wizardLiveItemTitle: document.getElementById('wizard-live-item-title'),
  btnWizardClearLiveItem: document.getElementById('btn-wizard-clear-live-item'),
  wizardStep1: document.getElementById('wizard-step-1'),
  wizardStep2: document.getElementById('wizard-step-2'),
  wizardStep3: document.getElementById('wizard-step-3'),
  wizardPersonaCards: document.getElementById('wizard-persona-cards'),
  wizardProSeriesWrap: document.getElementById('wizard-pro-series-wrap'),
  wizardSeriesPills: document.getElementById('wizard-series-pills'),
  wizardHumanNoteWrap: document.getElementById('wizard-human-note-wrap'),
  wizardClientSelectWrap: document.getElementById('wizard-client-select-wrap'),
  wizardClientSelect: document.getElementById('wizard-client-select'),
  wizardClientPreview: document.getElementById('wizard-client-preview'),
  wizardPlatformPills: document.getElementById('wizard-platform-pills'),
  wizardStyleSelect: document.getElementById('wizard-style-select'),
  wizardStyleHint: document.getElementById('wizard-style-hint'),
  wizardFrameworkSelect: document.getElementById('wizard-framework-select'),
  wizardFrameworkHint: document.getElementById('wizard-framework-hint'),
  wizardTopic: document.getElementById('wizard-topic'),
  wizardSummaryChips: document.getElementById('wizard-summary-chips'),
  wizardPromptPreview: document.getElementById('wizard-prompt-preview'),
  btnWizardCopyPrompt: document.getElementById('btn-wizard-copy-prompt'),
  btnWizardOpenChecklist: document.getElementById('btn-wizard-open-checklist'),
  wizardFooter: document.getElementById('wizard-footer'),
  btnWizardPrev: document.getElementById('btn-wizard-prev'),
  btnWizardNext: document.getElementById('btn-wizard-next'),

  // VIEW 2: Ideas Bento Dashboard
  kpiActiveClients: document.getElementById('kpi-active-clients'),
  kpiTotalIdeas: document.getElementById('kpi-total-ideas'),
  kpiDoneIdeas: document.getElementById('kpi-done-ideas'),
  btnOpenIdeaModal: document.getElementById('btn-open-idea-modal'),
  btnExportCalendarPrompt: document.getElementById('btn-export-calendar-prompt'),
  btnExportIdeasCsv: document.getElementById('btn-export-ideas-csv'),
  btnIdeasOpenAutoRadar: document.getElementById('btn-ideas-open-auto-radar'),
  ideasRadarPillCount: document.getElementById('ideas-radar-pill-count'),
  chartIdeaStatus: document.getElementById('chart-idea-status'),
  chartIdeaGrowth: document.getElementById('chart-idea-growth'),
  chartIdeaExecution: document.getElementById('chart-idea-execution'),
  chartIdeasByClient: document.getElementById('chart-ideas-by-client'),
  ideasPanel: document.getElementById('ideas-panel'),
  ideasCountBadge: document.getElementById('ideas-count-badge'),
  ideasScopeGroup: document.getElementById('ideas-scope-group'),
  ideasStatusFilters: document.getElementById('ideas-status-filters'),
  searchIdeas: document.getElementById('search-ideas'),
  btnClearIdeasSearch: document.getElementById('btn-clear-ideas-search'),
  filterIdeaMonth: document.getElementById('filter-idea-month'),
  ideasList: document.getElementById('ideas-list'),
  ideasEmptyState: document.getElementById('ideas-empty-state'),
  ideasEmptyTitle: document.getElementById('ideas-empty-title'),
  ideasEmptyDesc: document.getElementById('ideas-empty-desc'),
  btnEmptyIdea: document.getElementById('btn-empty-idea'),
  ideasClientsList: document.getElementById('ideas-clients-list'),
  btnIdeasAddClient: document.getElementById('btn-ideas-add-client'),

  // VIEW 3: Radar (2 Sub-Tabs)
  radarSubtabButtons: Array.from(document.querySelectorAll('#radar-subtabs .subtab-btn[data-radar-tab]')),
  radarPanelAuto: document.getElementById('radar-panel-auto'),
  radarPanelManual: document.getElementById('radar-panel-manual'),
  autoFeedCard: document.getElementById('auto-feed-card'),
  autoFeedSourceBadge: document.getElementById('auto-feed-source-badge'),
  autoFeedMeta: document.getElementById('auto-feed-meta'),
  btnSyncAutoFeed: document.getElementById('btn-sync-auto-feed'),
  inputWorkerUrl: document.getElementById('input-worker-url'),
  btnSaveWorkerUrl: document.getElementById('btn-save-worker-url'),
  btnClearWorkerUrl: document.getElementById('btn-clear-worker-url'),
  workerUrlStatus: document.getElementById('worker-url-status'),
  autoPersonaFilters: document.getElementById('auto-persona-filters'),
  autoNicheFilters: document.getElementById('auto-niche-filters'),
  autoBrandFilter: document.getElementById('auto-brand-filter'),
  autoStatusFilter: document.getElementById('auto-status-filter'),
  searchAutoInbox: document.getElementById('search-auto-inbox'),
  btnClearAutoSearch: document.getElementById('btn-clear-auto-search'),
  autoInboxList: document.getElementById('auto-inbox-list'),
  autoInboxEmpty: document.getElementById('auto-inbox-empty'),
  autoInboxEmptyTitle: document.getElementById('auto-inbox-empty-title'),
  autoInboxEmptyDesc: document.getElementById('auto-inbox-empty-desc'),
  btnResetAutoFilters: document.getElementById('btn-reset-auto-filters'),

  // Radar Manual 6Ps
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

  // VIEW 4: Clients Hub (2 Sub-Tabs)
  clientsSubtabButtons: Array.from(document.querySelectorAll('#clients-subtabs .subtab-btn[data-clients-tab]')),
  clientsPanelBrief: document.getElementById('clients-panel-brief'),
  clientsPanelSop: document.getElementById('clients-panel-sop'),
  clientBriefCard: document.getElementById('client-brief-card'),
  formAddCompetitor: document.getElementById('form-add-competitor'),
  inputNewCompetitor: document.getElementById('input-new-competitor'),
  btnAddCompetitor: document.getElementById('btn-add-competitor'),
  competitorsGrid: document.getElementById('competitors-grid'),

  // SOP Board inside Clients Hub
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

  // VIEW 5: Library (3 Sub-Tabs)
  librarySubtabButtons: Array.from(document.querySelectorAll('#library-subtabs .subtab-btn[data-library-tab]')),
  libraryPanelCourses: document.getElementById('library-panel-courses'),
  libraryPanelPersona: document.getElementById('library-panel-persona'),
  libraryPanelTools: document.getElementById('library-panel-tools'),
  libraryDailyTools: document.getElementById('library-daily-tools'),
  libraryFrameworks: document.getElementById('library-frameworks'),
  libraryCourses: document.getElementById('library-courses'),
  dualPersonaGrid: document.getElementById('dual-persona-grid'),
  followedStylesGrid: document.getElementById('followed-styles-grid'),
  mahmoudProfileCard: document.getElementById('mahmoud-profile-card'),
  mahmoudThinkingCard: document.getElementById('mahmoud-thinking-card'),
  mahmoudInterestsList: document.getElementById('mahmoud-interests-list'),
  mahmoudFollowingList: document.getElementById('mahmoud-following-list'),
  formAddFollowing: document.getElementById('form-add-following'),
  inputFollowingName: document.getElementById('input-following-name'),
  inputFollowingType: document.getElementById('input-following-type'),
  inputFollowingUrl: document.getElementById('input-following-url'),
  inputFollowingWhy: document.getElementById('input-following-why'),
  mahmoudLinksGrid: document.getElementById('mahmoud-links-grid'),
  verifiedProofList: document.getElementById('verified-proof-list'),
  workshopCheatsheetWrap: document.getElementById('workshop-cheatsheet-wrap'),

  // Checklist & Export inside Library Pill 3
  checklistProgressCount: document.getElementById('checklist-progress-count'),
  checklistProgressPct: document.getElementById('checklist-progress-pct'),
  checklistProgressTrack: document.getElementById('checklist-progress-track'),
  checklistProgressBar: document.getElementById('checklist-progress-bar'),
  checklistStatusLabel: document.getElementById('checklist-status-label'),
  btnResetChecklist: document.getElementById('btn-reset-checklist'),
  checklistItems: document.getElementById('checklist-items'),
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
  mobileGuideHero: document.getElementById('mobile-guide-hero'),
  mobileGuideRoutines: document.getElementById('mobile-guide-routines'),
  mobileInstallTips: document.getElementById('mobile-install-tips'),
  pwaInstallStatus: document.getElementById('pwa-install-status'),

  // Quick Idea Modal
  modalIdea: document.getElementById('modal-idea'),
  ideaModalTitle: document.getElementById('idea-modal-title'),
  btnCloseIdeaX: document.getElementById('btn-close-idea-x'),
  btnCloseIdea: document.getElementById('btn-close-idea'),
  btnSwitchToCapture: document.getElementById('btn-switch-to-capture'),
  btnIdeaToWizard: document.getElementById('btn-idea-to-wizard'),
  btnSwitchToIdea: document.getElementById('btn-switch-to-idea'),
  btnCaptureToWizard: document.getElementById('btn-capture-to-wizard'),
  ideaAutoClassifyBar: document.getElementById('idea-auto-classify-bar'),
  ideaAutoClassifyText: document.getElementById('idea-auto-classify-text'),
  btnApplyIdeaClassify: document.getElementById('btn-apply-idea-classify'),
  formIdea: document.getElementById('form-idea'),
  ideaId: document.getElementById('idea-id'),
  ideaTitle: document.getElementById('idea-title'),
  ideaClient: document.getElementById('idea-client'),
  ideaStatus: document.getElementById('idea-status'),
  ideaMonth: document.getElementById('idea-month'),
  ideaPlatform: document.getElementById('idea-platform'),
  ideaFormat: document.getElementById('idea-format'),
  ideaPillar: document.getElementById('idea-pillar'),
  ideaUrl: document.getElementById('idea-url'),
  btnPasteIdeaUrl: document.getElementById('btn-paste-idea-url'),
  ideaWhatLiked: document.getElementById('idea-what-liked'),
  ideaHowAdapt: document.getElementById('idea-how-adapt'),
  ideaInsight: document.getElementById('idea-insight'),
  ideaScreenshotInput: document.getElementById('idea-screenshot-input'),
  ideaScreenshotDropzone: document.querySelector('label[for="idea-screenshot-input"]'),
  ideaScreenshotPreview: document.getElementById('idea-screenshot-preview'),
  btnSaveIdea: document.getElementById('btn-save-idea'),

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

  // Capture Modal
  modalCapture: document.getElementById('modal-capture'),
  captureModalTitle: document.getElementById('capture-modal-title'),
  btnCloseCaptureX: document.getElementById('btn-close-capture-x'),
  btnCloseCapture: document.getElementById('btn-close-capture'),
  captureAutoClassifyBar: document.getElementById('capture-auto-classify-bar'),
  captureAutoClassifyText: document.getElementById('capture-auto-classify-text'),
  btnApplyCaptureClassify: document.getElementById('btn-apply-capture-classify'),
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
   INLINE SVG ICONS (Zero Raw Emojis in UI Chrome)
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
  trendUp: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>`,
  clock: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>`,
  bars: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
  layers: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2 2 7l10 5 10-5-10-5Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>`,
  cycle: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`,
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

function sanitizeUrl(rawUrl) {
  return sanitizeExternalUrl(rawUrl);
}

function getCurrentMonthKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getIdeaStatusMeta(status) {
  const key = String(status || 'bank').trim().toLowerCase();
  return IDEA_STATUS_META[key] || IDEA_STATUS_META.bank;
}

function getIdeaFormatLabel(formatId) {
  const key = String(formatId || 'text').trim().toLowerCase();
  const found = IDEA_FORMATS.find((f) => f.id === key);
  return found ? found.labelAr : key || 'بوست نصي';
}

function truncateAxisLabel(text, maxChars = 7) {
  const clean = String(text || '').trim();
  if (!clean) return 'عميل';
  const firstPart = clean.split(/[—–\-·|]/)[0].trim() || clean;
  if (firstPart.length <= maxChars) return firstPart;
  return `${firstPart.slice(0, maxChars - 1).trimEnd()}…`;
}

function formatArabicCount(count, singular, dual, plural) {
  const n = Number(count) || 0;
  if (n === 1) return `1 ${singular}`;
  if (n === 2) return dual;
  if (n >= 3 && n <= 10) return `${n} ${plural}`;
  return `${n} ${singular}`;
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

function hasSelectOption(selectEl, value) {
  if (!selectEl || !value) return false;
  return Array.from(selectEl.options || []).some((opt) => opt.value === value);
}

function formatInlineMarkdownSafe(rawLine) {
  let text = escapeHtml(rawLine);
  text = text.replace(/`([^`]+)`/g, (_match, inner) => {
    const hasArabic = /[\u0600-\u06FF]/.test(inner);
    return hasArabic
      ? `<code class="md-inline-code is-arabic-code" dir="rtl">${inner}</code>`
      : `<code class="md-inline-code" dir="ltr">${inner}</code>`;
  });
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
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

/* ==========================================================================
   TOAST NOTIFICATIONS
   ========================================================================== */

let activeToastTimer = null;

function showToast(message, type = 'info', durationMs = 3000) {
  if (!dom.toastContainer || !message) return;
  if (activeToastTimer) {
    window.clearTimeout(activeToastTimer);
    activeToastTimer = null;
  }
  dom.toastContainer.innerHTML = '';
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = String(message);
  dom.toastContainer.appendChild(toast);

  activeToastTimer = window.setTimeout(() => {
    toast.remove();
    activeToastTimer = null;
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
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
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

  if (!rawTitle && !rawText && !rawUrl) return null;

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
  if (rawTitle && rawTitle !== resolvedUrl) noteParts.push(rawTitle);
  if (remainingText && remainingText !== rawTitle && remainingText !== resolvedUrl) {
    noteParts.push(remainingText);
  }

  return {
    title: rawTitle && rawTitle !== resolvedUrl ? rawTitle : '',
    url: resolvedUrl || rawUrl,
    note: noteParts.join('\n'),
    platform: detectPlatformFromUrl(resolvedUrl || rawUrl) || 'facebook',
  };
}

/* ==========================================================================
   MODAL LOCK & 5-VIEW + SUB-TAB NAVIGATION
   ========================================================================== */

function syncBodyModalLock() {
  const anyOpen =
    (dom.modalWizard && !dom.modalWizard.hidden) ||
    (dom.modalIdea && !dom.modalIdea.hidden) ||
    (dom.modalCapture && !dom.modalCapture.hidden) ||
    (dom.modalRadar && !dom.modalRadar.hidden) ||
    (dom.modalClients && !dom.modalClients.hidden) ||
    (dom.modalLightbox && !dom.modalLightbox.hidden);
  document.body.classList.toggle('modal-open', Boolean(anyOpen));
}

function switchRadarSubtab(tabName) {
  const target = tabName === 'manual' ? 'manual' : 'auto';
  state.activeRadarSubtab = target;

  const panelMap = {
    auto: dom.radarPanelAuto,
    manual: dom.radarPanelManual,
  };
  for (const [key, panel] of Object.entries(panelMap)) {
    if (!panel) continue;
    const isActive = key === target;
    panel.hidden = !isActive;
    panel.classList.toggle('is-active', isActive);
  }
  for (const btn of dom.radarSubtabButtons) {
    const isActive = btn.dataset.radarTab === target;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  }
}

function switchClientsSubtab(tabName) {
  const target = tabName === 'sop' ? 'sop' : 'brief';
  state.activeClientsSubtab = target;

  const panelMap = {
    brief: dom.clientsPanelBrief,
    sop: dom.clientsPanelSop,
  };
  for (const [key, panel] of Object.entries(panelMap)) {
    if (!panel) continue;
    const isActive = key === target;
    panel.hidden = !isActive;
    panel.classList.toggle('is-active', isActive);
  }
  for (const btn of dom.clientsSubtabButtons) {
    const isActive = btn.dataset.clientsTab === target;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  }
}

function switchLibrarySubtab(tabName) {
  const target = ['courses', 'persona', 'tools'].includes(tabName)
    ? tabName
    : 'courses';
  state.activeLibrarySubtab = target;

  const panelMap = {
    courses: dom.libraryPanelCourses,
    persona: dom.libraryPanelPersona,
    tools: dom.libraryPanelTools,
  };
  for (const [key, panel] of Object.entries(panelMap)) {
    if (!panel) continue;
    const isActive = key === target;
    panel.hidden = !isActive;
    panel.classList.toggle('is-active', isActive);
  }
  for (const btn of dom.librarySubtabButtons) {
    const isActive = btn.dataset.libraryTab === target;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  }

  if (target === 'tools') {
    renderChecklistView();
    renderExportPreview();
    updateInstallStatusUI();
  }
}

function switchView(viewName, options = {}) {
  let target = String(viewName || 'today');
  let subtab = options.subtab || '';

  // Clean compatibility aliases
  if (target === 'board') {
    target = 'clients-hub';
    subtab = subtab || 'sop';
  } else if (target === 'competitors') {
    target = 'clients-hub';
    subtab = subtab || 'brief';
  } else if (target === 'brain' || target === 'export') {
    target = 'library';
    if (subtab === 'identity') subtab = 'persona';
    else if (subtab === 'checklist' || subtab === 'export' || subtab === 'guide' || target === 'export') {
      subtab = 'tools';
    }
  }

  if (!['today', 'ideas', 'radar', 'clients-hub', 'library'].includes(target)) {
    target = 'today';
  }
  state.activeView = target;

  const viewMap = {
    today: dom.viewToday,
    ideas: dom.viewIdeas,
    radar: dom.viewRadar,
    'clients-hub': dom.viewClientsHub,
    library: dom.viewLibrary,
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

  if (dom.btnOpenCapture) {
    const fabLabel =
      target === 'today'
        ? 'فتح معالج كتابة البوست أو حفظ فكرة'
        : target === 'ideas'
          ? 'إضافة فكرة أو ريفرنس جديد'
          : target === 'radar'
            ? 'رصد تريند أو إشارة رادار جديدة'
            : target === 'clients-hub'
              ? 'إضافة ملاحظة تحليل SOP جديدة'
              : 'فتح معالج كتابة البوست';
    dom.btnOpenCapture.setAttribute('aria-label', fabLabel);
  }

  if (target === 'today') {
    renderTodayDashboard();
  } else if (target === 'ideas') {
    renderIdeasBentoDashboard();
    renderIdeasClientsPanel();
    renderIdeasFilterControls();
    renderIdeasList();
  } else if (target === 'radar') {
    if (subtab) switchRadarSubtab(subtab);
    renderAutoRadarBadges();
    renderAutoPersonaFilters();
    renderAutoNicheFilters();
    syncAutoBrandFilterOptions();
    renderAutoInboxList();
    renderRadarChannelChips();
    renderRadarLaunchers();
    renderRadarSignalsList();
  } else if (target === 'clients-hub') {
    if (subtab) switchClientsSubtab(subtab);
    renderClientMasterBrief();
    renderCompetitorsView();
    renderSopCoverage();
    renderFilterDimensions();
  } else if (target === 'library') {
    switchLibrarySubtab(subtab || state.activeLibrarySubtab);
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

async function refreshIdeasData() {
  state.allIdeas = await listIdeas();
  state.filteredIdeas = await listIdeas({
    clientId:
      state.ideaFilters.scope === 'active'
        ? state.activeClientId || undefined
        : undefined,
    status: state.ideaFilters.status || undefined,
    monthKey: state.ideaFilters.monthKey || undefined,
    query: state.ideaFilters.query || undefined,
  });

  syncIdeaMonthFilterOptions();
  renderIdeasBentoDashboard();
  renderIdeasClientsPanel();
  renderIdeasFilterControls();
  await renderIdeasList();
  renderTodayDashboard();
  renderExportPreview();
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
  syncIdeaClientOptions();
  syncWizardClientOptions();
  await refreshIdeasData();
  await refreshAutoInboxData();
  renderSopCoverage();
  renderFilterDimensions();
  await applyEntryFiltersAndRender();
  renderRadarChannelChips();
  renderRadarLaunchers();
  renderRadarSignalsList();
  renderClientMasterBrief();
  renderCompetitorsView();
  renderExportPreview();
  renderClientsList();
  renderTodayDashboard();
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
   VIEW 1 RENDERER: اليوم — GUIDED EXECUTIVE HOME & TOP 3 LIVE PICKS
   ========================================================================== */

function selectTopThreeTodayPicks() {
  const pool = (state.allAutoInbox || []).filter(
    (item) => item && String(item.status || 'new').toLowerCase() !== 'dismissed'
  );
  if (pool.length === 0) return [];

  const sorted = [...pool].sort((a, b) => {
    const newA = String(a.status || 'new') === 'new' ? 1 : 0;
    const newB = String(b.status || 'new') === 'new' ? 1 : 0;
    if (newB !== newA) return newB - newA;
    const confDiff = (Number(b.confidence) || 0) - (Number(a.confidence) || 0);
    if (confDiff !== 0) return confDiff;
    return (Date.parse(b.publishedAt || b.fetchedAt || '') || 0) -
      (Date.parse(a.publishedAt || a.fetchedAt || '') || 0);
  });

  const usedIds = new Set();
  const picks = [];

  const claim = (predicate, slotLabel, slotCls) => {
    const found = sorted.find((item) => !usedIds.has(item.id) && predicate(item));
    if (found) {
      usedIds.add(found.id);
      picks.push({ item: found, slotLabel, slotCls });
      return true;
    }
    return false;
  };

  // Pick 1: Egypt Street / Google Trends Today
  claim(
    (item) => item.matchedNicheId === 'niche_egypt_trends',
    'تريند مصر اليوم',
    'is-egypt'
  );

  // Pick 2: Mahmoud Personal Brand (Pro or Human)
  const gotPersonal = claim(
    (item) =>
      item.personaTag === 'mahmoud_pro' ||
      item.personaTag === 'mahmoud_human' ||
      item.matchedClientId === 'client-mahmoud-workshop',
    'لبراندك الشخصي',
    'is-mahmoud'
  );
  if (gotPersonal) {
    const lastPick = picks[picks.length - 1];
    if (lastPick.item.personaTag === 'mahmoud_human') {
      lastPick.slotLabel = 'محمود الإنسان';
    } else {
      lastPick.slotLabel = 'محمود المهني';
    }
  }

  // Pick 3: Active Client (or top Client Work item)
  const activeClient = getActiveClient();
  const activeIsClient =
    activeClient && activeClient.id !== 'client-mahmoud-workshop';
  let gotClient = false;
  if (activeIsClient) {
    gotClient = claim(
      (item) => item.matchedClientId === activeClient.id,
      `للعميل: ${truncateAxisLabel(activeClient.name, 14)}`,
      'is-client'
    );
  }
  if (!gotClient) {
    const gotAnyClient = claim(
      (item) =>
        item.personaTag === 'client_work' ||
        (item.matchedClientId && item.matchedClientId !== 'client-mahmoud-workshop'),
      'لعميل من عملائك',
      'is-client'
    );
    if (gotAnyClient) {
      const p = picks[picks.length - 1];
      const clientObj = getClientById(p.item.matchedClientId);
      const labelName = truncateAxisLabel(
        clientObj?.name || p.item.matchedClientName || 'عميل نشط',
        14
      );
      p.slotLabel = `عميل · ${labelName}`;
    }
  }

  // Top up to 3 if any slot was empty
  while (picks.length < 3 && picks.length < sorted.length) {
    const nextItem = sorted.find((i) => !usedIds.has(i.id));
    if (!nextItem) break;
    usedIds.add(nextItem.id);
    picks.push({
      item: nextItem,
      slotLabel: nextItem.matchedNicheLabel || 'فرصة جاهزة',
      slotCls: 'is-mahmoud',
    });
  }

  return picks;
}

function renderTodayDashboard() {
  const analytics = computeIdeaAnalytics(state.allIdeas, state.clients);
  const newRadarCount = (state.allAutoInbox || []).filter(
    (item) => String(item.status || 'new').toLowerCase() === 'new'
  ).length;

  if (dom.todayStatIdeas) dom.todayStatIdeas.textContent = String(analytics.totalIdeas);
  if (dom.todayStatRadar) dom.todayStatRadar.textContent = String(newRadarCount);
  if (dom.todayStatExec) dom.todayStatExec.textContent = `${analytics.executionPct}%`;
  if (dom.todayStatClients) dom.todayStatClients.textContent = String(analytics.activeClientsCount);

  if (dom.todaySyncPulse) {
    const totalInbox = state.allAutoInbox.length;
    const syncIso =
      state.lastAutoSyncMeta?.syncedAt ||
      state.lastAutoSyncMeta?.generatedAt ||
      '';
    const syncTime = syncIso ? formatEntryDate(syncIso) : 'الآن';
    const modeInfo =
      SOURCE_MODE_META[state.lastAutoSyncMeta?.sourceMode] ||
      SOURCE_MODE_META.auto_feed_json;
    dom.todaySyncPulse.textContent =
      totalInbox > 0
        ? `${formatArabicCount(newRadarCount, 'تريند جديد', 'تريندين جديدين', 'تريندات جديدة')} · ${modeInfo.labelAr} · ${syncTime}`
        : 'اضغط «هات تريندات اليوم لايف» لجلب أحدث الفرص الآن';
  }

  if (!dom.todayTopPicks) return;

  const picks = selectTopThreeTodayPicks();
  if (picks.length === 0) {
    dom.todayTopPicks.innerHTML = `
      <div class="card empty-state" style="grid-column: 1 / -1;">
        <h4 class="empty-title">جاري تجهيز أقوى 3 فرص ليك النهارده</h4>
        <p class="empty-desc">اضغط على «1 · هات تريندات اليوم لايف» فوق لتحديث تريندات مصر والعملاء فوراً</p>
      </div>
    `;
    return;
  }

  dom.todayTopPicks.innerHTML = picks
    .map(({ item, slotLabel, slotCls }) => {
      const isSaved = String(item.status || 'new').toLowerCase() === 'saved';
      const promoteBtn = isSaved
        ? `
          <button type="button" class="btn btn-secondary auto-btn-promoted" data-action="open-promoted-idea" data-auto-id="${escapeHtml(item.id)}">
            ${ICONS.check}
            <span>في البنك</span>
          </button>
        `
        : `
          <button type="button" class="btn btn-secondary" data-action="promote-auto-item" data-auto-id="${escapeHtml(item.id)}">
            ${ICONS.plus}
            <span>لبنك الأفكار</span>
          </button>
        `;

      return `
        <article class="today-pick-card" data-auto-id="${escapeHtml(item.id)}">
          <div class="today-pick-top">
            <div class="today-pick-badges">
              <span class="today-slot-pill ${slotCls}">${escapeHtml(slotLabel)}</span>
              <span class="auto-confidence-pill mono-stat" dir="ltr">${Math.round(Number(item.confidence) || 85)}%</span>
            </div>
            <span class="today-pick-source">${escapeHtml(item.sourceName || 'مصدر حي')}</span>
            <h4 class="today-pick-title" dir="auto">${escapeHtml(item.title)}</h4>
            ${
              item.suggestedAngle
                ? `<p class="today-pick-angle">${escapeHtml(item.suggestedAngle)}</p>`
                : ''
            }
          </div>

          <div class="today-pick-actions">
            <button type="button" class="btn btn-primary" data-action="wizard-from-auto" data-auto-id="${escapeHtml(item.id)}">
              ${ICONS.spark}
              <span>اكتب بوست منها</span>
            </button>
            ${promoteBtn}
          </div>
        </article>
      `;
    })
    .join('');
}

/* ==========================================================================
   MODAL WIZARD: INTERACTIVE 3-STEP GUIDED POST & DESIGN BRIEF WIZARD (v7)
   ========================================================================== */

function populateWizardStaticControls() {
  if (dom.wizardStyleSelect) {
    dom.wizardStyleSelect.innerHTML = [
      '<option value="">بدون أسلوب محدد (صوتك الطبيعي)</option>',
      ...(FOLLOWED_VOICE_STYLES || []).map(
        (s) =>
          `<option value="${escapeHtml(s.id)}">${escapeHtml(s.sourceNameAr)} · ${escapeHtml(s.mechanismNameEn)}</option>`
      ),
    ].join('');
  }

  if (dom.wizardFrameworkSelect) {
    dom.wizardFrameworkSelect.innerHTML = [
      '<option value="">بدون إطار محدد</option>',
      ...(MAHMOUD_COURSES_AND_TOOLKIT?.frameworks || []).map(
        (fw) =>
          `<option value="${escapeHtml(fw.id)}">${escapeHtml(fw.nameAr)} · ${escapeHtml(fw.nameEn)}</option>`
      ),
    ].join('');
  }
}

function syncWizardClientOptions() {
  if (!dom.wizardClientSelect) return;
  const nonWorkshopClients = state.clients.filter(
    (c) => c.id !== 'client-mahmoud-workshop'
  );
  const ordered = nonWorkshopClients.length > 0 ? nonWorkshopClients : state.clients;

  dom.wizardClientSelect.innerHTML = ordered
    .map(
      (c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`
    )
    .join('');

  if (wizardState.clientId && hasSelectOption(dom.wizardClientSelect, wizardState.clientId)) {
    dom.wizardClientSelect.value = wizardState.clientId;
  } else if (
    state.activeClientId &&
    hasSelectOption(dom.wizardClientSelect, state.activeClientId)
  ) {
    wizardState.clientId = state.activeClientId;
    dom.wizardClientSelect.value = state.activeClientId;
  } else if (ordered[0]) {
    wizardState.clientId = ordered[0].id;
    dom.wizardClientSelect.value = ordered[0].id;
  }
  renderWizardClientPreview();
}

function renderWizardClientPreview() {
  if (!dom.wizardClientPreview) return;
  const client = getClientById(wizardState.clientId);
  if (!client) {
    dom.wizardClientPreview.textContent = '';
    return;
  }
  const bits = [client.niche, client.tone ? `النبرة: ${client.tone}` : '']
    .filter(Boolean)
    .join(' · ');
  dom.wizardClientPreview.textContent = bits;
}

function renderWizardLiveItemBanner() {
  if (!dom.wizardLiveItemBanner || !dom.wizardLiveItemTitle) return;
  if (!wizardState.liveItem) {
    dom.wizardLiveItemBanner.hidden = true;
    dom.wizardLiveItemTitle.textContent = '';
    return;
  }
  dom.wizardLiveItemTitle.textContent = wizardState.liveItem.title || 'فرصة مرفقة';
  dom.wizardLiveItemBanner.hidden = false;
}

function renderWizardPersonaUI() {
  if (dom.wizardPersonaCards) {
    const cards = dom.wizardPersonaCards.querySelectorAll('[data-wizard-persona]');
    for (const card of cards) {
      const isSelected = card.dataset.wizardPersona === wizardState.personaMode;
      card.classList.toggle('is-selected', isSelected);
      card.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    }
  }

  if (dom.wizardProSeriesWrap) {
    dom.wizardProSeriesWrap.hidden = wizardState.personaMode !== 'mahmoud_pro';
  }
  if (dom.wizardHumanNoteWrap) {
    dom.wizardHumanNoteWrap.hidden = wizardState.personaMode !== 'mahmoud_human';
  }
  if (dom.wizardClientSelectWrap) {
    dom.wizardClientSelectWrap.hidden = wizardState.personaMode !== 'client';
  }

  if (dom.wizardSeriesPills) {
    const pills = dom.wizardSeriesPills.querySelectorAll('[data-wizard-series]');
    for (const pill of pills) {
      const isActive = pill.dataset.wizardSeries === wizardState.seriesId;
      pill.classList.toggle('is-active', isActive);
      pill.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
  }

  renderWizardClientPreview();
}

function renderWizardStep2UI() {
  if (dom.wizardPlatformPills) {
    const pills = dom.wizardPlatformPills.querySelectorAll('[data-wizard-platform]');
    for (const pill of pills) {
      const isActive = pill.dataset.wizardPlatform === wizardState.platformMode;
      pill.classList.toggle('is-active', isActive);
      pill.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
  }

  if (dom.wizardStyleSelect) {
    dom.wizardStyleSelect.value = wizardState.styleId || '';
  }
  if (dom.wizardStyleHint) {
    const styleObj = wizardState.styleId
      ? getFollowedVoiceStyleById(wizardState.styleId)
      : null;
    if (styleObj) {
      dom.wizardStyleHint.textContent = `بصمة محمود: ${styleObj.mahmoudTwistAr}`;
      dom.wizardStyleHint.hidden = false;
    } else {
      dom.wizardStyleHint.hidden = true;
    }
  }

  if (dom.wizardFrameworkSelect) {
    dom.wizardFrameworkSelect.value = wizardState.frameworkId || '';
  }
  if (dom.wizardFrameworkHint) {
    const fwObj = wizardState.frameworkId
      ? getFrameworkById(wizardState.frameworkId)
      : null;
    if (fwObj) {
      dom.wizardFrameworkHint.textContent = `المعادلة: ${fwObj.oneLineFormulaAr}`;
      dom.wizardFrameworkHint.hidden = false;
    } else {
      dom.wizardFrameworkHint.hidden = true;
    }
  }

  if (dom.wizardTopic && dom.wizardTopic.value !== wizardState.topic) {
    dom.wizardTopic.value = wizardState.topic;
  }
}

function renderWizardStep3Prompt() {
  const selectedClient =
    wizardState.personaMode === 'client'
      ? getClientById(wizardState.clientId) || getActiveClient()
      : null;

  const resolvedSeries =
    wizardState.personaMode === 'mahmoud_human'
      ? 'kawalees_elwarsha'
      : wizardState.personaMode === 'mahmoud_pro'
        ? wizardState.seriesId || 'warshat_ellaham'
        : '';

  const promptText = buildGuidedWizardPrompt({
    personaMode: wizardState.personaMode,
    client: selectedClient,
    platformMode: wizardState.platformMode,
    seriesId: resolvedSeries,
    styleId: wizardState.styleId,
    frameworkId: wizardState.frameworkId,
    topic: wizardState.topic,
    liveItem: wizardState.liveItem,
    customFollowing: loadCustomFollowing(),
    customInterests: loadCustomInterests(),
  });

  wizardState.generatedPrompt = promptText;

  if (dom.wizardPromptPreview) {
    dom.wizardPromptPreview.textContent = promptText;
  }

  if (dom.wizardSummaryChips) {
    const personaLabel =
      wizardState.personaMode === 'mahmoud_human'
        ? 'محمود الإنسان · #كواليس_الورشة'
        : wizardState.personaMode === 'client'
          ? `عميل: ${selectedClient?.name || 'مختار'}`
          : `محمود المهني · ${wizardState.seriesId === 'taht_elberwaz' ? '#تحت_البرواز' : '#ورشة_اللحام'}`;
    const platformLabel =
      WIZARD_PLATFORM_LABELS[wizardState.platformMode] || 'كل الـ 4 منصات';
    const styleObj = wizardState.styleId
      ? getFollowedVoiceStyleById(wizardState.styleId)
      : null;
    const fwObj = wizardState.frameworkId
      ? getFrameworkById(wizardState.frameworkId)
      : null;

    const chips = [
      `<span class="series-tag">${escapeHtml(personaLabel)}</span>`,
      `<span class="platform-tag">${escapeHtml(platformLabel)}</span>`,
      styleObj ? `<span class="channel-tag">أسلوب: ${escapeHtml(styleObj.sourceNameAr)}</span>` : '',
      fwObj ? `<span class="awareness-tag">إطار: ${escapeHtml(fwObj.nameAr)}</span>` : '',
    ].filter(Boolean);

    dom.wizardSummaryChips.innerHTML = chips.join('');
  }
}

function setWizardStep(stepNum) {
  const target = Math.max(1, Math.min(3, Number(stepNum) || 1));
  wizardState.step = target;

  const panels = [dom.wizardStep1, dom.wizardStep2, dom.wizardStep3];
  panels.forEach((panel, idx) => {
    if (!panel) return;
    const isActive = idx + 1 === target;
    panel.hidden = !isActive;
    panel.classList.toggle('is-active', isActive);
  });

  if (dom.wizardStepper) {
    const tabs = dom.wizardStepper.querySelectorAll('[data-wizard-step-nav]');
    for (const tab of tabs) {
      const n = Number(tab.dataset.wizardStepNav);
      tab.classList.toggle('is-active', n === target);
      tab.classList.toggle('is-completed', n < target);
      tab.setAttribute('aria-selected', n === target ? 'true' : 'false');
    }
  }

  if (dom.btnWizardPrev) {
    dom.btnWizardPrev.hidden = target === 1;
  }
  if (dom.btnWizardNext) {
    dom.btnWizardNext.hidden = target === 3;
    const nextLabel = dom.btnWizardNext.querySelector('span');
    if (nextLabel) {
      nextLabel.textContent = target === 2 ? 'توليد البرومبت و Design Brief' : 'التالي';
    }
  }

  if (target === 1) {
    renderWizardPersonaUI();
  } else if (target === 2) {
    renderWizardStep2UI();
  } else if (target === 3) {
    renderWizardStep3Prompt();
  }
}

function openWizardModal(options = {}) {
  if (!dom.modalWizard) return;
  lastFocusedBeforeModal = document.activeElement;

  const {
    personaMode = '',
    clientId = '',
    seriesId = '',
    platformMode = 'all_4',
    styleId = '',
    frameworkId = '',
    topic = '',
    liveItem = null,
    initialStep = 1,
  } = options;

  let resolvedPersona = personaMode;
  let resolvedClientId = clientId;
  let resolvedSeries = seriesId;
  let resolvedStyle = styleId;

  if (liveItem && typeof liveItem === 'object') {
    if (!resolvedPersona) {
      if (liveItem.personaTag === 'mahmoud_human') {
        resolvedPersona = 'mahmoud_human';
      } else if (liveItem.personaTag === 'mahmoud_pro') {
        resolvedPersona = 'mahmoud_pro';
      } else if (
        liveItem.personaTag === 'client_work' ||
        (liveItem.matchedClientId && liveItem.matchedClientId !== 'client-mahmoud-workshop')
      ) {
        resolvedPersona = 'client';
        resolvedClientId = resolvedClientId || liveItem.matchedClientId || '';
      } else {
        resolvedPersona = 'mahmoud_pro';
      }
    }
    if (!resolvedSeries && liveItem.suggestedSeries) {
      if (String(liveItem.suggestedSeries).includes('تحت_البرواز')) {
        resolvedSeries = 'taht_elberwaz';
      } else if (String(liveItem.suggestedSeries).includes('كواليس_الورشة')) {
        resolvedSeries = 'kawalees_elwarsha';
      }
    }
    if (!resolvedStyle && liveItem.styleHookId) {
      resolvedStyle = liveItem.styleHookId;
    }
  }

  wizardState.personaMode = ['mahmoud_pro', 'mahmoud_human', 'client'].includes(resolvedPersona)
    ? resolvedPersona
    : 'mahmoud_pro';
  wizardState.clientId = resolvedClientId || state.activeClientId || '';
  wizardState.seriesId = resolvedSeries || 'warshat_ellaham';
  wizardState.platformMode = platformMode || 'all_4';
  wizardState.styleId = resolvedStyle || '';
  wizardState.frameworkId = frameworkId || '';
  wizardState.topic = String(topic || '');
  wizardState.liveItem = liveItem || null;

  syncWizardClientOptions();
  renderWizardLiveItemBanner();
  renderWizardPersonaUI();
  renderWizardStep2UI();
  setWizardStep(initialStep);

  dom.modalWizard.hidden = false;
  syncBodyModalLock();
  dom.btnCloseWizardX?.focus();
}

function closeWizardModal() {
  if (!dom.modalWizard || dom.modalWizard.hidden) return;
  dom.modalWizard.hidden = true;
  syncBodyModalLock();
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
  }
}

/* ==========================================================================
   VIEW 2 RENDERERS: BENTO DASHBOARD, 4 SVG CHARTS, IDEA BANK & MODAL
   ========================================================================== */

function populateIdeaStaticSelects() {
  if (dom.ideaStatus) {
    dom.ideaStatus.innerHTML = Object.values(IDEA_STATUS_META)
      .map((st) => `<option value="${escapeHtml(st.id)}">${escapeHtml(st.labelAr)}</option>`)
      .join('');
  }
  if (dom.ideaPlatform) {
    dom.ideaPlatform.innerHTML = PLATFORMS.map(
      (p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.labelAr)} · ${escapeHtml(p.labelEn)}</option>`
    ).join('');
  }
  if (dom.ideaFormat) {
    dom.ideaFormat.innerHTML = IDEA_FORMATS.map(
      (f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.labelAr)}</option>`
    ).join('');
  }
}

function syncIdeaClientOptions() {
  if (!dom.ideaClient) return;
  const currentValue = dom.ideaClient.value;
  const options = [
    ...state.clients.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`),
    `<option value="">عام / بدون عميل محدد</option>`,
  ];
  dom.ideaClient.innerHTML = options.join('');
  if (currentValue && state.clients.some((c) => c.id === currentValue)) {
    dom.ideaClient.value = currentValue;
  } else if (state.activeClientId && state.clients.some((c) => c.id === state.activeClientId)) {
    dom.ideaClient.value = state.activeClientId;
  }
}

function syncIdeaMonthFilterOptions() {
  if (!dom.filterIdeaMonth) return;
  const monthSet = new Set([getCurrentMonthKey()]);
  for (const idea of state.allIdeas) {
    if (idea && idea.monthKey) monthSet.add(String(idea.monthKey).trim());
  }
  const sortedMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  const selectedMonth = state.ideaFilters.monthKey || '';

  dom.filterIdeaMonth.innerHTML = [
    `<option value="">كل الشهور</option>`,
    ...sortedMonths.map(
      (m) => `<option value="${escapeHtml(m)}"${m === selectedMonth ? ' selected' : ''}>شهر ${escapeHtml(m)}</option>`
    ),
  ].join('');
}

function renderIdeasFilterControls() {
  if (dom.ideasScopeGroup) {
    const scopeBtns = dom.ideasScopeGroup.querySelectorAll('[data-ideas-scope]');
    for (const btn of scopeBtns) {
      const isActive = btn.dataset.ideasScope === state.ideaFilters.scope;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
  }
  if (dom.ideasStatusFilters) {
    const statusBtns = dom.ideasStatusFilters.querySelectorAll('[data-idea-status]');
    for (const btn of statusBtns) {
      const isActive = (btn.dataset.ideaStatus || '') === (state.ideaFilters.status || '');
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
  }
}

function buildStatusChartHtml(analytics) {
  const total = analytics.totalIdeas || 0;
  const done = analytics.doneCount || 0;
  const inProg = analytics.inProgressCount || 0;
  const bank = analytics.bankCount || 0;
  const barW = 220;
  const doneW = total > 0 ? Math.round((done / total) * barW) : 0;
  const progW = total > 0 ? Math.round((inProg / total) * barW) : 0;
  const bankW = total > 0 ? Math.max(0, barW - doneW - progW) : 0;
  const barLabel = total > 0 ? '100%' : '0%';

  return `
    <div class="bento-card-head">
      <div class="bento-head-start">
        <span class="bento-icon-chip" aria-hidden="true">${ICONS.layers}</span>
        <h3 class="bento-card-title">حالة الأفكار</h3>
      </div>
      <span class="bento-big-num mono-stat">${total}</span>
    </div>
    <div class="bento-svg-wrap">
      <svg class="bento-status-svg" direction="ltr" viewBox="0 0 220 34" role="img" aria-label="شريط توزيع حالات الأفكار: تمت ${done} وشغال عليها ${inProg} وفي البنك ${bank}">
        <defs>
          <clipPath id="mastara-status-clip">
            <rect x="0" y="0" width="220" height="34" rx="10"></rect>
          </clipPath>
        </defs>
        <rect x="0.5" y="0.5" width="219" height="33" rx="10" fill="#171A22" stroke="rgba(255,255,255,0.09)"></rect>
        <g clip-path="url(#mastara-status-clip)">
          ${doneW > 0 ? `<rect x="0" y="0" width="${doneW}" height="34" fill="#14AE5C"></rect>` : ''}
          ${progW > 0 ? `<rect x="${doneW}" y="0" width="${progW}" height="34" fill="#FF6A00"></rect>` : ''}
          ${bankW > 0 ? `<rect x="${doneW + progW}" y="0" width="${bankW}" height="34" fill="#2A303E"></rect>` : ''}
        </g>
        <text x="110" y="21" text-anchor="middle" fill="#F7F8FA" font-family="JetBrains Mono, Cairo, sans-serif" font-size="12" font-weight="700">${barLabel}</text>
      </svg>
    </div>
    <div class="bento-legend">
      <div class="bento-legend-row">
        <span class="bento-legend-start"><span class="bento-dot is-done" aria-hidden="true"></span><span>تمت</span></span>
        <span class="bento-legend-val mono-stat">${done}</span>
      </div>
      <div class="bento-legend-row">
        <span class="bento-legend-start"><span class="bento-dot is-progress" aria-hidden="true"></span><span>شغال عليها</span></span>
        <span class="bento-legend-val mono-stat">${inProg}</span>
      </div>
      <div class="bento-legend-row">
        <span class="bento-legend-start"><span class="bento-dot is-bank" aria-hidden="true"></span><span>في البنك</span></span>
        <span class="bento-legend-val mono-stat">${bank}</span>
      </div>
    </div>
  `;
}

function buildGrowthSparklineHtml(analytics) {
  const total = analytics.totalIdeas || 0;
  const series =
    Array.isArray(analytics.growthSeries) && analytics.growthSeries.length > 0
      ? analytics.growthSeries
      : Array.from({ length: 7 }, (_, idx) => ({ label: `D${idx + 1}`, count: 0, cumulative: 0 }));

  const values = series.map((pt) => Number(pt.cumulative || 0));
  const maxVal = Math.max(1, ...values);
  const padX = 16;
  const topY = 16;
  const bottomY = 72;
  const spanX = 220 - padX * 2;
  const stepX = series.length > 1 ? spanX / (series.length - 1) : 0;

  const coords = series.map((pt, idx) => {
    const val = Number(pt.cumulative || 0);
    const x = Number((padX + idx * stepX).toFixed(1));
    const y = Number((bottomY - (val / maxVal) * (bottomY - topY)).toFixed(1));
    return { x, y, label: pt.label || '', count: pt.count || 0, cumulative: val };
  });

  const linePoints = coords.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPath =
    coords.length > 0
      ? `M ${coords[0].x} ${bottomY} ` +
        coords.map((p) => `L ${p.x} ${p.y}`).join(' ') +
        ` L ${coords[coords.length - 1].x} ${bottomY} Z`
      : '';

  const dotsHtml = coords
    .map(
      (p) => `
        <circle cx="${p.x}" cy="${p.y}" r="3.6" fill="#111319" stroke="#FF6A00" stroke-width="2">
          <title>${escapeHtml(p.label)}: ${p.cumulative} إجمالي (+${p.count})</title>
        </circle>
      `
    )
    .join('');

  const firstLabel = coords[0]?.label || '';
  const lastLabel = coords[coords.length - 1]?.label || '';

  return `
    <div class="bento-card-head">
      <div class="bento-head-start">
        <span class="bento-icon-chip" aria-hidden="true">${ICONS.trendUp}</span>
        <h3 class="bento-card-title">نمو الأفكار</h3>
      </div>
      <span class="bento-big-num mono-stat">${total}</span>
    </div>
    <div class="bento-svg-wrap">
      <svg class="bento-growth-svg" direction="ltr" viewBox="0 0 220 94" role="img" aria-label="منحنى نمو الأفكار خلال آخر 7 أيام بإجمالي ${total} فكرة">
        <defs>
          <linearGradient id="mastara-growth-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#FF6A00" stop-opacity="0.34"></stop>
            <stop offset="100%" stop-color="#FF6A00" stop-opacity="0.02"></stop>
          </linearGradient>
        </defs>
        <line x1="12" y1="20" x2="208" y2="20" stroke="rgba(255,255,255,0.08)" stroke-dasharray="3 3" stroke-width="1"></line>
        <line x1="12" y1="46" x2="208" y2="46" stroke="rgba(255,255,255,0.08)" stroke-dasharray="3 3" stroke-width="1"></line>
        <line x1="12" y1="72" x2="208" y2="72" stroke="rgba(255,255,255,0.12)" stroke-width="1"></line>
        ${areaPath ? `<path d="${areaPath}" fill="url(#mastara-growth-grad)"></path>` : ''}
        ${linePoints ? `<polyline points="${linePoints}" fill="none" stroke="#FF6A00" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></polyline>` : ''}
        ${dotsHtml}
        <text x="12" y="89" text-anchor="start" direction="ltr" unicode-bidi="isolate" fill="#98A2B3" font-family="JetBrains Mono, sans-serif" font-size="9">${escapeHtml(firstLabel)}</text>
        <text x="208" y="89" text-anchor="end" direction="ltr" unicode-bidi="isolate" fill="#98A2B3" font-family="JetBrains Mono, sans-serif" font-size="9">${escapeHtml(lastLabel)}</text>
      </svg>
    </div>
    <div class="bento-caption">تراكم الأفكار · آخر 7 أيام</div>
  `;
}

function buildExecutionDonutHtml(analytics) {
  const pct = Math.max(0, Math.min(100, Number(analytics.executionPct || 0)));
  const done = analytics.doneCount || 0;
  const total = analytics.totalIdeas || 0;
  const totalTicks = 24;
  const litTicks = pct === 0 ? 0 : Math.max(1, Math.round((pct / 100) * totalTicks));
  const activeStroke = pct === 100 ? '#14AE5C' : '#FF6A00';

  const ticksHtml = Array.from({ length: totalTicks }, (_, idx) => {
    const angle = idx * (360 / totalTicks);
    const isLit = idx < litTicks;
    return `<line x1="70" y1="14" x2="70" y2="25" stroke="${isLit ? activeStroke : '#2A303E'}" stroke-width="3.8" stroke-linecap="round" transform="rotate(${angle} 70 70)"></line>`;
  }).join('');

  return `
    <div class="bento-card-head">
      <div class="bento-head-start">
        <span class="bento-icon-chip" aria-hidden="true">${ICONS.clock}</span>
        <h3 class="bento-card-title">نسبة التنفيذ</h3>
      </div>
    </div>
    <div class="bento-svg-wrap">
      <svg class="bento-donut-svg" direction="ltr" viewBox="0 0 140 140" role="img" aria-label="نسبة تنفيذ الأفكار ${pct}%">
        ${ticksHtml}
        <text x="70" y="76" text-anchor="middle" fill="#F7F8FA" font-family="JetBrains Mono, Cairo, sans-serif" font-size="22" font-weight="700">${pct}%</text>
      </svg>
    </div>
    <div class="bento-caption">${done} من ${total} فكرة تمت</div>
  `;
}

function buildIdeasByClientChartHtml(analytics) {
  const total = analytics.totalIdeas || 0;
  const rows = (Array.isArray(analytics.ideasByClient) ? analytics.ideasByClient : []).slice(0, 6);
  const displayRows =
    rows.length > 0
      ? rows
      : [{ clientId: 'empty', name: 'لا عملاء', count: 0, doneCount: 0 }];

  const maxCount = Math.max(1, ...displayRows.map((r) => Number(r.count || 0)));
  const svgW = 220;
  const baselineY = 82;
  const maxBarH = 56;
  const slotW = svgW / displayRows.length;
  const barW = Math.min(20, Math.max(10, Math.floor(slotW * 0.46)));

  const barsHtml = displayRows
    .map((item, idx) => {
      const count = Number(item.count || 0);
      const centerX = slotW * idx + slotW / 2;
      const x = Number((centerX - barW / 2).toFixed(1));
      const barH = count > 0 ? Math.max(10, Math.round((count / maxCount) * maxBarH)) : 6;
      const y = baselineY - barH;
      const isTop = count > 0 && count === maxCount;
      const fill = count === 0 ? '#2A303E' : isTop ? '#FF6A00' : '#D96B27';
      const shortLabel = truncateAxisLabel(item.name, displayRows.length >= 5 ? 6 : 8);
      const labelDir = /[\u0600-\u06FF]/.test(shortLabel) ? 'rtl' : 'ltr';

      return `
        <g>
          <title>${escapeHtml(item.name)}: ${count} فكرة (${item.doneCount || 0} تمت)</title>
          ${
            count > 0
              ? `<text x="${centerX.toFixed(1)}" y="${Math.max(11, y - 5)}" text-anchor="middle" direction="ltr" fill="#F7F8FA" font-family="JetBrains Mono, sans-serif" font-size="9.5" font-weight="700">${count}</text>`
              : ''
          }
          <rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="4" fill="${fill}"></rect>
          <text x="${centerX.toFixed(1)}" y="99" text-anchor="middle" direction="${labelDir}" unicode-bidi="isolate" fill="#98A2B3" font-family="Cairo, sans-serif" font-size="8.5" font-weight="600">${escapeHtml(shortLabel)}</text>
        </g>
      `;
    })
    .join('');

  return `
    <div class="bento-card-head">
      <div class="bento-head-start">
        <span class="bento-icon-chip" aria-hidden="true">${ICONS.bars}</span>
        <h3 class="bento-card-title">الأفكار على العميل</h3>
      </div>
      <span class="bento-big-num mono-stat">${total}</span>
    </div>
    <div class="bento-svg-wrap">
      <svg class="bento-bars-svg" direction="ltr" viewBox="0 0 220 108" role="img" aria-label="توزيع الأفكار حسب كل عميل">
        <line x1="8" y1="${baselineY}" x2="212" y2="${baselineY}" stroke="rgba(255,255,255,0.1)" stroke-width="1"></line>
        ${barsHtml}
      </svg>
    </div>
    <div class="bento-caption">مقارنة سريعة بين العملاء</div>
  `;
}

function renderIdeasBentoDashboard() {
  const analytics = computeIdeaAnalytics(state.allIdeas, state.clients);
  if (dom.kpiActiveClients) dom.kpiActiveClients.textContent = String(analytics.activeClientsCount);
  if (dom.kpiTotalIdeas) dom.kpiTotalIdeas.textContent = String(analytics.totalIdeas);
  if (dom.kpiDoneIdeas) dom.kpiDoneIdeas.textContent = String(analytics.doneCount);

  if (dom.chartIdeaStatus) dom.chartIdeaStatus.innerHTML = buildStatusChartHtml(analytics);
  if (dom.chartIdeaGrowth) dom.chartIdeaGrowth.innerHTML = buildGrowthSparklineHtml(analytics);
  if (dom.chartIdeaExecution) dom.chartIdeaExecution.innerHTML = buildExecutionDonutHtml(analytics);
  if (dom.chartIdeasByClient) dom.chartIdeasByClient.innerHTML = buildIdeasByClientChartHtml(analytics);
}

function renderIdeasClientsPanel() {
  if (!dom.ideasClientsList) return;
  const analytics = computeIdeaAnalytics(state.allIdeas, state.clients);
  const byClientId = new Map((analytics.ideasByClient || []).map((row) => [row.clientId, row]));

  const clientRows = state.clients.map((client) => {
    const stat = byClientId.get(client.id) || { count: 0, doneCount: 0 };
    return { client, count: stat.count || 0, doneCount: stat.doneCount || 0 };
  });

  clientRows.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (a.client.id === state.activeClientId) return -1;
    if (b.client.id === state.activeClientId) return 1;
    return 0;
  });

  const allSelected = state.ideaFilters.scope === 'all';
  const allClientsBtn = `
    <button type="button" class="client-quick-item${allSelected ? ' is-selected' : ''}" data-action="select-ideas-all-clients" aria-pressed="${allSelected ? 'true' : 'false'}">
      <span class="client-quick-meta">
        <span class="client-quick-name">كل العملاء</span>
        <span class="client-quick-niche">عرض كل أفكار الورشة مرة واحدة</span>
      </span>
      <span class="client-quick-counts">
        <span class="client-idea-pill">${escapeHtml(formatArabicCount(analytics.totalIdeas, 'فكرة', 'فكرتين', 'أفكار'))}</span>
      </span>
    </button>
  `;

  const itemsHtml = clientRows
    .map(({ client, count, doneCount }) => {
      const isSelected = state.ideaFilters.scope === 'active' && client.id === state.activeClientId;
      return `
        <button type="button" class="client-quick-item${isSelected ? ' is-selected' : ''}" data-action="filter-ideas-client" data-client-id="${escapeHtml(client.id)}" aria-pressed="${isSelected ? 'true' : 'false'}">
          <span class="client-quick-meta">
            <span class="client-quick-name">${escapeHtml(client.name)}</span>
            ${client.niche ? `<span class="client-quick-niche">${escapeHtml(client.niche)}</span>` : ''}
          </span>
          <span class="client-quick-counts">
            ${doneCount > 0 ? `<span class="client-done-pill">${doneCount} تمت</span>` : ''}
            <span class="client-idea-pill">${escapeHtml(formatArabicCount(count, 'فكرة', 'فكرتين', 'أفكار'))}</span>
          </span>
        </button>
      `;
    })
    .join('');

  dom.ideasClientsList.innerHTML = allClientsBtn + itemsHtml;
}

function revokeIdeaListObjectUrls() {
  for (const url of ideaListObjectUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore
    }
  }
  ideaListObjectUrls = [];
}

async function renderIdeasList() {
  if (!dom.ideasList) return;
  const renderToken = ++ideasRenderToken;
  const ideas = state.filteredIdeas;
  const totalCount = state.allIdeas.length;
  const hasFilters = Boolean(
    state.ideaFilters.scope === 'active' ||
      state.ideaFilters.status ||
      state.ideaFilters.monthKey ||
      state.ideaFilters.query
  );

  if (dom.ideasCountBadge) {
    dom.ideasCountBadge.textContent = hasFilters
      ? `${ideas.length} من ${totalCount} فكرة`
      : formatArabicCount(ideas.length, 'فكرة', 'فكرتين', 'أفكار');
  }

  if (ideas.length === 0) {
    dom.ideasList.innerHTML = '';
    revokeIdeaListObjectUrls();
    if (dom.ideasEmptyState) {
      dom.ideasEmptyState.hidden = false;
      if (dom.ideasEmptyTitle && dom.ideasEmptyDesc) {
        if (hasFilters && totalCount > 0) {
          dom.ideasEmptyTitle.textContent = 'لا توجد أفكار مطابقة للفلاتر الحالية';
          dom.ideasEmptyDesc.textContent = 'جرّب اختيار «كل العملاء» أو غيّر الحالة أو أضف فكرة جديدة لهذا العميل';
        } else {
          dom.ideasEmptyTitle.textContent = 'بنك الأفكار جاهز لأول ريفرنس';
          dom.ideasEmptyDesc.textContent = 'احفظ أي فكرة أو ريل أو تصميم لفت نظرك واكتب إزاي تطوّره لعميلك بدون Copy&Paste';
        }
      }
    }
    return;
  }

  if (dom.ideasEmptyState) dom.ideasEmptyState.hidden = true;

  const mediaRecords = await Promise.all(
    ideas.map((idea) =>
      idea.screenshotId ? getMediaBlob(idea.screenshotId).catch(() => null) : Promise.resolve(null)
    )
  );
  if (renderToken !== ideasRenderToken) return;

  const nextObjectUrls = [];
  const cardsHtml = ideas.map((idea, idx) => {
    const mediaRec = mediaRecords[idx];
    const clientObj = getClientById(idea.clientId);
    const clientName = clientObj ? clientObj.name : 'أفكار عامة';
    const platformObj = getPlatformById(idea.platform);
    const platformLabel = platformObj ? platformObj.labelAr : idea.platform || 'منصة';
    const formatLabel = getIdeaFormatLabel(idea.format);
    const statusMeta = getIdeaStatusMeta(idea.status);
    const statusClass =
      statusMeta.id === 'done'
        ? 'is-done'
        : statusMeta.id === 'in_progress'
          ? 'is-in-progress'
          : 'is-bank';
    const safeRefUrl = sanitizeUrl(idea.referenceUrl);
    const isPendingDelete = state.pendingDeleteIdeaId === idea.id;

    let thumbHtml = '';
    if (mediaRec && mediaRec.blob instanceof Blob) {
      const thumbUrl = URL.createObjectURL(mediaRec.blob);
      nextObjectUrls.push(thumbUrl);
      thumbHtml = `
        <button type="button" class="idea-thumb-btn" data-action="open-lightbox" data-media-id="${escapeHtml(mediaRec.id)}" aria-label="عرض صورة الريفرنس لفكرة ${escapeHtml(idea.title)}">
          <img src="${thumbUrl}" alt="صورة مرجعية لفكرة ${escapeHtml(idea.title)}" loading="lazy">
        </button>
      `;
    }

    const actionsHtml = isPendingDelete
      ? `
        <button type="button" class="btn btn-danger btn-compact" data-action="confirm-delete-idea" data-idea-id="${escapeHtml(idea.id)}">تأكيد الحذف</button>
        <button type="button" class="btn btn-ghost btn-compact" data-action="cancel-delete-idea">إلغاء</button>
      `
      : `
        <button type="button" class="btn btn-secondary btn-compact" data-action="wizard-from-idea" data-idea-id="${escapeHtml(idea.id)}">
          ${ICONS.spark}
          <span>اكتب بوست</span>
        </button>
        <button type="button" class="icon-btn" data-action="edit-idea" data-idea-id="${escapeHtml(idea.id)}" aria-label="تعديل الفكرة">
          ${ICONS.edit}
        </button>
        <button type="button" class="icon-btn is-danger" data-action="request-delete-idea" data-idea-id="${escapeHtml(idea.id)}" aria-label="حذف الفكرة">
          ${ICONS.trash}
        </button>
      `;

    return `
      <article class="idea-card" data-idea-id="${escapeHtml(idea.id)}">
        <div class="idea-card-top">
          <div class="idea-card-head-main">
            ${thumbHtml}
            <div class="idea-head-text">
              <div class="idea-badges-row">
                <span class="idea-client-badge">${escapeHtml(clientName)}</span>
                <span class="platform-tag">${escapeHtml(formatLabel)}</span>
                <span class="platform-tag">${escapeHtml(platformLabel)}</span>
                ${idea.monthKey ? `<span class="idea-month-pill mono-stat">${escapeHtml(idea.monthKey)}</span>` : ''}
                ${idea.pillarOrSeries ? `<span class="series-tag">${escapeHtml(idea.pillarOrSeries)}</span>` : ''}
              </div>
              <h4 class="idea-card-title">${escapeHtml(idea.title)}</h4>
            </div>
          </div>

          <button type="button" class="idea-status-btn ${statusClass}" data-action="cycle-idea-status" data-idea-id="${escapeHtml(idea.id)}" aria-label="تغيير حالة الفكرة — الحالية: ${escapeHtml(statusMeta.labelAr)}" title="اضغط لتبديل الحالة: في البنك ← شغال عليها ← تمت">
            ${statusMeta.id === 'done' ? ICONS.check : ICONS.cycle}
            <span>${escapeHtml(statusMeta.labelAr)}</span>
          </button>
        </div>

        ${
          idea.whatILiked || idea.howToAdapt || idea.insight
            ? `
              <div class="idea-detail-stack">
                ${idea.whatILiked ? `<div class="idea-liked-box"><span class="idea-detail-label">إيه اللي عجبني فيه</span><p class="idea-detail-text">${escapeHtml(idea.whatILiked)}</p></div>` : ''}
                ${idea.howToAdapt ? `<div class="idea-adapt-box"><span class="idea-detail-label">التطوير للعميل بدون Copy&amp;Paste</span><p class="idea-detail-text">${escapeHtml(idea.howToAdapt)}</p></div>` : ''}
                ${idea.insight ? `<div class="idea-insight-box"><span class="idea-detail-label">جوهر الفكرة (Insight / Hook)</span><p class="idea-detail-text">${escapeHtml(idea.insight)}</p></div>` : ''}
              </div>
            `
            : ''
        }

        ${
          safeRefUrl
            ? `<a class="entry-url" href="${escapeHtml(safeRefUrl)}" target="_blank" rel="noopener noreferrer">${ICONS.externalLink}<span class="entry-url-text">${escapeHtml(safeRefUrl)}</span></a>`
            : ''
        }

        <div class="idea-card-footer">
          <div class="idea-footer-start">
            <time class="entry-time" datetime="${escapeHtml(idea.createdAt || '')}">${escapeHtml(formatEntryDate(idea.createdAt))}</time>
          </div>
          <div class="entry-actions">${actionsHtml}</div>
        </div>
      </article>
    `;
  });

  const previousIdeaUrls = ideaListObjectUrls;
  ideaListObjectUrls = nextObjectUrls;
  dom.ideasList.innerHTML = cardsHtml.join('');
  for (const url of previousIdeaUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore
    }
  }
}

/* ---------- QUICK IDEA MODAL LIFECYCLE ---------- */

function clearIdeaModalMedia() {
  if (ideaModalState.screenshot && ideaModalState.screenshot.objectUrl) {
    try {
      URL.revokeObjectURL(ideaModalState.screenshot.objectUrl);
    } catch {
      // Ignore
    }
  }
  ideaModalState.screenshot = null;
}

function renderIdeaScreenshotPreview() {
  if (!dom.ideaScreenshotPreview) return;
  const shot = ideaModalState.screenshot;
  if (!shot || !shot.objectUrl) {
    dom.ideaScreenshotPreview.innerHTML = '';
    return;
  }
  dom.ideaScreenshotPreview.innerHTML = `
    <div class="thumb-preview-item">
      <img src="${shot.objectUrl}" alt="معاينة لقطة شاشة الريفرنس">
      <button type="button" class="thumb-remove-btn" data-action="remove-idea-shot" aria-label="حذف لقطة شاشة الريفرنس">
        ${ICONS.close}
      </button>
    </div>
  `;
}

function handleIdeaScreenshotFile(file) {
  if (!(file instanceof Blob)) return ideaModalState.imageProcessingPromise;
  if (file.type && !file.type.startsWith('image/')) {
    showToast('اختر ملف صورة صالح لسكرين شوت الريفرنس', 'error');
    return ideaModalState.imageProcessingPromise;
  }
  const task = ideaModalState.imageProcessingPromise.then(async () => {
    try {
      const compressed = await compressImageFile(file, 1280, 0.8);
      if (!dom.modalIdea || dom.modalIdea.hidden) return;
      const previousUrl = ideaModalState.screenshot?.objectUrl || '';
      ideaModalState.screenshot = {
        existingMediaId: null,
        blob: compressed,
        objectUrl: URL.createObjectURL(compressed),
        isNew: true,
      };
      renderIdeaScreenshotPreview();
      if (previousUrl) {
        try {
          URL.revokeObjectURL(previousUrl);
        } catch {
          // Ignore
        }
      }
    } catch {
      showToast('تعذر ضغط صورة الريفرنس', 'error');
    }
  });
  ideaModalState.imageProcessingPromise = task.catch(() => {});
  return ideaModalState.imageProcessingPromise;
}

function resetIdeaModalState() {
  if (dom.ideaScreenshotPreview) dom.ideaScreenshotPreview.innerHTML = '';
  clearIdeaModalMedia();
  ideaModalState.editingIdeaId = '';
  ideaModalState.lastClassification = null;
  if (ideaClassifyDebounceTimer) {
    window.clearTimeout(ideaClassifyDebounceTimer);
    ideaClassifyDebounceTimer = null;
  }
  renderIdeaClassifyBar(null);
  if (dom.formIdea) dom.formIdea.reset();
  if (dom.ideaId) dom.ideaId.value = '';
  if (dom.ideaStatus) dom.ideaStatus.value = 'bank';
  if (dom.ideaMonth) dom.ideaMonth.value = getCurrentMonthKey();
  if (dom.ideaPlatform) dom.ideaPlatform.value = PLATFORMS[0]?.id || 'facebook';
  if (dom.ideaFormat) dom.ideaFormat.value = IDEA_FORMATS[0]?.id || 'reel';
  if (dom.ideaScreenshotInput) dom.ideaScreenshotInput.value = '';
  renderIdeaScreenshotPreview();
}

async function openIdeaModal(options = {}) {
  if (!dom.modalIdea) return;
  lastFocusedBeforeModal = document.activeElement;
  syncIdeaClientOptions();
  resetIdeaModalState();

  const {
    editIdeaId = '',
    prefillUrl = '',
    prefillPlatform = '',
    prefillInsight = '',
    prefillTitle = '',
    prefillClientId = '',
    prefillPillar = '',
    prefillFormat = '',
    prefillHowAdapt = '',
    autoClassifyResult = null,
    autoClassifyApplied = false,
  } = options;

  if (editIdeaId) {
    const existing = await getIdea(editIdeaId);
    if (!existing) {
      showToast('لم يتم العثور على الفكرة المطلوبة', 'error');
      return;
    }
    ideaModalState.editingIdeaId = existing.id;
    if (dom.ideaModalTitle) dom.ideaModalTitle.textContent = 'تعديل فكرة في البنك';
    if (dom.btnSaveIdea) dom.btnSaveIdea.textContent = 'حفظ التعديلات';
    if (dom.ideaId) dom.ideaId.value = existing.id;
    if (dom.ideaTitle) dom.ideaTitle.value = existing.title || '';
    if (dom.ideaClient) dom.ideaClient.value = existing.clientId || '';
    if (dom.ideaStatus) dom.ideaStatus.value = existing.status || 'bank';
    if (dom.ideaMonth) dom.ideaMonth.value = existing.monthKey || getCurrentMonthKey();
    if (dom.ideaPlatform) dom.ideaPlatform.value = existing.platform || 'facebook';
    if (dom.ideaFormat) dom.ideaFormat.value = existing.format || 'reel';
    if (dom.ideaPillar) dom.ideaPillar.value = existing.pillarOrSeries || '';
    if (dom.ideaUrl) dom.ideaUrl.value = existing.referenceUrl || '';
    if (dom.ideaWhatLiked) dom.ideaWhatLiked.value = existing.whatILiked || '';
    if (dom.ideaHowAdapt) dom.ideaHowAdapt.value = existing.howToAdapt || '';
    if (dom.ideaInsight) dom.ideaInsight.value = existing.insight || '';

    if (existing.screenshotId) {
      const mediaRec = await getMediaBlob(existing.screenshotId).catch(() => null);
      if (mediaRec && mediaRec.blob instanceof Blob) {
        ideaModalState.screenshot = {
          existingMediaId: mediaRec.id,
          blob: mediaRec.blob,
          objectUrl: URL.createObjectURL(mediaRec.blob),
          isNew: false,
        };
        renderIdeaScreenshotPreview();
      }
    }
  } else {
    if (dom.ideaModalTitle) dom.ideaModalTitle.textContent = 'فكرة / Reference جديدة';
    if (dom.btnSaveIdea) dom.btnSaveIdea.textContent = 'حفظ في بنك الأفكار';
    if (dom.ideaClient) {
      dom.ideaClient.value =
        prefillClientId || state.activeClientId || state.clients[0]?.id || '';
    }
    if (prefillTitle && dom.ideaTitle) dom.ideaTitle.value = prefillTitle;
    if (prefillUrl && dom.ideaUrl) dom.ideaUrl.value = prefillUrl;
    if (prefillPlatform && dom.ideaPlatform && hasSelectOption(dom.ideaPlatform, prefillPlatform)) {
      dom.ideaPlatform.value = prefillPlatform;
    }
    if (prefillFormat && dom.ideaFormat && hasSelectOption(dom.ideaFormat, prefillFormat)) {
      dom.ideaFormat.value = prefillFormat;
    }
    if (prefillPillar && dom.ideaPillar) dom.ideaPillar.value = prefillPillar;
    if (prefillHowAdapt && dom.ideaHowAdapt) dom.ideaHowAdapt.value = prefillHowAdapt;
    if (prefillInsight && dom.ideaInsight) dom.ideaInsight.value = prefillInsight;

    if (autoClassifyResult && autoClassifyResult.confidence > 0) {
      renderIdeaClassifyBar(autoClassifyResult, { applied: autoClassifyApplied });
    } else if (prefillTitle || prefillUrl || prefillInsight) {
      scheduleIdeaAutoClassify({ immediate: true });
    }
  }

  dom.modalIdea.hidden = false;
  syncBodyModalLock();
  dom.ideaTitle?.focus();
}

function closeIdeaModal() {
  if (!dom.modalIdea || dom.modalIdea.hidden) return;
  resetIdeaModalState();
  dom.modalIdea.hidden = true;
  syncBodyModalLock();
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
  }
}

async function handleSaveIdeaSubmit(event) {
  event.preventDefault();
  await ideaModalState.imageProcessingPromise;

  const title = (dom.ideaTitle?.value || '').trim();
  if (!title) {
    showToast('اكتب عنوان الفكرة أو الإعلان الأول', 'error');
    dom.ideaTitle?.focus();
    return;
  }

  const rawUrl = (dom.ideaUrl?.value || '').trim();
  let safeUrl = '';
  if (rawUrl) {
    safeUrl = sanitizeUrl(rawUrl);
    if (!safeUrl) {
      showToast('رابط الريفرنس غير صالح — استخدم رابط يبدأ بـ https:// أو http://', 'error');
      dom.ideaUrl?.focus();
      return;
    }
  }

  if (dom.btnSaveIdea) dom.btnSaveIdea.disabled = true;

  try {
    const isEdit = Boolean(ideaModalState.editingIdeaId);
    const ideaId = isEdit ? ideaModalState.editingIdeaId : generateId('idea');

    let screenshotId = null;
    if (ideaModalState.screenshot) {
      if (ideaModalState.screenshot.existingMediaId) {
        screenshotId = ideaModalState.screenshot.existingMediaId;
      } else if (ideaModalState.screenshot.blob instanceof Blob) {
        screenshotId = await saveMediaBlob(ideaId, 'image', ideaModalState.screenshot.blob);
      }
    }

    await saveIdea({
      id: ideaId,
      clientId: dom.ideaClient?.value || '',
      title,
      status: dom.ideaStatus?.value || 'bank',
      monthKey: (dom.ideaMonth?.value || '').trim() || getCurrentMonthKey(),
      platform: dom.ideaPlatform?.value || 'facebook',
      format: dom.ideaFormat?.value || 'reel',
      pillarOrSeries: (dom.ideaPillar?.value || '').trim(),
      referenceUrl: safeUrl,
      whatILiked: (dom.ideaWhatLiked?.value || '').trim(),
      howToAdapt: (dom.ideaHowAdapt?.value || '').trim(),
      insight: (dom.ideaInsight?.value || '').trim(),
      screenshotId,
    });

    closeIdeaModal();
    await refreshIdeasData();
    showToast(
      isEdit ? 'تم تحديث الفكرة في بنك الأفكار' : 'تم حفظ الفكرة في بنك الأفكار بنجاح',
      'success'
    );
  } catch (err) {
    showToast(err?.message || 'حدث خطأ أثناء حفظ الفكرة', 'error');
  } finally {
    if (dom.btnSaveIdea) dom.btnSaveIdea.disabled = false;
  }
}

function getScopedIdeasForCalendarExport() {
  const scopeActive = state.ideaFilters.scope === 'active';
  const monthFilter = state.ideaFilters.monthKey || '';
  const activeClient = getActiveClient();

  let targetIdeas = state.allIdeas.slice();
  if (scopeActive && activeClient) {
    targetIdeas = targetIdeas.filter((i) => i.clientId === activeClient.id);
  }
  if (monthFilter) {
    targetIdeas = targetIdeas.filter((i) => String(i.monthKey || '') === monthFilter);
  }

  return { scopeActive, activeClient, monthFilter, targetIdeas };
}

/* ==========================================================================
   VIEW 3: LIVE INSTANT AUTO-RADAR INBOX, WORKER SETTINGS & 6Ps MANUAL RADAR
   ========================================================================== */

function initWorkerUrlUI() {
  const currentUrl = getLiveWorkerUrl();
  if (dom.inputWorkerUrl) {
    dom.inputWorkerUrl.value = currentUrl;
  }
  if (dom.workerUrlStatus) {
    dom.workerUrlStatus.textContent = currentUrl
      ? `متصل برابط Worker: ${currentUrl}`
      : 'غير مرتبط حالياً — يشتغل تلقائياً عبر السحب الحي + Auto-Feed JSON.';
  }
}

async function refreshAutoInboxData() {
  const rawAll = await listAutoInbox();
  state.allAutoInbox = hydrateAutoInboxItems(rawAll);

  const rawFiltered = await listAutoInbox({
    nicheId: state.autoInboxFilters.nicheId || undefined,
    clientId: state.autoInboxFilters.clientId || undefined,
    status: state.autoInboxFilters.status || undefined,
    query: state.autoInboxFilters.query || undefined,
  });
  let hydratedFiltered = hydrateAutoInboxItems(rawFiltered);

  if (state.autoInboxFilters.personaTag) {
    hydratedFiltered = hydratedFiltered.filter(
      (item) => item.personaTag === state.autoInboxFilters.personaTag
    );
  }
  state.filteredAutoInbox = hydratedFiltered;
  state.lastAutoSyncMeta = getLastAutoFeedSyncMeta();

  renderAutoRadarBadges();
  renderAutoPersonaFilters();
  renderAutoNicheFilters();
  syncAutoBrandFilterOptions();
  renderAutoInboxList();
  renderTodayDashboard();
}

function setAutoSyncButtonLoading(loading) {
  if (dom.btnSyncAutoFeed) {
    dom.btnSyncAutoFeed.disabled = Boolean(loading);
    dom.btnSyncAutoFeed.classList.toggle('is-syncing', Boolean(loading));
    const labelSpan = dom.btnSyncAutoFeed.querySelector('span');
    if (labelSpan) {
      labelSpan.textContent = loading ? 'جاري السحب الحي...' : 'جلب حي الآن (Live)';
    }
  }
  if (dom.btnTodayLiveSync) {
    dom.btnTodayLiveSync.disabled = Boolean(loading);
    dom.btnTodayLiveSync.classList.toggle('is-syncing', Boolean(loading));
    if (dom.todayLiveSyncDesc) {
      dom.todayLiveSyncDesc.textContent = loading
        ? 'جاري جلب أحدث تريندات مصر والشارع وأخبار عملائك لايف الآن...'
        : 'سحب فوري لتريندات مصر والشارع وأخبار عملائك وتصنيفها تلقائياً';
    }
  }
}

async function syncAutoFeedNow({ silent = false, liveBrowserRss = true } = {}) {
  if (state.autoFeedSyncing) return null;
  state.autoFeedSyncing = true;
  setAutoSyncButtonLoading(true);

  try {
    const res = await fetchLiveInstantFeed({
      clients: state.clients,
      liveBrowserRss,
    });
    await refreshAutoInboxData();

    if (!silent) {
      const modeInfo =
        SOURCE_MODE_META[res?.sourceMode] || SOURCE_MODE_META.auto_feed_json;
      if (res && res.synced) {
        if (res.newlyAdded > 0) {
          showToast(
            `تم السحب الحي (${modeInfo.labelAr}): ${formatArabicCount(res.newlyAdded, 'فرصة جديدة', 'فرصتين جديدتين', 'فرص جديدة')}`,
            'success'
          );
        } else {
          showToast(
            `الرادار محدّث الآن عبر ${modeInfo.labelAr} (${formatArabicCount(res.totalInbox, 'فرصة جاهزة', 'فرصتين جاهزتين', 'فرص جاهزة')})`,
            'info'
          );
        }
      } else {
        showToast(
          `أنت تعمل Offline — يتم عرض ${formatArabicCount(state.allAutoInbox.length, 'فرصة محفوظة', 'فرصتين محفوظتين', 'فرص محفوظة')}`,
          'info'
        );
      }
    }
    return res;
  } catch {
    if (!silent) {
      showToast('تعذر الاتصال بتغذية الرادار — يمكنك العمل على الفرص المحفوظة محلياً', 'info');
    }
    return null;
  } finally {
    state.autoFeedSyncing = false;
    setAutoSyncButtonLoading(false);
  }
}

function renderAutoRadarBadges() {
  const activeItems = Array.isArray(state.allAutoInbox) ? state.allAutoInbox : [];
  const newCount = activeItems.filter(
    (item) => String(item.status || 'new').toLowerCase() === 'new'
  ).length;

  if (dom.radarBadgeCount) {
    if (newCount > 0) {
      dom.radarBadgeCount.hidden = false;
      dom.radarBadgeCount.textContent = newCount > 99 ? '99+' : String(newCount);
    } else {
      dom.radarBadgeCount.hidden = true;
      dom.radarBadgeCount.textContent = '0';
    }
  }

  if (dom.ideasRadarPillCount) {
    dom.ideasRadarPillCount.textContent =
      newCount > 0 ? `${newCount} جديدة` : `${activeItems.length} بالصندوق`;
  }

  if (dom.autoFeedSourceBadge) {
    const modeInfo =
      SOURCE_MODE_META[state.lastAutoSyncMeta?.sourceMode] ||
      SOURCE_MODE_META.auto_feed_json;
    dom.autoFeedSourceBadge.textContent = modeInfo.labelAr;
    dom.autoFeedSourceBadge.classList.toggle('is-live-green', Boolean(modeInfo.isGreen));
    dom.autoFeedSourceBadge.classList.toggle('is-verified', !modeInfo.isGreen);
  }

  if (dom.autoFeedMeta) {
    const syncIso =
      state.lastAutoSyncMeta?.syncedAt ||
      state.lastAutoSyncMeta?.generatedAt ||
      '';
    const syncLabel = syncIso ? formatEntryDate(syncIso) : 'الآن';
    const countLabel = formatArabicCount(newCount, 'فرصة جديدة', 'فرصتين جديدتين', 'فرص جديدة');
    dom.autoFeedMeta.textContent = `${countLabel} · إجمالي ${activeItems.length} · آخر مزامنة ${syncLabel}`;
  }
}

function renderAutoPersonaFilters() {
  if (!dom.autoPersonaFilters) return;
  const activePersona = state.autoInboxFilters.personaTag || '';
  const btns = dom.autoPersonaFilters.querySelectorAll('[data-auto-persona]');
  for (const btn of btns) {
    const isActive = (btn.dataset.autoPersona || '') === activePersona;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }
}

function getAutoInboxScopedBaseItems() {
  const statusFilter = state.autoInboxFilters.status || '';
  const personaFilter = state.autoInboxFilters.personaTag || '';
  return state.allAutoInbox.filter((item) => {
    if (statusFilter && String(item.status || 'new').toLowerCase() !== statusFilter) {
      return false;
    }
    if (personaFilter && item.personaTag !== personaFilter) {
      return false;
    }
    return true;
  });
}

function renderAutoNicheFilters() {
  if (!dom.autoNicheFilters) return;
  const scopedItems = getAutoInboxScopedBaseItems();
  const activeNiche = state.autoInboxFilters.nicheId || '';

  const counts = {};
  for (const item of scopedItems) {
    if (item.matchedNicheId) {
      counts[item.matchedNicheId] = (counts[item.matchedNicheId] || 0) + 1;
    }
  }

  const allPill = `
    <button type="button" class="chip${activeNiche === '' ? ' is-active' : ''}" data-auto-niche="" aria-pressed="${activeNiche === '' ? 'true' : 'false'}">
      <span>كل النيشات</span>
      <span class="mono-stat">(${scopedItems.length})</span>
    </button>
  `;

  const nichePills = NICHES.map((niche) => {
    const isActive = activeNiche === niche.id;
    const count = counts[niche.id] || 0;
    return `
      <button type="button" class="chip${isActive ? ' is-active' : ''}" data-auto-niche="${escapeHtml(niche.id)}" aria-pressed="${isActive ? 'true' : 'false'}" style="--chip-color: ${escapeHtml(niche.color)}">
        <span class="chip-dot" aria-hidden="true"></span>
        <span>${escapeHtml(niche.labelAr)}</span>
        <span class="mono-stat">(${count})</span>
      </button>
    `;
  });

  dom.autoNicheFilters.innerHTML = [allPill, ...nichePills].join('');
}

function syncAutoBrandFilterOptions() {
  if (!dom.autoBrandFilter) return;
  const scopedItems = getAutoInboxScopedBaseItems();
  const currentBrand = state.autoInboxFilters.clientId || '';

  const counts = {};
  for (const item of scopedItems) {
    if (item.matchedClientId) {
      counts[item.matchedClientId] = (counts[item.matchedClientId] || 0) + 1;
    }
  }

  const seenClientIds = new Set();
  const brandOptions = [];

  for (const client of state.clients) {
    if (!client || !client.id) continue;
    seenClientIds.add(client.id);
    const count = counts[client.id] || 0;
    brandOptions.push(
      `<option value="${escapeHtml(client.id)}"${client.id === currentBrand ? ' selected' : ''}>${escapeHtml(client.name)} (${count})</option>`
    );
  }

  for (const item of scopedItems) {
    const cid = String(item.matchedClientId || '').trim();
    if (!cid || seenClientIds.has(cid)) continue;
    seenClientIds.add(cid);
    const count = counts[cid] || 0;
    const label = item.matchedClientName || cid;
    brandOptions.push(
      `<option value="${escapeHtml(cid)}"${cid === currentBrand ? ' selected' : ''}>${escapeHtml(label)} (${count})</option>`
    );
  }

  dom.autoBrandFilter.innerHTML = [
    `<option value=""${currentBrand === '' ? ' selected' : ''}>كل البراندات (${scopedItems.length})</option>`,
    ...brandOptions,
  ].join('');
}

function renderAutoInboxList() {
  if (!dom.autoInboxList) return;
  const items = state.filteredAutoInbox;
  const totalCount = state.allAutoInbox.length;
  const hasFilters = Boolean(
    state.autoInboxFilters.personaTag ||
      state.autoInboxFilters.nicheId ||
      state.autoInboxFilters.clientId ||
      state.autoInboxFilters.status ||
      state.autoInboxFilters.query
  );

  if (items.length === 0) {
    dom.autoInboxList.innerHTML = '';
    if (dom.autoInboxEmpty) {
      dom.autoInboxEmpty.hidden = false;
      if (dom.autoInboxEmptyTitle && dom.autoInboxEmptyDesc) {
        if (hasFilters && totalCount > 0) {
          dom.autoInboxEmptyTitle.textContent = 'لا توجد تريندات مطابقة للفلاتر الحالية';
          dom.autoInboxEmptyDesc.textContent = 'جرّب إعادة ضبط الفلاتر أو غيّر الشخصية أو النيش';
        } else {
          dom.autoInboxEmptyTitle.textContent = 'صندوق التريندات جاهز للسحب الحي';
          dom.autoInboxEmptyDesc.textContent = 'اضغط «جلب حي الآن (Live)» لجلب أحدث تريندات مصر والعملاء';
        }
      }
      if (dom.btnResetAutoFilters) dom.btnResetAutoFilters.hidden = !hasFilters;
    }
    return;
  }

  if (dom.autoInboxEmpty) dom.autoInboxEmpty.hidden = true;

  dom.autoInboxList.innerHTML = items
    .map((item) => {
      const clientObj = getClientById(item.matchedClientId);
      const brandLabel = clientObj?.name || item.matchedClientName || 'ورشة محمود متولي';
      const nicheObj = getNicheById(item.matchedNicheId);
      const nicheLabel = nicheObj?.labelAr || item.matchedNicheLabel || 'تريندات مصر والشارع';
      const nicheColor = nicheObj?.color || '#FF6A00';
      const personaMeta =
        PERSONA_BADGE_META[item.personaTag] || PERSONA_BADGE_META.mahmoud_pro;
      const confidence = Math.max(0, Math.min(100, Math.round(Number(item.confidence) || 0)));
      const safeSourceUrl = sanitizeUrl(item.url);
      const isSaved = String(item.status || 'new').toLowerCase() === 'saved';
      const relDate = formatEntryDate(item.publishedAt || item.fetchedAt);

      const promoteBtnHtml = isSaved
        ? `
          <button type="button" class="btn btn-secondary auto-btn-promoted" data-action="open-promoted-idea" data-auto-id="${escapeHtml(item.id)}">
            ${ICONS.check}
            <span>في البنك</span>
          </button>
        `
        : `
          <button type="button" class="btn btn-secondary auto-btn-promote" data-action="promote-auto-item" data-auto-id="${escapeHtml(item.id)}">
            ${ICONS.plus}
            <span>لبنك الأفكار</span>
          </button>
        `;

      const sourceLinkHtml = safeSourceUrl
        ? `
          <a class="btn btn-ghost auto-btn-source" href="${escapeHtml(safeSourceUrl)}" target="_blank" rel="noopener noreferrer">
            ${ICONS.externalLink}
            <span>فتح</span>
          </a>
        `
        : '';

      return `
        <article class="auto-inbox-card${isSaved ? ' is-saved' : ''}" data-auto-id="${escapeHtml(item.id)}">
          <div class="auto-card-body">
            <div class="auto-card-meta">
              <span class="auto-card-source">
                <span>${escapeHtml(item.sourceName || 'مصدر حي')}</span>
                ${
                  relDate
                    ? `<span aria-hidden="true">·</span><time datetime="${escapeHtml(item.publishedAt || item.fetchedAt || '')}">${escapeHtml(relDate)}</time>`
                    : ''
                }
              </span>
              <span class="auto-confidence-pill mono-stat" dir="ltr" title="ثقة التصنيف التلقائي">${confidence}%</span>
            </div>

            <div class="auto-card-badges">
              <span class="persona-tag-pill ${personaMeta.cls}">${escapeHtml(personaMeta.labelAr)}</span>
              <span class="auto-niche-pill">
                <span class="chip-dot" style="--chip-color: ${escapeHtml(nicheColor)}" aria-hidden="true"></span>
                <span>${escapeHtml(nicheLabel)}</span>
              </span>
              <span class="auto-brand-pill">${escapeHtml(brandLabel)}</span>
              ${isSaved ? `<span class="auto-saved-pill">${ICONS.check}<span>محفوظة</span></span>` : ''}
            </div>

            <h4 class="auto-card-title" dir="auto">${escapeHtml(item.title)}</h4>
            ${item.summary ? `<p class="auto-card-summary" dir="auto">${escapeHtml(item.summary)}</p>` : ''}

            ${
              item.suggestedAngle
                ? `
                  <div class="auto-angle-box">
                    <span class="auto-angle-label">الزاوية المقترحة بدون Copy&amp;Paste</span>
                    <p class="auto-angle-text">${escapeHtml(item.suggestedAngle)}</p>
                  </div>
                `
                : ''
            }
          </div>

          <div class="auto-card-actions">
            <button type="button" class="btn btn-primary auto-btn-wizard" data-action="wizard-from-auto" data-auto-id="${escapeHtml(item.id)}">
              ${ICONS.spark}
              <span>اكتب بوست منها</span>
            </button>
            ${promoteBtnHtml}
            ${sourceLinkHtml}
            <button type="button" class="btn btn-ghost auto-btn-dismiss" data-action="dismiss-auto-item" data-auto-id="${escapeHtml(item.id)}">
              <span>تجاهل</span>
            </button>
          </div>
        </article>
      `;
    })
    .join('');
}

async function handlePromoteAutoItem(autoId, triggerBtn) {
  if (!autoId) return;
  if (triggerBtn) triggerBtn.disabled = true;

  try {
    const { idea } = await promoteAutoItemToIdea(autoId);
    await refreshIdeasData();
    await refreshAutoInboxData();
    const shortTitle = idea?.title
      ? idea.title.length > 44
        ? `${idea.title.slice(0, 44)}...`
        : idea.title
      : 'الفكرة';
    showToast(`تمت الإضافة لبنك الأفكار: ${shortTitle}`, 'success', 3600);
  } catch (err) {
    if (triggerBtn) triggerBtn.disabled = false;
    showToast(err?.message || 'تعذر نقل الفكرة لبنك الأفكار', 'error');
  }
}

async function handleDismissAutoItem(autoId, cardEl) {
  if (!autoId) return;
  if (cardEl) cardEl.classList.add('is-dismissing');

  try {
    await markAutoInboxStatus(autoId, 'dismissed');
    const prefersReduced =
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
    if (cardEl && !prefersReduced) {
      await new Promise((resolve) => window.setTimeout(resolve, 180));
    }
    await refreshAutoInboxData();
    showToast('تم تجاهل الفرصة وإزالتها من الصندوق', 'info');
  } catch (err) {
    if (cardEl) cardEl.classList.remove('is-dismissing');
    showToast(err?.message || 'تعذر تجاهل الفرصة', 'error');
  }
}

/* ---------- SMART LIVE AUTO-CLASSIFIER ---------- */

function renderIdeaClassifyBar(result, { applied = false } = {}) {
  if (!dom.ideaAutoClassifyBar || !dom.ideaAutoClassifyText) return;
  if (!result || !result.confidence || !result.matchedClientId) {
    ideaModalState.lastClassification = null;
    dom.ideaAutoClassifyBar.hidden = true;
    dom.ideaAutoClassifyBar.classList.remove('is-applied');
    return;
  }
  ideaModalState.lastClassification = result;
  dom.ideaAutoClassifyText.textContent = `تصنيف تلقائي مقترح: ${result.matchedClientName} · ${result.matchedNicheLabel} (${result.confidence}%)`;
  dom.ideaAutoClassifyBar.classList.toggle('is-applied', Boolean(applied));
  if (dom.btnApplyIdeaClassify) {
    dom.btnApplyIdeaClassify.textContent = applied ? 'تم التطبيق' : 'تطبيق التصنيف';
  }
  dom.ideaAutoClassifyBar.hidden = false;
}

function scheduleIdeaAutoClassify({ immediate = false } = {}) {
  if (ideaClassifyDebounceTimer) {
    window.clearTimeout(ideaClassifyDebounceTimer);
    ideaClassifyDebounceTimer = null;
  }
  const run = () => {
    if (!dom.modalIdea || dom.modalIdea.hidden) return;
    const text = [
      dom.ideaTitle?.value || '',
      dom.ideaWhatLiked?.value || '',
      dom.ideaInsight?.value || '',
      dom.ideaPillar?.value || '',
    ]
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' ');
    const url = (dom.ideaUrl?.value || '').trim();
    if (!text && !url) {
      renderIdeaClassifyBar(null);
      return;
    }
    const result = classifyTextToBrandAndNiche(text, url, state.clients);
    renderIdeaClassifyBar(result && result.confidence > 0 ? result : null);
  };
  if (immediate) run();
  else ideaClassifyDebounceTimer = window.setTimeout(run, 200);
}

function applyIdeaClassification({ silent = false } = {}) {
  const result = ideaModalState.lastClassification;
  if (!result || !result.matchedClientId) return false;
  syncIdeaClientOptions();
  if (dom.ideaClient && hasSelectOption(dom.ideaClient, result.matchedClientId)) {
    dom.ideaClient.value = result.matchedClientId;
  }
  if (dom.ideaPillar && result.suggestedSeries) dom.ideaPillar.value = result.suggestedSeries;
  if (dom.ideaPlatform && result.suggestedPlatform && hasSelectOption(dom.ideaPlatform, result.suggestedPlatform)) {
    dom.ideaPlatform.value = result.suggestedPlatform;
  }
  if (dom.ideaFormat && result.suggestedFormat && hasSelectOption(dom.ideaFormat, result.suggestedFormat)) {
    dom.ideaFormat.value = result.suggestedFormat;
  }
  if (dom.ideaHowAdapt && !dom.ideaHowAdapt.value.trim() && result.suggestedAngle) {
    dom.ideaHowAdapt.value = result.suggestedAngle;
  }
  renderIdeaClassifyBar(result, { applied: true });
  if (!silent) {
    showToast(`تم تطبيق التصنيف: ${result.matchedClientName} · ${result.matchedNicheLabel}`, 'success');
  }
  return true;
}

function renderCaptureClassifyBar(result, { applied = false } = {}) {
  if (!dom.captureAutoClassifyBar || !dom.captureAutoClassifyText) return;
  if (!result || !result.confidence || !result.matchedClientId) {
    captureState.lastClassification = null;
    dom.captureAutoClassifyBar.hidden = true;
    dom.captureAutoClassifyBar.classList.remove('is-applied');
    return;
  }
  captureState.lastClassification = result;
  dom.captureAutoClassifyText.textContent = `تصنيف تلقائي مقترح: ${result.matchedClientName} · ${result.matchedNicheLabel} (${result.confidence}%)`;
  dom.captureAutoClassifyBar.classList.toggle('is-applied', Boolean(applied));
  if (dom.btnApplyCaptureClassify) {
    dom.btnApplyCaptureClassify.textContent = applied ? 'تم التطبيق' : 'تطبيق التصنيف';
  }
  dom.captureAutoClassifyBar.hidden = false;
}

function scheduleCaptureAutoClassify({ immediate = false } = {}) {
  if (captureClassifyDebounceTimer) {
    window.clearTimeout(captureClassifyDebounceTimer);
    captureClassifyDebounceTimer = null;
  }
  const run = () => {
    if (!dom.modalCapture || dom.modalCapture.hidden) return;
    const text = [dom.inputCompetitor?.value || '', dom.inputNote?.value || '']
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' ');
    const url = (dom.inputUrl?.value || '').trim();
    if (!text && !url) {
      renderCaptureClassifyBar(null);
      return;
    }
    const result = classifyTextToBrandAndNiche(text, url, state.clients);
    renderCaptureClassifyBar(result && result.confidence > 0 ? result : null);
  };
  if (immediate) run();
  else captureClassifyDebounceTimer = window.setTimeout(run, 200);
}

async function applyCaptureClassification({ silent = false } = {}) {
  const result = captureState.lastClassification;
  if (!result || !result.matchedClientId) return false;
  if (
    result.matchedClientId !== state.activeClientId &&
    state.clients.some((c) => c.id === result.matchedClientId)
  ) {
    await setActiveClient(result.matchedClientId, { announce: false });
  }
  if (dom.inputPlatform && result.suggestedPlatform && hasSelectOption(dom.inputPlatform, result.suggestedPlatform)) {
    dom.inputPlatform.value = result.suggestedPlatform;
  }
  if (result.suggestedDimensionId && getDimensionById(result.suggestedDimensionId)) {
    captureState.selectedDimensions.add(result.suggestedDimensionId);
    captureState.lastSelectedDimensionId = result.suggestedDimensionId;
    renderCaptureDimensions();
  }
  renderCaptureClassifyBar(result, { applied: true });
  if (!silent) {
    showToast(`تم تطبيق التصنيف: ${result.matchedClientName} · ${result.matchedNicheLabel}`, 'success');
  }
  return true;
}

/* ---------- MANUAL 6Ps RADAR SIGNALS & LAUNCHERS ---------- */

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
  dom.inputRadarClient.innerHTML = [
    `<option value="">عام / بدون عميل محدد</option>`,
    ...state.clients.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`),
  ].join('');
  if (currentValue && state.clients.some((c) => c.id === currentValue)) {
    dom.inputRadarClient.value = currentValue;
  }
}

function renderRadarUrgencyButtons() {
  if (!dom.radarUrgencyGroup) return;
  dom.radarUrgencyGroup.innerHTML = RADAR_URGENCY_LEVELS.map((u) => {
    const isActive = radarModalState.urgency === u.id;
    return `
      <button type="button" class="urgency-btn${isActive ? ' is-active' : ''}" data-urgency="${escapeHtml(u.id)}" aria-pressed="${isActive ? 'true' : 'false'}">
        <span class="urgency-btn-label">${escapeHtml(u.labelAr)}</span>
        <span class="urgency-btn-sub">${escapeHtml(u.subAr)}</span>
      </button>
    `;
  }).join('');
  if (dom.inputRadarUrgency) dom.inputRadarUrgency.value = radarModalState.urgency;
}

function renderRadarChannelChips() {
  if (!dom.radarChannelChips) return;
  const activeChannel = state.radarFilters.channelId || '';
  const counts = {};
  for (const sig of state.allRadarSignals) {
    counts[sig.channelId] = (counts[sig.channelId] || 0) + 1;
  }
  const allChip = `
    <button type="button" class="chip${activeChannel === '' ? ' is-active' : ''}" data-radar-channel="" aria-pressed="${activeChannel === '' ? 'true' : 'false'}">
      <span>الكل</span>
      <span class="mono-stat">(${state.allRadarSignals.length})</span>
    </button>
  `;
  const channelChips = RADAR_CHANNELS.map((ch) => {
    const isActive = activeChannel === ch.id;
    const count = counts[ch.id] || 0;
    return `
      <button type="button" class="chip${isActive ? ' is-active' : ''}" data-radar-channel="${escapeHtml(ch.id)}" aria-pressed="${isActive ? 'true' : 'false'}">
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
        return `<a class="launcher-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer"><span>${escapeHtml(item.labelAr)}</span>${ICONS.externalLink}</a>`;
      })
      .join('');
    const watchHtml = (selectedChannel.watchForAr || [])
      .map((tip) => `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(tip)}</span></li>`)
      .join('');

    dom.radarLaunchersCard.innerHTML = `
      <div>
        <h3 class="card-title">${escapeHtml(selectedChannel.labelAr)}</h3>
        <p class="muted-meta">${escapeHtml(selectedChannel.descriptionAr)}</p>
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
    return `<a class="launcher-quick-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer"><span>${escapeHtml(spotlightLink.labelAr)}</span>${ICONS.externalLink}</a>`;
  }).join('');

  const blocksHtml = RADAR_CHANNELS.map((ch) => {
    const linksHtml = (ch.quickLinks || [])
      .map((item) => {
        const safeUrl = sanitizeExternalUrl(item.url);
        if (!safeUrl) return '';
        return `<a class="launcher-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer"><span>${escapeHtml(item.labelAr)}</span>${ICONS.externalLink}</a>`;
      })
      .join('');
    return `
      <div class="launcher-channel-block">
        <h4 class="launcher-channel-title">${escapeHtml(ch.labelAr)}</h4>
        <div class="launcher-links-grid">${linksHtml}</div>
      </div>
    `;
  }).join('');

  dom.radarLaunchersCard.innerHTML = `
    <div class="section-card-head">
      <h3 class="card-title">إطلاق الرادار المباشر · 4 قنوات</h3>
      <span class="muted-meta">فتح بضغطة</span>
    </div>
    <div class="launcher-quick-grid">${quickSpotlightHtml}</div>
    <details id="radar-all-launchers-details" class="collapsible-panel">
      <summary class="collapsible-summary">
        <span class="collapsible-summary-title">كل روابط القنوات الأربع · ${totalLinksCount} رابط</span>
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
          <button type="button" class="status-toggle-btn${isCurrent ? ' is-active' : ''}${st.id === 'published' ? ' is-published' : ''}" data-action="set-radar-status" data-radar-id="${escapeHtml(sig.id)}" data-status="${escapeHtml(st.id)}" aria-pressed="${isCurrent ? 'true' : 'false'}">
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
          <button type="button" class="btn btn-primary btn-grow" data-action="wizard-from-signal" data-radar-id="${escapeHtml(sig.id)}">
            ${ICONS.spark}
            <span>افتح في المعالج</span>
          </button>
          <button type="button" class="btn btn-secondary btn-compact" data-action="copy-radar-prompt" data-radar-id="${escapeHtml(sig.id)}">
            ${ICONS.copy}
            <span>نسخ سريع</span>
          </button>
          <button type="button" class="icon-btn" data-action="edit-radar" data-radar-id="${escapeHtml(sig.id)}" aria-label="تعديل إشارة الرادار">${ICONS.edit}</button>
          <button type="button" class="icon-btn is-danger" data-action="request-delete-radar" data-radar-id="${escapeHtml(sig.id)}" aria-label="حذف إشارة الرادار">${ICONS.trash}</button>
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
                  ${six.purpose ? `<div><strong>Purpose:</strong> ${escapeHtml(six.purpose)}</div>` : ''}
                  ${six.person ? `<div><strong>Person:</strong> ${escapeHtml(six.person)}</div>` : ''}
                  ${six.point ? `<div><strong>Point:</strong> ${escapeHtml(six.point)}</div>` : ''}
                  ${six.valueTrigger ? `<div><strong>Trigger:</strong> ${escapeHtml(six.valueTrigger)}</div>` : ''}
                </div>
              `
              : ''
          }
          ${safeUrl ? `<a class="entry-url" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${ICONS.externalLink}<span class="entry-url-text">${escapeHtml(safeUrl)}</span></a>` : ''}
          ${sig.source ? `<span class="muted-meta">المصدر: ${escapeHtml(sig.source)}</span>` : ''}
          <div class="radar-status-row" role="group" aria-label="حالة تنفيذ الإشارة">${statusButtonsHtml}</div>
          <div class="radar-card-actions">${manageActionsHtml}</div>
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
    if (dom.inputRadarChannel) dom.inputRadarChannel.value = getSuggestedChannelForClient(state.activeClientId);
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
   VIEW 4 RENDERERS: CLIENTS HUB (MASTER BRIEF + COMPETITORS + v1 SOP BOARD)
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
            ${client.pillars.map((p) => `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(p)}</span></li>`).join('')}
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
            ${client.quickAngles.map((a) => `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(a)}</span></li>`).join('')}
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
        ${client.isPreloaded ? `<span class="status-pill is-verified">بريف موثّق</span>` : `<span class="status-pill">مساحة مخصصة</span>`}
      </div>
      ${client.niche ? `<p class="muted-meta">${escapeHtml(client.niche)}</p>` : ''}
    </div>

    <div class="brief-actions-row">
      <button type="button" class="btn btn-primary" data-action="wizard-for-active-client">
        ${ICONS.spark}
        <span>اكتب بوست للعميل ده</span>
      </button>
      <button type="button" id="btn-copy-client-brief" class="btn btn-secondary" data-action="copy-client-brief">
        ${ICONS.copy}
        <span>نسخ البريف لـ Gemini / Hoda</span>
      </button>
    </div>

    ${
      hasRichBrief
        ? `
          <div class="brief-grid">
            ${client.role ? `<div class="brief-block"><span class="brief-block-label">الدور والمسؤولية</span><p class="brief-block-text">${escapeHtml(client.role)}</p></div>` : ''}
            ${client.positioning ? `<div class="brief-block"><span class="brief-block-label">التموضع (Positioning)</span><p class="brief-block-text">${escapeHtml(client.positioning)}</p></div>` : ''}
            ${client.audience ? `<div class="brief-block"><span class="brief-block-label">الجمهور المستهدف</span><p class="brief-block-text">${escapeHtml(client.audience)}</p></div>` : ''}
            ${client.tone ? `<div class="brief-block"><span class="brief-block-label">نبرة الصوت (Brand Voice)</span><p class="brief-block-text">${escapeHtml(client.tone)}</p></div>` : ''}
            ${pillarsHtml}
            ${client.verifiedProof ? `<div class="proof-highlight-box"><span class="brief-block-label">الإثبات والنتائج الموثّقة</span><p class="brief-block-text">${escapeHtml(client.verifiedProof)}</p></div>` : ''}
            ${client.proofBoundary ? `<div class="boundary-warning-box"><span class="brief-block-label">حد الإثبات الصارم · Fact-To-Copy Firewall</span><p class="brief-block-text">${escapeHtml(client.proofBoundary)}</p></div>` : ''}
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
    if (!grouped.has(key)) grouped.set(key, { name: cleanName, entries: [] });
    grouped.get(key).entries.push(entry);
  }

  const items = Array.from(grouped.values()).sort((a, b) => b.entries.length - a.entries.length);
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
                return `<span class="dim-pill"><span class="chip-dot" style="--chip-color: ${escapeHtml(dim.color)}" aria-hidden="true"></span><span>${escapeHtml(dim.labelAr)}</span></span>`;
              })
              .join('')
          : `<span class="muted-meta">لم تُرصد أبعاد لهذا المنافس بعد</span>`;

      const isGeneralBucket = name === 'ملاحظات عامة للبراند';
      return `
        <article class="competitor-card">
          <div class="competitor-card-head">
            <h3 class="competitor-card-name">${escapeHtml(name)}</h3>
            <span class="competitor-count-pill">${entries.length} ملاحظة</span>
          </div>
          <div class="competitor-dims">${dimsHtml}</div>
          <div class="competitor-card-actions">
            <button type="button" class="btn btn-primary btn-grow" data-action="capture-for-competitor" data-competitor="${escapeHtml(isGeneralBucket ? '' : name)}">
              ${ICONS.plus}
              <span>إضافة ملاحظة لهذا المنافس</span>
            </button>
            ${
              entries.length > 0 && !isGeneralBucket
                ? `<button type="button" class="icon-btn" data-action="filter-by-competitor" data-competitor="${escapeHtml(name)}" aria-label="عرض ملاحظات ${escapeHtml(name)} في لوحة SOP">${ICONS.filter}</button>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');
}

/* ---------- SOP BOARD RENDERERS ---------- */

function syncCompetitorSelectors(competitors) {
  if (dom.datalistCompetitors) {
    dom.datalistCompetitors.innerHTML = competitors
      .map((name) => `<option value="${escapeHtml(name)}"></option>`)
      .join('');
  }
  if (dom.filterCompetitor) {
    const currentVal = state.filters.competitorName || '';
    dom.filterCompetitor.innerHTML = [
      `<option value="">كل المنافسين</option>`,
      ...competitors.map(
        (name) =>
          `<option value="${escapeHtml(name)}"${
            normalizeArabicKey(name) === normalizeArabicKey(currentVal) ? ' selected' : ''
          }>${escapeHtml(name)}</option>`
      ),
    ].join('');
  }
}

function renderSopCoverage() {
  const coverage = computeSopCoverage(state.allClientEntries);
  if (dom.sopCoverageBar) {
    dom.sopCoverageBar.style.width = `${coverage.percent}%`;
    dom.sopCoverageBar.classList.toggle('is-complete', coverage.percent === 100);
  }
  if (dom.sopCoverageTrack) dom.sopCoverageTrack.setAttribute('aria-valuenow', String(coverage.percent));
  if (dom.sopCoveragePct) dom.sopCoveragePct.textContent = `${coverage.percent}%`;
  if (dom.sopCoverageCount) dom.sopCoverageCount.textContent = `${coverage.coveredCount} / ${coverage.totalDimensions}`;
  if (!dom.sopMissingPills) return;

  if (coverage.missingIds.length === 0) {
    if (dom.sopMissingLabel) dom.sopMissingLabel.hidden = true;
    dom.sopMissingPills.innerHTML = `<div class="sop-complete-badge">${ICONS.check}<span>تغطية مسطرة التحليل مكتملة 100% عبر الثمان أبعاد</span></div>`;
    return;
  }

  if (dom.sopMissingLabel) dom.sopMissingLabel.hidden = false;
  dom.sopMissingPills.innerHTML = coverage.missingIds
    .map((dimId) => {
      const dim = getDimensionById(dimId);
      if (!dim) return '';
      return `
        <button type="button" class="missing-pill" data-missing-dim="${escapeHtml(dim.id)}" aria-label="إضافة ملاحظة لبُعد ${escapeHtml(dim.labelAr)}">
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
    <button type="button" class="chip${activeDim === '' ? ' is-active' : ''}" data-filter-dim="" aria-pressed="${activeDim === '' ? 'true' : 'false'}">
      <span>الكل</span>
      <span class="mono-stat">(${state.allClientEntries.length})</span>
    </button>
  `;
  const dimChips = SOP_DIMENSIONS.map((dim) => {
    const count = coverage.countsByDimension[dim.id] || 0;
    const isActive = activeDim === dim.id;
    return `
      <button type="button" class="chip${isActive ? ' is-active' : ''}" data-filter-dim="${escapeHtml(dim.id)}" aria-pressed="${isActive ? 'true' : 'false'}" style="--chip-color: ${escapeHtml(dim.color)}">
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
    dom.entriesList.innerHTML = '';
    revokeBoardObjectUrls();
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
    entries.map((entry) => getEntryMedia(entry.id).catch(() => ({ screenshots: [], audio: null })))
  );
  if (renderToken !== entriesRenderToken) return;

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
        return `<span class="dim-pill"><span class="chip-dot" style="--chip-color: ${escapeHtml(dim.color)}" aria-hidden="true"></span><span>${escapeHtml(dim.labelAr)}</span></span>`;
      })
      .join('');

    let audioHtml = '';
    if (media.audio && media.audio.blob instanceof Blob) {
      const audioUrl = URL.createObjectURL(media.audio.blob);
      nextObjectUrls.push(audioUrl);
      audioHtml = `<div class="entry-audio-wrap"><audio class="entry-audio" controls preload="metadata" src="${audioUrl}"></audio></div>`;
    }

    let thumbsHtml = '';
    if (Array.isArray(media.screenshots) && media.screenshots.length > 0) {
      const thumbItems = media.screenshots
        .filter((shot) => shot && shot.blob instanceof Blob)
        .map((shot, sIdx) => {
          const shotUrl = URL.createObjectURL(shot.blob);
          nextObjectUrls.push(shotUrl);
          return `
            <button type="button" class="entry-thumb-btn" data-action="open-lightbox" data-media-id="${escapeHtml(shot.id)}" aria-label="عرض لقطة الشاشة رقم ${sIdx + 1} بالحجم الكامل">
              <img src="${shotUrl}" alt="لقطة شاشة لمنافس ${escapeHtml(entry.competitorName || 'عام')}" loading="lazy">
            </button>
          `;
        })
        .join('');
      if (thumbItems) thumbsHtml = `<div class="entry-thumbs">${thumbItems}</div>`;
    }

    const actionsHtml = isPendingDelete
      ? `
        <button type="button" class="btn btn-danger btn-compact" data-action="confirm-delete-entry" data-entry-id="${escapeHtml(entry.id)}">تأكيد الحذف</button>
        <button type="button" class="btn btn-ghost btn-compact" data-action="cancel-delete-entry">إلغاء</button>
      `
      : `
        <button type="button" class="icon-btn" data-action="edit-entry" data-entry-id="${escapeHtml(entry.id)}" aria-label="تعديل الملاحظة">${ICONS.edit}</button>
        <button type="button" class="icon-btn is-danger" data-action="request-delete-entry" data-entry-id="${escapeHtml(entry.id)}" aria-label="حذف الملاحظة">${ICONS.trash}</button>
      `;

    return `
      <article class="entry-card" data-entry-id="${escapeHtml(entry.id)}">
        <div class="entry-meta-badges">
          <span class="competitor-badge">${escapeHtml(entry.competitorName || 'ملاحظة عامة')}</span>
          <span class="platform-tag">${escapeHtml(platformObj ? platformObj.labelAr : entry.platform || 'منصة')}</span>
          ${awarenessObj ? `<span class="awareness-tag">${escapeHtml(awarenessObj.shortAr)}</span>` : ''}
          <span class="rating-badge${ratingMeta.isGold ? ' is-gold' : ''}">${escapeHtml(ratingMeta.label)}</span>
        </div>
        ${dimsHtml ? `<div class="entry-dims">${dimsHtml}</div>` : ''}
        ${entry.note ? `<p class="entry-note">${escapeHtml(entry.note)}</p>` : ''}
        ${entry.transcript ? `<div class="entry-transcript"><span class="entry-transcript-label">تفريغ الملاحظة الصوتية</span>${escapeHtml(entry.transcript)}</div>` : ''}
        ${safeUrl ? `<a class="entry-url" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${ICONS.externalLink}<span class="entry-url-text">${escapeHtml(safeUrl)}</span></a>` : ''}
        ${audioHtml}
        ${thumbsHtml}
        <div class="entry-card-footer">
          <time class="entry-time" datetime="${escapeHtml(entry.createdAt || '')}">${escapeHtml(formatEntryDate(entry.createdAt))}</time>
          <div class="entry-actions">${actionsHtml}</div>
        </div>
      </article>
    `;
  });

  const previousBoardUrls = boardObjectUrls;
  boardObjectUrls = nextObjectUrls;
  dom.entriesList.innerHTML = cardsHtml.join('');
  for (const url of previousBoardUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore
    }
  }
}

/* ==========================================================================
   VIEW 5 RENDERERS: مكتبتي (COURSES/TOOLS | DUAL PERSONA/STYLES | CHECKLIST/EXPORT)
   ========================================================================== */

function renderCoursesAndToolkit() {
  // 7 Daily Work Tools
  if (dom.libraryDailyTools) {
    dom.libraryDailyTools.innerHTML = (MAHMOUD_COURSES_AND_TOOLKIT?.dailyTools || [])
      .map((tool) => {
        const safeUrl = sanitizeUrl(tool.url);
        if (!safeUrl) return '';
        return `
          <a class="tool-card" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">
            <span class="tool-card-copy">
              <span class="tool-card-name">${escapeHtml(tool.nameAr)}</span>
              <span class="tool-card-role">${escapeHtml(tool.roleAr)}</span>
            </span>
            <span class="tool-card-arrow" aria-hidden="true">${ICONS.externalLink}</span>
          </a>
        `;
      })
      .join('');
  }

  // 8 Core Frameworks with 1-tap launch in Wizard
  if (dom.libraryFrameworks) {
    dom.libraryFrameworks.innerHTML = (MAHMOUD_COURSES_AND_TOOLKIT?.frameworks || [])
      .map((fw) => {
        const hasArabicEn = /[\u0600-\u06FF]/.test(fw.nameEn || '');
        return `
          <article class="framework-card" data-framework-id="${escapeHtml(fw.id)}">
            <div class="framework-head">
              <h4 class="framework-title-ar">${escapeHtml(fw.nameAr)}</h4>
              <span class="framework-title-en${hasArabicEn ? ' is-arabic-code' : ''}" dir="${hasArabicEn ? 'rtl' : 'ltr'}">${escapeHtml(fw.nameEn)}</span>
            </div>
            <p class="framework-when">${escapeHtml(fw.whenToUseAr)}</p>
            <div class="framework-formula">${escapeHtml(fw.oneLineFormulaAr)}</div>
            <button type="button" class="btn btn-primary btn-block" data-action="wizard-with-framework" data-framework-id="${escapeHtml(fw.id)}">
              ${ICONS.spark}
              <span>استخدم الإطار ده في بوست</span>
            </button>
          </article>
        `;
      })
      .join('');
  }

  // 6 Verified Courses & Assessments with Fact-To-Copy Firewall boundaries
  if (dom.libraryCourses) {
    dom.libraryCourses.innerHTML = (MAHMOUD_COURSES_AND_TOOLKIT?.courses || [])
      .map(
        (course) => `
          <article class="course-card" data-course-id="${escapeHtml(course.id)}">
            <div class="course-head">
              <h4 class="course-title">${escapeHtml(course.titleAr)}</h4>
              <div class="course-meta-row">
                <span class="platform-tag">${escapeHtml(course.provider)}</span>
                <span class="course-score-pill">${escapeHtml(course.hoursOrScore)}</span>
              </div>
            </div>
            <ul class="brief-list">
              ${(course.keyTakeawaysAr || [])
                .map((tk) => `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(tk)}</span></li>`)
                .join('')}
            </ul>
            <div class="proof-boundary-box">
              <span class="proof-boundary-label">حد الإثبات الموثّق · Fact-To-Copy Firewall</span>
              <span>${escapeHtml(course.boundaryAr)}</span>
            </div>
          </article>
        `
      )
      .join('');
  }
}

function renderDualPersonaAndStyles() {
  if (dom.dualPersonaGrid) {
    const personas = [
      { data: MAHMOUD_DUAL_PERSONA?.professional, cls: 'is-pro', cta: 'اكتب بصوت محمود المهني', mode: 'mahmoud_pro' },
      { data: MAHMOUD_DUAL_PERSONA?.human, cls: 'is-human', cta: 'اكتب بصوت محمود الإنسان', mode: 'mahmoud_human' },
    ].filter((p) => Boolean(p.data));

    dom.dualPersonaGrid.innerHTML = personas
      .map(
        ({ data, cls, cta, mode }) => `
          <article class="persona-profile-card ${cls}">
            <div class="persona-profile-top">
              <div class="persona-profile-head">
                <div>
                  <h4 class="persona-profile-title">${escapeHtml(data.labelAr)}</h4>
                  <p class="muted-meta">${escapeHtml(data.roleTitleAr || '')}</p>
                </div>
                <div class="persona-series-row">
                  ${(data.seriesTags || []).map((tag) => `<span class="series-tag">${escapeHtml(tag)}</span>`).join('')}
                </div>
              </div>

              <div class="persona-profile-tagline">${escapeHtml(data.taglineAr)}</div>

              <div class="meta-kv-list">
                <div><strong>الطبقة الصوتية:</strong> ${escapeHtml(data.voiceTierAr)}</div>
                <div><strong>الجمهور المستهدف:</strong> ${escapeHtml(data.targetAudienceAr)}</div>
              </div>

              <details class="collapsible-panel">
                <summary class="collapsible-summary">
                  <span class="collapsible-summary-title">زوايا القوة والممنوعات</span>
                  ${ICONS.chevronDown}
                </summary>
                <div class="collapsible-body">
                  <span class="brief-block-label">زوايا معتمدة</span>
                  <ul class="brief-list">
                    ${(data.contentAnglesAr || []).map((a) => `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(a)}</span></li>`).join('')}
                  </ul>
                  <span class="brief-block-label">ممنوعات</span>
                  <ul class="brief-list">
                    ${(data.avoidAr || []).map((av) => `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(av)}</span></li>`).join('')}
                  </ul>
                </div>
              </details>
            </div>

            <button type="button" class="btn btn-primary btn-block" data-action="wizard-with-persona" data-persona-mode="${escapeHtml(mode)}">
              ${ICONS.spark}
              <span>${escapeHtml(cta)}</span>
            </button>
          </article>
        `
      )
      .join('');
  }

  if (dom.followedStylesGrid) {
    dom.followedStylesGrid.innerHTML = (FOLLOWED_VOICE_STYLES || [])
      .map((style) => {
        const personaLabel =
          style.bestPersona === 'mahmoud_human' ? 'أنسب لمحمود الإنسان' : 'أنسب لمحمود المهني';
        const personaCls = style.bestPersona === 'mahmoud_human' ? 'is-human' : 'is-pro';
        return `
          <article class="style-mech-card" data-style-id="${escapeHtml(style.id)}">
            <div class="style-mech-head">
              <div class="style-mech-title-row">
                <h4 class="style-mech-source">${escapeHtml(style.sourceNameAr)}</h4>
                <span class="persona-tag-pill ${personaCls}">${escapeHtml(personaLabel)}</span>
              </div>
              <span class="style-mech-en">${escapeHtml(style.mechanismNameEn)}</span>
            </div>

            <div class="style-steal-box">
              <span class="style-box-label">اسرق الميكانيزم ده (Steal This)</span>
              <ul class="brief-list">
                ${(style.stealThisAr || []).map((item) => `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(item)}</span></li>`).join('')}
              </ul>
            </div>

            <div class="style-avoid-box">
              <span class="style-box-label">امنع ده نهائياً (Avoid This)</span>
              <ul class="brief-list">
                ${(style.avoidThisAr || []).map((item) => `<li><span class="watch-dot" aria-hidden="true"></span><span>${escapeHtml(item)}</span></li>`).join('')}
              </ul>
            </div>

            <div class="style-twist-box">
              <span class="style-box-label">تطويع وبصمة محمود: </span>
              <span>${escapeHtml(style.mahmoudTwistAr)}</span>
            </div>

            <button type="button" class="btn btn-secondary btn-block" data-action="wizard-with-style" data-style-id="${escapeHtml(style.id)}" data-persona-mode="${escapeHtml(style.bestPersona || 'mahmoud_pro')}">
              ${ICONS.spark}
              <span>طبّق الميكانيزم ده في بوست</span>
            </button>
          </article>
        `;
      })
      .join('');
  }
}

function renderMahmoudIdentityVault() {
  renderCoursesAndToolkit();
  renderDualPersonaAndStyles();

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
              <button type="button" class="btn btn-secondary btn-compact" data-action="copy-profile-link" data-url="${escapeHtml(safeUrl)}" data-label="${escapeHtml(link.labelAr)}">
                ${ICONS.copy}
                <span>نسخ</span>
              </button>
              <a class="icon-btn" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" aria-label="فتح ${escapeHtml(link.labelAr)}">${ICONS.externalLink}</a>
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
            <button type="button" class="btn btn-secondary btn-block" data-action="copy-proof-item" data-proof-id="${escapeHtml(item.id)}">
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
              <div><strong>القيود:</strong> ${escapeHtml(p.limits)}</div>
              <div><strong>أفضل الأوقات:</strong> ${escapeHtml(p.bestTimes)}</div>
            </div>
          </article>
        `
      )
      .join('');

    dom.workshopCheatsheetWrap.innerHTML = `
      <details class="collapsible-panel card-collapsible">
        <summary class="collapsible-summary">
          <span class="collapsible-summary-title">سلاسل الورشة الثلاث وورقة غش خوارزميات 2026 (FB / LI / IG / X)</span>
          ${ICONS.chevronDown}
        </summary>
        <div class="collapsible-body">
          <div class="hint-box">${escapeHtml(WORKSHOP_CHEATSHEET.designHack)}</div>
          ${seriesHtml}
          ${platformsHtml}
        </div>
      </details>
    `;
  }

  renderThinkingAndFollowing();
}

function renderThinkingAndFollowing() {
  if (dom.mahmoudThinkingCard) {
    const pillarsHtml = (MAHMOUD_THINKING_OS.mindsetPillars || [])
      .map(
        (p) => `
          <div class="thinking-pillar">
            <div class="thinking-pillar-title">${escapeHtml(p.titleAr)}</div>
            <div class="thinking-pillar-desc">${escapeHtml(p.detailAr)}</div>
          </div>
        `
      )
      .join('');
    dom.mahmoudThinkingCard.innerHTML = `
      <details class="collapsible-panel">
        <summary class="collapsible-summary">
          <span class="collapsible-summary-title">${escapeHtml(MAHMOUD_THINKING_OS.headlineAr)}</span>
          ${ICONS.chevronDown}
        </summary>
        <div class="collapsible-body">
          <div class="following-list">${pillarsHtml}</div>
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
              ${safeUrl ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">فتح المصدر</a>` : ''}
              ${item.isCustom ? `<button type="button" class="btn btn-danger btn-sm" data-action="remove-following" data-id="${escapeHtml(item.id)}">حذف</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');
  }
}

/* ---------- 12-POINT CHECKLIST, MOBILE GUIDE & EXPORT HUB ---------- */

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
    localStorage.setItem(STORAGE_CHECKLIST_KEY, JSON.stringify(Array.from(state.checkedChecklistIds)));
  } catch {
    // Ignore storage write errors
  }
}

function renderChecklistView() {
  const total = COPY_DNA_CHECKLIST.length;
  const checkedCount = state.checkedChecklistIds.size;
  const pct = total > 0 ? Math.round((checkedCount / total) * 100) : 0;

  if (dom.checklistProgressCount) dom.checklistProgressCount.textContent = `${checkedCount} / ${total}`;
  if (dom.checklistProgressPct) dom.checklistProgressPct.textContent = `${pct}%`;
  if (dom.checklistProgressBar) {
    dom.checklistProgressBar.style.width = `${pct}%`;
    dom.checklistProgressBar.classList.toggle('is-complete', checkedCount === total && total > 0);
  }
  if (dom.checklistProgressTrack) dom.checklistProgressTrack.setAttribute('aria-valuenow', String(pct));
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
          <button type="button" class="check-item${isChecked ? ' is-checked' : ''}" role="checkbox" aria-checked="${isChecked ? 'true' : 'false'}" data-check-id="${escapeHtml(item.id)}">
            <span class="check-box" aria-hidden="true">${isChecked ? ICONS.check : ''}</span>
            <span class="check-item-body">
              <span class="check-item-label">${escapeHtml(item.labelAr)}</span>
              <span class="check-item-detail">${escapeHtml(item.detailAr)}</span>
            </span>
          </button>
        `;
      })
      .join('');
    return `<div class="card checklist-group-card"><h4 class="card-title">${escapeHtml(cat.titleAr)}</h4>${itemsHtml}</div>`;
  }).join('');
}

function renderMobileWorkflowGuide() {
  if (dom.mobileGuideHero) {
    dom.mobileGuideHero.innerHTML = `
      <span class="export-hero-badge" dir="ltr">MOBILE REMOTE PLAYBOOK</span>
      <h4 class="card-title">${escapeHtml(MOBILE_WORKFLOW_GUIDE.headlineAr)}</h4>
      <p class="muted-meta">${escapeHtml(MOBILE_WORKFLOW_GUIDE.subtitleAr)}</p>
    `;
  }

  if (dom.mobileGuideRoutines) {
    const actionLabelMap = {
      morning_radar: 'افتح تبويب الرادار الآن',
      scroll_capture: 'افتح شاشة الالتقاط السريع',
      mobile_writing_factory: 'افتح معالج كتابة البوست',
      whatsapp_closing: 'افتح مهني وإنسان وروابط واتساب',
    };

    dom.mobileGuideRoutines.innerHTML = (MOBILE_WORKFLOW_GUIDE.routines || [])
      .map((routine) => {
        const stepsHtml = (routine.steps || [])
          .map((step, sIdx) => `<li><span class="step-num mono-stat">${sIdx + 1}</span><span>${escapeHtml(step)}</span></li>`)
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
            <div class="routine-tip-box"><strong>نصيحة الورشة:</strong> ${escapeHtml(routine.proTipAr)}</div>
            <button type="button" class="btn btn-secondary btn-block" data-action="guide-jump" data-routine-id="${escapeHtml(routine.id)}">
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
  } else if (state.exportPreviewMode === 'calendar') {
    const clientIdeas = activeClient
      ? state.allIdeas.filter((i) => i.clientId === activeClient.id)
      : state.allIdeas;
    previewText = buildMonthlyCalendarPrompt(activeClient, clientIdeas, MAHMOUD_PROFILE, {
      monthKey: state.ideaFilters.monthKey || undefined,
    });
    metaText = `كالندر الشهر · ${clientIdeas.length} فكرة`;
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
  if (dom.mdPreviewMeta) dom.mdPreviewMeta.textContent = metaText;
}

/* ==========================================================================
   CLIENT SWITCHER MODAL & QUICK CAPTURE MODAL (VOICE + SCREENSHOTS)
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
          <button type="button" class="icon-btn is-danger" data-action="request-delete-client" data-client-id="${escapeHtml(client.id)}" aria-label="حذف مساحة ${escapeHtml(client.name)}">${ICONS.trash}</button>
        `;
      return `
        <div class="client-item${isActive ? ' is-active' : ''}" data-client-id="${escapeHtml(client.id)}">
          <button type="button" class="client-item-select" data-action="select-client" data-client-id="${escapeHtml(client.id)}">
            <span class="client-item-name">${escapeHtml(client.name)}</span>
            ${client.niche ? `<span class="client-item-niche">${escapeHtml(client.niche)}</span>` : ''}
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

function populateCaptureStaticSelects() {
  if (dom.inputPlatform) {
    dom.inputPlatform.innerHTML = PLATFORMS.map(
      (p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.labelAr)} · ${escapeHtml(p.labelEn)}</option>`
    ).join('');
  }
  if (dom.inputAwareness) {
    dom.inputAwareness.innerHTML = [
      `<option value="">غير محددة</option>`,
      ...AWARENESS_STAGES.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.labelAr)}</option>`),
    ].join('');
  }
}

function renderCaptureDimensions() {
  if (!dom.captureDimensions) return;
  dom.captureDimensions.innerHTML = SOP_DIMENSIONS.map((dim) => {
    const isSelected = captureState.selectedDimensions.has(dim.id);
    return `
      <button type="button" class="chip${isSelected ? ' is-active' : ''}" data-capture-dim="${escapeHtml(dim.id)}" aria-pressed="${isSelected ? 'true' : 'false'}" style="--chip-color: ${escapeHtml(dim.color)}">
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
      try { URL.revokeObjectURL(item.objectUrl); } catch { /* ignore */ }
    }
  }
  captureState.screenshots = [];
  if (captureState.audio && captureState.audio.objectUrl) {
    try { URL.revokeObjectURL(captureState.audio.objectUrl); } catch { /* ignore */ }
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
          <button type="button" class="thumb-remove-btn" data-action="remove-capture-shot" data-shot-key="${escapeHtml(item.key)}" aria-label="حذف لقطة الشاشة ${idx + 1}">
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
      <button type="button" class="icon-btn is-danger" data-action="remove-capture-audio" aria-label="حذف التسجيل الصوتي">${ICONS.trash}</button>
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
  if (typeof window.MediaRecorder === 'undefined' || typeof window.MediaRecorder.isTypeSupported !== 'function') {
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
      try { track.stop(); } catch { /* ignore */ }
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
  if (captureState.isStartingRecording) return;
  if (captureState.isRecording) {
    stopAudioRecording({ discard: false });
    return;
  }
  if (captureState.isDictating) stopArabicDictation();

  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function' || typeof window.MediaRecorder === 'undefined') {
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
    const isPermission = err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
    const isMissingDevice = err && (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError');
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
      try { track.stop(); } catch { /* ignore */ }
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
      if (event.data && event.data.size > 0) captureState.audioChunks.push(event.data);
    };
    recorder.onerror = () => {
      cleanupMediaStream();
      captureState.isRecording = false;
      captureState.mediaRecorder = null;
      setVoiceRecordUI({ recording: false, statusText: 'فشل التسجيل', durationSec: 0 });
      showToast('حدث خطأ أثناء التسجيل الصوتي — حاول مرة أخرى', 'error');
    };
    recorder.onstop = () => {
      const elapsedSec = Math.max(1, Math.round((Date.now() - captureState.recordStartedAt) / 1000));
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
      const previousAudioUrl = captureState.audio?.objectUrl || '';
      captureState.audio = {
        existingMediaId: null,
        blob,
        objectUrl: URL.createObjectURL(blob),
        durationSec: elapsedSec,
        isNew: true,
      };
      renderCaptureAudioPreview();
      if (previousAudioUrl) {
        try { URL.revokeObjectURL(previousAudioUrl); } catch { /* ignore */ }
      }
      setVoiceRecordUI({ recording: false, statusText: 'التسجيل جاهز للمعاينة', durationSec: elapsedSec });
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
    } catch { /* ignore */ }
    captureState.recognition = null;
  }
  captureState.isDictating = false;
  setDictateUI({ dictating: false, statusText: captureState.audio ? 'التسجيل جاهز' : 'جاهز' });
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
    showToast('الإملاء العربي المباشر غير مدعوم في هذا المتصفح — يمكنك استخدام التسجيل الصوتي أو الكتابة مباشرة', 'info', 4200);
    return;
  }
  if (captureState.isRecording) stopAudioRecording({ discard: false });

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
        if (res.isFinal) finalChunk += (finalChunk ? ' ' : '') + transcript;
        else interimChunk += (interimChunk ? ' ' : '') + transcript;
      }
      if (finalChunk) {
        captureState.dictationFinalText = captureState.dictationFinalText
          ? `${captureState.dictationFinalText} ${finalChunk}`
          : finalChunk;
      }
      const combinedDictation = [captureState.dictationFinalText, interimChunk].filter(Boolean).join(' ');
      if (dom.inputNote) {
        dom.inputNote.value = [captureState.dictationBaseNote, combinedDictation]
          .filter(Boolean)
          .join(captureState.dictationBaseNote ? '\n' : '');
        scheduleCaptureAutoClassify();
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
        if (!dom.modalCapture || dom.modalCapture.hidden) return;
        captureState.screenshots.push({
          key: generateId('shot'),
          existingMediaId: null,
          blob: compressed,
          objectUrl: URL.createObjectURL(compressed),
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
  if (dom.screenshotsPreview) dom.screenshotsPreview.innerHTML = '';
  if (dom.audioPreviewWrap) {
    dom.audioPreviewWrap.hidden = true;
    dom.audioPreviewWrap.innerHTML = '';
  }
  clearCaptureMediaUrls();

  captureState.editingEntryId = '';
  captureState.editingTranscript = '';
  captureState.selectedDimensions = new Set();
  captureState.lastSelectedDimensionId = '';
  captureState.lastClassification = null;
  if (captureClassifyDebounceTimer) {
    window.clearTimeout(captureClassifyDebounceTimer);
    captureClassifyDebounceTimer = null;
  }
  renderCaptureClassifyBar(null);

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

    const media = await getEntryMedia(entry.id).catch(() => ({ screenshots: [], audio: null }));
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
      setVoiceRecordUI({ recording: false, statusText: 'تسجيل صوتي مرفق', durationSec: entry.audioDurationSec || 0 });
    }
    renderCaptureDimensions();
    renderCaptureScreenshots();
    renderCaptureAudioPreview();
  } else {
    if (dom.captureModalTitle) dom.captureModalTitle.textContent = 'التقاط ملاحظة سريعة';
    if (dom.btnSaveEntry) dom.btnSaveEntry.textContent = 'حفظ الملاحظة';
    if (prefillCompetitor && dom.inputCompetitor) dom.inputCompetitor.value = prefillCompetitor;
    if (prefillUrl && dom.inputUrl) dom.inputUrl.value = prefillUrl;
    if (prefillNote && dom.inputNote) dom.inputNote.value = prefillNote;
    if (prefillPlatform && dom.inputPlatform) dom.inputPlatform.value = prefillPlatform;
    if (prefillDimension && getDimensionById(prefillDimension)) {
      captureState.selectedDimensions.add(prefillDimension);
      captureState.lastSelectedDimensionId = prefillDimension;
      renderCaptureDimensions();
    }
  }

  dom.modalCapture.hidden = false;
  syncBodyModalLock();
  if (!editEntryId && (prefillCompetitor || prefillUrl || prefillNote)) {
    scheduleCaptureAutoClassify({ immediate: true });
  }
  if (dom.inputCompetitor && !dom.inputCompetitor.value.trim()) dom.inputCompetitor.focus();
  else dom.inputNote?.focus();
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
  if (captureState.isDictating) stopArabicDictation();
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
      if (shot.existingMediaId) screenshotIds.push(shot.existingMediaId);
      else if (shot.blob instanceof Blob) {
        const mediaId = await saveMediaBlob(entryId, 'image', shot.blob);
        screenshotIds.push(mediaId);
      }
    }
    let audioId = null;
    let audioDurationSec = 0;
    if (captureState.audio) {
      audioDurationSec = captureState.audio.durationSec || 0;
      if (captureState.audio.existingMediaId) audioId = captureState.audio.existingMediaId;
      else if (captureState.audio.blob instanceof Blob) {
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
      const existingComps = Array.isArray(activeClient.competitors) ? activeClient.competitors : [];
      if (!existingComps.some((c) => normalizeArabicKey(c) === normalizeArabicKey(competitorName))) {
        await saveClient({ ...activeClient, competitors: [...existingComps, competitorName] });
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
  dom.lightboxImg.removeAttribute('src');
  if (lightboxObjectUrl) {
    try { URL.revokeObjectURL(lightboxObjectUrl); } catch { /* ignore */ }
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
    } catch { /* fall back cleanly */ }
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
    try { URL.revokeObjectURL(lightboxObjectUrl); } catch { /* ignore */ }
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
  // 5 Main Navigation Tabs
  for (const btn of dom.navButtons) {
    btn.addEventListener('click', () => {
      switchView(btn.dataset.view);
    });
  }

  // Sub-Tabs: Radar, Clients Hub, Library
  for (const btn of dom.radarSubtabButtons) {
    btn.addEventListener('click', () => switchRadarSubtab(btn.dataset.radarTab));
  }
  for (const btn of dom.clientsSubtabButtons) {
    btn.addEventListener('click', () => switchClientsSubtab(btn.dataset.clientsTab));
  }
  for (const btn of dom.librarySubtabButtons) {
    btn.addEventListener('click', () => switchLibrarySubtab(btn.dataset.libraryTab));
  }

  // Floating Context-Aware FAB
  dom.btnOpenCapture?.addEventListener('click', () => {
    if (state.activeView === 'today' || state.activeView === 'library') {
      openWizardModal();
    } else if (state.activeView === 'ideas') {
      openIdeaModal();
    } else if (state.activeView === 'radar') {
      openRadarModal();
    } else {
      openCaptureModal();
    }
  });

  dom.btnEmptyCapture?.addEventListener('click', () => openCaptureModal());

  // Header Quick Search
  dom.btnToggleSearch?.addEventListener('click', () => {
    if (state.activeView === 'ideas') {
      dom.searchIdeas?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      dom.searchIdeas?.focus();
    } else if (state.activeView === 'radar') {
      const targetSearch =
        state.activeRadarSubtab === 'manual' ? dom.searchRadar : dom.searchAutoInbox;
      targetSearch?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetSearch?.focus();
    } else if (state.activeView === 'clients-hub') {
      switchClientsSubtab('sop');
      dom.boardSearchWrap?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      dom.searchEntries?.focus();
    } else {
      switchView('radar', { subtab: 'auto' });
      dom.searchAutoInbox?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      dom.searchAutoInbox?.focus();
    }
    dom.btnToggleSearch.setAttribute('aria-expanded', 'true');
  });

  /* ---------- VIEW 1: TODAY GUIDED HOME EVENTS ---------- */

  dom.btnTodayLiveSync?.addEventListener('click', async () => {
    await syncAutoFeedNow({ silent: false, liveBrowserRss: true });
    switchView('radar', { subtab: 'auto' });
  });

  dom.btnTodayOpenWizard?.addEventListener('click', () => {
    openWizardModal();
  });

  dom.btnTodayQuickIdea?.addEventListener('click', () => {
    openIdeaModal();
  });

  dom.btnTodayViewAllRadar?.addEventListener('click', () => {
    switchView('radar', { subtab: 'auto' });
  });

  dom.todayPulseStrip?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-jump-view]');
    if (!btn) return;
    switchView(btn.dataset.jumpView);
  });

  dom.todayTopPicks?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const autoId = btn.dataset.autoId || '';
    if (!autoId) return;

    if (action === 'wizard-from-auto') {
      const item = state.allAutoInbox.find((x) => x.id === autoId);
      if (item) openWizardModal({ liveItem: item });
      return;
    }
    if (action === 'promote-auto-item') {
      await handlePromoteAutoItem(autoId, btn);
      return;
    }
    if (action === 'open-promoted-idea') {
      switchView('ideas');
    }
  });

  /* ---------- MODAL WIZARD EVENTS ---------- */

  dom.btnCloseWizardX?.addEventListener('click', closeWizardModal);
  dom.modalWizard?.addEventListener('click', (event) => {
    if (event.target === dom.modalWizard) closeWizardModal();
  });

  dom.wizardStepper?.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-wizard-step-nav]');
    if (!tab) return;
    setWizardStep(Number(tab.dataset.wizardStepNav));
  });

  dom.btnWizardPrev?.addEventListener('click', () => {
    setWizardStep(wizardState.step - 1);
  });

  dom.btnWizardNext?.addEventListener('click', () => {
    setWizardStep(wizardState.step + 1);
  });

  dom.btnWizardClearLiveItem?.addEventListener('click', () => {
    wizardState.liveItem = null;
    renderWizardLiveItemBanner();
    if (wizardState.step === 3) renderWizardStep3Prompt();
  });

  dom.wizardPersonaCards?.addEventListener('click', (event) => {
    const card = event.target.closest('[data-wizard-persona]');
    if (!card) return;
    wizardState.personaMode = card.dataset.wizardPersona || 'mahmoud_pro';
    if (wizardState.personaMode === 'client') {
      syncWizardClientOptions();
    }
    renderWizardPersonaUI();
  });

  dom.wizardSeriesPills?.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-wizard-series]');
    if (!pill) return;
    wizardState.seriesId = pill.dataset.wizardSeries || 'warshat_ellaham';
    renderWizardPersonaUI();
  });

  dom.wizardClientSelect?.addEventListener('change', () => {
    wizardState.clientId = dom.wizardClientSelect.value || '';
    renderWizardClientPreview();
  });

  dom.wizardPlatformPills?.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-wizard-platform]');
    if (!pill) return;
    wizardState.platformMode = pill.dataset.wizardPlatform || 'all_4';
    renderWizardStep2UI();
  });

  dom.wizardStyleSelect?.addEventListener('change', () => {
    wizardState.styleId = dom.wizardStyleSelect.value || '';
    renderWizardStep2UI();
  });

  dom.wizardFrameworkSelect?.addEventListener('change', () => {
    wizardState.frameworkId = dom.wizardFrameworkSelect.value || '';
    renderWizardStep2UI();
  });

  dom.wizardTopic?.addEventListener('input', () => {
    wizardState.topic = dom.wizardTopic.value || '';
  });

  dom.btnWizardCopyPrompt?.addEventListener('click', async () => {
    renderWizardStep3Prompt();
    const ok = await copyTextToClipboard(wizardState.generatedPrompt);
    showToast(
      ok
        ? 'تم نسخ البرومبت + Design Brief بالكامل لـ Gemini / Hoda OS'
        : 'تعذر النسخ التلقائي — يمكنك التحديد من المعاينة',
      ok ? 'success' : 'error'
    );
  });

  dom.btnWizardOpenChecklist?.addEventListener('click', () => {
    closeWizardModal();
    switchView('library', { subtab: 'tools' });
  });

  /* ---------- VIEW 2: IDEAS BENTO EVENTS ---------- */

  dom.btnOpenIdeaModal?.addEventListener('click', () => openIdeaModal());
  dom.btnEmptyIdea?.addEventListener('click', () => openIdeaModal());
  dom.btnIdeasAddClient?.addEventListener('click', openClientsModal);
  dom.btnIdeasOpenAutoRadar?.addEventListener('click', () => {
    switchView('radar', { subtab: 'auto' });
  });

  dom.btnExportCalendarPrompt?.addEventListener('click', async () => {
    const { scopeActive, activeClient, monthFilter, targetIdeas } = getScopedIdeasForCalendarExport();
    const promptText = buildMonthlyCalendarPrompt(
      scopeActive ? activeClient : null,
      targetIdeas,
      MAHMOUD_PROFILE,
      { monthKey: monthFilter || undefined }
    );
    const ok = await copyTextToClipboard(promptText);
    showToast(
      ok ? `تم نسخ برومبت كالندر الشهر (${targetIdeas.length} فكرة) جاهز لـ Hoda / Gemini` : 'تعذر النسخ التلقائي للحافظة',
      ok ? 'success' : 'error'
    );
  });

  dom.btnExportIdeasCsv?.addEventListener('click', () => {
    const { scopeActive, activeClient, targetIdeas } = getScopedIdeasForCalendarExport();
    const csv = buildIdeaBankNotionCSV(scopeActive ? activeClient : state.clients, targetIdeas);
    const slug = scopeActive && activeClient ? `${activeClient.name}-ideas` : 'ideabank-calendar';
    downloadTextFile(buildSafeExportFilename(slug, 'csv'), csv, 'text/csv;charset=utf-8');
    showToast(`تم تصدير CSV لكالندر Notion (${targetIdeas.length} فكرة)`, 'success');
  });

  dom.ideasScopeGroup?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-ideas-scope]');
    if (!btn) return;
    const nextScope = btn.dataset.ideasScope === 'active' ? 'active' : 'all';
    if (state.ideaFilters.scope === nextScope) return;
    state.ideaFilters.scope = nextScope;
    await refreshIdeasData();
  });

  dom.ideasStatusFilters?.addEventListener('click', async (event) => {
    const chip = event.target.closest('[data-idea-status]');
    if (!chip) return;
    const nextStatus = chip.dataset.ideaStatus || '';
    state.ideaFilters.status = state.ideaFilters.status === nextStatus && nextStatus !== '' ? '' : nextStatus;
    await refreshIdeasData();
  });

  dom.filterIdeaMonth?.addEventListener('change', async () => {
    state.ideaFilters.monthKey = dom.filterIdeaMonth.value || '';
    await refreshIdeasData();
  });

  dom.searchIdeas?.addEventListener('input', () => {
    const val = dom.searchIdeas.value || '';
    if (dom.btnClearIdeasSearch) dom.btnClearIdeasSearch.hidden = !val.trim();
    if (ideasSearchDebounceTimer) window.clearTimeout(ideasSearchDebounceTimer);
    ideasSearchDebounceTimer = window.setTimeout(async () => {
      state.ideaFilters.query = val.trim();
      await refreshIdeasData();
    }, 100);
  });

  dom.btnClearIdeasSearch?.addEventListener('click', async () => {
    if (dom.searchIdeas) {
      dom.searchIdeas.value = '';
      dom.searchIdeas.focus();
    }
    dom.btnClearIdeasSearch.hidden = true;
    state.ideaFilters.query = '';
    await refreshIdeasData();
  });

  dom.ideasClientsList?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'select-ideas-all-clients') {
      state.ideaFilters.scope = 'all';
      await refreshIdeasData();
      return;
    }
    if (action === 'filter-ideas-client') {
      const clientId = btn.dataset.clientId || '';
      if (!clientId) return;
      if (state.ideaFilters.scope === 'active' && state.activeClientId === clientId) {
        state.ideaFilters.scope = 'all';
        await refreshIdeasData();
      } else {
        state.ideaFilters.scope = 'active';
        if (state.activeClientId !== clientId) await setActiveClient(clientId, { announce: false });
        else await refreshIdeasData();
        const matched = getClientById(clientId);
        if (matched) showToast(`تمت التصفية على أفكار: ${matched.name}`, 'info');
      }
    }
  });

  dom.ideasList?.addEventListener('click', async (event) => {
    const trigger = event.target.closest('[data-action]');
    if (!trigger) return;
    const action = trigger.dataset.action;

    if (action === 'open-lightbox') {
      const mediaId = trigger.dataset.mediaId || '';
      const img = trigger.querySelector('img');
      await openLightboxByMediaId(mediaId, img?.src || '');
      return;
    }

    const ideaId = trigger.dataset.ideaId || '';
    if (!ideaId) return;

    if (action === 'wizard-from-idea') {
      const idea = state.allIdeas.find((i) => i.id === ideaId);
      if (idea) {
        const isClient = idea.clientId && idea.clientId !== 'client-mahmoud-workshop';
        openWizardModal({
          personaMode: isClient ? 'client' : 'mahmoud_pro',
          clientId: isClient ? idea.clientId : '',
          platformMode: ['facebook', 'linkedin', 'instagram', 'x'].includes(idea.platform) ? idea.platform : 'all_4',
          topic: [idea.title, idea.howToAdapt, idea.insight].filter(Boolean).join('\n'),
          liveItem: {
            title: idea.title,
            url: idea.referenceUrl,
            suggestedAngle: idea.howToAdapt || idea.insight,
            summary: idea.whatILiked,
          },
        });
      }
      return;
    }

    if (action === 'cycle-idea-status') {
      try {
        const updated = await cycleIdeaStatus(ideaId);
        if (updated) {
          await refreshIdeasData();
          showToast(`تم تحديث الحالة إلى: ${getIdeaStatusMeta(updated.status).labelAr}`, 'success');
        }
      } catch (err) {
        showToast(err?.message || 'تعذر تحديث حالة الفكرة', 'error');
      }
      return;
    }

    if (action === 'edit-idea') {
      await openIdeaModal({ editIdeaId: ideaId });
      return;
    }

    if (action === 'request-delete-idea') {
      state.pendingDeleteIdeaId = ideaId;
      await renderIdeasList();
      return;
    }

    if (action === 'cancel-delete-idea') {
      state.pendingDeleteIdeaId = null;
      await renderIdeasList();
      return;
    }

    if (action === 'confirm-delete-idea') {
      try {
        await deleteIdea(ideaId);
        state.pendingDeleteIdeaId = null;
        await refreshIdeasData();
        showToast('تم حذف الفكرة من بنك الأفكار', 'info');
      } catch (err) {
        showToast(err?.message || 'تعذر حذف الفكرة', 'error');
      }
    }
  });

  /* ---------- IDEA MODAL EVENTS ---------- */

  dom.btnCloseIdea?.addEventListener('click', closeIdeaModal);
  dom.btnCloseIdeaX?.addEventListener('click', closeIdeaModal);
  dom.modalIdea?.addEventListener('click', (event) => {
    if (event.target === dom.modalIdea) closeIdeaModal();
  });
  dom.formIdea?.addEventListener('submit', handleSaveIdeaSubmit);

  dom.ideaUrl?.addEventListener('change', () => {
    const detected = detectPlatformFromUrl(dom.ideaUrl.value);
    if (detected && dom.ideaPlatform) dom.ideaPlatform.value = detected;
    scheduleIdeaAutoClassify({ immediate: true });
  });
  for (const el of [dom.ideaTitle, dom.ideaUrl, dom.ideaWhatLiked, dom.ideaInsight]) {
    el?.addEventListener('input', () => scheduleIdeaAutoClassify());
  }
  dom.btnApplyIdeaClassify?.addEventListener('click', () => applyIdeaClassification({ silent: false }));

  dom.btnPasteIdeaUrl?.addEventListener('click', async () => {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      dom.ideaUrl?.focus();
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
      if (dom.ideaUrl) dom.ideaUrl.value = extracted;
      const detected = detectPlatformFromUrl(extracted);
      if (detected && dom.ideaPlatform) dom.ideaPlatform.value = detected;
      scheduleIdeaAutoClassify({ immediate: true });
      showToast('تم لصق رابط الريفرنس بنجاح', 'success');
    } catch {
      dom.ideaUrl?.focus();
      showToast('المتصفح منع القراءة التلقائية — الصق الرابط يدوياً في الخانة', 'info');
    }
  });

  dom.ideaScreenshotInput?.addEventListener('change', async () => {
    const file = dom.ideaScreenshotInput.files?.[0];
    if (file) await handleIdeaScreenshotFile(file);
    dom.ideaScreenshotInput.value = '';
  });
  dom.ideaScreenshotDropzone?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      dom.ideaScreenshotInput?.click();
    }
  });
  dom.ideaScreenshotPreview?.addEventListener('click', (event) => {
    if (!event.target.closest('[data-action="remove-idea-shot"]')) return;
    dom.ideaScreenshotPreview.innerHTML = '';
    clearIdeaModalMedia();
    renderIdeaScreenshotPreview();
  });

  // 3-way Modal Mode Switchers
  dom.btnSwitchToCapture?.addEventListener('click', async () => {
    const carryUrl = (dom.ideaUrl?.value || '').trim();
    const carryPlatform = dom.ideaPlatform?.value || '';
    const carryNote = [dom.ideaTitle?.value, dom.ideaWhatLiked?.value, dom.ideaInsight?.value]
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .join('\n');
    closeIdeaModal();
    await openCaptureModal({ prefillUrl: carryUrl, prefillPlatform: carryPlatform, prefillNote: carryNote });
  });

  dom.btnIdeaToWizard?.addEventListener('click', () => {
    const carryTopic = [dom.ideaTitle?.value, dom.ideaHowAdapt?.value, dom.ideaInsight?.value]
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .join('\n');
    closeIdeaModal();
    openWizardModal({ topic: carryTopic });
  });

  dom.btnSwitchToIdea?.addEventListener('click', async () => {
    const carryUrl = (dom.inputUrl?.value || '').trim();
    const carryPlatform = dom.inputPlatform?.value || '';
    const carryNote = (dom.inputNote?.value || '').trim();
    closeCaptureModal();
    await openIdeaModal({ prefillUrl: carryUrl, prefillPlatform: carryPlatform, prefillInsight: carryNote });
  });

  dom.btnCaptureToWizard?.addEventListener('click', () => {
    const carryTopic = (dom.inputNote?.value || '').trim();
    closeCaptureModal();
    openWizardModal({ topic: carryTopic });
  });

  /* ---------- VIEW 3: RADAR & LIVE INSTANT SYNC EVENTS ---------- */

  dom.btnSyncAutoFeed?.addEventListener('click', async () => {
    await syncAutoFeedNow({ silent: false, liveBrowserRss: true });
  });

  dom.btnSaveWorkerUrl?.addEventListener('click', () => {
    const raw = (dom.inputWorkerUrl?.value || '').trim();
    try {
      const saved = setLiveWorkerUrl(raw);
      initWorkerUrlUI();
      showToast(
        saved ? 'تم حفظ رابط Cloudflare Worker بنجاح' : 'تم مسح رابط Worker — يعمل على التغذية الافتراضية',
        'success'
      );
    } catch (err) {
      showToast(err?.message || 'رابط Worker غير صالح — يجب أن يبدأ بـ https://', 'error');
    }
  });

  dom.btnClearWorkerUrl?.addEventListener('click', () => {
    setLiveWorkerUrl('');
    initWorkerUrlUI();
    showToast('تم مسح رابط Cloudflare Worker', 'info');
  });

  dom.autoPersonaFilters?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-auto-persona]');
    if (!btn) return;
    const nextPersona = btn.dataset.autoPersona || '';
    state.autoInboxFilters.personaTag =
      state.autoInboxFilters.personaTag === nextPersona && nextPersona !== '' ? '' : nextPersona;
    await refreshAutoInboxData();
  });

  dom.autoNicheFilters?.addEventListener('click', async (event) => {
    const chip = event.target.closest('[data-auto-niche]');
    if (!chip) return;
    const nicheId = chip.dataset.autoNiche || '';
    state.autoInboxFilters.nicheId =
      state.autoInboxFilters.nicheId === nicheId && nicheId !== '' ? '' : nicheId;
    await refreshAutoInboxData();
  });

  dom.autoBrandFilter?.addEventListener('change', async () => {
    state.autoInboxFilters.clientId = dom.autoBrandFilter.value || '';
    await refreshAutoInboxData();
  });

  dom.autoStatusFilter?.addEventListener('change', async () => {
    state.autoInboxFilters.status = dom.autoStatusFilter.value || '';
    await refreshAutoInboxData();
  });

  dom.searchAutoInbox?.addEventListener('input', () => {
    const val = dom.searchAutoInbox.value || '';
    if (dom.btnClearAutoSearch) dom.btnClearAutoSearch.hidden = !val.trim();
    if (autoSearchDebounceTimer) window.clearTimeout(autoSearchDebounceTimer);
    autoSearchDebounceTimer = window.setTimeout(async () => {
      state.autoInboxFilters.query = val.trim();
      await refreshAutoInboxData();
    }, 120);
  });

  dom.btnClearAutoSearch?.addEventListener('click', async () => {
    if (dom.searchAutoInbox) {
      dom.searchAutoInbox.value = '';
      dom.searchAutoInbox.focus();
    }
    dom.btnClearAutoSearch.hidden = true;
    state.autoInboxFilters.query = '';
    await refreshAutoInboxData();
  });

  dom.btnResetAutoFilters?.addEventListener('click', async () => {
    state.autoInboxFilters.personaTag = '';
    state.autoInboxFilters.nicheId = '';
    state.autoInboxFilters.clientId = '';
    state.autoInboxFilters.status = '';
    state.autoInboxFilters.query = '';
    if (dom.autoBrandFilter) dom.autoBrandFilter.value = '';
    if (dom.autoStatusFilter) dom.autoStatusFilter.value = '';
    if (dom.searchAutoInbox) dom.searchAutoInbox.value = '';
    if (dom.btnClearAutoSearch) dom.btnClearAutoSearch.hidden = true;
    await refreshAutoInboxData();
  });

  dom.autoInboxList?.addEventListener('click', async (event) => {
    const trigger = event.target.closest('[data-action]');
    if (!trigger) return;
    const action = trigger.dataset.action;
    const autoId = trigger.dataset.autoId || '';
    if (!autoId) return;

    if (action === 'wizard-from-auto') {
      const item = state.allAutoInbox.find((x) => x.id === autoId);
      if (item) openWizardModal({ liveItem: item });
      return;
    }
    if (action === 'promote-auto-item') {
      await handlePromoteAutoItem(autoId, trigger);
      return;
    }
    if (action === 'open-promoted-idea') {
      switchView('ideas');
      dom.ideasPanel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (action === 'dismiss-auto-item') {
      const cardEl = trigger.closest('.auto-inbox-card');
      await handleDismissAutoItem(autoId, cardEl);
    }
  });

  // Manual 6Ps Radar Events
  dom.btnOpenRadarModal?.addEventListener('click', () => openRadarModal());
  dom.btnEmptyRadar?.addEventListener('click', () => openRadarModal());

  dom.radarChannelChips?.addEventListener('click', async (event) => {
    const chip = event.target.closest('[data-radar-channel]');
    if (!chip) return;
    const chId = chip.dataset.radarChannel || '';
    state.radarFilters.channelId = state.radarFilters.channelId === chId && chId !== '' ? '' : chId;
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

  dom.radarList?.addEventListener('click', async (event) => {
    const trigger = event.target.closest('[data-action]');
    if (!trigger) return;
    const action = trigger.dataset.action;
    const radarId = trigger.dataset.radarId || '';
    if (!radarId) return;

    if (action === 'wizard-from-signal') {
      const sig = state.allRadarSignals.find((s) => s.id === radarId);
      if (sig) {
        const isClient = sig.clientId && sig.clientId !== 'client-mahmoud-workshop';
        openWizardModal({
          personaMode: isClient ? 'client' : 'mahmoud_pro',
          clientId: isClient ? sig.clientId : '',
          liveItem: {
            title: sig.title,
            sourceName: sig.source,
            url: sig.url,
            suggestedAngle: sig.angle,
            note: sig.note,
            suggestedSeries: sig.targetSeries,
          },
        });
      }
      return;
    }

    if (action === 'set-radar-status') {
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

    if (action === 'copy-radar-prompt') {
      const signal = state.allRadarSignals.find((s) => s.id === radarId);
      if (!signal) return;
      const linkedClient = getClientById(signal.clientId) || getActiveClient();
      const ok = await copyTextToClipboard(buildRadarSignalPrompt(signal, linkedClient, MAHMOUD_PROFILE));
      showToast(ok ? 'تم نسخ برومبت البوست الجاهز لـ Hoda / Gemini' : 'تعذر النسخ التلقائي للحافظة', ok ? 'success' : 'error');
      return;
    }

    if (action === 'edit-radar') {
      await openRadarModal(radarId);
      return;
    }
    if (action === 'request-delete-radar') {
      state.pendingDeleteRadarId = radarId;
      renderRadarSignalsList();
      return;
    }
    if (action === 'cancel-delete-radar') {
      state.pendingDeleteRadarId = null;
      renderRadarSignalsList();
      return;
    }
    if (action === 'confirm-delete-radar') {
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
      if (dom.inputRadarUrl) dom.inputRadarUrl.value = extractFirstUrlFromText(text) || text;
      showToast('تم لصق رابط الرادار بنجاح', 'success');
    } catch {
      dom.inputRadarUrl?.focus();
      showToast('المتصفح منع القراءة التلقائية — الصق الرابط يدوياً في الخانة', 'info');
    }
  });

  /* ---------- VIEW 4: CLIENTS HUB EVENTS ---------- */

  dom.btnClientSwitcher?.addEventListener('click', openClientsModal);
  dom.btnCloseClients?.addEventListener('click', closeClientsModal);
  dom.modalClients?.addEventListener('click', (event) => {
    if (event.target === dom.modalClients) closeClientsModal();
  });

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

  dom.clientBriefCard?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const activeClient = getActiveClient();
    if (!activeClient) return;

    if (action === 'wizard-for-active-client') {
      const isPersonal = activeClient.id === 'client-mahmoud-workshop';
      openWizardModal({
        personaMode: isPersonal ? 'mahmoud_pro' : 'client',
        clientId: activeClient.id,
      });
      return;
    }

    if (action === 'copy-client-brief') {
      const ok = await copyTextToClipboard(buildClientBriefMarkdown(activeClient));
      showToast(
        ok ? `تم نسخ بريف ${activeClient.name} جاهز لـ Gemini / Hoda` : 'تعذر النسخ التلقائي للحافظة',
        ok ? 'success' : 'error'
      );
    }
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
    const existing = Array.isArray(activeClient.competitors) ? activeClient.competitors : [];
    if (existing.some((c) => normalizeArabicKey(c) === normalizeArabicKey(newName))) {
      showToast('المنافس ده مضاف بالفعل في المساحة الحالية', 'info');
      return;
    }
    try {
      await saveClient({ ...activeClient, competitors: [...existing, newName] });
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
      switchClientsSubtab('sop');
      await applyEntryFiltersAndRender();
    }
  });

  // SOP Board Events
  dom.sopMissingPills?.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-missing-dim]');
    if (!pill) return;
    const dimId = pill.dataset.missingDim || '';
    if (dimId) openCaptureModal({ prefillDimension: dimId });
  });

  dom.filterDimensions?.addEventListener('click', async (event) => {
    const chip = event.target.closest('[data-filter-dim]');
    if (!chip) return;
    const dimId = chip.dataset.filterDim || '';
    state.filters.dimensionId = state.filters.dimensionId === dimId && dimId !== '' ? '' : dimId;
    renderFilterDimensions();
    await applyEntryFiltersAndRender();
  });

  dom.filterCompetitor?.addEventListener('change', async () => {
    state.filters.competitorName = dom.filterCompetitor.value || '';
    await applyEntryFiltersAndRender();
  });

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

  /* ---------- VIEW 5: LIBRARY EVENTS (COURSES, PERSONA, STYLES, CHECKLIST, EXPORT) ---------- */

  dom.libraryFrameworks?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action="wizard-with-framework"]');
    if (!btn) return;
    const frameworkId = btn.dataset.frameworkId || '';
    openWizardModal({ frameworkId, initialStep: 1 });
  });

  dom.dualPersonaGrid?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action="wizard-with-persona"]');
    if (!btn) return;
    const personaMode = btn.dataset.personaMode || 'mahmoud_pro';
    openWizardModal({ personaMode, initialStep: 2 });
  });

  dom.followedStylesGrid?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action="wizard-with-style"]');
    if (!btn) return;
    const styleId = btn.dataset.styleId || '';
    const personaMode = btn.dataset.personaMode || 'mahmoud_pro';
    openWizardModal({ styleId, personaMode, initialStep: 2 });
  });

  dom.libraryPanelPersona?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'copy-wa-pitch') {
      const ok = await copyTextToClipboard(MAHMOUD_PROFILE.whatsappPitchAr);
      showToast(ok ? 'تم نسخ رسالة التعريف والإغلاق لواتساب' : 'تعذر النسخ التلقائي للحافظة', ok ? 'success' : 'error');
      return;
    }
    if (action === 'copy-bio') {
      const ok = await copyTextToClipboard(MAHMOUD_PROFILE.bioShortAr);
      showToast(ok ? 'تم نسخ البايو التعريفي لمحمود متولي' : 'تعذر النسخ التلقائي للحافظة', ok ? 'success' : 'error');
      return;
    }
    if (action === 'copy-profile-link') {
      const ok = await copyTextToClipboard(btn.dataset.url || '');
      showToast(ok ? `تم نسخ رابط ${btn.dataset.label || 'الرابط'}` : 'تعذر النسخ التلقائي للحافظة', ok ? 'success' : 'error');
      return;
    }
    if (action === 'copy-proof-item') {
      const item = (MAHMOUD_PROFILE.verifiedProof || []).find((p) => p.id === btn.dataset.proofId);
      if (!item) return;
      const snippet = `${item.title}\n${item.metric}\n${item.context}\nملاحظة الإثبات: ${item.boundary}`;
      const ok = await copyTextToClipboard(snippet);
      showToast(ok ? `تم نسخ إثبات ${item.title}` : 'تعذر النسخ التلقائي للحافظة', ok ? 'success' : 'error');
      return;
    }
    if (action === 'remove-following') {
      const id = btn.dataset.id;
      saveCustomFollowing(loadCustomFollowing().filter((x) => x.id !== id));
      renderThinkingAndFollowing();
      showToast('تم الحذف من قائمتك', 'info');
    }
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

  // Checklist & Export Hub Events
  dom.checklistItems?.addEventListener('click', (event) => {
    const itemBtn = event.target.closest('[data-check-id]');
    if (!itemBtn) return;
    const id = itemBtn.dataset.checkId || '';
    if (!id) return;
    if (state.checkedChecklistIds.has(id)) state.checkedChecklistIds.delete(id);
    else state.checkedChecklistIds.add(id);
    saveChecklistState();
    renderChecklistView();
  });

  dom.btnResetChecklist?.addEventListener('click', () => {
    state.checkedChecklistIds.clear();
    saveChecklistState();
    renderChecklistView();
    showToast('تم تصفير قائمة الفحص لبوست جديد', 'info');
  });

  dom.mobileGuideRoutines?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action="guide-jump"]');
    if (!btn) return;
    const routineId = btn.dataset.routineId || '';
    if (routineId === 'morning_radar') switchView('radar', { subtab: 'auto' });
    else if (routineId === 'scroll_capture') openCaptureModal();
    else if (routineId === 'mobile_writing_factory') openWizardModal();
    else if (routineId === 'whatsapp_closing') switchView('library', { subtab: 'persona' });
  });

  dom.exportPreviewTabs?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-preview-mode]');
    if (!btn) return;
    state.exportPreviewMode = btn.dataset.previewMode || 'super';
    renderExportPreview();
  });

  dom.btnCopySuperPrompt?.addEventListener('click', async () => {
    const activeClient = getActiveClient();
    const ok = await copyTextToClipboard(
      buildSuperHodaPrompt(activeClient, state.allClientEntries, getActiveClientRadarSignals(), MAHMOUD_PROFILE)
    );
    showToast(ok ? 'تم نسخ السوبر برومبت الكامل جاهز لـ Hoda OS / Gemini' : 'تعذر النسخ التلقائي — يمكنك التحديد من المعاينة', ok ? 'success' : 'error');
  });

  dom.btnCopyMd?.addEventListener('click', async () => {
    const ok = await copyTextToClipboard(buildHodaMarkdown(getActiveClient(), state.allClientEntries));
    showToast(ok ? 'تم نسخ ملف Markdown التحليل جاهز لـ Hoda OS / Gemini' : 'تعذر النسخ التلقائي', ok ? 'success' : 'error');
  });

  dom.btnCopyRadarMd?.addEventListener('click', async () => {
    const ok = await copyTextToClipboard(buildRadarDigestMarkdown(state.allRadarSignals, state.clients));
    showToast(ok ? 'تم نسخ ملخص الرادار الكامل Markdown' : 'تعذر النسخ التلقائي', ok ? 'success' : 'error');
  });

  dom.btnDownloadMd?.addEventListener('click', () => {
    const activeClient = getActiveClient();
    downloadTextFile(
      buildSafeExportFilename(activeClient?.name || 'workshop', 'md'),
      buildHodaMarkdown(activeClient, state.allClientEntries),
      'text/markdown;charset=utf-8'
    );
    showToast('تم تحميل ملف Markdown بنجاح', 'success');
  });

  dom.btnDownloadCsv?.addEventListener('click', () => {
    const activeClient = getActiveClient();
    downloadTextFile(
      buildSafeExportFilename(activeClient?.name || 'notion', 'csv'),
      buildNotionCSV(activeClient, state.allClientEntries),
      'text/csv;charset=utf-8'
    );
    showToast('تم تصدير ملف CSV جاهز لـ Notion', 'success');
  });

  dom.btnBackupJson?.addEventListener('click', async () => {
    try {
      const json = await exportFullBackupJSON();
      downloadTextFile(buildSafeExportFilename('full-backup', 'json'), json, 'application/json;charset=utf-8');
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
      const summary = await importFullBackupJSON(await file.text(), 'merge');
      await ensureActiveClientLoaded();
      await refreshWorkspaceData();
      const autoBit = Number(summary.importedAutoInbox || 0) > 0 ? ` · ${summary.importedAutoInbox} فرصة رادار` : '';
      showToast(
        `تمت الاستعادة: ${summary.importedClients} عميل · ${Number(summary.importedIdeas || 0)} فكرة · ${summary.importedEntries} ملاحظة · ${Number(summary.importedRadarSignals || 0)} إشارة${autoBit}`,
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
    if (captureState.selectedDimensions.has(dimId)) captureState.selectedDimensions.delete(dimId);
    else {
      captureState.selectedDimensions.add(dimId);
      captureState.lastSelectedDimensionId = dimId;
    }
    renderCaptureDimensions();
  });

  dom.inputUrl?.addEventListener('change', () => {
    const detected = detectPlatformFromUrl(dom.inputUrl.value);
    if (detected && dom.inputPlatform) dom.inputPlatform.value = detected;
    scheduleCaptureAutoClassify({ immediate: true });
  });
  for (const el of [dom.inputCompetitor, dom.inputUrl, dom.inputNote]) {
    el?.addEventListener('input', () => scheduleCaptureAutoClassify());
  }
  dom.btnApplyCaptureClassify?.addEventListener('click', async () => {
    await applyCaptureClassification({ silent: false });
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
      scheduleCaptureAutoClassify({ immediate: true });
      showToast('تم لصق الرابط بنجاح', 'success');
    } catch {
      dom.inputUrl?.focus();
      showToast('المتصفح منع القراءة التلقائية — الصق الرابط يدوياً في الخانة', 'info');
    }
  });

  dom.btnRecordAudio?.addEventListener('click', toggleAudioRecording);
  dom.btnDictateAr?.addEventListener('click', toggleArabicDictation);

  dom.audioPreviewWrap?.addEventListener('click', (event) => {
    if (!event.target.closest('[data-action="remove-capture-audio"]')) return;
    const previousAudioUrl = captureState.audio?.objectUrl || '';
    captureState.audio = null;
    renderCaptureAudioPreview();
    if (previousAudioUrl) {
      try { URL.revokeObjectURL(previousAudioUrl); } catch { /* ignore */ }
    }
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
    const idx = captureState.screenshots.findIndex((s) => s.key === btn.dataset.shotKey);
    if (idx === -1) return;
    const [removed] = captureState.screenshots.splice(idx, 1);
    renderCaptureScreenshots();
    if (removed && removed.objectUrl) {
      try { URL.revokeObjectURL(removed.objectUrl); } catch { /* ignore */ }
    }
  });

  window.addEventListener('paste', async (event) => {
    const captureOpen = dom.modalCapture && !dom.modalCapture.hidden;
    const ideaOpen = dom.modalIdea && !dom.modalIdea.hidden;
    if (!captureOpen && !ideaOpen) return;
    const items = Array.from(event.clipboardData?.items || []);
    const imageFiles = items
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter(Boolean);
    if (imageFiles.length > 0) {
      event.preventDefault();
      if (ideaOpen) await handleIdeaScreenshotFile(imageFiles[0]);
      else await handleAddScreenshotFiles(imageFiles);
      showToast('تم إرفاق الصورة من الحافظة', 'success');
    }
  });

  // Lightbox & Escape key
  dom.lightboxClose?.addEventListener('click', closeLightbox);
  dom.modalLightbox?.addEventListener('click', (event) => {
    if (event.target === dom.modalLightbox) closeLightbox();
  });

  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (dom.modalLightbox && !dom.modalLightbox.hidden) closeLightbox();
    else if (dom.modalWizard && !dom.modalWizard.hidden) closeWizardModal();
    else if (dom.modalIdea && !dom.modalIdea.hidden) closeIdeaModal();
    else if (dom.modalCapture && !dom.modalCapture.hidden) closeCaptureModal();
    else if (dom.modalRadar && !dom.modalRadar.hidden) closeRadarModal();
    else if (dom.modalClients && !dom.modalClients.hidden) closeClientsModal();
  });

  window.addEventListener('beforeunload', () => {
    revokeBoardObjectUrls();
    revokeIdeaListObjectUrls();
    clearCaptureMediaUrls();
    clearIdeaModalMedia();
    if (lightboxObjectUrl) {
      try { URL.revokeObjectURL(lightboxObjectUrl); } catch { /* ignore */ }
    }
  });
}

/* ==========================================================================
   BOOT SEQUENCE
   ========================================================================== */

async function boot() {
  initPwaLifecycle();
  populateWizardStaticControls();
  populateIdeaStaticSelects();
  populateCaptureStaticSelects();
  populateRadarStaticControls();
  renderCaptureDimensions();
  loadChecklistState();
  initWorkerUrlUI();
  renderMahmoudIdentityVault();
  renderChecklistView();
  renderMobileWorkflowGuide();
  bindEvents();

  const sharedPayload = consumeShareTargetParams();

  try {
    await initDB();
    await seedPreloadedClients(PRELOADED_CLIENTS);
    await seedStarterRadarSignals(RADAR_STARTER_SIGNALS);
    await seedStarterIdeas();
    await ensureActiveClientLoaded();
    await refreshWorkspaceData();
    switchView('today');

    // Fast silent sync on boot (Worker if configured + local auto_feed.json, zero stall)
    void syncAutoFeedNow({ silent: true, liveBrowserRss: false });

    if (sharedPayload) {
      const combinedSharedText = [sharedPayload.title, sharedPayload.note].filter(Boolean).join(' ');
      const shareClassified = classifyTextToBrandAndNiche(
        combinedSharedText,
        sharedPayload.url,
        state.clients
      );
      const hasAutoMatch = Boolean(
        shareClassified && shareClassified.confidence > 0 && shareClassified.matchedClientId
      );
      const firstLineTitle =
        sharedPayload.title ||
        String(sharedPayload.note || '').split(/\r?\n/)[0].trim().slice(0, 120);

      await openIdeaModal({
        prefillTitle: firstLineTitle,
        prefillUrl: sharedPayload.url,
        prefillInsight: sharedPayload.note,
        prefillPlatform: (hasAutoMatch && shareClassified.suggestedPlatform) || sharedPayload.platform,
        prefillClientId: hasAutoMatch ? shareClassified.matchedClientId : '',
        prefillPillar: hasAutoMatch ? shareClassified.suggestedSeries : '',
        prefillFormat: hasAutoMatch ? shareClassified.suggestedFormat : '',
        prefillHowAdapt: hasAutoMatch ? shareClassified.suggestedAngle : '',
        autoClassifyResult: hasAutoMatch ? shareClassified : null,
        autoClassifyApplied: hasAutoMatch,
      });

      showToast(
        hasAutoMatch
          ? `تم التصنيف التلقائي للمشاركة: ${shareClassified.matchedClientName} · ${shareClassified.matchedNicheLabel} (${shareClassified.confidence}%)`
          : 'تم استلام المشاركة — احفظها في بنك الأفكار أو بدّل لرصد SOP بضغطة',
        hasAutoMatch ? 'success' : 'info',
        4200
      );
    }
  } catch (err) {
    showToast(err?.message || 'تعذر تهيئة قاعدة البيانات المحلية في هذا المتصفح', 'error', 5000);
  }
}

boot();
