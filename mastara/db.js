/**
 * مسطرة الورشة v2 — Offline IndexedDB Storage, Radar Signals, Preloaded Briefs,
 * Media Compression & Portable Backup Engine.
 * Pure browser ES module (zero external dependencies)
 * All multi-step IDB operations run via synchronous request callbacks inside
 * single atomic transactions to prevent TransactionInactiveError on iOS Safari & Chrome.
 */

import { SOP_DIMENSIONS, getDimensionById } from './sop-schema.js';
import {
  PRELOADED_CLIENTS,
  RADAR_STARTER_SIGNALS,
  getRadarChannelById,
  getRadarUrgencyById,
} from './mahmoud-vault.js';

export const DB_NAME = 'MastaraWorkshopDB';
export const DB_VERSION = 2;

const STORE_CLIENTS = 'clients';
const STORE_ENTRIES = 'entries';
const STORE_MEDIA = 'media';
const STORE_RADAR_SIGNALS = 'radar_signals';

const RADAR_SEEDED_STORAGE_KEY = 'mastara_radar_seeded';
const VALID_RADAR_URGENCIES = new Set(['hot', 'soon', 'vault']);
const VALID_RADAR_STATUSES = new Set(['new', 'written', 'published', 'archived']);

let _dbPromise = null;

/**
 * Generates a collision-safe ID across modern browsers and mobile HTTP LAN contexts.
 * @param {string} [prefix='id']
 * @returns {string}
 */
export function generateId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

/**
 * Normalizes Arabic & Latin text for forgiving mobile search.
 * @param {string} value
 * @returns {string}
 */
function normalizeSearchText(value) {
  if (!value) return '';
  return String(value)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // strip Arabic tashkeel & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeLocalStorageGet(key) {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

/**
 * Opens and initializes `MastaraWorkshopDB` v2.
 * Preserves all v1 object stores (`clients`, `entries`, `media`) and adds `radar_signals`.
 * Safe to call multiple times; reuses the open connection.
 * @returns {Promise<IDBDatabase>}
 */
export function initDB() {
  if (_dbPromise) {
    return _dbPromise;
  }

  _dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      _dbPromise = null;
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      const upgradeTx = event.target.transaction;

      if (!db.objectStoreNames.contains(STORE_CLIENTS)) {
        const clientStore = db.createObjectStore(STORE_CLIENTS, {
          keyPath: 'id',
        });
        clientStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        clientStore.createIndex('name', 'name', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
        const entryStore = db.createObjectStore(STORE_ENTRIES, {
          keyPath: 'id',
        });
        entryStore.createIndex('clientId', 'clientId', { unique: false });
        entryStore.createIndex('competitorName', 'competitorName', {
          unique: false,
        });
        entryStore.createIndex('platform', 'platform', { unique: false });
        entryStore.createIndex('createdAt', 'createdAt', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        const mediaStore = db.createObjectStore(STORE_MEDIA, {
          keyPath: 'id',
        });
        mediaStore.createIndex('entryId', 'entryId', { unique: false });
        mediaStore.createIndex('type', 'type', { unique: false });
      }

      let radarStore;
      if (!db.objectStoreNames.contains(STORE_RADAR_SIGNALS)) {
        radarStore = db.createObjectStore(STORE_RADAR_SIGNALS, {
          keyPath: 'id',
        });
      } else if (upgradeTx) {
        radarStore = upgradeTx.objectStore(STORE_RADAR_SIGNALS);
      }

      if (radarStore) {
        if (!radarStore.indexNames.contains('clientId')) {
          radarStore.createIndex('clientId', 'clientId', { unique: false });
        }
        if (!radarStore.indexNames.contains('channelId')) {
          radarStore.createIndex('channelId', 'channelId', { unique: false });
        }
        if (!radarStore.indexNames.contains('urgency')) {
          radarStore.createIndex('urgency', 'urgency', { unique: false });
        }
        if (!radarStore.indexNames.contains('status')) {
          radarStore.createIndex('status', 'status', { unique: false });
        }
        if (!radarStore.indexNames.contains('createdAt')) {
          radarStore.createIndex('createdAt', 'createdAt', { unique: false });
        }
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        _dbPromise = null;
      };
      db.onclose = () => {
        _dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      _dbPromise = null;
      reject(request.error || new Error('Failed to open MastaraWorkshopDB.'));
    };

    request.onblocked = () => {
      _dbPromise = null;
      reject(
        new Error('MastaraWorkshopDB open was blocked by another open tab.')
      );
    };
  });

  return _dbPromise;
}

/* ==========================================================================
   CLIENTS CRUD & PRELOADED SEEDING
   ========================================================================== */

function normalizeCompetitorsList(competitors) {
  if (!Array.isArray(competitors)) return [];
  const seen = new Set();
  const clean = [];
  for (const raw of competitors) {
    const name = String(raw || '').trim();
    if (!name) continue;
    const key = normalizeSearchText(name);
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(name);
  }
  return clean;
}

function normalizeStringList(items) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const clean = [];
  for (const raw of items) {
    const text = String(raw || '').trim();
    if (!text) continue;
    const key = normalizeSearchText(text);
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(text);
  }
  return clean;
}

function pickClientText(incomingValue, existingValue) {
  if (incomingValue !== undefined) {
    return String(incomingValue || '').trim();
  }
  if (existingValue !== undefined) {
    return String(existingValue || '').trim();
  }
  return '';
}

function normalizeClientRecord(client, existing = null, options = {}) {
  const { preserveUpdatedAt = false, seedOrder } = options;
  const now = new Date().toISOString();
  const id = String(client.id || existing?.id || '').trim() || generateId('client');
  const name = pickClientText(client.name, existing?.name);

  const record = {
    id,
    name,
    niche: pickClientText(client.niche, existing?.niche),
    competitors: normalizeCompetitorsList(
      client.competitors !== undefined
        ? client.competitors
        : existing?.competitors || []
    ),
    createdAt: client.createdAt || existing?.createdAt || now,
    updatedAt: preserveUpdatedAt
      ? client.updatedAt || existing?.updatedAt || now
      : now,
  };

  const isPreloaded =
    client.isPreloaded !== undefined
      ? Boolean(client.isPreloaded)
      : Boolean(existing?.isPreloaded);
  if (isPreloaded) {
    record.isPreloaded = true;
  }

  const resolvedSeedOrder =
    Number.isFinite(seedOrder)
      ? seedOrder
      : Number.isFinite(client.seedOrder)
      ? client.seedOrder
      : Number.isFinite(existing?.seedOrder)
      ? existing.seedOrder
      : null;
  if (resolvedSeedOrder !== null) {
    record.seedOrder = resolvedSeedOrder;
  }

  const role = pickClientText(client.role, existing?.role);
  const positioning = pickClientText(client.positioning, existing?.positioning);
  const audience = pickClientText(client.audience, existing?.audience);
  const tone = pickClientText(client.tone, existing?.tone);
  const pillars = normalizeStringList(
    client.pillars !== undefined ? client.pillars : existing?.pillars || []
  );
  const verifiedProof = pickClientText(client.verifiedProof, existing?.verifiedProof);
  const proofBoundary = pickClientText(client.proofBoundary, existing?.proofBoundary);
  const quickAngles = normalizeStringList(
    client.quickAngles !== undefined
      ? client.quickAngles
      : existing?.quickAngles || []
  );
  const masterBriefMd = pickClientText(client.masterBriefMd, existing?.masterBriefMd);

  if (role || isPreloaded) record.role = role;
  if (positioning || isPreloaded) record.positioning = positioning;
  if (audience || isPreloaded) record.audience = audience;
  if (tone || isPreloaded) record.tone = tone;
  if (pillars.length > 0 || isPreloaded) record.pillars = pillars;
  if (verifiedProof || isPreloaded) record.verifiedProof = verifiedProof;
  if (proofBoundary || isPreloaded) record.proofBoundary = proofBoundary;
  if (quickAngles.length > 0 || isPreloaded) record.quickAngles = quickAngles;
  if (masterBriefMd || isPreloaded) record.masterBriefMd = masterBriefMd;

  return record;
}

