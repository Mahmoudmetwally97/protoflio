/**
 * مسطرة الورشة v6 — Client-Side Auto-Classifier & Auto-Feed Sync Engine
 * Pure ES module (zero external dependencies)
 * Matches shared taxonomy with `scripts/harvest_ideas.py` 100% and dynamically
 * adapts to any custom client workspace added by the user.
 */

import { PRELOADED_CLIENTS } from './mahmoud-vault.js';
import {
  listAutoInbox,
  listClients,
  upsertAutoInboxItems,
} from './db.js';

export const AUTO_FEED_SYNC_STORAGE_KEY = 'mastara_auto_feed_last_sync';

/* ==========================================================================
   1. SHARED NICHE TAXONOMY (100% PARITY WITH harvest_ideas.py)
   ========================================================================== */

export const NICHES = [
  {
    id: 'niche_marketing',
    labelAr: 'تسويق وكوبي وAI',
    labelEn: 'Marketing, Copy & AI',
    color: '#FF6A00',
    defaultClientId: 'client-mahmoud-workshop',
  },
  {
    id: 'niche_fb',
    labelAr: 'مطاعم وأكل',
    labelEn: 'Food & Restaurants',
    color: '#F59E0B',
    defaultClientId: 'client-shish-beef',
  },
  {
    id: 'niche_gaming',
    labelAr: 'جيمنج وميمز',
    labelEn: 'Gaming & Memes',
    color: '#8B5CF6',
    defaultClientId: 'client-rage',
  },
  {
    id: 'niche_suez',
    labelAr: 'السويس ومحلي',
    labelEn: 'Suez & Local',
    color: '#10B981',
    defaultClientId: 'client-qatma-fino',
  },
  {
    id: 'niche_fashion',
    labelAr: 'ملابس وإيكومرس',
    labelEn: 'Fashion & E-commerce',
    color: '#EC4899',
    defaultClientId: 'client-eleven11',
  },
  {
    id: 'niche_edtech',
    labelAr: 'أكاديميات وكورسات',
    labelEn: 'EdTech & Courses',
    color: '#38BDF8',
    defaultClientId: 'client-english-bloom',
  },
];

export const NICHE_MAP = Object.fromEntries(
  NICHES.map((niche) => [niche.id, niche])
);

/**
 * Looks up a niche metadata record by ID.
 * @param {string} id
 * @returns {object|null}
 */
export function getNicheById(id) {
  if (!id) return null;
  return NICHE_MAP[String(id).trim()] || null;
}

/* ==========================================================================
   2. ARABIC + ENGLISH NORMALIZATION & SAFE TOKEN MATCHING
   ========================================================================== */

const ARABIC_STOPWORDS = new Set([
  'في',
  'من',
  'علي',
  'الي',
  'عن',
  'مع',
  'هذا',
  'هذه',
  'ذلك',
  'التي',
  'الذي',
  'اللي',
  'كل',
  'بعد',
  'قبل',
  'بين',
  'حتي',
  'او',
  'ثم',
  'لكن',
  'مش',
  'عشان',
  'جدا',
  'فقط',
  'الان',
  'اليوم',
  'جديد',
  'مصر',
  'مصري',
  'مصرية',
  'السعوديه',
  'الخليج',
  'اونلاين',
  'شركه',
  'براند',
  'عميل',
  'مشروع',
  'صفحه',
  'حساب',
]);

const ENGLISH_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'your',
  'have',
  'will',
  'into',
  'over',
  'about',
  'brand',
  'client',
  'egypt',
  'online',
  'page',
  'post',
  'new',
  'www',
  'http',
  'https',
  'com',
  'net',
  'org',
]);

/**
 * Normalizes Arabic text (strips tashkeel/tatweel, unifies alef/taa marbuta/yaa)
 * and lowercases English text for deterministic classification.
 * @param {string} value
 * @returns {string}
 */
export function normalizeClassifierText(value = '') {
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

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isAsciiTerm(term) {
  return /^[a-z0-9\s._/#+-]+$/i.test(term);
}

/**
 * Matches a normalized keyword safely inside normalized text:
 * - Short/Latin terms require non-alphanumeric boundaries so "ai" never matches "daily".
 * - Arabic terms allow common Arabic prefixes (و/ف/ب/ك/ل/ال/وال/بال/كال/لل) at word start.
 */
function termMatchesText(normalizedText, rawTerm) {
  if (!normalizedText || !rawTerm) return false;
  const term = normalizeClassifierText(rawTerm);
  if (!term) return false;

  if (isAsciiTerm(term)) {
    const pattern = new RegExp(
      `(^|[^a-z0-9])${escapeRegex(term)}($|[^a-z0-9])`,
      'i'
    );
    return pattern.test(normalizedText);
  }

  // Arabic or mixed term
  const escaped = escapeRegex(term);
  const pattern = new RegExp(
    `(^|[\\s\\p{P}])(?:وال|بال|كال|فال|لل|ال|[وفبكل])?${escaped}(?=$|[\\s\\p{P}]|ه|ها|هم|ين|ون|ات|يه|ي)`,
    'u'
  );
  return pattern.test(normalizedText);
}

function parseUrlParts(rawUrl = '') {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, host: '', path: '', fullLower: '' };
  }
  const withProto = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.includes('.') && !trimmed.includes(' ')
    ? `https://${trimmed}`
    : '';
  if (!withProto) {
    return {
      valid: false,
      host: '',
      path: '',
      fullLower: trimmed.toLowerCase(),
    };
  }
  try {
    const parsed = new URL(withProto);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = `${parsed.pathname}${parsed.search}`.toLowerCase();
    return {
      valid: true,
      host,
      path,
      fullLower: `${host}${path}`,
    };
  } catch {
    return {
      valid: false,
      host: '',
      path: '',
      fullLower: trimmed.toLowerCase(),
    };
  }
}

/* ==========================================================================
   3. WEIGHTED RULES FOR BUILT-IN BRANDS, DOMAINS & 6 NICHES
   ========================================================================== */

const BUILTIN_BRAND_TO_NICHE = {
  'client-mahmoud-workshop': 'niche_marketing',
  'client-shish-beef': 'niche_fb',
  'client-rage': 'niche_gaming',
  'client-qatma-fino': 'niche_suez',
  'client-eleven11': 'niche_fashion',
  'client-english-bloom': 'niche_edtech',
  'client-ajyal': 'niche_edtech',
};

const BUILTIN_CLIENT_NAMES = Object.fromEntries(
  PRELOADED_CLIENTS.map((c) => [c.id, c.name])
);

/**
 * URL / Domain specific rules inspected before or alongside text keywords.
 * Note: Generic platforms like `facebook.com/ads/library` carry moderate weight
 * so explicit brand/niche text (e.g., "إعلان برجر شيش بيف") cleanly overrides them!
 */
