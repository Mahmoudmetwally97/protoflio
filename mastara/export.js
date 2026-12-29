/**
 * مسطرة الورشة — Hoda OS Markdown Dossier, Notion CSV & Mobile Export Utilities
 * Pure ES module (zero external dependencies)
 */

import {
  SOP_DIMENSIONS,
  getDimensionById,
  getPlatformById,
  getAwarenessStageById,
} from './sop-schema.js';
import { computeSopCoverage } from './db.js';

function formatDateTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return String(isoString);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function formatDuration(sec) {
  const total = Math.max(0, Math.round(Number(sec) || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatRating(rating) {
  const r = Number(rating);
  if (r === 3) return 'أولوية قصوى — 3/3';
  if (r === 1) return 'مرجع خفيف — 1/3';
  return 'مهم — 2/3';
}

function formatDimensionTag(dimId) {
  const dim = getDimensionById(dimId);
  return dim ? `${dim.labelAr} · ${dim.labelEn}` : String(dimId);
}

/**
 * Generates a crisp, structured Arabic/English Markdown Analysis Dossier
 * ready to paste straight into Hoda OS or Gemini.
 *
 * @param {object} client
 * @param {Array<object>} entries
 * @param {object} [options]
 * @param {boolean} [options.includePromptHeader=true]
 * @param {boolean} [options.includeDimensionMatrix=true]
 * @param {Date|string} [options.generatedAt]
 * @returns {string}
 */
export function buildHodaMarkdown(client, entries, options = {}) {
  const {
    includePromptHeader = true,
    includeDimensionMatrix = true,
    generatedAt = new Date(),
  } = options;

  const safeClient = client && typeof client === 'object' ? client : {};
  const clientName = safeClient.name || 'عميل بدون اسم';
  const clientNiche = safeClient.niche || 'غير محدد';
  const safeEntries = Array.isArray(entries) ? entries : [];
  const coverage = computeSopCoverage(safeEntries);
  const exportTimestamp = formatDateTime(
    generatedAt instanceof Date ? generatedAt.toISOString() : generatedAt
  );

  // Collect unique competitors across client profile & entries
  const competitorGroups = new Map();
  for (const entry of safeEntries) {
    const compName = String(entry.competitorName || '').trim() || 'ملاحظات عامة للبراند';
    if (!competitorGroups.has(compName)) {
      competitorGroups.set(compName, []);
    }
    competitorGroups.get(compName).push(entry);
  }

  const knownCompetitors = new Set(
    (Array.isArray(safeClient.competitors) ? safeClient.competitors : [])
      .map((c) => String(c || '').trim())
      .filter(Boolean)
  );
  for (const key of competitorGroups.keys()) {
    if (key !== 'ملاحظات عامة للبراند') knownCompetitors.add(key);
  }

  const lines = [];

  if (includePromptHeader) {
    lines.push('<!-- HODA OS / GEMINI BRIEFING HEADER -->');
    lines.push(
      '> **تعليمات لـ Hoda OS / Gemini:** الملف ده رصد ميداني حقيقي متجمّع من موبايل محمود متولي بأداة **مسطرة الورشة**. اشتغل على البيانات والملاحظات الموثقة تحت فقط — ممنوع اختراع أرقام أو عروض أو شرائح غير موجودة في الرصد. المطلوب بعد قراءة الملف: 1) استخراج أهم 3 فجوات سوقية قابلة للاستغلال فوراً، 2) صياغة زوايا محتوى وهوكات مبنية على كلام الزبون الحرفي، 3) تحديد أهم الاعتراضات وكيفية كسرها، 4) تنبيهي لأي بُعد ناقص في تغطية SOP.'
    );
    lines.push('');
  }

  lines.push(`# ملف تحليل مسطرة الورشة — ${clientName}`);
  lines.push('');
  lines.push(`- **العميل / المشروع:** ${clientName}`);
  lines.push(`- **المجال / Niche:** ${clientNiche}`);
  lines.push(`- **تاريخ التصدير:** ${exportTimestamp}`);
  lines.push(`- **إجمالي الملاحظات المرصودة:** ${safeEntries.length}`);
  lines.push(
    `- **المنافسين المرصودين:** ${
      knownCompetitors.size > 0 ? [...knownCompetitors].join(' · ') : 'لا يوجد منافسين مضافين بعد'
    }`
  );
  lines.push(
    `- **تغطية مسطرة SOP:** **${coverage.percent}%** — ${coverage.coveredCount} من ${coverage.totalDimensions} أبعاد`
  );
  lines.push('');

  // SOP Coverage Summary & Gaps
  lines.push('## 1. ملخص تغطية أبعاد SOP والفجوات');
  lines.push('');

  if (coverage.coveredIds.length > 0) {
    lines.push('### أبعاد تم رصدها');
    for (const dimId of coverage.coveredIds) {
      const dim = getDimensionById(dimId);
      const count = coverage.countsByDimension[dimId] || 0;
      lines.push(
        `- **${dim ? `${dim.labelAr} · ${dim.labelEn}` : dimId}:** ${count} ملاحظة`
      );
    }
    lines.push('');
  }

  if (coverage.missingIds.length > 0) {
    lines.push('### فجوات التحليل — أبعاد لسه محتاجة رصد');
    for (const dimId of coverage.missingIds) {
      const dim = getDimensionById(dimId);
      if (dim) {
        lines.push(`- [ ] **${dim.labelAr} · ${dim.labelEn}** — ${dim.promptHintAr}`);
      } else {
        lines.push(`- [ ] **${dimId}**`);
      }
    }
    lines.push('');
  } else {
    lines.push('- تغطية SOP مكتملة 100% عبر الأبعاد الثمانية.');
    lines.push('');
  }

  // Grouped by Competitor
  lines.push('## 2. الرصد التفصيلي حسب المنافس');
  lines.push('');

  if (safeEntries.length === 0) {
    lines.push('> لا توجد ملاحظات مرصودة لهذا العميل حتى الآن.');
    lines.push('');
  } else {
    for (const [compName, compEntries] of competitorGroups.entries()) {
      const compDimSet = new Set();
      for (const item of compEntries) {
        for (const d of item.dimensions || []) compDimSet.add(d);
      }
      const compDimsText =
        compDimSet.size > 0
          ? [...compDimSet].map((id) => formatDimensionTag(id)).join(' | ')
          : 'بدون تصنيف';

      lines.push(`### المنافس: ${compName} — ${compEntries.length} ملاحظة`);
      lines.push(`- **الأبعاد المغطاة:** ${compDimsText}`);
      lines.push('');

      compEntries.forEach((entry, idx) => {
        const platformObj = getPlatformById(entry.platform);
        const stageObj = getAwarenessStageById(entry.awarenessStage);
        const dimsLine =
          Array.isArray(entry.dimensions) && entry.dimensions.length > 0
            ? entry.dimensions.map((id) => formatDimensionTag(id)).join(' | ')
            : 'غير مصنف';

        lines.push(`#### ملاحظة #${idx + 1} · ${dimsLine}`);
        lines.push(
          `- **المنصة:** ${
            platformObj
              ? `${platformObj.labelAr} · ${platformObj.labelEn}`
              : entry.platform || 'غير محدد'
          }`
        );
        if (stageObj || entry.awarenessStage) {
          lines.push(
            `- **مرحلة الوعي:** ${
              stageObj
                ? `${stageObj.labelEn} · ${stageObj.shortAr}`
                : entry.awarenessStage
            }`
          );
        }
        lines.push(`- **الأولوية:** ${formatRating(entry.rating)}`);
        if (entry.createdAt) {
          lines.push(`- **وقت الرصد:** ${formatDateTime(entry.createdAt)}`);
        }
        if (entry.url) {
          lines.push(`- **الرابط المرجعي:** ${entry.url}`);
        }
        if (entry.note) {
          lines.push(`- **الملاحظة / التشخيص:**`);
          lines.push('');
          for (const noteLine of String(entry.note).split(/\r?\n/)) {
            lines.push(`  > ${noteLine}`);
          }
          lines.push('');
        }
        if (entry.transcript) {
          lines.push(`- **تفريغ الملاحظة الصوتية:**`);
          lines.push('');
          for (const tLine of String(entry.transcript).split(/\r?\n/)) {
            lines.push(`  > ${tLine}`);
          }
          lines.push('');
        }

        const shotsCount = Array.isArray(entry.screenshotIds)
          ? entry.screenshotIds.length
          : 0;
        const attachments = [];
        if (shotsCount > 0) attachments.push(`${shotsCount} سكرين شوت محفوظ محلياً`);
        if (entry.audioId) {
          const durText = entry.audioDurationSec
            ? ` · مدة ${formatDuration(entry.audioDurationSec)}`
            : '';
          attachments.push(`تسجيل صوتي محفوظ محلياً${durText}`);
        }
        if (attachments.length > 0) {
          lines.push(`- **المرفقات:** ${attachments.join(' + ')}`);
        }

        lines.push('');
      });
    }
  }

  // Grouped by SOP Dimension
  if (includeDimensionMatrix) {
    lines.push('## 3. تجميع الرصد حسب أبعاد SOP الثمانية');
    lines.push('');

    for (const dim of SOP_DIMENSIONS) {
      const dimEntries = safeEntries.filter(
        (e) => Array.isArray(e.dimensions) && e.dimensions.includes(dim.id)
      );
      lines.push(`### ${dim.labelAr} · ${dim.labelEn} — ${dimEntries.length}`);
      if (dimEntries.length === 0) {
        lines.push(`- لم يتم رصد ملاحظات في هذا البُعد بعد.`);
      } else {
        for (const entry of dimEntries) {
          const comp = entry.competitorName || 'عام';
          const snippet = (entry.note || entry.transcript || entry.url || 'مرفق بدون نص')
            .replace(/\s+/g, ' ')
            .trim();
          const urlPart = entry.url && snippet !== entry.url ? ` — ${entry.url}` : '';
          lines.push(`- **[${comp}]** ${snippet}${urlPart}`);
        }
      }
      lines.push('');
    }
  }

  return lines.join('\n').trim() + '\n';
}

/* ==========================================================================
   NOTION-READY RFC-4180 CSV EXPORT (WITH UTF-8 BOM)
   ========================================================================== */

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates a UTF-8 BOM RFC-4180 CSV string tailored for Notion & Excel import.
 * Columns:
 * Client,Competitor,Dimensions,Platform,Awareness,Note,VoiceTranscript,URL,ScreenshotsCount,HasAudio,CreatedAt
 *
 * @param {object} client
 * @param {Array<object>} entries
 * @returns {string}
 */
export function buildNotionCSV(client, entries) {
  const headers = [
    'Client',
    'Competitor',
    'Dimensions',
    'Platform',
    'Awareness',
    'Note',
    'VoiceTranscript',
    'URL',
    'ScreenshotsCount',
    'HasAudio',
    'CreatedAt',
  ];

  const clientName = client && client.name ? String(client.name) : '';
  const safeEntries = Array.isArray(entries) ? entries : [];

  const rows = [headers.map(escapeCsvCell).join(',')];

  for (const entry of safeEntries) {
    const dimsText = Array.isArray(entry.dimensions)
      ? entry.dimensions
          .map((id) => {
            const dim = getDimensionById(id);
            return dim ? `${dim.labelAr} - ${dim.labelEn}` : id;
          })
          .join(' | ')
      : '';

    const platformObj = getPlatformById(entry.platform);
    const platformText = platformObj
      ? platformObj.labelEn
      : String(entry.platform || '');

    const stageObj = getAwarenessStageById(entry.awarenessStage);
    const awarenessText = stageObj
      ? `${stageObj.labelEn} - ${stageObj.shortAr}`
      : String(entry.awarenessStage || '');

    const shotsCount = Array.isArray(entry.screenshotIds)
      ? entry.screenshotIds.length
      : 0;

    const row = [
      clientName,
      entry.competitorName || '',
      dimsText,
      platformText,
      awarenessText,
      entry.note || '',
      entry.transcript || '',
      entry.url || '',
      shotsCount,
      entry.audioId ? 'Yes' : 'No',
      entry.createdAt || '',
    ];

    rows.push(row.map(escapeCsvCell).join(','));
  }

  return '\uFEFF' + rows.join('\r\n') + '\r\n';
}

/* ==========================================================================
   FILE DOWNLOAD & CLIPBOARD HELPERS
   ========================================================================== */

/**
 * Produces a clean, cross-OS safe export filename preserving Arabic letters.
 * @param {string} baseName
 * @param {string} extension
 * @returns {string}
 */
export function buildSafeExportFilename(baseName, extension = 'md') {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const cleaned = String(baseName || 'mastara')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const ext = String(extension || 'txt').replace(/^\.+/, '');
  return `mastara-${cleaned || 'workshop'}-${dateStamp}.${ext}`;
}

/**
 * Triggers a client-side file download cleanly on desktop & mobile browsers.
 * @param {string} filename
 * @param {string|Blob} content
 * @param {string} [mimeType='text/plain;charset=utf-8']
 * @returns {boolean}
 */
export function downloadTextFile(
  filename,
  content,
  mimeType = 'text/plain;charset=utf-8'
) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return false;
  }

  const safeName =
    String(filename || 'mastara-export.txt').replace(/[\\/:*?"<>|]+/g, '_') ||
    'mastara-export.txt';

  const resolvedMime =
    mimeType && !/charset=/i.test(mimeType) && /^(text\/|application\/json)/i.test(mimeType)
      ? `${mimeType};charset=utf-8`
      : mimeType || 'text/plain;charset=utf-8';

  const blob =
    content instanceof Blob
      ? content
      : new Blob([String(content ?? '')], { type: resolvedMime });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  anchor.rel = 'noopener';
  anchor.style.position = 'fixed';
  anchor.style.left = '-9999px';
  anchor.style.top = '-9999px';

  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);

  return true;
}

/**
 * Copies text to clipboard using the modern Clipboard API with a resilient
 * textarea fallback for iOS Safari / non-HTTPS mobile contexts.
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyTextToClipboard(text) {
  const value = String(text ?? '');

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';

  document.body.appendChild(textarea);
  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, value.length);
    return Boolean(document.execCommand('copy'));
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}