/**
 * Lists all client workspaces ordered by newest created first,
 * preserving curated `seedOrder` among preloaded clients with matching timestamps.
 * @returns {Promise<Array<object>>}
 */
export async function listClients() {
  const db = await initDB();
  const records = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CLIENTS, 'readonly');
    let result = [];
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || new Error('listClients aborted'));
    tx.onerror = () => reject(tx.error || new Error('listClients failed'));

    const req = tx.objectStore(STORE_CLIENTS).getAll();
    req.onsuccess = () => {
      result = Array.isArray(req.result) ? req.result : [];
    };
  });

  return records.sort((a, b) => {
    const timeA = Date.parse(a.createdAt || '') || 0;
    const timeB = Date.parse(b.createdAt || '') || 0;
    if (timeB !== timeA) return timeB - timeA;
    const orderA = Number.isFinite(a.seedOrder) ? a.seedOrder : Number.POSITIVE_INFINITY;
    const orderB = Number.isFinite(b.seedOrder) ? b.seedOrder : Number.POSITIVE_INFINITY;
    if (orderA !== orderB) return orderA - orderB;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

/**
 * Fetches a single client workspace by ID.
 * @param {string} id
 * @returns {Promise<object|null>}
 */
export async function getClient(id) {
  if (!id) return null;
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CLIENTS, 'readonly');
    let result = null;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || new Error('getClient aborted'));
    tx.onerror = () => reject(tx.error || new Error('getClient failed'));

    const req = tx.objectStore(STORE_CLIENTS).get(id);
    req.onsuccess = () => {
      result = req.result || null;
    };
  });
}

/**
 * Creates or updates a client workspace while preserving all v2 Master Brief metadata.
 * @param {object} client
 * @returns {Promise<object>}
 */
export async function saveClient(client) {
  if (!client || typeof client !== 'object') {
    throw new Error('Client object is required.');
  }

  const name = String(client.name || '').trim();
  if (!name) {
    throw new Error('Client name cannot be empty.');
  }

  const db = await initDB();
  const id = String(client.id || '').trim() || generateId('client');

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CLIENTS, 'readwrite');
    const store = tx.objectStore(STORE_CLIENTS);
    let savedRecord = null;

    tx.oncomplete = () => resolve(savedRecord);
    tx.onabort = () => reject(tx.error || new Error('saveClient aborted'));
    tx.onerror = () => reject(tx.error || new Error('saveClient failed'));

    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const existing = getReq.result || null;
      savedRecord = normalizeClientRecord({ ...client, id, name }, existing);
      store.put(savedRecord);
    };
  });
}

/**
 * Safely seeds preloaded real client workspaces from `mahmoud-vault.js`:
 * - Inserts any preloaded client whose `id` does not yet exist in `clients`.
 * - Updates metadata fields (`masterBriefMd`, `positioning`, `audience`, `tone`,
 *   `pillars`, `verifiedProof`, `proofBoundary`, `quickAngles`, `role`) on existing
 *   `isPreloaded` clients without overwriting user-added competitors or user entries.
 * - Auto-cleans the legacy v1 `client-demo` starter ONLY if it has 0 entries.
 *
 * @param {Array<object>} [preloadedClients=PRELOADED_CLIENTS]
 * @returns {Promise<{ inserted: number, updated: number, removedDemo: boolean, totalPreloaded: number }>}
 */
export async function seedPreloadedClients(preloadedClients = PRELOADED_CLIENTS) {
  const templates = Array.isArray(preloadedClients)
    ? preloadedClients.filter((c) => c && typeof c === 'object' && c.id && c.name)
    : [];

  if (templates.length === 0) {
    return { inserted: 0, updated: 0, removedDemo: false, totalPreloaded: 0 };
  }

  const db = await initDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_CLIENTS, STORE_ENTRIES], 'readwrite');
    const clientStore = tx.objectStore(STORE_CLIENTS);
    const entryStore = tx.objectStore(STORE_ENTRIES);

    let inserted = 0;
    let updated = 0;
    let removedDemo = false;

    tx.oncomplete = () =>
      resolve({
        inserted,
        updated,
        removedDemo,
        totalPreloaded: templates.length,
      });
    tx.onabort = () =>
      reject(tx.error || new Error('seedPreloadedClients aborted'));
    tx.onerror = () =>
      reject(tx.error || new Error('seedPreloadedClients failed'));

    const allClientsReq = clientStore.getAll();
    allClientsReq.onsuccess = () => {
      const existingList = Array.isArray(allClientsReq.result)
        ? allClientsReq.result
        : [];
      const existingById = new Map();
      for (const rec of existingList) {
        if (rec && rec.id) existingById.set(rec.id, rec);
      }

      templates.forEach((tpl, index) => {
        const id = String(tpl.id).trim();
        const existing = existingById.get(id);

        if (!existing) {
          const freshRecord = normalizeClientRecord(
            { ...tpl, id, isPreloaded: true },
            null,
            { preserveUpdatedAt: true, seedOrder: index }
          );
          clientStore.put(freshRecord);
          inserted += 1;
          return;
        }

        if (existing.isPreloaded) {
          // Update Master Brief metadata ONLY; preserve user-added competitors, name, niche, and entries
          const mergedRecord = {
            ...existing,
            isPreloaded: true,
            seedOrder: index,
            role: pickClientText(tpl.role, existing.role),
            positioning: pickClientText(tpl.positioning, existing.positioning),
            audience: pickClientText(tpl.audience, existing.audience),
            tone: pickClientText(tpl.tone, existing.tone),
            pillars: normalizeStringList(
              tpl.pillars !== undefined ? tpl.pillars : existing.pillars || []
            ),
            verifiedProof: pickClientText(tpl.verifiedProof, existing.verifiedProof),
            proofBoundary: pickClientText(tpl.proofBoundary, existing.proofBoundary),
            quickAngles: normalizeStringList(
              tpl.quickAngles !== undefined
                ? tpl.quickAngles
                : existing.quickAngles || []
            ),
            masterBriefMd: pickClientText(tpl.masterBriefMd, existing.masterBriefMd),
          };
          clientStore.put(mergedRecord);
          updated += 1;
        }
      });

      if (existingById.has('client-demo')) {
        const demoEntriesCountReq = entryStore
          .index('clientId')
          .count(IDBKeyRange.only('client-demo'));
        demoEntriesCountReq.onsuccess = () => {
          if (Number(demoEntriesCountReq.result || 0) === 0) {
            clientStore.delete('client-demo');
            removedDemo = true;
          }
        };
      }
    };
  });
}