const URL_SIGNAL_RULES = [
  {
    match: (u) => u.host.includes('ragegames.net'),
    brandId: 'client-rage',
    nicheId: 'niche_gaming',
    brandWeight: 55,
    nicheWeight: 42,
    keyword: 'ragegames.net',
  },
  {
    match: (u) =>
      u.fullLower.includes('facebook.com/rageegcf') ||
      u.fullLower.includes('61596278344880') ||
      u.fullLower.includes('1289988091891900') ||
      u.fullLower.includes('discord.gg/zhjpmxzd3'),
    brandId: 'client-rage',
    nicheId: 'niche_gaming',
    brandWeight: 55,
    nicheWeight: 42,
    keyword: 'rage-official-url',
  },
  {
    match: (u) =>
      u.host.includes('z8games.com') ||
      u.fullLower.includes('crossfire') ||
      u.host.includes('discord.gg') ||
      u.host.includes('twitch.tv') ||
      u.host.includes('ign.com') ||
      u.host.includes('pcgamer.com'),
    brandId: 'client-rage',
    nicheId: 'niche_gaming',
    brandWeight: 22,
    nicheWeight: 26,
    keyword: 'gaming-url',
  },
  {
    match: (u) =>
      u.host.includes('mahmoudmetwally97.github.io') ||
      u.fullLower.includes('mahmoudmetwallyxd') ||
      u.fullLower.includes('mahmoud-metwally-markter'),
    brandId: 'client-mahmoud-workshop',
    nicheId: 'niche_marketing',
    brandWeight: 55,
    nicheWeight: 40,
    keyword: 'mahmoud-workshop-url',
  },
  {
    match: (u) =>
      u.host.includes('socialmediatoday.com') ||
      u.host.includes('searchengineland.com') ||
      u.host.includes('adweek.com') ||
      u.host.includes('marketingdive.com') ||
      u.host.includes('hubspot.com') ||
      u.host.includes('about.fb.com'),
    brandId: 'client-mahmoud-workshop',
    nicheId: 'niche_marketing',
    brandWeight: 24,
    nicheWeight: 30,
    keyword: 'marketing-source-url',
  },
  {
    match: (u) => u.fullLower.includes('facebook.com/ads/library'),
    brandId: 'client-mahmoud-workshop',
    nicheId: 'niche_marketing',
    brandWeight: 7,
    nicheWeight: 8,
    keyword: 'meta-ads-library',
  },
  {
    match: (u) => u.host.includes('linkedin.com'),
    brandId: 'client-mahmoud-workshop',
    nicheId: 'niche_marketing',
    brandWeight: 8,
    nicheWeight: 9,
    keyword: 'linkedin.com',
  },
  {
    match: (u) =>
      u.fullLower.includes('shishbeef') || u.fullLower.includes('shish-beef'),
    brandId: 'client-shish-beef',
    nicheId: 'niche_fb',
    brandWeight: 55,
    nicheWeight: 36,
    keyword: 'shish-beef-url',
  },
  {
    match: (u) =>
      u.fullLower.includes('qatmafino') || u.fullLower.includes('qatma-fino'),
    brandId: 'client-qatma-fino',
    nicheId: 'niche_suez',
    brandWeight: 55,
    nicheWeight: 36,
    keyword: 'qatma-fino-url',
  },
  {
    match: (u) =>
      u.fullLower.includes('eleven11') || u.fullLower.includes('eleven-11'),
    brandId: 'client-eleven11',
    nicheId: 'niche_fashion',
    brandWeight: 55,
    nicheWeight: 36,
    keyword: 'eleven11-url',
  },
  {
    match: (u) =>
      u.fullLower.includes('englishbloom') ||
      u.fullLower.includes('english-bloom'),
    brandId: 'client-english-bloom',
    nicheId: 'niche_edtech',
    brandWeight: 55,
    nicheWeight: 36,
    keyword: 'english-bloom-url',
  },
  {
    match: (u) => u.fullLower.includes('ajyal'),
    brandId: 'client-ajyal',
    nicheId: 'niche_edtech',
    brandWeight: 48,
    nicheWeight: 32,
    keyword: 'ajyal-url',
  },
];

/**
 * Built-in brand signature keywords (high precision -> strong brand weights).
 */
const BRAND_KEYWORD_RULES = {
  'client-rage': [
    ['rage mena', 52],
    ['rage fire', 50],
    ['ragegames', 52],
    ['rageegcf', 52],
    ['crossfire', 42],
    ['كروس فاير', 42],
    ['rage', 30],
    ['play coin', 38],
    ['cash dash', 38],
    ['nezha', 34],
    ['seraphina', 34],
    ['black widow', 28],
    ['black market', 24],
    ['pc cafe', 26],
    ['سيبرات', 26],
    ['سايبر', 22],
    ['سنايبر', 24],
    ['sniper', 24],
    ['رانكد', 24],
    ['ranked', 22],
    ['1vs1', 26],
    ['كلان', 20],
    ['كلانات', 22],
    ['سكواد', 18],
    ['سيرفر', 18],
    ['ign', 20],
    ['rp', 14],
    ['anti-cheat', 24],
    ['جيمرز', 18],
    ['جيمنج', 18],
    ['fps', 20],
    ['esports', 18],
    ['ديسكورد', 14],
    ['discord', 14],
  ],
  'client-shish-beef': [
    ['شيش بيف', 55],
    ['shish beef', 55],
    ['كفر الزيات', 44],
    ['ميدان اوسكار', 42],
    ['مطبخ مفتوح', 32],
    ['برجر', 20],
    ['burger', 20],
    ['مشويات', 18],
    ['جريل', 16],
    ['سجق مدخن', 24],
    ['حواوشي', 18],
    ['طرب', 16],
    ['كفته', 15],
    ['ساندوتش', 14],
    ['ساندوتشات', 14],
    ['مطعم', 14],
    ['مطاعم', 13],
    ['سهره 3 الفجر', 26],
  ],
  'client-qatma-fino': [
    ['قطمه فينو', 55],
    ['qatma fino', 55],
    ['شارع الالبان', 46],
    ['الشيف عبدالله', 40],
    ['سويس', 36],
    ['سويسي', 36],
    ['العين السخنه', 34],
    ['كورنيش السويس', 38],
    ['السويس الجديده', 36],
    ['كريب', 26],
    ['crepe', 26],
    ['فينو', 18],
    ['محافظه السويس', 38],
  ],
  'client-eleven11': [
    ['eleven 11', 55],
    ['eleven11', 55],
    ['اليفن 11', 50],
    ['هودي', 26],
    ['هوديز', 26],
    ['hoodie', 26],
    ['اوفرسايز', 28],
    ['oversize', 28],
    ['تيشيرت', 24],
    ['تيشرت', 24],
    ['t-shirt', 24],
    ['tshirt', 24],
    ['قطن', 20],
    ['ملابس', 18],
    ['هدوم', 18],
    ['ازياء', 16],
    ['فاشون', 16],
    ['fashion', 16],
    ['معاينه مجانيه', 28],
    ['الدفع عند الاستلام', 20],
    ['cod', 16],
    ['مرتجعات', 16],
    ['خامه', 14],
    ['مقاس', 12],
    ['مقاسات', 14],
    ['براندات ملابس', 22],
    ['ايكومرس', 16],
    ['تجاره الكترونيه', 15],
  ],
  'client-ajyal': [
    ['اكاديميه اجيال', 55],
    ['اجيال', 38],
    ['ajyal', 44],
    ['قران', 38],
    ['quran', 36],
    ['تحفيظ', 34],
    ['تجويد', 32],
    ['تلاوه', 28],
    ['نور البيان', 30],
    ['تسميع', 24],
    ['معلم قران', 34],
    ['حفظ القران', 36],
    ['حصه تجريبيه', 22],
  ],
  'client-english-bloom': [
    ['english bloom', 55],
    ['انجلش بلوم', 55],
    ['انجليزي', 28],
    ['انجليش', 28],
    ['english', 26],
    ['اللغه الانجليزيه', 30],
    ['تعلم الانجليزيه', 30],
    ['جرامر', 24],
    ['grammar', 24],
    ['ielts', 26],
    ['toefl', 26],
    ['محادثه انجليزي', 30],
    ['speaking', 18],
    ['كورس', 16],
    ['كورسات', 18],
    ['اكاديميه', 16],
    ['اكاديميات', 16],
    ['تعليم اونلاين', 16],
    ['دوره تدريبيه', 15],
    ['edtech', 20],
  ],
  'client-mahmoud-workshop': [
    ['ورشه محمود', 55],
    ['محمود متولي', 55],
    ['mahmoud metwally', 55],
    ['مسطره الورشه', 52],
    ['ورشه اللحام', 48],
    ['تحت البرواز', 48],
    ['كواليس الورشه', 48],
    ['اللحام البارد', 40],
    ['كوبي رايتنج', 32],
    ['كوبيرايتر', 32],
    ['كوبي', 26],
    ['copywriting', 32],
    ['copywriter', 32],
    ['copy', 18],
    ['تسويق', 22],
    ['التسويق الرقمي', 26],
    ['ماركتنج', 22],
    ['marketing', 22],
    ['كريتف استراتيجي', 28],
    ['creative strategy', 28],
    ['ميديا باينج', 24],
    ['media buying', 24],
    ['اعلانات', 14],
    ['اعلان', 5], // deliberately weak so "إعلان برجر شيش بيف" maps to Shish Beef
    ['محتوي', 12],
    ['كتابه محتوي', 22],
    ['هوك', 20],
    ['hook', 18],
    ['فانل', 20],
    ['funnel', 20],
    ['تموضع', 22],
    ['positioning', 22],
    ['conversion', 20],
    ['cro', 20],
    ['seo', 20],
    ['geo', 14],
    ['خوارزميه', 20],
    ['خوارزميات', 20],
    ['algorithm', 18],
    ['لينكدان', 22],
    ['لينكدإن', 22],
    ['linkedin', 20],
    ['ذكاء اصطناعي', 22],
    ['ai', 18],
    ['chatgpt', 18],
    ['claude', 18],
    ['gemini', 16],
    ['openai', 18],
    ['llm', 18],
    ['prompt', 18],
    ['برومبت', 18],
    ['automation', 16],
    ['اتمته', 16],
    ['بورتفوليو', 18],
    ['براند شخصي', 24],
    ['personal brand', 24],
    ['meta ads', 22],
    ['facebook ads', 22],
    ['google ads', 20],
    ['tiktok ads', 20],
  ],
};

