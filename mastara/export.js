/**
 * مسطرة الورشة v7 — Guided 3-Step Post Wizard Prompt Builder, Hoda OS Super Prompt,
 * Monthly Content Calendar Prompt, Client Master Brief, Radar Prompt/Digest,
 * Markdown Dossier, Notion CSV & Mobile Export Utilities.
 * Pure ES module (zero external dependencies)
 */

import {
  SOP_DIMENSIONS,
  getDimensionById,
  getPlatformById,
  getAwarenessStageById,
} from './sop-schema.js';
import {
  computeSopCoverage,
  IDEA_STATUS_META,
  IDEA_FORMATS,
} from './db.js';
import {
  MAHMOUD_PROFILE,
  MAHMOUD_THINKING_OS,
  MY_FOLLOWING_AND_INTERESTS,
  WORKSHOP_CHEATSHEET,
  RADAR_URGENCY_LEVELS,
  MAHMOUD_COURSES_AND_TOOLKIT,
  MAHMOUD_DUAL_PERSONA,
  FOLLOWED_VOICE_STYLES,
  getRadarChannelById,
  getRadarUrgencyById,
  getPreloadedClientById,
  getFollowedVoiceStyleById,
  getFrameworkById,
  getMahmoudPersonaById,
} from './mahmoud-vault.js';

const RADAR_STATUS_LABELS_AR = {
  new: 'جديد · جاهز للكتابة',
  written: 'اتكتب · تحت المراجعة',
  published: 'اتنشر',
  archived: 'مؤرشف',
};

const URGENCY_SORT_RANK = {
  hot: 0,
  soon: 1,
  vault: 2,
};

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

function formatRadarStatus(status) {
  const key = String(status || 'new').trim().toLowerCase();
  return RADAR_STATUS_LABELS_AR[key] || status || 'جديد';
}

function formatRadarUrgency(urgency) {
  const obj = getRadarUrgencyById(urgency);
  if (obj) return obj.badgeAr || obj.labelAr;
  return String(urgency || 'موجة 48 ساعة');
}

function formatRadarChannel(channelId) {
  const obj = getRadarChannelById(channelId);
  if (obj) return obj.labelAr;
  return String(channelId || 'قناة رادار عامة');
}

function resolveClientLabel(clientId, clientsMap) {
  const id = String(clientId || '').trim();
  if (!id) return 'عام / بدون عميل محدد';
  if (!clientsMap) return id;

  let found = null;
  if (clientsMap instanceof Map) {
    found = clientsMap.get(id) || null;
  } else if (Array.isArray(clientsMap)) {
    found = clientsMap.find((c) => c && c.id === id) || null;
  } else if (typeof clientsMap === 'object') {
    found = clientsMap[id] || null;
  }

  if (!found) return id;
  if (typeof found === 'string') return found;
  return found.name || id;
}

function findMatchingWorkshopSeries(targetSeriesText) {
  const raw = String(targetSeriesText || '').trim();
  if (!raw || !WORKSHOP_CHEATSHEET || !Array.isArray(WORKSHOP_CHEATSHEET.series)) {
    return null;
  }
  const lower = raw.toLowerCase();
  return (
    WORKSHOP_CHEATSHEET.series.find(
      (s) =>
        raw.includes(s.tag) ||
        lower.includes(String(s.id || '').toLowerCase()) ||
        raw.includes(s.titleAr)
    ) || null
  );
}

function appendMultilineBlockquote(lines, text, indent = '  ') {
  for (const line of String(text || '').split(/\r?\n/)) {
    lines.push(`${indent}> ${line}`);
  }
}

function appendClientStructuredSummaryLines(lines, safeClient) {
  const clientName = safeClient.name || 'عميل بدون اسم';
  const clientNiche = safeClient.niche || 'غير محدد';
  const competitors = Array.isArray(safeClient.competitors)
    ? safeClient.competitors.map((c) => String(c || '').trim()).filter(Boolean)
    : [];

  lines.push(`- **العميل / المشروع:** ${clientName}`);
  lines.push(`- **المجال / Niche:** ${clientNiche}`);
  if (safeClient.role) {
    lines.push(`- **الدور والمسؤولية:** ${safeClient.role}`);
  }
  lines.push(
    `- **المنافسين المرصودين:** ${
      competitors.length > 0 ? competitors.join(' · ') : 'لا يوجد منافسين مضافين بعد'
    }`
  );
  if (safeClient.positioning) {
    lines.push(`- **التموضع (Positioning):** ${safeClient.positioning}`);
  }
  if (safeClient.audience) {
    lines.push(`- **الجمهور المستهدف (Audience):** ${safeClient.audience}`);
  }
  if (safeClient.tone) {
    lines.push(`- **نبرة الصوت (Brand Voice & Tone):** ${safeClient.tone}`);
  }

  const pillars = Array.isArray(safeClient.pillars)
    ? safeClient.pillars.map((p) => String(p || '').trim()).filter(Boolean)
    : [];
  if (pillars.length > 0) {
    lines.push('- **محاور المحتوى (Content Pillars):**');
    for (const pillar of pillars) {
      lines.push(`  - ${pillar}`);
    }
  }

  if (safeClient.verifiedProof) {
    lines.push(`- **الإثبات والنتائج الموثقة:** ${safeClient.verifiedProof}`);
  }
  if (safeClient.proofBoundary) {
    lines.push(
      `- **حد الإثبات الصارم (Fact-To-Copy Firewall):** ${safeClient.proofBoundary}`
    );
  }

  const quickAngles = Array.isArray(safeClient.quickAngles)
    ? safeClient.quickAngles.map((a) => String(a || '').trim()).filter(Boolean)
    : [];
  if (quickAngles.length > 0) {
    lines.push('- **زوايا جاهزة ومجرّبة للكتابة (Quick Angles):**');
    for (const angle of quickAngles) {
      lines.push(`  - ${angle}`);
    }
  }
}

/* ==========================================================================
   v1 HODA OS MARKDOWN ANALYSIS DOSSIER (PRESERVED 100%)
   ========================================================================== */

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
    const compName =
      String(entry.competitorName || '').trim() || 'ملاحظات عامة للبراند';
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
      knownCompetitors.size > 0
        ? [...knownCompetitors].join(' · ')
        : 'لا يوجد منافسين مضافين بعد'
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
          appendMultilineBlockquote(lines, entry.note);
          lines.push('');
        }
        if (entry.transcript) {
          lines.push(`- **تفريغ الملاحظة الصوتية:**`);
          lines.push('');
          appendMultilineBlockquote(lines, entry.transcript);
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
          const snippet = (
            entry.note ||
            entry.transcript ||
            entry.url ||
            'مرفق بدون نص'
          )
            .replace(/\s+/g, ' ')
            .trim();
          const urlPart =
            entry.url && snippet !== entry.url ? ` — ${entry.url}` : '';
          lines.push(`- **[${comp}]** ${snippet}${urlPart}`);
        }
      }
      lines.push('');
    }
  }

  return lines.join('\n').trim() + '\n';
}

/* ==========================================================================
   v2 POWER EXPORTERS: CLIENT BRIEF, RADAR SIGNAL PROMPT, RADAR DIGEST &
   SUPER HODA PROMPT
   ========================================================================== */

/**
 * Formats a Client Master Brief in clean Arabic/English Markdown ready to
 * copy/paste straight into Gemini, ChatGPT, or Hoda OS.
 *
 * @param {object} client
 * @param {object} [options]
 * @param {boolean} [options.includePromptHeader=true]
 * @param {Date|string} [options.generatedAt]
 * @returns {string}
 */