/**
 * Deletes a client and cascades deletion to all associated entries, media blobs,
 * and radar signals inside a single atomic transaction.
 * @param {string} clientId
 * @returns {Promise<{ deletedClientId: string, deletedEntriesCount: number, deletedMediaCount: number, deletedRadarCount: number }>}
 */
export async function deleteClient(clientId) {
  if (!clientId) {
    return {
      deletedClientId: '',
      deletedEntriesCount: 0,
      deletedMediaCount: 0,
      deletedRadarCount: 0,
    };
  }

  const db = await initDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      [STORE_CLIENTS, STORE_ENTRIES, STORE_MEDIA, STORE_RADAR_SIGNALS],
      'readwrite'
    );
    const clientStore = tx.objectStore(STORE_CLIENTS);
    const entryStore = tx.objectStore(STORE_ENTRIES);
    const mediaStore = tx.objectStore(STORE_MEDIA);
    const radarStore = tx.objectStore(STORE_RADAR_SIGNALS);

    let deletedEntriesCount = 0;
    let deletedRadarCount = 0;
    const mediaIdsToDelete = new Set();

    let entriesBranchDone = false;
    let radarBranchDone = false;

    const finalizeDeletes = () => {
      if (!entriesBranchDone || !radarBranchDone) return;
      for (const mediaId of mediaIdsToDelete) {
        mediaStore.delete(mediaId);
      }
      clientStore.delete(clientId);
    };

    tx.oncomplete = () =>
      resolve({
        deletedClientId: clientId,
        deletedEntriesCount,
        deletedMediaCount: mediaIdsToDelete.size,
        deletedRadarCount,
      });
    tx.onabort = () => reject(tx.error || new Error('deleteClient aborted'));
    tx.onerror = () => reject(tx.error || new Error('deleteClient failed'));

    const entriesIndex = entryStore.index('clientId');
    const mediaEntryIndex = mediaStore.index('entryId');
    const radarClientIndex = radarStore.index('clientId');

    const getRadarKeysReq = radarClientIndex.getAllKeys(IDBKeyRange.only(clientId));
    getRadarKeysReq.onsuccess = () => {
      const radarKeys = Array.isArray(getRadarKeysReq.result)
        ? getRadarKeysReq.result
        : [];
      for (const key of radarKeys) {
        if (key) {
          radarStore.delete(key);
          deletedRadarCount += 1;
        }
      }
      radarBranchDone = true;
      finalizeDeletes();
    };

    const getEntriesReq = entriesIndex.getAll(IDBKeyRange.only(clientId));
    getEntriesReq.onsuccess = () => {
      const clientEntries = Array.isArray(getEntriesReq.result)
        ? getEntriesReq.result
        : [];

      if (clientEntries.length === 0) {
        entriesBranchDone = true;
        finalizeDeletes();
        return;
      }

      let pending = clientEntries.length;
      for (const entry of clientEntries) {
        if (Array.isArray(entry.screenshotIds)) {
          for (const sid of entry.screenshotIds) {
            if (sid) mediaIdsToDelete.add(sid);
          }
        }
        if (entry.audioId) {
          mediaIdsToDelete.add(entry.audioId);
        }

        entryStore.delete(entry.id);
        deletedEntriesCount += 1;

        const mediaKeysReq = mediaEntryIndex.getAllKeys(
          IDBKeyRange.only(entry.id)
        );
        mediaKeysReq.onsuccess = () => {
          const keys = Array.isArray(mediaKeysReq.result)
            ? mediaKeysReq.result
            : [];
          for (const key of keys) {
            if (key) mediaIdsToDelete.add(key);
          }
          pending -= 1;
          if (pending === 0) {
            entriesBranchDone = true;
            finalizeDeletes();
          }
        };
      }
    };
  });
}

/* ==========================================================================
   ENTRIES CRUD
   ========================================================================== */

function normalizeEntry(entry, existing = null) {
  const now = new Date().toISOString();
  const id = String(entry.id || '').trim() || generateId('entry');

  const rawDims = Array.isArray(entry.dimensions) ? entry.dimensions : [];
  const dimensions = [
    ...new Set(rawDims.map((d) => String(d || '').trim()).filter(Boolean)),
  ];

  const rawScreenshots = Array.isArray(entry.screenshotIds)
    ? entry.screenshotIds
    : [];
  const screenshotIds = [
    ...new Set(rawScreenshots.map((s) => String(s || '').trim()).filter(Boolean)),
  ];

  const rawRating = Number(entry.rating);
  const rating =
    rawRating === 1 || rawRating === 2 || rawRating === 3 ? rawRating : 2;

  const rawDuration = Number(entry.audioDurationSec);
  const audioDurationSec =
    Number.isFinite(rawDuration) && rawDuration >= 0
      ? Math.round(rawDuration)
      : 0;

  return {
    id,
    clientId: String(entry.clientId || existing?.clientId || '').trim(),
    competitorName: String(entry.competitorName || '').trim(),
    platform: String(entry.platform || 'facebook').trim() || 'facebook',
    dimensions,
    awarenessStage: String(entry.awarenessStage || '').trim(),
    url: String(entry.url || '').trim(),
    note: String(entry.note || '').trim(),
    transcript: String(entry.transcript || '').trim(),
    screenshotIds,
    audioId: entry.audioId ? String(entry.audioId).trim() : null,
    audioDurationSec: entry.audioId ? audioDurationSec : 0,
    rating,
    createdAt: entry.createdAt || existing?.createdAt || now,
    updatedAt: now,
  };
}

/**
 * Lists entries with optional filters:
 * `{ clientId, competitorName, dimensionId, platform, query }`
 * Returned newest first.
 * @param {object} [filters]
 * @returns {Promise<Array<object>>}
 */