/**
 * Niche keyword rules covering all 6 canonical niches.
 */
const NICHE_KEYWORD_RULES = {
  niche_marketing: [
    ['كوبي رايتنج', 30],
    ['كوبيرايتر', 30],
    ['كوبي', 24],
    ['copywriting', 30],
    ['copywriter', 28],
    ['copy', 16],
    ['تسويق', 24],
    ['التسويق', 24],
    ['ماركتنج', 22],
    ['marketing', 24],
    ['اعلانات مموله', 24],
    ['اعلانات', 16],
    ['اعلان', 5],
    ['ميديا باينج', 24],
    ['media buying', 24],
    ['كريتف استراتيجي', 26],
    ['creative strategy', 26],
    ['كتابه محتوي', 22],
    ['صناعه المحتوي', 20],
    ['محتوي', 12],
    ['هوك', 18],
    ['hook', 16],
    ['فانل', 18],
    ['funnel', 18],
    ['تموضع', 20],
    ['positioning', 20],
    ['تحويل', 12],
    ['conversion', 18],
    ['cro', 18],
    ['seo', 20],
    ['خوارزميه', 20],
    ['خوارزميات', 20],
    ['algorithm', 18],
    ['لينكدان', 22],
    ['linkedin', 20],
    ['ذكاء اصطناعي', 24],
    ['ai', 20],
    ['chatgpt', 18],
    ['claude', 18],
    ['gemini', 16],
    ['openai', 18],
    ['llm', 18],
    ['prompt', 18],
    ['برومبت', 18],
    ['اتمته', 16],
    ['automation', 16],
    ['ورشه اللحام', 32],
    ['تحت البرواز', 32],
    ['كواليس الورشه', 32],
    ['براند شخصي', 22],
    ['meta ads', 22],
    ['social media', 18],
    ['سوشيال ميديا', 18],
    ['مبيعات', 14],
    ['b2b', 16],
    ['saas', 16],
  ],
  niche_fb: [
    ['مطعم', 22],
    ['مطاعم', 22],
    ['اكل', 18],
    ['اكلات', 18],
    ['اكل الشارع', 24],
    ['برجر', 24],
    ['burger', 24],
    ['شيش بيف', 36],
    ['shish beef', 36],
    ['كريب', 22],
    ['crepe', 22],
    ['ساندوتش', 20],
    ['ساندوتشات', 20],
    ['مشويات', 22],
    ['شاورما', 20],
    ['فراخ', 16],
    ['دجاج', 16],
    ['كفته', 18],
    ['حواوشي', 20],
    ['طرب', 18],
    ['سجق', 18],
    ['بيتزا', 20],
    ['pizza', 20],
    ['مطبخ', 18],
    ['مطبخ مفتوح', 28],
    ['جريل', 18],
    ['منيو', 18],
    ['كافيه', 18],
    ['قهوه', 16],
    ['كوفي', 16],
    ['coffee', 16],
    ['فود', 18],
    ['food', 18],
    ['f&b', 22],
    ['دليفري', 14],
    ['شيف', 16],
    ['وصفات', 14],
    ['وجبه', 16],
    ['وجبات', 16],
    ['فطار', 14],
    ['عشا', 14],
    ['سحور', 14],
    ['كفر الزيات', 26],
  ],
  niche_gaming: [
    ['جيمنج', 26],
    ['جيمرز', 26],
    ['gaming', 26],
    ['gamers', 24],
    ['esports', 26],
    ['رياضات الكترونيه', 26],
    ['العاب فيديو', 24],
    ['العاب', 16],
    ['لعبه', 16],
    ['crossfire', 34],
    ['كروس فاير', 34],
    ['rage', 24],
    ['سنايبر', 24],
    ['sniper', 24],
    ['رانكد', 24],
    ['ranked', 22],
    ['fps', 24],
    ['valorant', 24],
    ['cs2', 24],
    ['pubg', 22],
    ['ببجي', 22],
    ['فالو', 20],
    ['فيفا', 18],
    ['كلان', 20],
    ['كلانات', 22],
    ['سكواد', 18],
    ['سيرفر', 18],
    ['سايبر', 22],
    ['سيبرات', 24],
    ['pc cafe', 24],
    ['ميمز', 22],
    ['ميم', 18],
    ['meme', 20],
    ['memes', 20],
    ['ديسكورد', 18],
    ['discord', 18],
    ['بلايستيشن', 20],
    ['playstation', 20],
    ['steam', 18],
    ['1vs1', 24],
    ['anti-cheat', 22],
    ['بطوله', 14],
  ],
  niche_suez: [
    ['سويس', 40],
    ['سويسي', 40],
    ['محافظه السويس', 42],
    ['العين السخنه', 36],
    ['سخنه', 24],
    ['كورنيش السويس', 40],
    ['السويس الجديده', 38],
    ['شارع الالبان', 38],
    ['قطمه فينو', 40],
    ['qatma fino', 40],
    ['بورتوفيق', 34],
    ['الاربعين السويس', 34],
    ['فيصل السويس', 32],
    ['قناه السويس', 30],
    ['ميناء السويس', 32],
    ['جروبات السويس', 36],
    ['مطاعم السويس', 40],
    ['محلي', 12],
  ],
  niche_fashion: [
    ['ملابس', 26],
    ['هدوم', 24],
    ['ازياء', 24],
    ['موضه', 22],
    ['فاشون', 24],
    ['fashion', 24],
    ['هودي', 26],
    ['هوديز', 26],
    ['hoodie', 26],
    ['تيشيرت', 26],
    ['تيشرت', 26],
    ['t-shirt', 24],
    ['tshirt', 24],
    ['اوفرسايز', 28],
    ['oversize', 28],
    ['قطن', 22],
    ['سويتشيرت', 24],
    ['بنطلون', 20],
    ['جاكيت', 20],
    ['ستريت وير', 24],
    ['streetwear', 24],
    ['eleven 11', 36],
    ['eleven11', 36],
    ['ايكومرس', 24],
    ['ecommerce', 24],
    ['e-commerce', 24],
    ['تجاره الكترونيه', 24],
    ['متجر الكتروني', 22],
    ['الدفع عند الاستلام', 20],
    ['cod', 18],
    ['مرتجعات', 18],
    ['معاينه', 18],
    ['خامه', 16],
    ['مقاسات', 16],
    ['شحن', 10],
    ['براندات مصريه', 22],
    ['ملابس اونلاين', 26],
  ],
  niche_edtech: [
    ['اكاديميه', 24],
    ['اكاديميات', 24],
    ['كورس', 22],
    ['كورسات', 24],
    ['courses', 22],
    ['course', 20],
    ['edtech', 28],
    ['تعليم اونلاين', 26],
    ['تعليم عن بعد', 26],
    ['منصه تعليميه', 24],
    ['دوره', 16],
    ['دورات', 18],
    ['انجليزي', 26],
    ['انجليش', 26],
    ['english', 24],
    ['اللغه الانجليزيه', 28],
    ['تعلم الانجليزيه', 28],
    ['english bloom', 36],
    ['جرامر', 22],
    ['grammar', 22],
    ['ielts', 24],
    ['toefl', 24],
    ['قران', 34],
    ['quran', 32],
    ['تحفيظ', 28],
    ['تجويد', 28],
    ['تلاوه', 24],
    ['اجيال', 28],
    ['ajyal', 30],
    ['حصه تجريبيه', 22],
    ['طلاب', 14],
    ['تدريب', 14],
    ['تاسيس اطفال', 22],
    ['معلم', 14],
  ],
};