export function buildClientBriefMarkdown(client, options = {}) {
  const { includePromptHeader = true, generatedAt = new Date() } = options;
  const safeClient = client && typeof client === 'object' ? client : {};
  const clientName = safeClient.name || 'عميل بدون اسم';
  const exportTimestamp = formatDateTime(
    generatedAt instanceof Date ? generatedAt.toISOString() : generatedAt
  );

  const lines = [];

  if (includePromptHeader) {
    lines.push('<!-- HODA OS / GEMINI CLIENT MASTER BRIEF -->');
    lines.push(
      '> **تعليمات لـ Hoda OS / Gemini:** اعتمد ملف البريف ده كمرجع أساسي وحيد لهوية وصوت وحدود إثبات العميل. ممنوع اختراع أرقام أو عروض أو جوائز أو كسر حدود الإثبات الموثقة (Fact-To-Copy Firewall). بعد استيعاب البريف، التزم بـ Copy DNA و6Ps واختبار جزمة المشتري (Buyer-Shoes) قبل أي مخرج.'
    );
    lines.push('');
  }

  lines.push(`# بريف العميل المعتمد (Master Brief) — ${clientName}`);
  lines.push('');
  lines.push(`- **تاريخ التصدير:** ${exportTimestamp}`);
  appendClientStructuredSummaryLines(lines, safeClient);
  lines.push('');

  if (safeClient.masterBriefMd) {
    lines.push('---');
    lines.push('');
    lines.push('## المرجع التشغيلي الكامل (Full Master Brief)');
    lines.push('');
    lines.push(String(safeClient.masterBriefMd).trim());
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

/**
 * Builds a 1-tap ready-to-paste Hoda OS / Gemini prompt that converts a spotted
 * Radar signal into publish-ready copy calibrated to Copy DNA + 6Ps + Client Voice
 * or Workshop Series.
 *
 * @param {object} signal
 * @param {object|null} [client=null]
 * @param {object} [mahmoudProfile=MAHMOUD_PROFILE]
 * @param {object} [options]
 * @param {boolean} [options.includeFullBrief=false]
 * @returns {string}
 */
export function buildRadarSignalPrompt(
  signal,
  client = null,
  mahmoudProfile = MAHMOUD_PROFILE,
  options = {}
) {
  const { includeFullBrief = false } = options;
  const safeSignal = signal && typeof signal === 'object' ? signal : {};
  const safeClient = client && typeof client === 'object' ? client : null;
  const profile =
    mahmoudProfile && typeof mahmoudProfile === 'object'
      ? mahmoudProfile
      : MAHMOUD_PROFILE;

  const channelObj = getRadarChannelById(safeSignal.channelId);
  const urgencyLabel = formatRadarUrgency(safeSignal.urgency);
  const statusLabel = formatRadarStatus(safeSignal.status);
  const matchedSeries = findMatchingWorkshopSeries(safeSignal.targetSeries);
  const six =
    safeSignal.sixPs && typeof safeSignal.sixPs === 'object'
      ? safeSignal.sixPs
      : {};

  const lines = [];

  lines.push(
    `# برومبت تحويل إشارة رادار إلى بوست جاهز — ${safeSignal.title || 'إشارة رادار جديدة'}`
  );
  lines.push('');
  lines.push(
    `أنت الآن تعمل كـ **Hoda OS** (Junior Strategist & Conversion Copywriter) مع **${profile.nameAr || 'محمود متولي'}** (${profile.title || 'Creative Strategist & Conversion Copywriter'}).`
  );
  lines.push(
    'المطلوب تحويل إشارة الرادار المرصودة بالأسفل إلى محتوى جاهز للنشر بالعامية المصرية الأصيلة بدون اختراع أي خبر أو رقم أو عرض غير موجود في البيانات.'
  );
  lines.push('');

  lines.push('## 1. الإشارة المرصودة من الرادار (Spotted Radar Signal)');
  lines.push(`- **العنوان:** ${safeSignal.title || 'بدون عنوان'}`);
  lines.push(
    `- **قناة الرادار:** ${channelObj ? channelObj.labelAr : formatRadarChannel(safeSignal.channelId)}`
  );
  lines.push(`- **الاستعجال (Urgency):** ${urgencyLabel}`);
  lines.push(`- **الحالة:** ${statusLabel}`);
  if (safeSignal.targetSeries) {
    lines.push(`- **السلسلة / المسار المستهدف:** ${safeSignal.targetSeries}`);
  }
  if (safeSignal.source) {
    lines.push(`- **المصدر:** ${safeSignal.source}`);
  }
  if (safeSignal.url) {
    lines.push(`- **الرابط المرجعي:** ${safeSignal.url}`);
  }
  if (safeSignal.createdAt) {
    lines.push(`- **وقت الرصد:** ${formatDateTime(safeSignal.createdAt)}`);
  }
  if (safeSignal.angle) {
    lines.push('- **الزاوية المقترحة (Angle):**');
    lines.push('');
    appendMultilineBlockquote(lines, safeSignal.angle);
    lines.push('');
  }
  if (safeSignal.note) {
    lines.push('- **ملاحظة ميدانية:**');
    lines.push('');
    appendMultilineBlockquote(lines, safeSignal.note);
    lines.push('');
  }

  lines.push('## 2. تقييم 6Ps Value Design السريع');
  lines.push(
    `- **Purpose (الهدف):** ${six.purpose || 'غير محدد — اقترح الهدف الأنسب للتحويل أو التفاعل'}`
  );
  lines.push(
    `- **Person (الجمهور الدقيق):** ${six.person || safeClient?.audience || 'غير محدد — حدد شريحة القارئ بدقة'}`
  );
  lines.push(
    `- **Point (الزاوية الواحدة والرسالة):** ${six.point || safeSignal.angle || 'استخرج زاوية واحدة حادة وغير مكررة'}`
  );
  lines.push(
    `- **Value Trigger (المحفّز النفسي):** ${six.valueTrigger || 'تجنب الخسارة / فضول / انتماء / إثبات عملي'}`
  );
  lines.push('');

  if (matchedSeries) {
    lines.push(`## 3. توجيهات سلسلة الورشة (${matchedSeries.tag})`);
    lines.push(`- **فلسفة السلسلة:** ${matchedSeries.titleAr}`);
    lines.push(
      `- **المنصة الأساسية (Home Turf):** ${matchedSeries.homeTurf} · **الثانوية:** ${matchedSeries.secondary}`
    );
    lines.push(`- **أهم KPI:** ${matchedSeries.kpi}`);
    lines.push(`- **الفورمات المعتمد:** ${matchedSeries.format}`);
    lines.push(`- **النبرة المطلوبة:** ${matchedSeries.voice}`);
    lines.push('');
  }

  lines.push(
    matchedSeries
      ? '## 4. سياق العميل وصوت البراند وحدود الإثبات'
      : '## 3. سياق العميل وصوت البراند وحدود الإثبات'
  );
  if (safeClient) {
    appendClientStructuredSummaryLines(lines, safeClient);
    if (includeFullBrief && safeClient.masterBriefMd) {
      lines.push('');
      lines.push('### المرجع الكامل للعميل');
      lines.push(String(safeClient.masterBriefMd).trim());
    }
  } else {
    lines.push(`- **البراند:** ${profile.nameAr || 'ورشة محمود متولي'}`);
    if (profile.personaTitle) {
      lines.push(`- **الشخصية الصوتية:** ${profile.personaTitle}`);
    }
    if (profile.philosophy) {
      lines.push(`- **الفلسفة:** ${profile.philosophy}`);
    }
    if (profile.bioShortAr) {
      lines.push(`- **التعريف:** ${profile.bioShortAr}`);
    }
  }
  lines.push('');

  const rulesSectionNum = matchedSeries ? 5 : 4;
  lines.push(`## ${rulesSectionNum}. قواعد Copy DNA غير القابلة للكسر`);
  const dnaRules =
    Array.isArray(profile.copyDnaRules) && profile.copyDnaRules.length > 0
      ? profile.copyDnaRules
      : MAHMOUD_PROFILE.copyDnaRules;
  for (const rule of dnaRules) {
    lines.push(`- ${rule}`);
  }
  lines.push('');

  lines.push(`## ${rulesSectionNum + 1}. المطلوب إنتاجه الآن`);
  lines.push(
    '1. اقترح **3 زوايا (Angles)** مختلفة لاستغلال الإشارة دي وحدد أنهي زاوية هي الأقوى ولماذا.'
  );
  lines.push(
    '2. اكتب **المسودة النهائية الجاهزة للنشر** على المنصة الأنسب بالعامية المصرية الصافية (صفر نقط `.` أو فواصل `,` / `،` أو أقواس `()` أو `الـ` قبل إنجليزي) مع Hook يوقف السكرول ويفتح `See more` في أول سطرين.'
  );
  lines.push(
    '3. اعمل فحص **عين المشتري (Buyer-Shoes)** و**محاكاة القارئ المصري (KNOW-0107)** ونبّهني لأي تفصيلة أو رقم محتاج تأكيد قبل النشر.'
  );
  lines.push('4. اختم المخرج بـ `READY FOR MAHMOUD REVIEW`.');

  return lines.join('\n').trim() + '\n';
}

/**
 * Generates a full Markdown Radar Digest grouped by urgency priority (`hot` -> `soon` -> `vault`).
 *
 * @param {Array<object>} signals
 * @param {Map|Record<string, object|string>|Array<object>|null} [clientsMap=null]
 * @param {object} [options]
 * @param {boolean} [options.includePromptHeader=true]
 * @param {Date|string} [options.generatedAt]
 * @returns {string}
 */
export function buildRadarDigestMarkdown(
  signals,
  clientsMap = null,
  options = {}
) {
  const { includePromptHeader = true, generatedAt = new Date() } = options;
  const safeSignals = Array.isArray(signals) ? signals : [];
  const exportTimestamp = formatDateTime(
    generatedAt instanceof Date ? generatedAt.toISOString() : generatedAt
  );

  const urgencyCounts = { hot: 0, soon: 0, vault: 0 };
  const statusCounts = { new: 0, written: 0, published: 0, archived: 0 };

  for (const sig of safeSignals) {
    const urg = String(sig?.urgency || 'soon').toLowerCase();
    if (Object.prototype.hasOwnProperty.call(urgencyCounts, urg)) {
      urgencyCounts[urg] += 1;
    }
    const st = String(sig?.status || 'new').toLowerCase();
    if (Object.prototype.hasOwnProperty.call(statusCounts, st)) {
      statusCounts[st] += 1;
    }
  }

  const lines = [];

  if (includePromptHeader) {
    lines.push('<!-- HODA OS / GEMINI RADAR DIGEST -->');
    lines.push(
      '> **تعليمات لـ Hoda OS / Gemini:** ده ملخص إشارات الرادار المرصودة من موبايل محمود متولي بأداة **مسطرة الورشة**. رتّب الأولوية حسب الاستعجال (`حرق النهارده` أولاً)، التزم بـ Fact-To-Copy Firewall بدون اختراع أخبار أو أرقام، واقترح خطة نشر فورية للفرص الجاهزة.'
    );
    lines.push('');
  }

  lines.push('# ملخص رادار الفرص والتريندات — مسطرة الورشة');
  lines.push('');
  lines.push(`- **تاريخ التصدير:** ${exportTimestamp}`);
  lines.push(`- **إجمالي الإشارات:** ${safeSignals.length}`);
  lines.push(
    `- **حسب الاستعجال:** حرق النهارده (${urgencyCounts.hot}) · موجة 48 ساعة (${urgencyCounts.soon}) · مخزون الورشة (${urgencyCounts.vault})`
  );
  lines.push(
    `- **حسب الحالة:** جديد (${statusCounts.new}) · اتكتب (${statusCounts.written}) · اتنشر (${statusCounts.published})`
  );
  lines.push('');

  if (safeSignals.length === 0) {
    lines.push('> لا توجد إشارات رادار محفوظة حالياً.');
    lines.push('');
    return lines.join('\n').trim() + '\n';
  }

  const sorted = [...safeSignals].sort((a, b) => {
    const rankA = URGENCY_SORT_RANK[a?.urgency] ?? 9;
    const rankB = URGENCY_SORT_RANK[b?.urgency] ?? 9;
    if (rankA !== rankB) return rankA - rankB;
    const timeA = Date.parse(a?.createdAt || '') || 0;
    const timeB = Date.parse(b?.createdAt || '') || 0;
    return timeB - timeA;
  });

  const urgencyOrder = RADAR_URGENCY_LEVELS.map((u) => u.id);
  for (const urgId of urgencyOrder) {
    const group = sorted.filter(
      (s) => String(s?.urgency || 'soon').toLowerCase() === urgId
    );
    if (group.length === 0) continue;

    lines.push(`## ${formatRadarUrgency(urgId)} — ${group.length} إشارة`);
    lines.push('');

    group.forEach((sig, idx) => {
      const six = sig.sixPs && typeof sig.sixPs === 'object' ? sig.sixPs : {};
      lines.push(`### ${idx + 1}. ${sig.title || 'إشارة بدون عنوان'}`);
      lines.push(
        `- **العميل:** ${resolveClientLabel(sig.clientId, clientsMap)}`
      );
      lines.push(`- **القناة:** ${formatRadarChannel(sig.channelId)}`);
      lines.push(`- **الحالة:** ${formatRadarStatus(sig.status)}`);
      if (sig.targetSeries) {
        lines.push(`- **السلسلة / المسار:** ${sig.targetSeries}`);
      }
      if (sig.source) {
        lines.push(`- **المصدر:** ${sig.source}`);
      }
      if (sig.url) {
        lines.push(`- **الرابط:** ${sig.url}`);
      }
      if (sig.createdAt) {
        lines.push(`- **وقت الرصد:** ${formatDateTime(sig.createdAt)}`);
      }
      if (sig.angle) {
        lines.push('- **الزاوية المقترحة:**');
        lines.push('');
        appendMultilineBlockquote(lines, sig.angle);
        lines.push('');
      }
      if (six.purpose || six.person || six.point || six.valueTrigger) {
        lines.push('- **تقييم 6Ps:**');
        if (six.purpose) lines.push(`  - Purpose: ${six.purpose}`);
        if (six.person) lines.push(`  - Person: ${six.person}`);
        if (six.point) lines.push(`  - Point: ${six.point}`);
        if (six.valueTrigger) lines.push(`  - Value Trigger: ${six.valueTrigger}`);
      }
      if (sig.note) {
        lines.push('- **ملاحظة:**');
        lines.push('');
        appendMultilineBlockquote(lines, sig.note);
        lines.push('');
      }
      lines.push('');
    });
  }

  return lines.join('\n').trim() + '\n';
}

/**
 * THE KILLER MOBILE FEATURE:
 * Bundles Mahmoud Metwally's Identity & Strict Copy DNA rules + Selected Client
 * Master Brief (e.g., RAGE Mena, Shish Beef, Workshop) + Captured Competitor/VoC
 * SOP Analysis Entries + Active Radar Signals into ONE crisp, structured prompt
 * ready to copy in 1 tap on mobile and paste straight into Gemini Gem / ChatGPT / Antigravity.
 *
 * @param {object} client
 * @param {Array<object>} [entries=[]]
 * @param {Array<object>} [radarSignals=[]]
 * @param {object} [mahmoudProfile=MAHMOUD_PROFILE]
 * @param {object} [options]
 * @param {Date|string} [options.generatedAt]
 * @param {boolean} [options.includeWorkshopCheatsheet]
 * @returns {string}
 */
export function buildSuperHodaPrompt(
  client,
  entries = [],
  radarSignals = [],
  mahmoudProfile = MAHMOUD_PROFILE,
  options = {}
) {
  const { generatedAt = new Date() } = options;
  const safeClient = client && typeof client === 'object' ? client : {};
  const clientName = safeClient.name || 'عميل بدون اسم';
  const safeEntries = Array.isArray(entries) ? entries : [];
  const safeSignals = Array.isArray(radarSignals) ? radarSignals : [];
  const profile =
    mahmoudProfile && typeof mahmoudProfile === 'object'
      ? mahmoudProfile
      : MAHMOUD_PROFILE;

  const includeWorkshopCheatsheet =
    options.includeWorkshopCheatsheet !== undefined
      ? Boolean(options.includeWorkshopCheatsheet)
      : safeClient.id === 'client-mahmoud-workshop';

  const exportTimestamp = formatDateTime(
    generatedAt instanceof Date ? generatedAt.toISOString() : generatedAt
  );
  const coverage = computeSopCoverage(safeEntries);

  const lines = [];

  lines.push(`# SUPER HODA PROMPT — غرفة عمليات ${clientName}`);
  lines.push(`> **تاريخ التجهيز:** ${exportTimestamp} · **المصدر:** مسطرة الورشة v2 (Mobile Pocket OS)`);
  lines.push('');
  lines.push(
    `أنت الآن تعمل كـ **Hoda (حودة)** — Junior Strategist & Conversion Copywriter Agent تحت قيادة **${profile.nameAr || 'محمود متولي'}** (${profile.title || 'Creative Strategist & Conversion Copywriter'}).`
  );
  lines.push(
    'الملف ده بيجمع كل السياق الحي للعميل النشط في مكان واحد: هوية محمود وقواعد Copy DNA الصارمة + بريف العميل الكامل وحدود الإثبات + رصد المنافسين وكلام الزباين (SOP) + إشارات الرادار النشطة. اشتغل على الحقائق الموثقة هنا فقط بدون اختراع أي أرقام أو عروض.'
  );
  lines.push('');

  /* ---------- SECTION 1: MAHMOUD IDENTITY & STRICT COPY DNA ---------- */
  lines.push('## 1. هوية محمود متولي وقواعد Copy DNA غير القابلة للكسر');
  lines.push('');
  lines.push(
    `- **الاستراتيجي:** ${profile.nameAr || 'محمود متولي'} (${profile.nameEn || 'Mahmoud Metwally'}) — ${profile.title || 'Creative Strategist & Conversion Copywriter'}`
  );
  if (profile.personaTitle) {
    lines.push(`- **الشخصية الصوتية:** ${profile.personaTitle}`);
  }
  if (profile.philosophy) {
    lines.push(`- **الفلسفة الحاكمة:** ${profile.philosophy}`);
  }
  if (profile.creed) {
    lines.push(`- **المبدأ:** ${profile.creed}`);
  }
  if (profile.background) {
    lines.push(`- **الخلفية المهنية:** ${profile.background}`);
  }
  lines.push('');
  lines.push('### قواعد Copy DNA و Fact-To-Copy Firewall الإلزامية في أي نص تسويقي تكتبه');
  const dnaRules =
    Array.isArray(profile.copyDnaRules) && profile.copyDnaRules.length > 0
      ? profile.copyDnaRules
      : MAHMOUD_PROFILE.copyDnaRules;
  dnaRules.forEach((rule, idx) => {
    lines.push(`${idx + 1}. ${rule}`);
  });
  lines.push('');

  if (includeWorkshopCheatsheet && WORKSHOP_CHEATSHEET) {
    lines.push('### مرجع سلاسل ومنصات الورشة (Core-2 + Multiplier-2)');
    lines.push(`- **الموديل:** ${WORKSHOP_CHEATSHEET.modelName}`);
    lines.push(`- **قاعدة التصميم:** ${WORKSHOP_CHEATSHEET.designHack}`);
    for (const s of WORKSHOP_CHEATSHEET.series || []) {
      lines.push(
        `- **${s.tag}** (${s.titleAr}): Home ${s.homeTurf} · Secondary ${s.secondary} · KPI: ${s.kpi} · Voice: ${s.voice}`
      );
    }
    for (const p of WORKSHOP_CHEATSHEET.platforms || []) {
      lines.push(
        `- **${p.nameAr}:** إشارة الخوارزمية (${p.topSignal}) · الصوت (${p.voice}) · القيود (${p.limits})`
      );
    }
    lines.push('');
  }

  /* ---------- SECTION 2: SELECTED CLIENT MASTER BRIEF ---------- */
  lines.push(`## 2. بريف العميل الكامل (Client Master Brief) — ${clientName}`);
  lines.push('');
  appendClientStructuredSummaryLines(lines, safeClient);
  lines.push('');

  if (safeClient.masterBriefMd) {
    lines.push('### المرجع التشغيلي التفصيلي للعميل');
    lines.push('');
    lines.push(String(safeClient.masterBriefMd).trim());
    lines.push('');
  }

  /* ---------- SECTION 3: CAPTURED COMPETITOR / VOC ANALYSIS ENTRIES ---------- */
  lines.push(
    `## 3. الرصد الميداني وتحليل المنافسين وكلام الزباين (${safeEntries.length} ملاحظة · تغطية SOP ${coverage.percent}%)`
  );
  lines.push('');

  if (coverage.coveredIds.length > 0) {
    const coveredText = coverage.coveredIds
      .map((id) => {
        const d = getDimensionById(id);
        const count = coverage.countsByDimension[id] || 0;
        return `${d ? d.labelAr : id} (${count})`;
      })
      .join(' · ');
    lines.push(`- **الأبعاد المغطاة (${coverage.coveredCount}/${coverage.totalDimensions}):** ${coveredText}`);
  }
  if (coverage.missingIds.length > 0) {
    const missingText = coverage.missingIds
      .map((id) => {
        const d = getDimensionById(id);
        return d ? d.labelAr : id;
      })
      .join(' · ');
    lines.push(`- **أبعاد SOP لسه ناقصة رصد:** ${missingText}`);
  }
  lines.push('');

  if (safeEntries.length === 0) {
    lines.push('> لا توجد ملاحظات رصد منافسين/VoC مسجلة لهذا العميل حتى الآن — اعتمد على بريف العميل وإشارات الرادار ونبّهني لأهم 3 أبعاد SOP أرصدها الأول.');
    lines.push('');
  } else {
    const competitorGroups = new Map();
    for (const entry of safeEntries) {
      const compName =
        String(entry.competitorName || '').trim() || 'ملاحظات عامة للبراند';
      if (!competitorGroups.has(compName)) {
        competitorGroups.set(compName, []);
      }
      competitorGroups.get(compName).push(entry);
    }

    for (const [compName, compEntries] of competitorGroups.entries()) {
      lines.push(`### المنافس / المصدر: ${compName} (${compEntries.length})`);
      lines.push('');
      compEntries.forEach((entry, idx) => {
        const platformObj = getPlatformById(entry.platform);
        const stageObj = getAwarenessStageById(entry.awarenessStage);
        const dimsLine =
          Array.isArray(entry.dimensions) && entry.dimensions.length > 0
            ? entry.dimensions.map((id) => formatDimensionTag(id)).join(' | ')
            : 'غير مصنف';

        lines.push(`#### لقطة #${idx + 1} · ${dimsLine}`);
        lines.push(
          `- **المنصة:** ${platformObj ? platformObj.labelAr : entry.platform || 'غير محدد'} · **الأولوية:** ${formatRating(entry.rating)}${
            stageObj ? ` · **الوعي:** ${stageObj.labelEn} (${stageObj.shortAr})` : ''
          }`
        );
        if (entry.url) {
          lines.push(`- **الرابط:** ${entry.url}`);
        }
        if (entry.note) {
          lines.push('- **الملاحظة:**');
          appendMultilineBlockquote(lines, entry.note);
        }
        if (entry.transcript) {
          lines.push('- **تفريغ صوتي:**');
          appendMultilineBlockquote(lines, entry.transcript);
        }
        lines.push('');
      });
    }
  }

  /* ---------- SECTION 4: ACTIVE RADAR SIGNALS ---------- */
  const sortedSignals = [...safeSignals].sort((a, b) => {
    const rankA = URGENCY_SORT_RANK[a?.urgency] ?? 9;
    const rankB = URGENCY_SORT_RANK[b?.urgency] ?? 9;
    if (rankA !== rankB) return rankA - rankB;
    return (Date.parse(b?.createdAt || '') || 0) - (Date.parse(a?.createdAt || '') || 0);
  });

  lines.push(`## 4. إشارات الرادار والتريندات النشطة (${sortedSignals.length} إشارة)`);
  lines.push('');

  if (sortedSignals.length === 0) {
    lines.push('> لا توجد إشارات رادار نشطة مرتبطة بهذا العميل حالياً.');
    lines.push('');
  } else {
    sortedSignals.forEach((sig, idx) => {
      const six = sig.sixPs && typeof sig.sixPs === 'object' ? sig.sixPs : {};
      lines.push(
        `### إشارة #${idx + 1}: ${sig.title || 'بدون عنوان'} [${formatRadarUrgency(sig.urgency)}]`
      );
      lines.push(
        `- **القناة:** ${formatRadarChannel(sig.channelId)} · **الحالة:** ${formatRadarStatus(sig.status)}${
          sig.targetSeries ? ` · **السلسلة/المسار:** ${sig.targetSeries}` : ''
        }`
      );
      if (sig.source) lines.push(`- **المصدر:** ${sig.source}`);
      if (sig.url) lines.push(`- **الرابط:** ${sig.url}`);
      if (sig.angle) lines.push(`- **الزاوية المقترحة:** ${sig.angle}`);
      if (six.purpose || six.person || six.point || six.valueTrigger) {
        const parts = [];
        if (six.purpose) parts.push(`Purpose: ${six.purpose}`);
        if (six.person) parts.push(`Person: ${six.person}`);
        if (six.point) parts.push(`Point: ${six.point}`);
        if (six.valueTrigger) parts.push(`Trigger: ${six.valueTrigger}`);
        lines.push(`- **6Ps:** ${parts.join(' | ')}`);
      }
      if (sig.note) {
        lines.push('- **ملاحظة:**');
        appendMultilineBlockquote(lines, sig.note);
      }
      lines.push('');
    });
  }

  /* ---------- SECTION 5: EXECUTION PROTOCOL ---------- */
  lines.push('## 5. بروتوكول التشغيل والمطلوب منك الآن');
  lines.push('');
  lines.push(
    '1. اقرأ كل السياق اللي فوق بدقة والتزم التزاماً مطلقاً بـ **Fact-To-Copy Firewall** وبحدود الإثبات الخاصة بالعميل (ممنوع اختراع عروض أو أرقام أو كسر قواعد البراند).'
  );
  lines.push(
    '2. لو أنا ما كتبتش طلب محدد تحت البرومبت ده، ابدأ فوراً بملخص تنفيذي حاد من 4 نقاط: (أ) أقوى 3 زوايا محتوى قابلة للنشر الأسبوع ده بناءً على البريف والرصد والرادار، (ب) أهم اعتراض بيعي محتاج نكسره، (ج) أي فجوات ناقصة في SOP، (د) اسألني أنهي بوست أو سكريبت نبدأ نكتبه الأول.'
  );
  lines.push(
    '3. في أي بوست أو كوبي تسويقي تكتبه: طبّق **Copy DNA** حرفياً (عامية مصرية صافية، صفر نقط `.` وفواصل `,` / `،` وأقواس `()` و`الـ`+إنجليزي، صفر حشو AI)، مرّره على **6Ps + Buyer-Shoes + KNOW-0107 Final Reader Simulation**، واختم كل مسودة بـ `READY FOR MAHMOUD REVIEW`.'
  );
  lines.push('');
  lines.push('---');
  lines.push('**طلبي المحدد الآن (عدّله أو اكتب تحت السطر ده مباشرة):**');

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
    mimeType &&
    !/charset=/i.test(mimeType) &&
    /^(text\/|application\/json)/i.test(mimeType)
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

/**
 * Builds a complete Personal Brand Post + Design Brief Prompt for Mahmoud Metwally.
 * Bundles Thinking OS, Anti-Patterns, Following & Interests Radar, Strict Copy DNA,
 * 2026 Platform Algorithms (single or all 4 Native), Radar Signal / Topic, and a
 * turnkey 4:5 Dark Luxury Design Brief + Gemini Nano Banana prompt.
 *
 * @param {object} [options]
 * @returns {string}
 */
export function buildPersonalBrandPostAndDesignPrompt(options = {}) {
  const {
    seriesId = 'warshat_ellaham',
    platformMode = 'all_4',
    topic = '',
    radarSignal = null,
    customFollowing = [],
    customInterests = [],
  } = options;

  const seriesMap = {
    warshat_ellaham: WORKSHOP_CHEATSHEET.series[0],
    taht_elberwaz: WORKSHOP_CHEATSHEET.series[1],
    kawalees_elwarsha: WORKSHOP_CHEATSHEET.series[2],
    radar_trend: {
      tag: '#ورشة_محمود_متولي',
      titleAr: 'تريند حي من الرادار واهتمامات محمود',
      homeTurf: 'Facebook + LinkedIn (Native Rewrite)',
      kpi: 'Shares + Comments + Saves',
      voice: 'Spontaneous Builder Cadence x KNOW-0107',
      format: 'كارت 4:5 داكن أو بوست تشخيص سريع',
    },
  };
  const chosenSeries = seriesMap[seriesId] || seriesMap.warshat_ellaham;

  const allFollowing = [
    ...(MY_FOLLOWING_AND_INTERESTS.defaultFollowing || []),
    ...(Array.isArray(customFollowing) ? customFollowing : []),
  ];
  const allInterests = [
    ...(MY_FOLLOWING_AND_INTERESTS.defaultInterests || []),
    ...(Array.isArray(customInterests) ? customInterests : []),
  ];

  const targetPlatforms =
    platformMode === 'all_4'
      ? WORKSHOP_CHEATSHEET.platforms || []
      : (WORKSHOP_CHEATSHEET.platforms || []).filter((p) => p.id === platformMode);

  const lines = [];
  lines.push('# PERSONAL BRAND POST + DESIGN BRIEF FACTORY — ورشة محمود متولي');
  lines.push(
    `أنت الآن **حودة (Hoda)** — Junior Creative Strategist & Copywriter تحت قيادة **${MAHMOUD_PROFILE.nameAr}** (${MAHMOUD_PROFILE.title}).`
  );
  lines.push(
    'المطلوب: توليد بوست جاهز للنشر (أو 4 نسخ Platform-Native بلا Copy-Paste) + Design Brief كامل وجاهز لـ Gemini Nano Banana بناءً على طريقة تفكير محمود واهتماماته والناس اللي بيتابعهم وخوارزميات 2026.'
  );
  lines.push('');

  lines.push('## 1. البرسونال براند وطريقة تفكير محمود (Thinking OS)');
  lines.push(`- **الشخصية:** ${MAHMOUD_PROFILE.personaTitle}`);
  lines.push(`- **الفلسفة:** ${MAHMOUD_PROFILE.philosophy}`);
  lines.push(`- **الخلفية:** ${MAHMOUD_PROFILE.background}`);
  for (const pillar of MAHMOUD_THINKING_OS.mindsetPillars || []) {
    lines.push(`- **${pillar.titleAr}:** ${pillar.detailAr}`);
  }
  lines.push('');
  lines.push('### أعداء الفكرة (الحاجات اللي محمود ضدها وبيفكّكها)');
  for (const anti of MAHMOUD_THINKING_OS.antiPatterns || []) {
    lines.push(`- ${anti}`);
  }
  lines.push('');
  lines.push('### الجمهور المستهدف لبراند محمود');
  for (const aud of MAHMOUD_THINKING_OS.targetAudience || []) {
    lines.push(`- **${aud.segmentAr}:** ${aud.needAr}`);
  }
  lines.push('');

  lines.push('## 2. عدسة اهتماماتي والناس اللي بتابعهم (Radar & Taste Lens)');
  lines.push(`- **اهتماماتي:** ${allInterests.join(' · ')}`);
  lines.push('- **الناس والمصادر اللي بتابعها:**');
  for (const f of allFollowing) {
    lines.push(`  - ${f.nameAr}${f.whyFollowAr ? ` — ${f.whyFollowAr}` : ''}`);
  }
  lines.push('');

  lines.push('## 3. السلسلة والفكرة المطلوبة الآن');
  lines.push(`- **السلسلة المختارة:** ${chosenSeries.tag} — ${chosenSeries.titleAr}`);
  if (chosenSeries.kpi) lines.push(`- **أهم KPI:** ${chosenSeries.kpi}`);
  if (topic && topic.trim()) {
    lines.push(`- **الفكرة / التريند الخام:** ${topic.trim()}`);
  } else if (!radarSignal) {
    lines.push(
      '- **الفكرة المطلوبة:** اقترح أولاً زاوية أصلية غير مكررة من تقاطع اهتماماتي والسوق المصري دلوقتي، ثم اكتبها فوراً.'
    );
  }
  if (radarSignal) {
    lines.push(`- **إشارة الرادار المسحوبة:** ${radarSignal.title || 'بدون عنوان'}`);
    if (radarSignal.angle) lines.push(`- **زاوية المعالجة:** ${radarSignal.angle}`);
    if (radarSignal.note) lines.push(`- **ملاحظات الرصد:** ${radarSignal.note}`);
    if (radarSignal.url) lines.push(`- **الرابط المرجعي:** ${radarSignal.url}`);
    if (radarSignal.sixPs) {
      const sp = radarSignal.sixPs;
      const parts = [
        sp.purpose ? `Purpose: ${sp.purpose}` : '',
        sp.person ? `Person: ${sp.person}` : '',
        sp.point ? `Point: ${sp.point}` : '',
        sp.valueTrigger ? `Trigger: ${sp.valueTrigger}` : '',
      ].filter(Boolean);
      if (parts.length) lines.push(`- **فلتر 6Ps:** ${parts.join(' · ')}`);
    }
  }
  lines.push('');

  lines.push('## 4. قواعد الخوارزميات المطلوبة لكل منصة (صفر Copy-Paste)');
  for (const p of targetPlatforms) {
    lines.push(
      `- **${p.nameAr}:** الإشارة الحاكمة (${p.topSignal}) · النبرة (${p.voice}) · الفورمات (${p.format}) · القيود (${p.limits}) · التوقيت (${p.bestTimes})`
    );
  }
  lines.push('');

  lines.push('## 5. قواعد Copy DNA و Fact-To-Copy Firewall الإلزامية');
  for (const [idx, rule] of (MAHMOUD_PROFILE.copyDnaRules || []).entries()) {
    lines.push(`${idx + 1}. ${rule}`);
  }
  lines.push('');

  lines.push('## 6. المطلوب تسليمه الآن (البوست + Design Brief)');
  lines.push(
    platformMode === 'all_4'
      ? '1. اكتب **4 نسخ Platform-Native مستقلة تماماً** (فيسبوك · لينكدإن · إنستجرام · إكس <=210 حرف) بصفر جمل منسوخة، مع تطبيق قواعد Copy DNA الصارمة وختم كل نسخة بـ `READY FOR MAHMOUD REVIEW`.'
      : `1. اكتب **نسخة Platform-Native جاهزة للنشر على ${targetPlatforms[0]?.nameAr || platformMode}** مع تطبيق قواعد Copy DNA الصارمة وختمها بـ \`READY FOR MAHMOUD REVIEW\`.`
  );
  lines.push('2. اكتب بعدها **Design Brief كامل** يضم:');
  lines.push(`   - **المقاس والهوية:** ${MAHMOUD_THINKING_OS.designBriefSpec.ratio}`);
  lines.push(`   - **الألوان:** ${MAHMOUD_THINKING_OS.designBriefSpec.palette}`);
  lines.push(`   - **الخطوط:** ${MAHMOUD_THINKING_OS.designBriefSpec.typography}`);
  lines.push(`   - **توزيع الكتل:** ${MAHMOUD_THINKING_OS.designBriefSpec.signatureLayout}`);
  lines.push(
    '   - **النص الحرفي جوه الصورة (`OCR-Matched`):** حدّد جملة الهوك + الكلمة البطلة بالهايلايتر البرتقالي `#FF6A00` + نص الشرائح لو كان Carousel (مع هندسة Slide 2 كخطاف مستقل).'
  );
  lines.push(
    `   - **برومبت جاهز للنسخ مباشرة في محرك الصور:** (${MAHMOUD_THINKING_OS.designBriefSpec.engineRule}).`
  );
  lines.push('');

  return lines.join('\n');
}

/* ==========================================================================
   v3 IDEA BANK -> MONTHLY CONTENT CALENDAR POWER EXPORTERS
   ========================================================================== */

const IDEA_FORMAT_LOOKUP = Object.fromEntries(
  IDEA_FORMATS.map((fmt) => [fmt.id, fmt.labelAr])
);

function formatIdeaStatusAr(status) {
  const key = String(status || 'bank').trim().toLowerCase();
  return IDEA_STATUS_META[key]?.labelAr || status || 'في البنك';
}

function formatIdeaFormatAr(format) {
  const key = String(format || 'text').trim().toLowerCase();
  return IDEA_FORMAT_LOOKUP[key] || format || 'بوست نصي';
}

/**
 * Generates a structured Hoda OS / Gemini prompt that converts a client's saved
 * Reference Idea Bank into a complete Monthly Content Calendar
 * (6Ps + Platform-Native + Design Brief per post) with strict Anti-Copy-Paste adaptation.
 *
 * @param {object|null} client
 * @param {Array<object>} [ideas=[]]
 * @param {object} [mahmoudProfile=MAHMOUD_PROFILE]
 * @param {object} [options]
 * @param {string} [options.monthKey]
 * @param {boolean} [options.includeFullBrief=true]
 * @param {Date|string} [options.generatedAt]
 * @returns {string}
 */
export function buildMonthlyCalendarPrompt(
  client,
  ideas = [],
  mahmoudProfile = MAHMOUD_PROFILE,
  options = {}
) {
  const {
    monthKey = '',
    includeFullBrief = true,
    generatedAt = new Date(),
  } = options && typeof options === 'object' ? options : {};

  const safeClient =
    client && typeof client === 'object' && !Array.isArray(client)
      ? client
      : null;
  const clientName = safeClient?.name || 'ورشة محمود متولي — كل العملاء';
  const profile =
    mahmoudProfile && typeof mahmoudProfile === 'object'
      ? mahmoudProfile
      : MAHMOUD_PROFILE;

  const normalizedMonthFilter =
    monthKey && monthKey !== 'all' ? String(monthKey).trim() : '';

  const safeIdeas = (Array.isArray(ideas) ? ideas : []).filter((item) => {
    if (!item || typeof item !== 'object') return false;
    if (
      normalizedMonthFilter &&
      String(item.monthKey || '').trim() !== normalizedMonthFilter
    ) {
      return false;
    }
    return true;
  });

  const exportTimestamp = formatDateTime(
    generatedAt instanceof Date ? generatedAt.toISOString() : generatedAt
  );

  const uniqueMonths = [
    ...new Set(
      safeIdeas.map((i) => String(i.monthKey || '').trim()).filter(Boolean)
    ),
  ].sort();
  const targetMonthLabel =
    normalizedMonthFilter ||
    (uniqueMonths.length === 1
      ? uniqueMonths[0]
      : uniqueMonths.length > 1
      ? uniqueMonths.join(' · ')
      : new Date().toISOString().slice(0, 7));

  const statusOrder = ['bank', 'in_progress', 'done'];
  const grouped = {
    bank: [],
    in_progress: [],
    done: [],
  };

  for (const idea of safeIdeas) {
    const key = String(idea.status || 'bank').trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(grouped, key)) {
      grouped[key].push(idea);
    } else {
      grouped.bank.push(idea);
    }
  }

  const lines = [];

  lines.push(
    `# برومبت تحويل بنك الأفكار إلى Content Calendar شهري — ${clientName}`
  );
  lines.push(
    `> **الشهر المستهدف:** ${targetMonthLabel} · **تاريخ التجهيز:** ${exportTimestamp} · **إجمالي أفكار البنك:** ${safeIdeas.length} (في البنك: ${grouped.bank.length} · شغال عليها: ${grouped.in_progress.length} · تمت: ${grouped.done.length})`
  );
  lines.push('');
  lines.push(
    `أنت الآن تعمل كـ **Hoda (حودة)** — Junior Strategist & Conversion Copywriter Agent تحت قيادة **${profile.nameAr || 'محمود متولي'}** (${profile.title || 'Creative Strategist & Conversion Copywriter'}).`
  );
  lines.push(
    'المطلوب تحويل بنك الأفكار والريفرنسات المحفوظ بالأسفل إلى **Monthly Content Calendar** كامل ومنظم ومفصّل على صوت العميل في نص الوقت المعتاد — من غير بداية من صفحة فاضية ومن غير أي Copy&Paste أعمى من المراجع.'
  );
  lines.push('');

  /* ---------- SECTION 1: MAHMOUD IDENTITY & STRICT COPY DNA ---------- */
  lines.push('## 1. هوية محمود متولي وقواعد Copy DNA غير القابلة للكسر');
  lines.push('');
  lines.push(
    `- **الاستراتيجي:** ${profile.nameAr || 'محمود متولي'} (${profile.nameEn || 'Mahmoud Metwally'}) — ${profile.title || 'Creative Strategist & Conversion Copywriter'}`
  );
  if (profile.personaTitle) {
    lines.push(`- **الشخصية الصوتية:** ${profile.personaTitle}`);
  }
  if (profile.philosophy) {
    lines.push(`- **الفلسفة الحاكمة:** ${profile.philosophy}`);
  }
  if (profile.creed) {
    lines.push(`- **المبدأ:** ${profile.creed}`);
  }
  lines.push('');
  lines.push('### قواعد Copy DNA و Fact-To-Copy Firewall الإلزامية');
  const dnaRules =
    Array.isArray(profile.copyDnaRules) && profile.copyDnaRules.length > 0
      ? profile.copyDnaRules
      : MAHMOUD_PROFILE.copyDnaRules;
  dnaRules.forEach((rule, idx) => {
    lines.push(`${idx + 1}. ${rule}`);
  });
  lines.push('');

  /* ---------- SECTION 2: CLIENT MASTER BRIEF ---------- */
  lines.push(`## 2. بريف العميل وحدود الإثبات — ${clientName}`);
  lines.push('');
  if (safeClient) {
    appendClientStructuredSummaryLines(lines, safeClient);
    if (includeFullBrief && safeClient.masterBriefMd) {
      lines.push('');
      lines.push('### المرجع التشغيلي الكامل للعميل');
      lines.push('');
      lines.push(String(safeClient.masterBriefMd).trim());
    }
  } else {
    lines.push(`- **البراند:** ${profile.nameAr || 'ورشة محمود متولي'}`);
    if (profile.bioShortAr) {
      lines.push(`- **التعريف:** ${profile.bioShortAr}`);
    }
    lines.push(
      '- **ملاحظة:** التصدير شامل بدون عميل محدد — التزم بسياق كل فكرة وبحدود Fact-To-Copy Firewall.'
    );
  }
  lines.push('');

  /* ---------- SECTION 3: SAVED REFERENCE IDEA BANK ---------- */
  lines.push(
    `## 3. بنك الأفكار والريفرنسات المحفوظ (${safeIdeas.length} فكرة · شهر ${targetMonthLabel})`
  );
  lines.push('');

  if (safeIdeas.length === 0) {
    lines.push(
      '> لا توجد أفكار محفوظة في البنك لهذا الفلتر حالياً — استخدم بريف العميل فوق لاقتراح 8 أفكار أصلية لبناء بداية كالندر الشهر، وحدد لكل فكرة زاوية 6Ps وفورمات مناسب.'
    );
    lines.push('');
  } else {
    for (const statusKey of statusOrder) {
      const group = grouped[statusKey];
      const statusLabel = formatIdeaStatusAr(statusKey);
      lines.push(`### حالة: ${statusLabel} (${group.length})`);
      lines.push('');

      if (group.length === 0) {
        lines.push(`- لا توجد أفكار في حالة «${statusLabel}» حالياً.`);
        lines.push('');
        continue;
      }

      group.forEach((idea, idx) => {
        const platformObj = getPlatformById(idea.platform);
        const platformText = platformObj
          ? `${platformObj.labelAr} · ${platformObj.labelEn}`
          : idea.platform || 'غير محدد';
        const formatText = formatIdeaFormatAr(idea.format);

        lines.push(`#### فكرة #${idx + 1}: ${idea.title || 'فكرة بدون عنوان'}`);
        lines.push(
          `- **الحالة:** ${statusLabel} · **الشهر:** ${idea.monthKey || targetMonthLabel} · **المنصة:** ${platformText} · **الفورمات:** ${formatText}`
        );
        if (idea.pillarOrSeries) {
          lines.push(`- **المحور / السلسلة:** ${idea.pillarOrSeries}`);
        }
        if (idea.referenceUrl) {
          lines.push(`- **الرابط المرجعي (Reference URL):** ${idea.referenceUrl}`);
        }
        if (idea.screenshotId) {
          lines.push('- **مرفق بصري:** سكرين شوت مرجعي محفوظ محلياً داخل مسطرة الورشة');
        }
        lines.push(
          `- **اللي عجبني في Reference:** ${
            idea.whatILiked || 'غير مكتوب — استخرج آلية الجذب من العنوان والمرجع'
          }`
        );
        lines.push(
          `- **إزاي هطوّره للعميل بدون Copy&Paste:** ${
            idea.howToAdapt ||
            'غير مكتوب — أعد تفصيل الفكرة بالكامل على صوت وجمهور وعرض العميل بدون أي تقليد سطحي'
          }`
        );
        lines.push(
          `- **جوهر الفكرة (Insight):** ${
            idea.insight || 'استنتج الدافع النفسي الحقيقي وراء توقف المشتري عند الفكرة دي'
          }`
        );
        lines.push('');
      });
    }
  }

  /* ---------- SECTION 4: MONTHLY CONTENT CALENDAR BLUEPRINT ---------- */
  lines.push('## 4. المطلوب تسليمه الآن — خطة Content Calendar شهرية متكاملة');
  lines.push('');
  lines.push(
    `1. **توزيع الشهر (${targetMonthLabel}) بذكاء:** حوّل الأفكار المصنفة **في البنك** و**شغال عليها** لجدول نشر أسبوعي متوازن (الأسبوع 1 ← الأسبوع 4) مع احترام ما تم تنفيذه في قسم **تمت** حتى لا يتكرر، واقتراح أفكار مكملة واضحة لو البنك محتاج عدد إضافي لتقفيل الشهر.`
  );
  lines.push(
    '2. **قاعدة Anti-Copy-Paste الصارمة:** كل فكرة لازم تاخد **آلية النجاح** من خانة «اللي عجبني في Reference» وتعيد لحامها بالكامل على مقاس العميل بناءً على خانة «إزاي هطوّره للعميل بدون Copy&Paste» و «جوهر الفكرة (Insight)» — ممنوع نقل جمل أو هيكلة سطحية من أي مرجع.'
  );
  lines.push(
    '3. **تجهيز 6Ps لكل بوست في الكالندر:** لكل بوست حدّد: اليوم المقترح ← المنصة ← السلسلة أو المحور ← الفورمات ← مرحلة القمع (TOFU / MOFU / BOFU) ← Purpose ← Person ← Point ← القيمة النفسية (Value Trigger) ← زاوية المعالجة ← CTA واحد واضح.'
  );
  lines.push(
    '4. **صياغة Platform-Native لكل منصة:** التزم بصوت وإشارة خوارزمية كل منصة (Facebook تعليقات أول 60 دقيقة · LinkedIn حفظ وDwell Time بصفر إيموجي وأول سطرين <=140 حرفاً · Instagram Saves وDM Shares وSlide 2 خطاف مستقل · X ردود <=210 حرفاً) بصفر نسخ ولصق بين المنصات.'
  );
  lines.push(
    '5. **Design Brief لكل بوست:** اكتب لكل بوست بريف تصميم مختصر وعملي يضم: جملة الهوك الحرفية على الصورة (OCR-Matched) + المقاس المناسب (مثل 4:5 أو 9:16) + وصف الكادر البصري أو برومبت جاهز لمحرك Gemini Nano Banana (ممنوع fal.ai نهائياً) أو توجيه تصوير موبايل Candid.'
  );
  lines.push(
    '6. **فحص الجودة قبل التسليم:** طبّق Copy DNA حرفياً على أي نص مسودة (عامية مصرية صافية بلا خلط، صفر نقط وفواصل وأقواس، صفر «الـ» قبل أي كلمة إنجليزية)، مرّره على اختبار عين المشتري (Buyer-Shoes) ومحاكاة القارئ المصري (KNOW-0107)، نبّهني لأي معلومة محتاجة تأكيد من العميل (Fact-To-Copy Firewall)، واختم المخرج بـ `READY FOR MAHMOUD REVIEW`.'
  );
  lines.push('');
  lines.push('---');
  lines.push('**تعديلات أو ملاحظات إضافية لشهر العمل ده (اختياري):**');

  return lines.join('\n').trim() + '\n';
}

/**
 * Generates a UTF-8 BOM RFC-4180 CSV string for the Idea Bank tailored for Notion & Excel import.
 * Columns:
 * Client,Month,Title,Status,Format,Platform,PillarOrSeries,ReferenceURL,WhatILiked,HowToAdapt,Insight,CreatedAt
 *
 * @param {object|Map|Array<object>|null} client
 * @param {Array<object>} [ideas=[]]
 * @returns {string}
 */
export function buildIdeaBankNotionCSV(client, ideas = []) {
  const headers = [
    'Client',
    'Month',
    'Title',
    'Status',
    'Format',
    'Platform',
    'PillarOrSeries',
    'ReferenceURL',
    'WhatILiked',
    'HowToAdapt',
    'Insight',
    'CreatedAt',
  ];

  const isSingleClientObj =
    client &&
    typeof client === 'object' &&
    !Array.isArray(client) &&
    !(client instanceof Map) &&
    Object.prototype.hasOwnProperty.call(client, 'name');

  const safeIdeas = Array.isArray(ideas) ? ideas : [];
  const rows = [headers.map(escapeCsvCell).join(',')];

  for (const idea of safeIdeas) {
    if (!idea || typeof idea !== 'object') continue;

    const clientName = isSingleClientObj
      ? String(client.name || '')
      : resolveClientLabel(idea.clientId, client);

    const platformObj = getPlatformById(idea.platform);
    const platformText = platformObj
      ? platformObj.labelEn
      : String(idea.platform || '');

    const row = [
      clientName,
      idea.monthKey || '',
      idea.title || '',
      formatIdeaStatusAr(idea.status),
      formatIdeaFormatAr(idea.format),
      platformText,
      idea.pillarOrSeries || '',
      idea.referenceUrl || '',
      idea.whatILiked || '',
      idea.howToAdapt || '',
      idea.insight || '',
      idea.createdAt || '',
    ];

    rows.push(row.map(escapeCsvCell).join(','));
  }

  return '\uFEFF' + rows.join('\r\n') + '\r\n';
}

/* ==========================================================================
   v7 GUIDED 3-STEP POST WIZARD PROMPT BUILDER (buildGuidedWizardPrompt)
   ========================================================================== */

function normalizeWizardPersonaMode(rawMode) {
  const mode = String(rawMode || 'mahmoud_pro').trim().toLowerCase();
  if (mode === 'mahmoud_human' || mode === 'human') return 'mahmoud_human';
  if (mode === 'client' || mode === 'client_work') return 'client';
  return 'mahmoud_pro';
}

function resolveWizardSeries(seriesId, personaMode, liveItem) {
  const seriesList = Array.isArray(WORKSHOP_CHEATSHEET?.series)
    ? WORKSHOP_CHEATSHEET.series
    : [];
  const raw = String(seriesId || liveItem?.suggestedSeries || '').trim();
  const lower = raw.toLowerCase();

  const aliasMap = {
    warshat_ellaham: seriesList[0],
    'weld-workshop': seriesList[0],
    '#ورشة_اللحام': seriesList[0],
    taht_elberwaz: seriesList[1],
    'under-frame': seriesList[1],
    '#تحت_البرواز': seriesList[1],
    kawalees_elwarsha: seriesList[2],
    'workshop-bts': seriesList[2],
    '#كواليس_الورشة': seriesList[2],
  };

  if (raw && aliasMap[raw]) return aliasMap[raw];
  if (lower && aliasMap[lower]) return aliasMap[lower];

  const matched = findMatchingWorkshopSeries(raw);
  if (matched) return matched;

  if (personaMode === 'mahmoud_human') {
    return seriesList[2] || {
      tag: '#كواليس_الورشة',
      titleAr: 'بنوّري الناس الصنعة وهي بتحصل',
      homeTurf: 'Facebook',
      secondary: 'LinkedIn',
      kpi: 'Meaningful Comments + Trust + Brand Equity',
      format: 'صور موبايل Candid حقيقية أو سكرين شوت شغل فعلي',
      voice: 'عامية مصرية دافئة + Pratfall Effect على FB',
    };
  }

  return seriesList[0] || {
    tag: '#ورشة_اللحام',
    titleAr: 'بنصلّح الكلام اللي مش بيبيع',
    homeTurf: 'Facebook',
    secondary: 'LinkedIn',
    kpi: 'Shares + Comments + Proof of Craft',
    format: 'ألبوم 3 صور 4:5 (قبل ← عطل #FF6A00 ← بعد)',
    voice: 'صاحب ورشة حاد وواضح على FB · Boardroom Teardown على LI',
  };
}

function sanitizePromptProseArrows(text) {
  if (!text) return '';
  return String(text).replace(/(\s)->(\s)/g, '$1←$2');
}

function resolveWizardPlatformList(platformMode) {
  const mode = String(platformMode || 'all_4').trim().toLowerCase();
  const allPlatforms = Array.isArray(WORKSHOP_CHEATSHEET?.platforms)
    ? WORKSHOP_CHEATSHEET.platforms
    : [];
  if (mode === 'all_4' || !mode) return { mode: 'all_4', list: allPlatforms };
  const filtered = allPlatforms.filter((p) => p.id === mode);
  return {
    mode,
    list: filtered.length > 0 ? filtered : allPlatforms.slice(0, 1),
  };
}

/**
 * Guided 3-Step Post Wizard Prompt Builder (v7).
 * Produces a laser-focused, clutter-free Hoda OS / Gemini prompt calibrated to:
 * - Dual Persona (`mahmoud_pro` | `mahmoud_human`) OR Selected Client Master Brief (`client`)
 * - Optional Followed Voice Style Mechanism («اسرق الميكانيزم مش الشكل»)
 * - Optional Course / Core Framework Formula (`MAHMOUD_COURSES_AND_TOOLKIT.frameworks`)
 * - Optional Live Egypt Trend / Radar Item OR raw user topic
 * - Strict Copy DNA (0 `.`, 0 `,`/`،`, 0 `()`, 0 Arabic definite prefix on English, `READY FOR MAHMOUD REVIEW`)
 * - 2026 Platform-Native Algorithm Rules + Turnkey 4:5 Dark Luxury Design Brief / Gemini Nano Banana prompt
 *   (or Authentic Candid Mobile Photo direction for `mahmoud_human`).
 *
 * @param {object} [options={}]
 * @param {'mahmoud_pro'|'mahmoud_human'|'client'} [options.personaMode='mahmoud_pro']
 * @param {object|string|null} [options.client=null]
 * @param {'all_4'|'facebook'|'linkedin'|'instagram'|'x'} [options.platformMode='all_4']
 * @param {string} [options.seriesId='']
 * @param {string} [options.styleId='']
 * @param {string} [options.frameworkId='']
 * @param {string} [options.topic='']
 * @param {object|null} [options.liveItem=null]
 * @param {Array<object|string>} [options.customFollowing=[]]
 * @param {Array<string>} [options.customInterests=[]]
 * @returns {string}
 */
export function buildGuidedWizardPrompt(options = {}) {
  const safeOpts = options && typeof options === 'object' ? options : {};
  const personaMode = normalizeWizardPersonaMode(safeOpts.personaMode);
  const resolvedClient =
    typeof safeOpts.client === 'string'
      ? getPreloadedClientById(safeOpts.client.trim())
      : safeOpts.client && typeof safeOpts.client === 'object'
      ? safeOpts.client
      : null;

  const { mode: resolvedPlatformMode, list: targetPlatforms } =
    resolveWizardPlatformList(safeOpts.platformMode);

  const chosenStyle = safeOpts.styleId
    ? getFollowedVoiceStyleById(String(safeOpts.styleId).trim()) ||
      FOLLOWED_VOICE_STYLES.find((s) => s.id === String(safeOpts.styleId).trim()) ||
      null
    : null;

  const chosenFramework = safeOpts.frameworkId
    ? getFrameworkById(String(safeOpts.frameworkId).trim()) ||
      (MAHMOUD_COURSES_AND_TOOLKIT?.frameworks || []).find(
        (fw) => fw.id === String(safeOpts.frameworkId).trim()
      ) ||
      null
    : null;

  const liveItem =
    safeOpts.liveItem && typeof safeOpts.liveItem === 'object'
      ? safeOpts.liveItem
      : null;
  const rawTopic = String(safeOpts.topic || '').trim();
  const customFollowing = Array.isArray(safeOpts.customFollowing)
    ? safeOpts.customFollowing.filter(Boolean)
    : [];
  const customInterests = Array.isArray(safeOpts.customInterests)
    ? safeOpts.customInterests.map((x) => String(x || '').trim()).filter(Boolean)
    : [];

  const proPersona =
    getMahmoudPersonaById('mahmoud_pro') || MAHMOUD_DUAL_PERSONA.professional;
  const humanPersona =
    getMahmoudPersonaById('mahmoud_human') || MAHMOUD_DUAL_PERSONA.human;

  const chosenSeries =
    personaMode === 'client'
      ? null
      : resolveWizardSeries(safeOpts.seriesId, personaMode, liveItem);

  const lines = [];
  let sectionNum = 1;

  // Header
  if (personaMode === 'mahmoud_human') {
    lines.push('# برومبت مسطرة الورشة v7 — محمود الإنسان (#كواليس_الورشة)');
  } else if (personaMode === 'client') {
    const clientHeaderName = resolvedClient?.name || 'عميل مختار';
    lines.push(`# برومبت مسطرة الورشة v7 — محتوى عميل: ${clientHeaderName}`);
  } else {
    lines.push(
      `# برومبت مسطرة الورشة v7 — محمود المهني (${chosenSeries?.tag || '#ورشة_اللحام'})`
    );
  }
  lines.push('');
  lines.push(
    `أنت الآن تعمل كـ **Hoda (حودة)** — Junior Strategist & Conversion Copywriter تحت قيادة **${MAHMOUD_PROFILE.nameAr}** (${MAHMOUD_PROFILE.title}).`
  );
  lines.push(
    'نفّذ المهمة بدقة جراحية وبدون حشو: التزم بالهوية النشطة تحت وبقواعد Copy DNA وخوارزميات 2026 وجدار الحقائق Fact-To-Copy Firewall.'
  );
  lines.push('');

  // Section 1: Active Persona OR Client Master Brief
  if (personaMode === 'mahmoud_pro') {
    lines.push(`## ${sectionNum}. الهوية النشطة الآن — ${proPersona.labelAr} (${proPersona.roleTitleAr})`);
    sectionNum += 1;
    lines.push(`- **الشعار الحاكم:** ${proPersona.taglineAr}`);
    lines.push(`- **الطبقة الصوتية:** ${proPersona.voiceTierAr}`);
    lines.push(`- **الجمهور المستهدف:** ${proPersona.targetAudienceAr}`);
    lines.push(
      `- **السلسلة النشطة:** ${chosenSeries.tag} — ${chosenSeries.titleAr} (السلاسل المهنية: ${(proPersona.seriesTags || ['#ورشة_اللحام', '#تحت_البرواز']).join(' · ')})`
    );
    if (chosenSeries.kpi) {
      lines.push(`- **أهم KPI للسلسلة:** ${chosenSeries.kpi}`);
    }
    lines.push('- **زوايا القوة المعتمدة:**');
    for (const angle of proPersona.contentAnglesAr || []) {
      lines.push(`  - ${sanitizePromptProseArrows(angle)}`);
    }
    lines.push('- **ممنوعات هذه الشخصية:**');
    for (const avoid of proPersona.avoidAr || []) {
      lines.push(`  - ${sanitizePromptProseArrows(avoid)}`);
    }
    lines.push('');
  } else if (personaMode === 'mahmoud_human') {
    lines.push(`## ${sectionNum}. الهوية النشطة الآن — ${humanPersona.labelAr} (${humanPersona.roleTitleAr})`);
    sectionNum += 1;
    lines.push(`- **الشعار الحاكم:** ${humanPersona.taglineAr}`);
    lines.push(`- **الطبقة الصوتية:** ${humanPersona.voiceTierAr}`);
    lines.push(`- **الجمهور المستهدف:** ${humanPersona.targetAudienceAr}`);
    lines.push(
      `- **السلسلة النشطة:** ${(humanPersona.seriesTags || ['#كواليس_الورشة']).join(' · ')} — صوت بشري صادق من واقع الشغل عن بُعد بين السويس والقاهرة`
    );
    lines.push('- **زوايا الكواليس الحقيقية (Pratfall Effect بلا تمثيل):**');
    for (const angle of humanPersona.contentAnglesAr || []) {
      lines.push(`  - ${sanitizePromptProseArrows(angle)}`);
    }
    lines.push('- **خطوط حمراء صارمة لمحمود الإنسان:**');
    for (const avoid of humanPersona.avoidAr || []) {
      lines.push(`  - ${sanitizePromptProseArrows(avoid)}`);
    }
    lines.push('');
  } else {
    const clientName = resolvedClient?.name || 'عميل غير محدد';
    lines.push(`## ${sectionNum}. بريف العميل النشط وحدود الإثبات — ${clientName}`);
    sectionNum += 1;
    if (resolvedClient) {
      appendClientStructuredSummaryLines(lines, resolvedClient);
      if (resolvedClient.masterBriefMd) {
        lines.push('');
        lines.push('### المرجع التشغيلي التفصيلي للعميل (التزم به حرفياً)');
        lines.push(sanitizePromptProseArrows(String(resolvedClient.masterBriefMd).trim()));
      }
    } else {
      lines.push(
        '- **تنبيه:** لم يتم اختيار ملف عميل محدد — التزم بالحقائق الموجودة في الموضوع أدناه فقط ونبّهني لأي معلومة ناقصة قبل النشر.'
      );
    }
    lines.push('');
  }

  // Optional Section: Followed Voice Style Mechanism («اسرق الميكانيزم مش الشكل»)
  if (chosenStyle) {
    lines.push(
      `## ${sectionNum}. ميكانيزم الأسلوب المختار — «اسرق الميكانيزم مش الشكل» (${chosenStyle.sourceNameAr})`
    );
    sectionNum += 1;
    lines.push(`- **الآلية المستهدفة:** ${chosenStyle.mechanismNameEn}`);
    lines.push('- **استخدم الميكانيزم ده (Steal This):**');
    for (const s of chosenStyle.stealThisAr || []) {
      lines.push(`  - ${sanitizePromptProseArrows(s)}`);
    }
    lines.push('- **امنع ده نهائياً (Avoid This):**');
    for (const a of chosenStyle.avoidThisAr || []) {
      lines.push(`  - ${sanitizePromptProseArrows(a)}`);
    }
    if (chosenStyle.mahmoudTwistAr) {
      lines.push(
        `- **تطويع وبصمة محمود الخاصة:** ${sanitizePromptProseArrows(chosenStyle.mahmoudTwistAr)}`
      );
    }
    lines.push('');
  }

  // Optional Section: Chosen Course / Core Framework Formula
  if (chosenFramework) {
    lines.push(
      `## ${sectionNum}. إطار العمل التطبيقي المختار — ${chosenFramework.nameAr} (${chosenFramework.nameEn})`
    );
    sectionNum += 1;
    lines.push(`- **متى يُستخدم:** ${sanitizePromptProseArrows(chosenFramework.whenToUseAr)}`);
    lines.push(
      `- **المعادلة التشغيلية:** ${sanitizePromptProseArrows(chosenFramework.oneLineFormulaAr)}`
    );
    lines.push(
      '- **شرط التنفيذ:** طبّق خطوات الإطار جوه تسلسل البوست بذكاء غير مرئي بدون ذكر أسماء أكاديمية جامدة جوه النص النهائي.'
    );
    lines.push('');
  }

  // Section: Live Egypt Trend / Radar Signal OR Raw Topic
  lines.push(`## ${sectionNum}. الفكرة أو التريند المطلوب تحويله الآن`);
  sectionNum += 1;
  if (liveItem) {
    lines.push(`- **العنوان المرصود:** ${sanitizePromptProseArrows(liveItem.title || 'إشارة حية')}`);
    const metaParts = [
      liveItem.sourceName ? `المصدر: ${liveItem.sourceName}` : '',
      liveItem.matchedNicheLabel ? `التصنيف: ${liveItem.matchedNicheLabel}` : '',
      liveItem.publishedAt ? `التوقيت: ${formatDateTime(liveItem.publishedAt)}` : '',
    ].filter(Boolean);
    if (metaParts.length > 0) {
      lines.push(`- **بيانات الرصد:** ${metaParts.join(' · ')}`);
    }
    if (liveItem.summary) {
      lines.push(`- **ملخص الإشارة:** ${sanitizePromptProseArrows(liveItem.summary)}`);
    }
    if (liveItem.url) {
      lines.push(`- **الرابط المرجعي:** ${liveItem.url}`);
    }
    const itemAngle = String(liveItem.suggestedAngle || liveItem.angle || '').trim();
    if (itemAngle) {
      lines.push(`- **زاوية المعالجة المقترحة:** ${sanitizePromptProseArrows(itemAngle)}`);
    }
    if (liveItem.note) {
      lines.push(`- **ملاحظة إضافية:** ${sanitizePromptProseArrows(liveItem.note)}`);
    }
    lines.push(
      '- **قاعدة الصدق:** لا تخترع أي تفصيلة خبرية أو رقم مش موجود في المصدر المرفق — حوّل الفكرة لزاوية أصلية مش تلخيص خبر.'
    );
  }
  if (rawTopic) {
    lines.push(`- **توجيه وموضوع محمود:** ${sanitizePromptProseArrows(rawTopic)}`);
  }
  if (!liveItem && !rawTopic) {
    lines.push(
      '- **توجيه عام:** اقترح زاوية واحدة حادة وغير مكررة من تقاطع السوق المصري والهوية النشطة فوق ثم اكتب المسودة فوراً.'
    );
  }

  if (personaMode !== 'client' && (customFollowing.length > 0 || customInterests.length > 0)) {
    const customNames = customFollowing
      .map((item) => (typeof item === 'string' ? item : item?.nameAr || item?.name || ''))
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    if (customNames.length > 0) {
      lines.push(`- **مصادر إضافية يتابعها محمود:** ${customNames.join(' · ')}`);
    }
    if (customInterests.length > 0) {
      lines.push(`- **اهتمامات إضافية:** ${customInterests.join(' · ')}`);
    }
  }
  lines.push('');

  // Section: 2026 Platform Algorithm Rules
  lines.push(`## ${sectionNum}. قواعد خوارزميات 2026 للمنصات المستهدفة`);
  sectionNum += 1;
  for (const p of targetPlatforms) {
    lines.push(
      `- **${p.nameAr}:** إشارة التوزيع (${p.topSignal}) · الصوت (${p.voice}) · الفورمات (${p.format}) · القيود (${p.limits})`
    );
  }
  if (resolvedPlatformMode === 'all_4') {
    lines.push(
      '- **قاعدة المنصات الأربعة:** كل منصة تتكتب من الصفر بصوتها وطولها وإيقاعها — صفر نسخ ولصق بين المنصات.'
    );
  }
  lines.push('');

  // Section: Strict Copy DNA & Fact-To-Copy Firewall
  lines.push(`## ${sectionNum}. قواعد Copy DNA وجدار الحقائق — خط أحمر لا يُكسر`);
  sectionNum += 1;
  lines.push('1. عامية مصرية طبيعية صافية بلا خلط مع الفصحى إلا في الاقتباسات الحرفية.');
  lines.push('2. صفر نقط (.) وصفر فواصل (, أو ،) وصفر أقواس () داخل النص التسويقي — استخدم سطور قصيرة للتنفس وفتح See more.');
  lines.push('3. صفر ربط أداة التعريف العربية قبل أي كلمة إنجليزية — اكتب المصطلح الإنجليزي نظيفاً لوحده مثل Hook أو Copy أو Offer أو استخدم بديله العربي.');
  lines.push('4. صفر عناوين Bold أو Bullets أو حشو AI أو إيموجيز مبالغ فيها جوه نص البوست نفسه.');
  lines.push('5. التزام مطلق بـ Fact-To-Copy Firewall — ممنوع اختراع أرقام أو قصص شخصية غير حقيقية أو عروض أو كسر حدود الإثبات.');
  lines.push('6. مرّر المسودة على اختبار جزمة المشتري Buyer-Shoes ومحاكاة القارئ المصري KNOW-0107 ثم اختم المسودة بـ `READY FOR MAHMOUD REVIEW`.');
  lines.push('');

  // Section: Final Deliverables + Mode-Specific Visual / Design Brief
  lines.push(`## ${sectionNum}. المطلوب تسليمه الآن — النص + التوجيه البصري`);
  lines.push(
    resolvedPlatformMode === 'all_4'
      ? '1. اكتب **4 نسخ Platform-Native مستقلة تماماً** (فيسبوك ← لينكدإن ← إنستجرام ← إكس <=210 حرفاً للرد) متفصّلة على الهوية النشطة وتنتهي كل نسخة بـ `READY FOR MAHMOUD REVIEW`.'
      : `1. اكتب **نسخة Platform-Native جاهزة للنشر على ${targetPlatforms[0]?.nameAr || resolvedPlatformMode}** متفصّلة على الهوية النشطة وتنتهي بـ \`READY FOR MAHMOUD REVIEW\`.`
  );

  if (personaMode === 'mahmoud_human') {
    lines.push('2. اكتب بعدها **توجيه صورة موبايل حقيقية Candid لكواليس الورشة (ممنوع صور AI نهائياً!):**');
    lines.push('   - اقترح لقطة طبيعية حقيقية بالموبايل من مكتب الشغل أو الشاشة أو ورقة ملاحظات أو كوباية قهوة في السويس أو القاهرة.');
    lines.push('   - حدّد زاوية الكادر والإضاءة الطبيعية والعنصر البصري اللي يكمّل صدق الحكاية بدون استعراض.');
    lines.push('   - حدّد سطر خفيف واحد للستوري إن لزم — وممنوع تماماً توليد صور مصطنعة أو استخدام fal.ai.');
  } else if (personaMode === 'mahmoud_pro') {
    lines.push('2. اكتب بعدها **Design Brief كامل 4:5 Dark Luxury + برومبت Gemini Nano Banana جاهز للنسخ:**');
    lines.push(`   - **المقاس:** ${MAHMOUD_THINKING_OS.designBriefSpec.ratio}`);
    lines.push(`   - **الألوان:** ${MAHMOUD_THINKING_OS.designBriefSpec.palette}`);
    lines.push(`   - **الخطوط:** ${MAHMOUD_THINKING_OS.designBriefSpec.typography}`);
    lines.push(`   - **توزيع الكتل المعتمد:** ${MAHMOUD_THINKING_OS.designBriefSpec.signatureLayout}`);
    lines.push('   - **النص الحرفي جوه الصورة (OCR-Matched):** جملة الهوك + الكلمة البطلة بالهايلايتر البرتقالي `#FF6A00` + نص شرائح Carousel لو مناسب مع Slide 2 كخطاف مستقل.');
    lines.push('   - **برومبت جاهز للنسخ مباشرة في Gemini Nano Banana** (محرك Gemini Nano Banana أو HTML فقط — ممنوع fal.ai نهائياً).');
  } else {
    const clientLabel = resolvedClient?.name || 'العميل';
    lines.push(`2. اكتب بعدها **Design Brief مخصص لهوية ${clientLabel} + برومبت Gemini Nano Banana جاهز للنسخ:**`);
    lines.push('   - المقاس المناسب للمنصة (4:5 Portrait للثابت والكاروسيل أو 9:16 للريلز) بهوية وألوان العميل الحقيقية فقط (ممنوع استخدام قالب براند محمود الشخصي في تصميم عميل!).');
    lines.push('   - حدّد النص الحرفي جوه الصورة (OCR-Matched) والكلمة المحورية، أو توجيه تصوير موبايل Lo-Fi UGC طبيعي لو أنسب للقطاع.');
    lines.push('   - اكتب **برومبت جاهز للنسخ مباشرة في Gemini Nano Banana** (ممنوع fal.ai نهائياً).');
  }

  return lines.join('\n').trim() + '\n';
}