export async function listEntries(filters = {}) {
  const db = await initDB();
  const entries = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ENTRIES, 'readonly');
    const store = tx.objectStore(STORE_ENTRIES);
    let result = [];

    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || new Error('listEntries aborted'));
    tx.onerror = () => reject(tx.error || new Error('listEntries failed'));

    const req =
      filters && filters.clientId
        ? store.index('clientId').getAll(IDBKeyRange.only(filters.clientId))
        : store.getAll();

    req.onsuccess = () => {
      result = Array.isArray(req.result) ? req.result : [];
    };
  });

  let results = entries;

  if (filters && typeof filters === 'object') {
    const compFilter =
      filters.competitorName && filters.competitorName !== 'all'
        ? normalizeSearchText(filters.competitorName)
        : '';
    const dimFilter =
      filters.dimensionId && filters.dimensionId !== 'all'
        ? String(filters.dimensionId).trim()
        : '';
    const platformFilter =
      filters.platform && filters.platform !== 'all'
        ? String(filters.platform).trim().toLowerCase()
        : '';
    const queryNorm = filters.query ? normalizeSearchText(filters.query) : '';

    if (compFilter) {
      results = results.filter(
        (e) => normalizeSearchText(e.competitorName) === compFilter
      );
    }

    if (dimFilter) {
      results = results.filter(
        (e) => Array.isArray(e.dimensions) && e.dimensions.includes(dimFilter)
      );
    }

    if (platformFilter) {
      results = results.filter(
        (e) => String(e.platform || '').trim().toLowerCase() === platformFilter
      );
    }

    if (queryNorm) {
      const tokens = queryNorm.split(' ').filter(Boolean);
      results = results.filter((e) => {
        const dimLabels = (e.dimensions || [])
          .map((id) => {
            const d = getDimensionById(id);
            return d ? `${d.labelAr} ${d.labelEn}` : id;
          })
          .join(' ');
        const haystack = normalizeSearchText(
          [
            e.competitorName,
            e.note,
            e.transcript,
            e.url,
            e.platform,
            e.awarenessStage,
            dimLabels,
          ].join(' ')
        );
        return tokens.every((token) => haystack.includes(token));
      });
    }
  }

  return results.sort((a, b) => {
    const timeA = Date.parse(a.createdAt || '') || 0;
    const timeB = Date.parse(b.createdAt || '') || 0;
    if (timeB !== timeA) return timeB - timeA;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });
}

/**
 * Fetches a single entry by ID.
 * @param {string} id
 * @returns {Promise<object|null>}
 */
export async function getEntry(id) {
  if (!id) return null;
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ENTRIES, 'readonly');
    let result = null;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || new Error('getEntry aborted'));
    tx.onerror = () => reject(tx.error || new Error('getEntry failed'));

    const req = tx.objectStore(STORE_ENTRIES).get(id);
    req.onsuccess = () => {
      result = req.result || null;
    };
  });
}

/**
 * Creates or updates an analysis entry.
 * Automatically links referenced media blobs to `entry.id` and cleans up
 * any media blobs detached during an edit.
 * @param {object} entry
 * @returns {Promise<object>}
 */
export async function saveEntry(entry) {
  if (!entry || typeof entry !== 'object') {
    throw new Error('Entry object is required.');
  }

  const db = await initDB();
  const incomingId = String(entry.id || '').trim();

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_ENTRIES, STORE_MEDIA], 'readwrite');
    const entryStore = tx.objectStore(STORE_ENTRIES);
    const mediaStore = tx.objectStore(STORE_MEDIA);
    let savedRecord = null;

    tx.oncomplete = () => resolve(savedRecord);
    tx.onabort = () => reject(tx.error || new Error('saveEntry aborted'));
    tx.onerror = () => reject(tx.error || new Error('saveEntry failed'));

    const writeEntryAndSyncMedia = (existing) => {
      savedRecord = normalizeEntry(entry, existing);
      entryStore.put(savedRecord);

      const activeMediaIds = new Set(savedRecord.screenshotIds);
      if (savedRecord.audioId) activeMediaIds.add(savedRecord.audioId);

      // Attach any pre-saved media blobs to this entryId
      for (const mediaId of activeMediaIds) {
        const mediaReq = mediaStore.get(mediaId);
        mediaReq.onsuccess = () => {
          const mediaRec = mediaReq.result || null;
          if (mediaRec && mediaRec.entryId !== savedRecord.id) {
            mediaRec.entryId = savedRecord.id;
            mediaStore.put(mediaRec);
          }
        };
      }

      // Clean up orphaned media removed during edit
      if (existing) {
        const prevMediaIds = new Set(
          Array.isArray(existing.screenshotIds) ? existing.screenshotIds : []
        );
        if (existing.audioId) prevMediaIds.add(existing.audioId);

        for (const prevId of prevMediaIds) {
          if (prevId && !activeMediaIds.has(prevId)) {
            mediaStore.delete(prevId);
          }
        }
      }
    };

    if (incomingId) {
      const getReq = entryStore.get(incomingId);
      getReq.onsuccess = () => writeEntryAndSyncMedia(getReq.result || null);
    } else {
      writeEntryAndSyncMedia(null);
    }
  });
}

/**
 * Deletes an entry and cascades deletion to all associated media blobs.
 * @param {string} entryId
 * @returns {Promise<{ deletedEntryId: string, deletedMediaCount: number }>}
 */
export async function deleteEntry(entryId) {
  if (!entryId) {
    return { deletedEntryId: '', deletedMediaCount: 0 };
  }

  const db = await initDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_ENTRIES, STORE_MEDIA], 'readwrite');
    const entryStore = tx.objectStore(STORE_ENTRIES);
    const mediaStore = tx.objectStore(STORE_MEDIA);
    const mediaIdsToDelete = new Set();

    tx.oncomplete = () =>
      resolve({
        deletedEntryId: entryId,
        deletedMediaCount: mediaIdsToDelete.size,
      });
    tx.onabort = () => reject(tx.error || new Error('deleteEntry aborted'));
    tx.onerror = () => reject(tx.error || new Error('deleteEntry failed'));

    let existing = null;
    let linkedKeys = [];
    let pending = 2;

    const finalize = () => {
      if (existing) {
        if (Array.isArray(existing.screenshotIds)) {
          for (const sid of existing.screenshotIds) {
            if (sid) mediaIdsToDelete.add(sid);
          }
        }
        if (existing.audioId) {
          mediaIdsToDelete.add(existing.audioId);
        }
      }
      for (const key of linkedKeys) {
        if (key) mediaIdsToDelete.add(key);
      }
      for (const mediaId of mediaIdsToDelete) {
        mediaStore.delete(mediaId);
      }
      entryStore.delete(entryId);
    };

    const getEntryReq = entryStore.get(entryId);
    getEntryReq.onsuccess = () => {
      existing = getEntryReq.result || null;
      pending -= 1;
      if (pending === 0) finalize();
    };

    const getMediaKeysReq = mediaStore
      .index('entryId')
      .getAllKeys(IDBKeyRange.only(entryId));
    getMediaKeysReq.onsuccess = () => {
      linkedKeys = Array.isArray(getMediaKeysReq.result)
        ? getMediaKeysReq.result
        : [];
      pending -= 1;
      if (pending === 0) finalize();
    };
  });
}

/* ==========================================================================
   RADAR SIGNALS CRUD & ONE-TIME STARTER SEEDING (v2)
   ========================================================================== */