/* ==========================================================================
   4. DYNAMIC CUSTOM CLIENT SCORING
   ========================================================================== */

function extractDistinctiveTokens(rawString) {
  const norm = normalizeClassifierText(rawString);
  if (!norm) return [];
  const rawTokens = norm
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const clean = [];
  const seen = new Set();
  for (let tok of rawTokens) {
    // Strip common Arabic leading conjunction/definite article so custom niche tokens match flexibly
    if (/^وال[\u0600-\u06FF]{3,}$/.test(tok)) {
      tok = tok.slice(3);
    } else if (/^ال[\u0600-\u06FF]{3,}$/.test(tok)) {
      tok = tok.slice(2);
    } else if (/^و[\u0600-\u06FF]{4,}$/.test(tok) && !tok.startsWith('ورش')) {
      tok = tok.slice(1);
    }
    if (tok.length < 3) continue;
    if (ARABIC_STOPWORDS.has(tok) || ENGLISH_STOPWORDS.has(tok)) continue;
    if (seen.has(tok)) continue;
    seen.add(tok);
    clean.push(tok);
  }
  return clean;
}

function scoreDynamicClients(normalizedText, urlParts, clients = []) {
  const safeClients = Array.isArray(clients) ? clients : [];
  const results = [];

  for (const client of safeClients) {
    if (!client || typeof client !== 'object' || !client.id || !client.name) {
      continue;
    }
    const id = String(client.id).trim();
    const isBuiltin = Object.prototype.hasOwnProperty.call(
      BUILTIN_BRAND_TO_NICHE,
      id
    );

    let score = 0;
    const matched = [];
    const combinedTarget = `${normalizedText} ${urlParts.fullLower}`.trim();

    // 1. Primary brand name segment (before "—" or "-" or "|")
    const primaryName = String(client.name)
      .split(/[—–|]/)[0]
      .trim();
    const primaryNorm = normalizeClassifierText(primaryName);
    const fullNameNorm = normalizeClassifierText(client.name);

    if (fullNameNorm.length >= 3 && termMatchesText(combinedTarget, fullNameNorm)) {
      score += isBuiltin ? 35 : 64;
      matched.push(primaryName || client.name);
    } else if (
      primaryNorm.length >= 3 &&
      termMatchesText(combinedTarget, primaryNorm)
    ) {
      score += isBuiltin ? 35 : 60;
      matched.push(primaryName);
    } else {
      // Check distinctive name tokens
      const nameTokens = extractDistinctiveTokens(primaryName);
      let nameHits = 0;
      for (const token of nameTokens) {
        if (token.length >= 3 && termMatchesText(combinedTarget, token)) {
          nameHits += 1;
          matched.push(token);
        }
      }
      if (nameHits >= 2) {
        score += isBuiltin ? 24 : 46;
      } else if (nameHits === 1 && !isBuiltin) {
        // Single distinctive non-stopword custom brand word
        const hitTok = matched[matched.length - 1] || '';
        score += hitTok.length >= 4 ? 32 : 20;
      }
    }

    // 2. Dynamic niche tokens (gives custom clients strong matching on their domain!)
    if (!isBuiltin && client.niche) {
      const nicheTokens = extractDistinctiveTokens(client.niche);
      let nicheHits = 0;
      for (const token of nicheTokens) {
        if (termMatchesText(combinedTarget, token)) {
          nicheHits += 1;
          matched.push(token);
        }
      }
      if (nicheHits > 0) {
        score += Math.min(44, nicheHits * 18);
      }
    }

    // 3. Competitor names added by the user
    if (Array.isArray(client.competitors)) {
      for (const comp of client.competitors) {
        const compNorm = normalizeClassifierText(comp);
        if (compNorm.length >= 4 && termMatchesText(combinedTarget, compNorm)) {
          score += isBuiltin ? 14 : 24;
          matched.push(String(comp).trim());
        }
      }
    }

    if (score > 0) {
      results.push({
        client,
        score,
        isCustom: !isBuiltin,
        matchedKeywords: [...new Set(matched)],
      });
    }
  }

  return results;
}

/* ==========================================================================
   5. SUGGESTED SERIES, FORMAT, PLATFORM, DIMENSION & ANTI-COPY-PASTE ANGLE
   ========================================================================== */

function detectSuggestedPlatform(normalizedText, urlParts, clientId, series) {
  if (urlParts.host.includes('linkedin.com')) return 'linkedin';
  if (urlParts.host.includes('instagram.com')) return 'instagram';
  if (urlParts.host.includes('tiktok.com')) return 'tiktok';
  if (urlParts.host.includes('x.com') || urlParts.host.includes('twitter.com')) {
    return 'x';
  }
  if (urlParts.host.includes('facebook.com') || urlParts.host.includes('fb.watch')) {
    return 'facebook';
  }

  if (
    termMatchesText(normalizedText, 'لينكدان') ||
    termMatchesText(normalizedText, 'linkedin') ||
    termMatchesText(normalizedText, 'b2b')
  ) {
    return 'linkedin';
  }
  if (
    termMatchesText(normalizedText, 'تيك توك') ||
    termMatchesText(normalizedText, 'tiktok')
  ) {
    return 'tiktok';
  }
  if (
    termMatchesText(normalizedText, 'انستجرام') ||
    termMatchesText(normalizedText, 'instagram') ||
    termMatchesText(normalizedText, 'كاروسيل')
  ) {
    return 'instagram';
  }
  if (
    termMatchesText(normalizedText, 'ثريد') ||
    termMatchesText(normalizedText, 'تويتر')
  ) {
    return 'x';
  }

  if (clientId === 'client-mahmoud-workshop') {
    return series === '#تحت_البرواز' ? 'linkedin' : 'facebook';
  }
  if (clientId === 'client-eleven11' || clientId === 'client-english-bloom') {
    return 'instagram';
  }
  return 'facebook';
}