function normalizeRadarSignal(signal, existing = null, options = {}) {
  const { preserveUpdatedAt = false } = options;
  const now = new Date().toISOString();
  const id = String(signal.id || existing?.id || '').trim() || generateId('radar');

  const pickField = (key, fallback = '') => {
    if (signal[key] !== undefined) return String(signal[key] || '').trim();
    if (existing && existing[key] !== undefined) {
      return String(existing[key] || '').trim();
    }
    return fallback;
  };

  const rawUrgency = pickField('urgency', 'soon').toLowerCase();
  const urgency = VALID_RADAR_URGENCIES.has(rawUrgency) ? rawUrgency : 'soon';

  const rawStatus = pickField('status', 'new').toLowerCase();
  const status = VALID_RADAR_STATUSES.has(rawStatus) ? rawStatus : 'new';

  const rawChannel = pickField('channelId', 'radar_marketing');
  const channelId = rawChannel || 'radar_marketing';

  const incomingSixPs =
    signal.sixPs && typeof signal.sixPs === 'object' ? signal.sixPs : null;
  const existingSixPs =
    existing?.sixPs && typeof existing.sixPs === 'object' ? existing.sixPs : {};

  const pickSixP = (key) => {
    if (incomingSixPs && incomingSixPs[key] !== undefined) {
      return String(incomingSixPs[key] || '').trim();
    }
    return String(existingSixPs[key] || '').trim();
  };

  const sixPs = {
    purpose: pickSixP('purpose'),
    person: pickSixP('person'),
    point: pickSixP('point'),
    valueTrigger: pickSixP('valueTrigger'),
  };

  return {
    id,
    clientId: pickField('clientId', ''),
    title: pickField('title', ''),
    channelId,
    source: pickField('source', ''),
    url: pickField('url', ''),
    angle: pickField('angle', ''),
    urgency,
    sixPs,
    targetSeries: pickField('targetSeries', ''),
    status,
    note: pickField('note', ''),
    createdAt: signal.createdAt || existing?.createdAt || now,
    updatedAt: preserveUpdatedAt
      ? signal.updatedAt || existing?.updatedAt || now
      : now,
  };
}

/**
 * Seeds starter Radar 6Ps templates ONLY once if `radar_signals` store is empty
 * and `localStorage.getItem('mastara_radar_seeded')` is not set.
 * @param {Array<object>} [starterSignals=RADAR_STARTER_SIGNALS]
 * @returns {Promise<{ seeded: boolean, inserted: number }>}
 */
export async function seedStarterRadarSignals(
  starterSignals = RADAR_STARTER_SIGNALS
) {
  if (safeLocalStorageGet(RADAR_SEEDED_STORAGE_KEY)) {
    return { seeded: false, inserted: 0 };
  }

  const templates = Array.isArray(starterSignals)
    ? starterSignals.filter((s) => s && typeof s === 'object' && s.title)
    : [];

  if (templates.length === 0) {
    return { seeded: false, inserted: 0 };
  }

  const db = await initDB();

  const result = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RADAR_SIGNALS, 'readwrite');
    const store = tx.objectStore(STORE_RADAR_SIGNALS);
    let inserted = 0;
    let existingCount = 0;

    tx.oncomplete = () => resolve({ inserted, existingCount });
    tx.onabort = () =>
      reject(tx.error || new Error('seedStarterRadarSignals aborted'));
    tx.onerror = () =>
      reject(tx.error || new Error('seedStarterRadarSignals failed'));

    const countReq = store.count();
    countReq.onsuccess = () => {
      existingCount = Number(countReq.result || 0);
      if (existingCount > 0) {
        return;
      }

      for (const tpl of templates) {
        const record = normalizeRadarSignal(tpl, null, {
          preserveUpdatedAt: true,
        });
        store.put(record);
        inserted += 1;
      }
    };
  });

  if (result.inserted > 0 || result.existingCount > 0) {
    safeLocalStorageSet(RADAR_SEEDED_STORAGE_KEY, '1');
  }

  return {
    seeded: result.inserted > 0,
    inserted: result.inserted,
  };
}

/**
 * Lists radar signals with optional filters:
 * `{ clientId, channelId, urgency, status, query }`
 * Returned newest first.
 * @param {object} [filters]
 * @returns {Promise<Array<object>>}
 */
export async function listRadarSignals(filters = {}) {
  const db = await initDB();
  const safeFilters = filters && typeof filters === 'object' ? filters : {};

  const clientFilter =
    safeFilters.clientId && safeFilters.clientId !== 'all'
      ? String(safeFilters.clientId).trim()
      : '';
  const channelFilter =
    safeFilters.channelId && safeFilters.channelId !== 'all'
      ? String(safeFilters.channelId).trim()
      : '';
  const urgencyFilter =
    safeFilters.urgency && safeFilters.urgency !== 'all'
      ? String(safeFilters.urgency).trim().toLowerCase()
      : '';
  const statusFilter =
    safeFilters.status && safeFilters.status !== 'all'
      ? String(safeFilters.status).trim().toLowerCase()
      : '';
  const queryNorm = safeFilters.query
    ? normalizeSearchText(safeFilters.query)
    : '';

  const signals = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RADAR_SIGNALS, 'readonly');
    const store = tx.objectStore(STORE_RADAR_SIGNALS);
    let result = [];

    tx.oncomplete = () => resolve(result);
    tx.onabort = () =>
      reject(tx.error || new Error('listRadarSignals aborted'));
    tx.onerror = () =>
      reject(tx.error || new Error('listRadarSignals failed'));

    let req;
    if (clientFilter) {
      req = store.index('clientId').getAll(IDBKeyRange.only(clientFilter));
    } else if (channelFilter) {
      req = store.index('channelId').getAll(IDBKeyRange.only(channelFilter));
    } else {
      req = store.getAll();
    }

    req.onsuccess = () => {
      result = Array.isArray(req.result) ? req.result : [];
    };
  });

  let results = signals;

  if (clientFilter) {
    results = results.filter((s) => String(s.clientId || '').trim() === clientFilter);
  }

  if (channelFilter) {
    results = results.filter((s) => String(s.channelId || '').trim() === channelFilter);
  }

  if (urgencyFilter) {
    results = results.filter(
      (s) => String(s.urgency || '').trim().toLowerCase() === urgencyFilter
    );
  }

  if (statusFilter) {
    results = results.filter(
      (s) => String(s.status || '').trim().toLowerCase() === statusFilter
    );
  }

  if (queryNorm) {
    const tokens = queryNorm.split(' ').filter(Boolean);
    results = results.filter((s) => {
      const ch = getRadarChannelById(s.channelId);
      const urg = getRadarUrgencyById(s.urgency);
      const six = s.sixPs && typeof s.sixPs === 'object' ? s.sixPs : {};
      const haystack = normalizeSearchText(
        [
          s.title,
          s.source,
          s.url,
          s.angle,
          s.note,
          s.targetSeries,
          s.status,
          ch?.labelAr || s.channelId,
          urg?.labelAr || s.urgency,
          six.purpose,
          six.person,
          six.point,
          six.valueTrigger,
        ].join(' ')
      );
      return tokens.every((token) => haystack.includes(token));
    });
  }

  return results.sort((a, b) => {
    const timeA = Date.parse(a.createdAt || '') || 0;
    const timeB = Date.parse(b.createdAt || '') || 0;
    if (timeB !== timeA) return timeB - timeA;
    const updA = Date.parse(a.updatedAt || '') || 0;
    const updB = Date.parse(b.updatedAt || '') || 0;
    if (updB !== updA) return updB - updA;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });
}

/**
 * Fetches a single radar signal by ID.
 * @param {string} id
 * @returns {Promise<object|null>}
 */
export async function getRadarSignal(id) {
  if (!id) return null;
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RADAR_SIGNALS, 'readonly');
    let result = null;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || new Error('getRadarSignal aborted'));
    tx.onerror = () => reject(tx.error || new Error('getRadarSignal failed'));

    const req = tx.objectStore(STORE_RADAR_SIGNALS).get(id);
    req.onsuccess = () => {
      result = req.result || null;
    };
  });
}

/**
 * Creates or updates a radar signal.
 * Supports both full saves and partial updates (e.g. toggling status on an existing ID).
 * @param {object} signal
 * @returns {Promise<object>}
 */
export async function saveRadarSignal(signal) {
  if (!signal || typeof signal !== 'object') {
    throw new Error('Radar signal object is required.');
  }

  const db = await initDB();
  const incomingId = String(signal.id || '').trim();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RADAR_SIGNALS, 'readwrite');
    const store = tx.objectStore(STORE_RADAR_SIGNALS);
    let savedRecord = null;
    let validationError = null;

    tx.oncomplete = () => {
      if (validationError) {
        reject(validationError);
      } else {
        resolve(savedRecord);
      }
    };
    tx.onabort = () =>
      reject(validationError || tx.error || new Error('saveRadarSignal aborted'));
    tx.onerror = () => reject(tx.error || new Error('saveRadarSignal failed'));

    const writeRecord = (existing) => {
      const normalized = normalizeRadarSignal(signal, existing);
      if (!normalized.title) {
        validationError = new Error('Radar signal title cannot be empty.');
        try {
          tx.abort();
        } catch {
          // ignore
        }
        return;
      }
      savedRecord = normalized;
      store.put(savedRecord);
    };

    if (incomingId) {
      const getReq = store.get(incomingId);
      getReq.onsuccess = () => writeRecord(getReq.result || null);
    } else {
      writeRecord(null);
    }
  });
}

/**
 * Deletes a single radar signal by ID.
 * @param {string} id
 * @returns {Promise<{ deletedRadarId: string }>}
 */
export async function deleteRadarSignal(id) {
  if (!id) return { deletedRadarId: '' };
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RADAR_SIGNALS, 'readwrite');
    tx.oncomplete = () => resolve({ deletedRadarId: id });
    tx.onabort = () =>
      reject(tx.error || new Error('deleteRadarSignal aborted'));
    tx.onerror = () =>
      reject(tx.error || new Error('deleteRadarSignal failed'));
    tx.objectStore(STORE_RADAR_SIGNALS).delete(id);
  });
}

/* ==========================================================================
   MEDIA BLOBS STORAGE
   ========================================================================== */

/**
 * Stores an image or audio Blob in IndexedDB and returns its generated media `id`.
 * @param {string} entryId
 * @param {'image'|'audio'} type
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
export async function saveMediaBlob(entryId, type, blob) {
  if (!(blob instanceof Blob)) {
    throw new Error('A valid Blob or File is required for saveMediaBlob.');
  }

  const normalizedType =
    type === 'audio' || (type !== 'image' && blob.type.startsWith('audio/'))
      ? 'audio'
      : 'image';

  const mimeType =
    blob.type || (normalizedType === 'audio' ? 'audio/webm' : 'image/jpeg');

  const id = generateId('media');
  const record = {
    id,
    entryId: String(entryId || '').trim(),
    type: normalizedType,
    mimeType,
    blob,
    size: Number(blob.size) || 0,
    createdAt: new Date().toISOString(),
  };

  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.oncomplete = () => resolve(id);
    tx.onabort = () => reject(tx.error || new Error('saveMediaBlob aborted'));
    tx.onerror = () => reject(tx.error || new Error('saveMediaBlob failed'));
    tx.objectStore(STORE_MEDIA).put(record);
  });
}

/**
 * Retrieves a single media record by ID:
 * `{ id, entryId, type, mimeType, blob, size, createdAt }`.
 * @param {string} mediaId
 * @returns {Promise<object|null>}
 */
export async function getMediaBlob(mediaId) {
  if (!mediaId) return null;
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readonly');
    let result = null;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || new Error('getMediaBlob aborted'));
    tx.onerror = () => reject(tx.error || new Error('getMediaBlob failed'));

    const req = tx.objectStore(STORE_MEDIA).get(mediaId);
    req.onsuccess = () => {
      result = req.result || null;
    };
  });
}

/**
 * Deletes a single media blob by ID.
 * @param {string} mediaId
 * @returns {Promise<void>}
 */
export async function deleteMediaBlob(mediaId) {
  if (!mediaId) return;
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('deleteMediaBlob aborted'));
    tx.onerror = () => reject(tx.error || new Error('deleteMediaBlob failed'));
    tx.objectStore(STORE_MEDIA).delete(mediaId);
  });
}

/**
 * Retrieves all screenshots and the voice note attached to an entry.
 * Preserves the ordering in `entry.screenshotIds` when available.
 * @param {string} entryId
 * @returns {Promise<{ screenshots: Array<object>, audio: object|null }>}
 */