function detectSuggestedFormat(normalizedText, urlParts, nicheId, platform, series) {
  if (
    urlParts.path.includes('/reel') ||
    urlParts.host.includes('tiktok.com') ||
    urlParts.host.includes('youtube.com') ||
    urlParts.host.includes('youtu.be') ||
    termMatchesText(normalizedText, 'ريل') ||
    termMatchesText(normalizedText, 'ريلز') ||
    termMatchesText(normalizedText, 'reel') ||
    termMatchesText(normalizedText, 'فيديو')
  ) {
    return 'reel';
  }
  if (
    termMatchesText(normalizedText, 'كاروسيل') ||
    termMatchesText(normalizedText, 'carousel') ||
    termMatchesText(normalizedText, 'شرائح') ||
    termMatchesText(normalizedText, 'pdf')
  ) {
    return 'carousel';
  }
  if (
    platform === 'x' ||
    termMatchesText(normalizedText, 'ثريد') ||
    termMatchesText(normalizedText, 'thread')
  ) {
    return 'thread';
  }
  if (
    termMatchesText(normalizedText, 'ستوري') ||
    termMatchesText(normalizedText, 'story')
  ) {
    return 'story';
  }
  if (
    termMatchesText(normalizedText, 'ميم') ||
    termMatchesText(normalizedText, 'ميمز') ||
    termMatchesText(normalizedText, 'meme') ||
    termMatchesText(normalizedText, 'تصميم')
  ) {
    return 'static';
  }

  if (series === '#تحت_البرواز' || series === '#ورشة_اللحام') return 'carousel';
  if (nicheId === 'niche_fb' || nicheId === 'niche_fashion' || nicheId === 'niche_edtech') {
    return 'reel';
  }
  if (nicheId === 'niche_gaming') return 'static';
  if (nicheId === 'niche_suez') return 'text';
  return 'text';
}

function detectSuggestedDimensionId(normalizedText) {
  if (
    termMatchesText(normalizedText, 'اعتراض') ||
    termMatchesText(normalizedText, 'غالي') ||
    termMatchesText(normalizedText, 'سعر') ||
    termMatchesText(normalizedText, 'مرتجعات') ||
    termMatchesText(normalizedText, 'خوف') ||
    termMatchesText(normalizedText, 'تردد') ||
    termMatchesText(normalizedText, 'شكوي')
  ) {
    return 'objection';
  }
  if (
    termMatchesText(normalizedText, 'عرض') ||
    termMatchesText(normalizedText, 'خصم') ||
    termMatchesText(normalizedText, 'ضمان') ||
    termMatchesText(normalizedText, 'باكدج') ||
    termMatchesText(normalizedText, 'معاينه') ||
    termMatchesText(normalizedText, 'تجريبيه') ||
    termMatchesText(normalizedText, 'شحن') ||
    termMatchesText(normalizedText, 'offer')
  ) {
    return 'offer_risk';
  }
  if (
    termMatchesText(normalizedText, 'منافس') ||
    termMatchesText(normalizedText, 'فجوه') ||
    termMatchesText(normalizedText, 'مقارنه') ||
    termMatchesText(normalizedText, 'سوق')
  ) {
    return 'competitor_gap';
  }
  if (
    termMatchesText(normalizedText, 'كومنت') ||
    termMatchesText(normalizedText, 'ريفيو') ||
    termMatchesText(normalizedText, 'تجربه زبون') ||
    termMatchesText(normalizedText, 'كلام الزبون')
  ) {
    return 'voc_pain';
  }
  if (
    termMatchesText(normalizedText, 'واتساب') ||
    termMatchesText(normalizedText, 'رسائل') ||
    termMatchesText(normalizedText, 'تحويل') ||
    termMatchesText(normalizedText, 'فانل') ||
    termMatchesText(normalizedText, 'funnel') ||
    termMatchesText(normalizedText, 'cta')
  ) {
    return 'funnel_cta';
  }
  if (
    termMatchesText(normalizedText, 'هوك') ||
    termMatchesText(normalizedText, 'hook') ||
    termMatchesText(normalizedText, 'كوبي') ||
    termMatchesText(normalizedText, 'اعلان') ||
    termMatchesText(normalizedText, 'اعلانات')
  ) {
    return 'hook_angle';
  }
  return 'brand_opportunity';
}

function detectSuggestedSeries(clientId, nicheId, normalizedText, clientRecord) {
  if (clientId === 'client-mahmoud-workshop') {
    if (
      termMatchesText(normalizedText, 'كواليس') ||
      termMatchesText(normalizedText, 'تجربه') ||
      termMatchesText(normalizedText, 'شغل') ||
      termMatchesText(normalizedText, 'عميل')
    ) {
      return '#كواليس_الورشة';
    }
    if (
      termMatchesText(normalizedText, 'اعلان') ||
      termMatchesText(normalizedText, 'اعلانات') ||
      termMatchesText(normalizedText, 'كوبي') ||
      termMatchesText(normalizedText, 'هوك') ||
      termMatchesText(normalizedText, 'copy')
    ) {
      return '#ورشة_اللحام';
    }
    return '#تحت_البرواز';
  }
  if (clientId === 'client-rage') {
    if (
      termMatchesText(normalizedText, 'ميم') ||
      termMatchesText(normalizedText, 'ميمز') ||
      termMatchesText(normalizedText, 'سكواد') ||
      termMatchesText(normalizedText, 'تيم')
    ) {
      return 'إحياء المجتمع والميمز';
    }
    return 'RAGE Hype';
  }
  if (clientId === 'client-shish-beef') {
    return 'ثقة المطبخ المفتوح';
  }
  if (clientId === 'client-qatma-fino') {
    return 'البيع بالسعر الكامل · السويس';
  }
  if (clientId === 'client-eleven11') {
    return 'ضمان المتانة والمعاينة';
  }
  if (clientId === 'client-english-bloom') {
    return 'من التردد للكلام';
  }
  if (clientId === 'client-ajyal') {
    return 'طمأنينة ولي الأمر والحصة التجريبية';
  }

  // Dynamic custom client pillar if present
  if (
    clientRecord &&
    Array.isArray(clientRecord.pillars) &&
    clientRecord.pillars.length > 0
  ) {
    return String(clientRecord.pillars[0]).trim();
  }

  return 'محتوى عميل';
}