export async function getEntryMedia(entryId) {
  if (!entryId) return { screenshots: [], audio: null };

  const db = await initDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_ENTRIES, STORE_MEDIA], 'readonly');
    const entryStore = tx.objectStore(STORE_ENTRIES);
    const mediaStore = tx.objectStore(STORE_MEDIA);

    let finalResult = { screenshots: [], audio: null };
    tx.oncomplete = () => resolve(finalResult);
    tx.onabort = () => reject(tx.error || new Error('getEntryMedia aborted'));
    tx.onerror = () => reject(tx.error || new Error('getEntryMedia failed'));

    let entry = null;
    let indexedMedia = [];
    let pending = 2;

    const buildOutput = (byId) => {
      const screenshots = [];
      const seenScreenshots = new Set();

      if (entry && Array.isArray(entry.screenshotIds)) {
        for (const sid of entry.screenshotIds) {
          const rec = byId.get(sid);
          if (rec && rec.type === 'image' && !seenScreenshots.has(rec.id)) {
            screenshots.push(rec);
            seenScreenshots.add(rec.id);
          }
        }
      }

      for (const rec of byId.values()) {
        if (rec.type === 'image' && !seenScreenshots.has(rec.id)) {
          screenshots.push(rec);
          seenScreenshots.add(rec.id);
        }
      }

      let audio = null;
      if (entry && entry.audioId && byId.has(entry.audioId)) {
        audio = byId.get(entry.audioId);
      } else {
        for (const rec of byId.values()) {
          if (rec.type === 'audio') {
            audio = rec;
            break;
          }
        }
      }

      finalResult = { screenshots, audio };
    };

    const reconcile = () => {
      const byId = new Map();
      for (const item of indexedMedia) {
        if (item && item.id) byId.set(item.id, item);
      }

      const missingIds = [];
      if (entry) {
        for (const sid of entry.screenshotIds || []) {
          if (sid && !byId.has(sid)) missingIds.push(sid);
        }
        if (entry.audioId && !byId.has(entry.audioId)) {
          missingIds.push(entry.audioId);
        }
      }

      if (missingIds.length === 0) {
        buildOutput(byId);
        return;
      }

      let missingPending = missingIds.length;
      for (const mid of missingIds) {
        const req = mediaStore.get(mid);
        req.onsuccess = () => {
          const rec = req.result || null;
          if (rec && rec.id) byId.set(rec.id, rec);
          missingPending -= 1;
          if (missingPending === 0) {
            buildOutput(byId);
          }
        };
      }
    };

    const entryReq = entryStore.get(entryId);
    entryReq.onsuccess = () => {
      entry = entryReq.result || null;
      pending -= 1;
      if (pending === 0) reconcile();
    };

    const mediaReq = mediaStore
      .index('entryId')
      .getAll(IDBKeyRange.only(entryId));
    mediaReq.onsuccess = () => {
      indexedMedia = Array.isArray(mediaReq.result) ? mediaReq.result : [];
      pending -= 1;
      if (pending === 0) reconcile();
    };
  });
}

/* ==========================================================================
   IMAGE COMPRESSION (MOBILE-FRIENDLY)
   ========================================================================== */

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => resolve(blob || null), mimeType, quality);
  });
}

function loadImageElement(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err || new Error('Failed to decode image.'));
    };
    img.src = url;
  });
}

/**
 * Compresses & resizes a screenshot File/Blob so mobile IndexedDB stays fast & light.
 * Falls back gracefully to the original File/Blob if decoding fails.
 * @param {File|Blob} file
 * @param {number} [maxEdge=1280]
 * @param {number} [quality=0.8]
 * @returns {Promise<Blob>}
 */
export async function compressImageFile(file, maxEdge = 1280, quality = 0.8) {
  if (!(file instanceof Blob)) {
    throw new Error('compressImageFile expects a File or Blob.');
  }

  if (typeof document === 'undefined') {
    return file;
  }

  let source = null;
  let srcWidth = 0;
  let srcHeight = 0;
  let closeBitmap = false;

  try {
    if (typeof createImageBitmap === 'function') {
      source = await createImageBitmap(file);
      srcWidth = source.width;
      srcHeight = source.height;
      closeBitmap = true;
    } else {
      source = await loadImageElement(file);
      srcWidth = source.naturalWidth || source.width;
      srcHeight = source.naturalHeight || source.height;
    }

    if (!srcWidth || !srcHeight) {
      return file;
    }

    const scale = Math.min(1, maxEdge / Math.max(srcWidth, srcHeight));
    const targetW = Math.max(1, Math.round(srcWidth * scale));
    const targetH = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    // Fill background so transparent PNGs never turn black if encoded to JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(source, 0, 0, targetW, targetH);

    // Prefer WebP only when the browser genuinely encodes image/webp (Safari fallback guard)
    let compressed = await canvasToBlob(canvas, 'image/webp', quality);
    if (!compressed || compressed.type !== 'image/webp') {
      compressed = await canvasToBlob(canvas, 'image/jpeg', quality);
    }

    if (!compressed) {
      return file;
    }

    if (scale === 1 && file.size > 0 && compressed.size > file.size) {
      return file;
    }

    return compressed;
  } catch {
    return file;
  } finally {
    if (closeBitmap && source && typeof source.close === 'function') {
      source.close();
    }
  }
}

/* ==========================================================================
   SOP COVERAGE ANALYTICS
   ========================================================================== */

/**
 * Computes SOP Dimension coverage across a list of entries.
 * Synchronous (also safe to `await`).
 * @param {Array<object>} entries
 * @returns {{ coveredIds: string[], missingIds: string[], percent: number, countsByDimension: Record<string, number>, coveredCount: number, totalDimensions: number }}
 */
export function computeSopCoverage(entries) {
  const countsByDimension = {};
  for (const dim of SOP_DIMENSIONS) {
    countsByDimension[dim.id] = 0;
  }

  const list = Array.isArray(entries) ? entries : [];
  for (const entry of list) {
    if (!entry || !Array.isArray(entry.dimensions)) continue;
    const seenInEntry = new Set();
    for (const dimId of entry.dimensions) {
      if (
        Object.prototype.hasOwnProperty.call(countsByDimension, dimId) &&
        !seenInEntry.has(dimId)
      ) {
        countsByDimension[dimId] += 1;
        seenInEntry.add(dimId);
      }
    }
  }

  const coveredIds = [];
  const missingIds = [];
  for (const dim of SOP_DIMENSIONS) {
    if (countsByDimension[dim.id] > 0) {
      coveredIds.push(dim.id);
    } else {
      missingIds.push(dim.id);
    }
  }

  const totalDimensions = SOP_DIMENSIONS.length;
  const percent =
    totalDimensions > 0
      ? Math.round((coveredIds.length / totalDimensions) * 100)
      : 0;

  return {
    coveredIds,
    missingIds,
    percent,
    countsByDimension,
    coveredCount: coveredIds.length,
    totalDimensions,
  };
}

/* ==========================================================================
   PORTABLE FULL BACKUP (JSON + BASE64 MEDIA + RADAR SIGNALS)
   ========================================================================== */

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () =>
      reject(reader.error || new Error('Failed to serialize media blob.'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl, fallbackMime = 'application/octet-stream') {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    throw new Error('Invalid media dataUrl in backup payload.');
  }
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Malformed dataUrl in backup payload.');
  }

  const header = dataUrl.slice(5, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const isBase64 = header.includes(';base64');
  const mimeMatch = header.split(';')[0];
  const mimeType = mimeMatch || fallbackMime;

  if (isBase64) {
    const binary = atob(body);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  }

  const decoded = decodeURIComponent(body);
  return new Blob([decoded], { type: mimeType });
}

/**
 * Exports all clients, entries, media (serialized as base64 Data URLs),
 * and radar signals into a portable v2 JSON string.
 * @returns {Promise<string>}
 */
export async function exportFullBackupJSON() {
  const db = await initDB();

  const snapshot = await new Promise((resolve, reject) => {
    const tx = db.transaction(
      [STORE_CLIENTS, STORE_ENTRIES, STORE_MEDIA, STORE_RADAR_SIGNALS],
      'readonly'
    );
    let clients = [];
    let entries = [];
    let mediaRecords = [];
    let radarSignals = [];

    tx.oncomplete = () =>
      resolve({ clients, entries, mediaRecords, radarSignals });
    tx.onabort = () =>
      reject(tx.error || new Error('exportFullBackupJSON aborted'));
    tx.onerror = () =>
      reject(tx.error || new Error('exportFullBackupJSON failed'));

    const cReq = tx.objectStore(STORE_CLIENTS).getAll();
    cReq.onsuccess = () => {
      clients = Array.isArray(cReq.result) ? cReq.result : [];
    };

    const eReq = tx.objectStore(STORE_ENTRIES).getAll();
    eReq.onsuccess = () => {
      entries = Array.isArray(eReq.result) ? eReq.result : [];
    };

    const mReq = tx.objectStore(STORE_MEDIA).getAll();
    mReq.onsuccess = () => {
      mediaRecords = Array.isArray(mReq.result) ? mReq.result : [];
    };

    const rReq = tx.objectStore(STORE_RADAR_SIGNALS).getAll();
    rReq.onsuccess = () => {
      radarSignals = Array.isArray(rReq.result) ? rReq.result : [];
    };
  });

  const serializedMedia = [];
  for (const rec of snapshot.mediaRecords) {
    if (!rec || !rec.id || !(rec.blob instanceof Blob)) continue;
    const dataUrl = await blobToDataUrl(rec.blob);
    serializedMedia.push({
      id: rec.id,
      entryId: rec.entryId || '',
      type: rec.type || 'image',
      mimeType: rec.mimeType || rec.blob.type || 'application/octet-stream',
      size: rec.size || rec.blob.size || 0,
      createdAt: rec.createdAt || new Date().toISOString(),
      dataUrl,
    });
  }

  const payload = {
    app: 'MastaraElWarsha',
    schemaVersion: DB_VERSION,
    exportedAt: new Date().toISOString(),
    counts: {
      clients: snapshot.clients.length,
      entries: snapshot.entries.length,
      media: serializedMedia.length,
      radar_signals: snapshot.radarSignals.length,
    },
    clients: snapshot.clients,
    entries: snapshot.entries,
    media: serializedMedia,
    radar_signals: snapshot.radarSignals,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Validates and imports a full JSON backup exported by `exportFullBackupJSON()`.
 * Fully backward-compatible with v1 backup JSON files lacking `radar_signals`.
 * @param {string} jsonText
 * @param {'merge'|'replace'} [mode='merge']
 * @returns {Promise<{ mode: string, importedClients: number, importedEntries: number, importedMedia: number, importedRadarSignals: number }>}
 */
export async function importFullBackupJSON(jsonText, mode = 'merge') {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    throw new Error('ملف النسخة الاحتياطية فاضي أو غير صالح');
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error(
      'تعذر قراءة ملف JSON — تأكد إنه نسخة احتياطية سليمة من مسطرة الورشة'
    );
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.clients) ||
    !Array.isArray(parsed.entries)
  ) {
    throw new Error('هيكل النسخة الاحتياطية غير مطابق لبيانات مسطرة الورشة');
  }

  const importMode = mode === 'replace' ? 'replace' : 'merge';

  // Prepare & decode all records BEFORE opening the IndexedDB transaction
  const preparedClients = [];
  for (const rawClient of parsed.clients) {
    if (!rawClient || typeof rawClient !== 'object') continue;
    const name = String(rawClient.name || '').trim();
    if (!name) continue;
    preparedClients.push(
      normalizeClientRecord(rawClient, null, { preserveUpdatedAt: true })
    );
  }

  const preparedEntries = [];
  for (const rawEntry of parsed.entries) {
    if (!rawEntry || typeof rawEntry !== 'object') continue;
    const normalized = normalizeEntry(rawEntry);
    if (rawEntry.updatedAt) normalized.updatedAt = rawEntry.updatedAt;
    preparedEntries.push(normalized);
  }

  const preparedMedia = [];
  const rawMediaList = Array.isArray(parsed.media) ? parsed.media : [];
  for (const rawMedia of rawMediaList) {
    if (
      !rawMedia ||
      typeof rawMedia !== 'object' ||
      !rawMedia.id ||
      !rawMedia.dataUrl
    ) {
      continue;
    }
    const blob = dataUrlToBlob(
      rawMedia.dataUrl,
      rawMedia.mimeType || 'application/octet-stream'
    );
    preparedMedia.push({
      id: String(rawMedia.id).trim(),
      entryId: String(rawMedia.entryId || '').trim(),
      type: rawMedia.type === 'audio' ? 'audio' : 'image',
      mimeType: rawMedia.mimeType || blob.type || 'application/octet-stream',
      blob,
      size: blob.size || Number(rawMedia.size) || 0,
      createdAt: rawMedia.createdAt || new Date().toISOString(),
    });
  }

  const preparedRadarSignals = [];
  const rawRadarList = Array.isArray(parsed.radar_signals)
    ? parsed.radar_signals
    : Array.isArray(parsed.radarSignals)
    ? parsed.radarSignals
    : [];
  for (const rawRadar of rawRadarList) {
    if (!rawRadar || typeof rawRadar !== 'object') continue;
    const normalized = normalizeRadarSignal(rawRadar, null, {
      preserveUpdatedAt: true,
    });
    if (!normalized.title) continue;
    preparedRadarSignals.push(normalized);
  }

  const db = await initDB();

  const summary = await new Promise((resolve, reject) => {
    const tx = db.transaction(
      [STORE_CLIENTS, STORE_ENTRIES, STORE_MEDIA, STORE_RADAR_SIGNALS],
      'readwrite'
    );
    const clientStore = tx.objectStore(STORE_CLIENTS);
    const entryStore = tx.objectStore(STORE_ENTRIES);
    const mediaStore = tx.objectStore(STORE_MEDIA);
    const radarStore = tx.objectStore(STORE_RADAR_SIGNALS);

    tx.oncomplete = () =>
      resolve({
        mode: importMode,
        importedClients: preparedClients.length,
        importedEntries: preparedEntries.length,
        importedMedia: preparedMedia.length,
        importedRadarSignals: preparedRadarSignals.length,
      });
    tx.onabort = () =>
      reject(tx.error || new Error('importFullBackupJSON aborted'));
    tx.onerror = () =>
      reject(tx.error || new Error('importFullBackupJSON failed'));

    if (importMode === 'replace') {
      clientStore.clear();
      entryStore.clear();
      mediaStore.clear();
      radarStore.clear();
    }

    for (const client of preparedClients) {
      clientStore.put(client);
    }
    for (const entry of preparedEntries) {
      entryStore.put(entry);
    }
    for (const media of preparedMedia) {
      mediaStore.put(media);
    }
    for (const signal of preparedRadarSignals) {
      radarStore.put(signal);
    }
  });

  if (preparedRadarSignals.length > 0) {
    safeLocalStorageSet(RADAR_SEEDED_STORAGE_KEY, '1');
  }

  return summary;
}