function buildSuggestedAngle(clientId, nicheId, clientName, series) {
  switch (clientId) {
    case 'client-mahmoud-workshop':
      if (series === '#ورشة_اللحام') {
        return 'شرّح الإعلان أو الفكرة بعين المشتري الشكاك وطلّع اللحام البارد في أول سطرين واكتب النسخة البديلة اللي تفتح المحفظة بدون Copy&Paste';
      }
      if (series === '#كواليس_الورشة') {
        return 'انقل درس حقيقي من كواليس الشغل اليومي بصورة موبايل طبيعية واربطه بقرار تسويقي عملي يفيد صاحب البيزنس فوراً';
      }
      return 'اكشف العطل اللي تحت البرواز في التسعير أو العرض أو الخوارزمية بلغة قرار واضحة لأصحاب البيزنس وحوّل الخبر لتشخيص أصلي مش تلخيص خبر';

    case 'client-rage':
      return 'استغل الترند بروح جيمرز CrossFire المصريين وحوّله لتحدي Ego في الرانكد أو ميم تيمات يجيب منشن و IGN في الكومنتات بدون لغة رسمية جافة';

    case 'client-shish-beef':
      return 'اربط الموضوع بلقمة شيش بيف الطازة من المطبخ المفتوح في كفر الزيات وورّي الحشو على الطبيعة وقفل سؤال الحجم والسعر مع سهرة 3 الفجر';

    case 'client-qatma-fino':
      return 'اربط الخبر بحياة أهل السويس وشارع الألبان وورّي الرغيف والحشو على الطبيعة لتشجيع الطلب بالسعر الكامل بدون حرق خصومات';

    case 'client-eleven11':
      return 'اقلب الموضوع لزاوية تكسير كليشيه قطن 100% وإثبات إن الخامة مش بتكش ولا تبهت مع راحة بال المعاينة المجانية عند باب البيت قبل الدفع';

    case 'client-english-bloom':
      return 'حوّل النقطة لموقف حقيقي في الشغل أو السفر يخلي المتعلم في الخليج يحس إنها مساحة آمنة يتكلم فيها إنجليزي من غير خوف من الغلط';

    case 'client-ajyal':
      return 'خاطب قلق الأم في الخليج ومصر بخصوص تشتت الطفل أونلاين وقدّم الحصة التجريبية المجانية كدليل عملي يطمنها قبل أي اشتراك';

    default: {
      const label = clientName || 'البراند';
      const nicheAngles = {
        niche_fb: `اربط الفكرة بزاوية الطعم والنظافة وإثبات الحجم على الطبيعة لبراند ${label} عشان تقفل تردد المشتري قبل الطلب`,
        niche_gaming: `حوّل الفكرة لتحدي مجتمع أو ميم جيمرز أصلي يخص ${label} يشعل التاج والشير بدون نسخ حرفي`,
        niche_suez: `اربط الخبر بواقع الشارع المحلي وحوّله لزاوية قريبة من زبون ${label} تفتح نقاش حقيقي في الكومنتات`,
        niche_fashion: `اكسر اعتراض الخامة والمقاس والشراء أونلاين لبراند ${label} بدليل واقعي وضمان يقلل مخاطرة الزبون`,
        niche_edtech: `ركز على وجع المتعلم وتردده قبل التسجيل لبراند ${label} وقدّم خطوة تجربة واضحة بدل الكلام النظري العام`,
        niche_marketing: `حوّل الفكرة لتشخيص عملي بعين المشتري الشكاك لبراند ${label} مع زاوية بيعية أصلية بدون Copy&Paste`,
      };
      return (
        nicheAngles[nicheId] ||
        `كيّف الفكرة على صوت ووجع جمهور ${label} بزاوية أصلية تقفل اعتراض الشراء بدون نسخ حرفي`
      );
    }
  }
}

/* ==========================================================================
   6. MAIN CLASSIFIER: classifyTextToBrandAndNiche
   ========================================================================== */

/**
 * Classifies arbitrary Arabic/English text + optional URL into the best matching
 * Brand (built-in OR custom user client) and canonical Niche (`NICHES`).
 *
 * @param {string} [text='']
 * @param {string} [url='']
 * @param {Array<object>} [clients=[]]
 * @returns {{ matchedClientId: string, matchedClientName: string, matchedNicheId: string, matchedNicheLabel: string, confidence: number, suggestedSeries: string, suggestedFormat: string, suggestedPlatform: string, suggestedAngle: string, suggestedDimensionId: string, matchedKeywords: string[] }}
 */
export function classifyTextToBrandAndNiche(text = '', url = '', clients = []) {
  const rawText = String(text || '').trim();
  const rawUrl = String(url || '').trim();

  if (!rawText && !rawUrl) {
    return {
      matchedClientId: '',
      matchedClientName: '',
      matchedNicheId: '',
      matchedNicheLabel: '',
      confidence: 0,
      suggestedSeries: '',
      suggestedFormat: 'text',
      suggestedPlatform: 'facebook',
      suggestedAngle: '',
      suggestedDimensionId: 'hook_angle',
      matchedKeywords: [],
    };
  }

  const normalizedText = normalizeClassifierText(rawText);
  const urlParts = parseUrlParts(rawUrl);
  const urlReadableText = normalizeClassifierText(
    urlParts.fullLower.replace(/[/?=&._-]+/g, ' ')
  );
  const combinedText = `${normalizedText} ${urlReadableText}`.trim();

  // Build unified client registry (live user clients override preloaded defaults)
  const clientById = new Map();
  for (const pre of PRELOADED_CLIENTS) {
    clientById.set(pre.id, pre);
  }
  const safeClients = Array.isArray(clients) ? clients : [];
  for (const c of safeClients) {
    if (c && typeof c === 'object' && c.id) {
      clientById.set(String(c.id).trim(), c);
    }
  }

  const brandScores = {};
  const brandKeywords = {};
  const nicheScores = {};
  const nicheKeywords = {};

  const addBrandScore = (brandId, pts, kw) => {
    brandScores[brandId] = (brandScores[brandId] || 0) + pts;
    if (!brandKeywords[brandId]) brandKeywords[brandId] = [];
    if (kw) brandKeywords[brandId].push(kw);
  };

  const addNicheScore = (nicheId, pts, kw) => {
    nicheScores[nicheId] = (nicheScores[nicheId] || 0) + pts;
    if (!nicheKeywords[nicheId]) nicheKeywords[nicheId] = [];
    if (kw) nicheKeywords[nicheId].push(kw);
  };

  // 1. Score URL/domain rules
  if (urlParts.fullLower) {
    for (const rule of URL_SIGNAL_RULES) {
      if (rule.match(urlParts)) {
        if (rule.brandId) addBrandScore(rule.brandId, rule.brandWeight, rule.keyword);
        if (rule.nicheId) addNicheScore(rule.nicheId, rule.nicheWeight, rule.keyword);
      }
    }
  }

  // 2. Score built-in brand keyword rules
  for (const [brandId, rules] of Object.entries(BRAND_KEYWORD_RULES)) {
    for (const [term, weight] of rules) {
      if (termMatchesText(combinedText, term)) {
        addBrandScore(brandId, weight, term);
      }
    }
  }

  // 3. Score canonical 6 niches
  for (const [nicheId, rules] of Object.entries(NICHE_KEYWORD_RULES)) {
    for (const [term, weight] of rules) {
      if (termMatchesText(combinedText, term)) {
        addNicheScore(nicheId, weight, term);
      }
    }
  }

  // 4. Dynamically score user clients (both custom clients & user-edited preloaded clients)
  const dynamicHits = scoreDynamicClients(normalizedText, urlParts, safeClients);
  let winningCustomHit = null;
  for (const hit of dynamicHits) {
    const cid = String(hit.client.id).trim();
    for (const kw of hit.matchedKeywords) {
      addBrandScore(cid, 0, kw);
    }
    brandScores[cid] = (brandScores[cid] || 0) + hit.score;
    if (
      hit.isCustom &&
      (!winningCustomHit || hit.score > winningCustomHit.score)
    ) {
      winningCustomHit = hit;
    }
  }

  // Determine top niche
  const sortedNiches = Object.entries(nicheScores).sort((a, b) => b[1] - a[1]);
  const topNicheEntry = sortedNiches[0] || null;

  // Determine top brand
  const sortedBrands = Object.entries(brandScores).sort((a, b) => b[1] - a[1]);
  const topBrandEntry = sortedBrands[0] || null;

  const topBrandScore = topBrandEntry ? topBrandEntry[1] : 0;
  const topNicheScore = topNicheEntry ? topNicheEntry[1] : 0;

  // Zero meaningful signals -> return empty match so live UI stays quiet
  if (topBrandScore <= 0 && topNicheScore <= 0) {
    return {
      matchedClientId: '',
      matchedClientName: '',
      matchedNicheId: '',
      matchedNicheLabel: '',
      confidence: 0,
      suggestedSeries: '',
      suggestedFormat: 'text',
      suggestedPlatform: 'facebook',
      suggestedAngle: '',
      suggestedDimensionId: 'hook_angle',
      matchedKeywords: [],
    };
  }

  let matchedClientId = '';
  let matchedNicheId = '';

  if (topBrandEntry && topBrandScore >= topNicheScore * 0.65) {
    matchedClientId = topBrandEntry[0];
    const isCustomWinner = !Object.prototype.hasOwnProperty.call(
      BUILTIN_BRAND_TO_NICHE,
      matchedClientId
    );

    if (isCustomWinner) {
      // Infer canonical niche from input text first, else from the custom client's own niche string
      if (topNicheEntry && topNicheScore >= 14) {
        matchedNicheId = topNicheEntry[0];
      } else {
        const customRec = clientById.get(matchedClientId);
        const clientMetaNorm = normalizeClassifierText(
          `${customRec?.niche || ''} ${customRec?.name || ''}`
        );
        let bestMetaNiche = 'niche_marketing';
        let bestMetaScore = 0;
        for (const [nId, rules] of Object.entries(NICHE_KEYWORD_RULES)) {
          let s = 0;
          for (const [term, w] of rules) {
            if (termMatchesText(clientMetaNorm, term)) s += w;
          }
          if (s > bestMetaScore) {
            bestMetaScore = s;
            bestMetaNiche = nId;
          }
        }
        matchedNicheId = bestMetaNiche;
      }
    } else {
      // Built-in brand won — align niche cleanly
      const brandDefaultNiche = BUILTIN_BRAND_TO_NICHE[matchedClientId];
      // Special nuanced case: Qatma Fino can pair with niche_suez (default) or niche_fb when only food/crepe matched
      if (
        matchedClientId === 'client-qatma-fino' &&
        (nicheScores.niche_suez || 0) === 0 &&
        (nicheScores.niche_fb || 0) > 0
      ) {
        matchedNicheId = 'niche_fb';
      } else if (
        topNicheEntry &&
        topNicheEntry[0] === brandDefaultNiche
      ) {
        matchedNicheId = topNicheEntry[0];
      } else {
        matchedNicheId = brandDefaultNiche || topNicheEntry?.[0] || 'niche_marketing';
      }
    }
  } else {
    // Niche won directly -> pick its default brand (or highest brand belonging to that niche)
    matchedNicheId = topNicheEntry ? topNicheEntry[0] : 'niche_marketing';
    const nicheMeta = getNicheById(matchedNicheId);

    // Check if an alternate brand in the same niche scored higher (e.g. Ajyal inside niche_edtech)
    let bestInNicheBrand = nicheMeta?.defaultClientId || 'client-mahmoud-workshop';
    let bestInNicheScore = brandScores[bestInNicheBrand] || 0;
    for (const [bId, bNiche] of Object.entries(BUILTIN_BRAND_TO_NICHE)) {
      if (bNiche === matchedNicheId && (brandScores[bId] || 0) > bestInNicheScore) {
        bestInNicheScore = brandScores[bId];
        bestInNicheBrand = bId;
      }
    }
    matchedClientId = bestInNicheBrand;
  }

  // If a custom client matched strongly by exact name, double-check it isn't overshadowed
  if (
    winningCustomHit &&
    winningCustomHit.score >= 46 &&
    winningCustomHit.score >= topBrandScore
  ) {
    matchedClientId = String(winningCustomHit.client.id).trim();
  }

  const matchedClientRecord = clientById.get(matchedClientId) || null;
  const matchedClientName =
    matchedClientRecord?.name ||
    BUILTIN_CLIENT_NAMES[matchedClientId] ||
    matchedClientId;

  const matchedNicheRecord = getNicheById(matchedNicheId) || NICHES[0];
  matchedNicheId = matchedNicheRecord.id;
  const matchedNicheLabel = matchedNicheRecord.labelAr;

  const combinedKeywords = [
    ...new Set([
      ...(brandKeywords[matchedClientId] || []),
      ...(nicheKeywords[matchedNicheId] || []),
    ]),
  ];

  // Calibrate confidence cleanly into 55–98%
  const rawStrength = Math.max(
    brandScores[matchedClientId] || 0,
    nicheScores[matchedNicheId] || 0
  );
  const bonusMulti = Math.min(14, Math.max(0, combinedKeywords.length - 1) * 4);
  const secondBrandScore = sortedBrands[1] ? sortedBrands[1][1] : 0;
  const marginBonus =
    topBrandScore > secondBrandScore + 15 ? 5 : 0;

  let confidence = Math.round(52 + Math.min(34, rawStrength * 0.65) + bonusMulti + marginBonus);
  confidence = Math.max(55, Math.min(98, confidence));

  const suggestedSeries = detectSuggestedSeries(
    matchedClientId,
    matchedNicheId,
    combinedText,
    matchedClientRecord
  );
  const suggestedPlatform = detectSuggestedPlatform(
    combinedText,
    urlParts,
    matchedClientId,
    suggestedSeries
  );
  const suggestedFormat = detectSuggestedFormat(
    combinedText,
    urlParts,
    matchedNicheId,
    suggestedPlatform,
    suggestedSeries
  );
  const suggestedDimensionId = detectSuggestedDimensionId(combinedText);
  const suggestedAngle = buildSuggestedAngle(
    matchedClientId,
    matchedNicheId,
    matchedClientName,
    suggestedSeries
  );

  return {
    matchedClientId,
    matchedClientName,
    matchedNicheId,
    matchedNicheLabel,
    confidence,
    suggestedSeries,
    suggestedFormat,
    suggestedPlatform,
    suggestedAngle,
    suggestedDimensionId,
    matchedKeywords: combinedKeywords,
  };
}

/* ==========================================================================
   7. AUTO-FEED SYNC ENGINE (fetchAndSyncAutoFeed)
   ========================================================================== */

function safeReadLastSyncMeta() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(AUTO_FEED_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function safeWriteLastSyncMeta(meta) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(AUTO_FEED_SYNC_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

/**
 * Returns the cached last sync metadata from `localStorage` if available.
 * @returns {object|null}
 */
export function getLastAutoFeedSyncMeta() {
  return safeReadLastSyncMeta();
}

/**
 * Fetches `./data/auto_feed.json?t=<timestamp>` (`cache: 'no-store'`), validates
 * the payload, re-classifies any unmapped item (or custom-client match) through
 * `classifyTextToBrandAndNiche`, persists via `upsertAutoInboxItems`, saves
 * sync metadata under `mastara_auto_feed_last_sync`, and returns a clean summary.
 * Never throws uncaught exceptions when offline or when fetch fails!
 *
 * @param {object} [options={}]
 * @param {string} [options.feedUrl='./data/auto_feed.json']
 * @param {Array<object>} [options.clients]
 * @param {typeof fetch} [options.fetchFn]
 * @returns {Promise<{ synced: boolean, generatedAt: string|null, totalInFeed: number, newlyAdded: number, updated: number, skipped: number, totalInbox: number, syncedAt?: string, offline?: boolean, error?: string }>}
 */
export async function fetchAndSyncAutoFeed(options = {}) {
  const safeOpts = options && typeof options === 'object' ? options : {};
  const baseFeedUrl = String(
    safeOpts.feedUrl || './data/auto_feed.json'
  ).trim();
  const fetchImpl =
    typeof safeOpts.fetchFn === 'function'
      ? safeOpts.fetchFn
      : typeof fetch === 'function'
      ? fetch
      : null;

  const lastMeta = safeReadLastSyncMeta();

  const readTotalInboxSafe = async () => {
    try {
      const activeItems = await listAutoInbox();
      return Array.isArray(activeItems) ? activeItems.length : 0;
    } catch {
      return Number(lastMeta?.totalInbox) || 0;
    }
  };

  if (!fetchImpl) {
    const totalInbox = await readTotalInboxSafe();
    return {
      synced: false,
      offline: true,
      error: 'Fetch API is unavailable in this environment.',
      generatedAt: lastMeta?.generatedAt || null,
      totalInFeed: 0,
      newlyAdded: 0,
      updated: 0,
      skipped: 0,
      totalInbox,
    };
  }

  try {
    const separator = baseFeedUrl.includes('?') ? '&' : '?';
    const requestUrl = `${baseFeedUrl}${separator}t=${Date.now()}`;

    const response = await fetchImpl(requestUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response || !response.ok) {
      const statusCode = response ? response.status : 0;
      const totalInbox = await readTotalInboxSafe();
      return {
        synced: false,
        offline: statusCode === 0,
        error: `Auto-feed HTTP error (${statusCode || 'network'}).`,
        generatedAt: lastMeta?.generatedAt || null,
        totalInFeed: 0,
        newlyAdded: 0,
        updated: 0,
        skipped: 0,
        totalInbox,
      };
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      const totalInbox = await readTotalInboxSafe();
      return {
        synced: false,
        offline: false,
        error: 'Invalid JSON payload in auto_feed.json.',
        generatedAt: lastMeta?.generatedAt || null,
        totalInFeed: 0,
        newlyAdded: 0,
        updated: 0,
        skipped: 0,
        totalInbox,
      };
    }

    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.items)) {
      const totalInbox = await readTotalInboxSafe();
      return {
        synced: false,
        offline: false,
        error: 'Malformed auto_feed.json payload: missing items array.',
        generatedAt: lastMeta?.generatedAt || null,
        totalInFeed: 0,
        newlyAdded: 0,
        updated: 0,
        skipped: 0,
        totalInbox,
      };
    }

    // Load live clients so custom user brands can also classify incoming feed items
    let clients = Array.isArray(safeOpts.clients) ? safeOpts.clients : null;
    if (!clients) {
      try {
        clients = await listClients();
      } catch {
        clients = PRELOADED_CLIENTS;
      }
    }

    const clientNameMap = new Map();
    for (const pre of PRELOADED_CLIENTS) {
      clientNameMap.set(pre.id, pre.name);
    }
    for (const c of clients) {
      if (c && c.id && c.name) clientNameMap.set(c.id, c.name);
    }

    const customClients = clients.filter(
      (c) =>
        c &&
        c.id &&
        !Object.prototype.hasOwnProperty.call(BUILTIN_BRAND_TO_NICHE, c.id)
    );

    const nowIso = new Date().toISOString();
    const preparedItems = [];

    for (const rawItem of payload.items) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const title = String(rawItem.title || '').trim();
      const url = String(rawItem.url || '').trim();
      if (!title && !url) continue;

      const summary = String(rawItem.summary || '').trim();
      const combinedText = `${title} ${summary} ${rawItem.sourceName || ''}`.trim();

      const hasValidNiche = Boolean(getNicheById(rawItem.matchedNicheId));
      const hasValidClient = Boolean(String(rawItem.matchedClientId || '').trim());
      const needsReclassify =
        !hasValidNiche ||
        !hasValidClient ||
        !String(rawItem.matchedClientName || '').trim() ||
        !String(rawItem.matchedNicheLabel || '').trim() ||
        !String(rawItem.suggestedAngle || '').trim() ||
        customClients.length > 0;

      let classified = null;
      if (needsReclassify) {
        classified = classifyTextToBrandAndNiche(combinedText, url, clients);
      }

      // Allow strong custom client match to override built-in default if user added a matching brand
      const customOverride =
        classified &&
        classified.matchedClientId &&
        !Object.prototype.hasOwnProperty.call(
          BUILTIN_BRAND_TO_NICHE,
          classified.matchedClientId
        ) &&
        classified.confidence >= 75;

      let matchedNicheId = hasValidNiche
        ? String(rawItem.matchedNicheId).trim()
        : classified?.matchedNicheId || 'niche_marketing';
      if (customOverride && classified.matchedNicheId) {
        matchedNicheId = classified.matchedNicheId;
      }
      const nicheMeta = getNicheById(matchedNicheId) || NICHES[0];
      matchedNicheId = nicheMeta.id;

      let matchedClientId = customOverride
        ? classified.matchedClientId
        : hasValidClient
        ? String(rawItem.matchedClientId).trim()
        : classified?.matchedClientId || nicheMeta.defaultClientId;

      const matchedClientName =
        clientNameMap.get(matchedClientId) ||
        String(rawItem.matchedClientName || '').trim() ||
        classified?.matchedClientName ||
        matchedClientId;

      const matchedNicheLabel =
        nicheMeta.labelAr ||
        String(rawItem.matchedNicheLabel || '').trim() ||
        classified?.matchedNicheLabel ||
        NICHES[0].labelAr;

      const rawConf = Number(rawItem.confidence);
      const confidence =
        customOverride && classified?.confidence
          ? classified.confidence
          : Number.isFinite(rawConf) && rawConf > 0
          ? Math.max(55, Math.min(98, Math.round(rawConf)))
          : classified?.confidence || 58;

      const suggestedSeries =
        (customOverride ? classified?.suggestedSeries : '') ||
        String(rawItem.suggestedSeries || '').trim() ||
        classified?.suggestedSeries ||
        '#تحت_البرواز';

      const suggestedAngle =
        (customOverride ? classified?.suggestedAngle : '') ||
        String(rawItem.suggestedAngle || '').trim() ||
        classified?.suggestedAngle ||
        buildSuggestedAngle(
          matchedClientId,
          matchedNicheId,
          matchedClientName,
          suggestedSeries
        );

      preparedItems.push({
        id: String(rawItem.id || '').trim() || undefined,
        urlHash: String(rawItem.urlHash || '').trim() || undefined,
        title,
        summary,
        sourceName: String(rawItem.sourceName || '').trim(),
        url,
        publishedAt: String(rawItem.publishedAt || '').trim() || nowIso,
        fetchedAt: nowIso,
        matchedClientId,
        matchedClientName,
        matchedNicheId,
        matchedNicheLabel,
        confidence,
        suggestedSeries,
        suggestedFormat:
          String(rawItem.suggestedFormat || '').trim() ||
          classified?.suggestedFormat ||
          undefined,
        suggestedPlatform:
          String(rawItem.suggestedPlatform || '').trim() ||
          classified?.suggestedPlatform ||
          undefined,
        suggestedAngle,
        suggestedDimensionId:
          String(rawItem.suggestedDimensionId || '').trim() ||
          classified?.suggestedDimensionId ||
          undefined,
        matchedKeywords: Array.isArray(rawItem.matchedKeywords)
          ? rawItem.matchedKeywords
          : classified?.matchedKeywords || [],
        status: 'new',
      });
    }

    const upsertSummary = await upsertAutoInboxItems(preparedItems);
    const totalInbox = await readTotalInboxSafe();
    const generatedAt = String(payload.generatedAt || '').trim() || nowIso;
    const syncedAt = new Date().toISOString();

    const syncMeta = {
      syncedAt,
      generatedAt,
      sourceCount: Number(payload.sourceCount) || 0,
      totalInFeed: preparedItems.length,
      newlyAdded: upsertSummary.inserted,
      updated: upsertSummary.updated,
      skipped: upsertSummary.skipped,
      totalInbox,
    };
    safeWriteLastSyncMeta(syncMeta);

    return {
      synced: true,
      generatedAt,
      syncedAt,
      totalInFeed: preparedItems.length,
      newlyAdded: upsertSummary.inserted,
      updated: upsertSummary.updated,
      skipped: upsertSummary.skipped,
      totalInbox,
    };
  } catch (err) {
    const totalInbox = await readTotalInboxSafe();
    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    return {
      synced: false,
      offline: isOffline || true,
      error: err instanceof Error ? err.message : String(err || 'Sync failed'),
      generatedAt: lastMeta?.generatedAt || null,
      totalInFeed: 0,
      newlyAdded: 0,
      updated: 0,
      skipped: 0,
      totalInbox,
    };
  }
}
