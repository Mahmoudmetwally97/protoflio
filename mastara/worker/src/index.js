/**
 * مسطرة الورشة v7 — Production Cloudflare Worker (mastara-live-radar)
 *
 * Exposes:
 *   GET /live-feed   -> Live parallel Egypt Trends + 7-Niche RSS aggregator & classifier
 *                       returning the exact auto_feed.json schema with 15-min edge caching.
 *   GET /health      -> Lightweight health status JSON.
 *   OPTIONS *        -> Full CORS preflight.
 *
 * Zero Node.js dependencies — pure Web Standards + Cloudflare Workers Cache API.
 * Strictly stateless per request (no module-level mutable request state).
 */

const CACHE_TTL_SECONDS = 900; // 15 minutes
const FEED_TIMEOUT_MS = 7500;
const MAX_FEED_BYTES = 524288; // 512 KB cap per upstream feed to protect Worker memory
const MAX_TOTAL_ITEMS = 56;
const MAX_PER_NICHE = 8;
const MAX_GTRENDS_EGYPT = 4;
const MAX_PER_CLIENT_EDTECH = 4;

const CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  'Access-Control-Max-Age': '86400',
});

const USER_AGENT =
  'Mozilla/5.0 (compatible; MastaraLiveRadarWorker/7.0; +https://mahmoudmetwally97.github.io/protoflio/mastara/)';

/* ==========================================================================
   1. SHARED 7-NICHE & 7-CLIENT TAXONOMY (100% PARITY WITH harvest_ideas.py)
   ========================================================================== */

const CLIENTS = Object.freeze({
  'client-mahmoud-workshop': {
    id: 'client-mahmoud-workshop',
    name: 'ورشة محمود متولي — البراند الشخصي',
    nicheId: 'niche_marketing',
  },
  'client-rage': {
    id: 'client-rage',
    name: 'RAGE Mena — CrossFire',
    nicheId: 'niche_gaming',
  },
  'client-shish-beef': {
    id: 'client-shish-beef',
    name: 'شيش بيف — مطاعم',
    nicheId: 'niche_fb',
  },
  'client-qatma-fino': {
    id: 'client-qatma-fino',
    name: 'قطمة فينو — السويس',
    nicheId: 'niche_suez',
  },
  'client-eleven11': {
    id: 'client-eleven11',
    name: 'Eleven 11 — ملابس رجالي',
    nicheId: 'niche_fashion',
  },
  'client-english-bloom': {
    id: 'client-english-bloom',
    name: 'English Bloom — إنجليزي الخليج',
    nicheId: 'niche_edtech',
  },
  'client-ajyal': {
    id: 'client-ajyal',
    name: 'أكاديمية أجيال — تعليم قرآن',
    nicheId: 'niche_edtech',
  },
});

const NICHES = Object.freeze({
  niche_egypt_trends: {
    id: 'niche_egypt_trends',
    label: 'تريندات مصر والشارع',
    defaultClientId: 'client-mahmoud-workshop',
  },
  niche_marketing: {
    id: 'niche_marketing',
    label: 'تسويق وكوبي وAI',
    defaultClientId: 'client-mahmoud-workshop',
  },
  niche_fb: {
    id: 'niche_fb',
    label: 'مطاعم وأكل',
    defaultClientId: 'client-shish-beef',
  },
  niche_gaming: {
    id: 'niche_gaming',
    label: 'جيمنج وميمز',
    defaultClientId: 'client-rage',
  },
  niche_suez: {
    id: 'niche_suez',
    label: 'السويس ومحلي',
    defaultClientId: 'client-qatma-fino',
  },
  niche_fashion: {
    id: 'niche_fashion',
    label: 'ملابس وإيكومرس',
    defaultClientId: 'client-eleven11',
  },
  niche_edtech: {
    id: 'niche_edtech',
    label: 'أكاديميات وكورسات',
    defaultClientId: 'client-english-bloom',
  },
});

function gnewsEgAr(query) {
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ar&gl=EG&ceid=EG:ar`;
}

const FEEDS = Object.freeze([
  {
    id: 'gtrends_eg',
    name: 'Google Trends مصر — التريند اللحظي',
    url: 'https://trends.google.com/trending/rss?geo=EG',
    hintNiche: 'niche_egypt_trends',
    hintClient: 'client-mahmoud-workshop',
    bucketGroup: 'gtrends',
  },
  {
    id: 'gnews_viral_eg',
    name: 'Google News مصر — تريندات الشارع والسوشيال',
    url: gnewsEgAr(
      '("ترند" OR "التريند" OR "السوشيال ميديا" OR "مواقع التواصل" OR "رواد مواقع التواصل" OR "تصدّر الترند") مصر when:14d'
    ),
    hintNiche: 'niche_egypt_trends',
    hintClient: 'client-mahmoud-workshop',
    bucketGroup: 'viral_news',
  },
  {
    id: 'gnews_marketing_eg',
    name: 'Google News مصر — التسويق والذكاء الاصطناعي',
    url: gnewsEgAr(
      '("التسويق الرقمي" OR "التسويق الإلكتروني" OR "صناعة المحتوى" OR "إعلانات السوشيال" OR "الذكاء الاصطناعي") مصر when:45d'
    ),
    hintNiche: 'niche_marketing',
    hintClient: 'client-mahmoud-workshop',
    bucketGroup: 'local',
  },
  {
    id: 'gnews_fb_eg',
    name: 'Google News مصر — المطاعم والأكل',
    url: gnewsEgAr(
      '("مطاعم" OR "الوجبات السريعة" OR "أكل الشارع" OR "ساندوتش" OR "مشويات" OR "برجر" OR "كريب") مصر when:90d'
    ),
    hintNiche: 'niche_fb',
    hintClient: 'client-shish-beef',
    bucketGroup: 'local',
  },
  {
    id: 'gnews_gaming_mena',
    name: 'Google News مصر — الجيمنج والإيسبورتس',
    url: gnewsEgAr(
      '("ألعاب الفيديو" OR "الألعاب الإلكترونية" OR "الرياضات الإلكترونية" OR esports OR CrossFire OR "جيمرز") (مصر OR السعودية) when:90d'
    ),
    hintNiche: 'niche_gaming',
    hintClient: 'client-rage',
    bucketGroup: 'local',
  },
  {
    id: 'gnews_suez_eg',
    name: 'Google News مصر — السويس',
    url: gnewsEgAr(
      '("محافظة السويس" OR "كورنيش السويس" OR "السويس الجديدة" OR "العين السخنة" OR "مطاعم السويس") when:45d'
    ),
    hintNiche: 'niche_suez',
    hintClient: 'client-qatma-fino',
    bucketGroup: 'local',
  },
  {
    id: 'gnews_fashion_eg',
    name: 'Google News مصر — الملابس والإيكومرس',
    url: gnewsEgAr(
      '("التجارة الإلكترونية" OR "ملابس أونلاين" OR "براندات مصرية" OR "سوق الملابس" OR "الأزياء في مصر" OR "العلامات المحلية") مصر when:90d'
    ),
    hintNiche: 'niche_fashion',
    hintClient: 'client-eleven11',
    bucketGroup: 'local',
  },
  {
    id: 'gnews_edtech_english',
    name: 'Google News — الإنجليزي والكورسات',
    url: gnewsEgAr(
      '("اللغة الإنجليزية" OR "تعلم الإنجليزية" OR "كورسات أونلاين" OR "منصات التعليم" OR "التعليم عن بعد") (مصر OR السعودية) when:90d'
    ),
    hintNiche: 'niche_edtech',
    hintClient: 'client-english-bloom',
    bucketGroup: 'local',
  },
  {
    id: 'gnews_edtech_quran',
    name: 'Google News — تعليم القرآن أونلاين',
    url: gnewsEgAr(
      '("تحفيظ القرآن" OR "تعليم القرآن" OR "حفظ القرآن" OR "المقرأة الإلكترونية") when:90d'
    ),
    hintNiche: 'niche_edtech',
    hintClient: 'client-ajyal',
    bucketGroup: 'local',
  },
]);

const BLOCKED_NOISE_TOKENS = Object.freeze([
  'تصادم',
  'حريق',
  'مصرع',
  'مقتل',
  'انتحار',
  'اغتيال',
  'انفجار',
  'جريمه قتل',
  'مذبحه',
  'القوائم الماليه',
  'طرح اسهمها في البورصه',
  'انتاج الاسمده',
  'الاسلاموفوبيا',
  'الاسلام السياسي',
  'منتخب السويس بتروجت',
  'منتخب السويس بتروجيت',
  'حراسه مرمي الاهلي',
  'اشرف بن شرقي',
  'جون برجر',
  'مواجهات واعتقالات',
  'القبض علي',
  'سقوط عصابه',
  'حادث سير',
  'وفاه',
  'جنازه',
  'رئاسه مجلس الوزراء',
  'المركز الاعلامي لمجلس الوزراء',
  'licensable picture',
  'voetbal',
]);

const NICHE_KEYWORDS = Object.freeze({
  niche_egypt_trends: [
    ['ترند', 12], ['الترند', 12], ['تريند', 12], ['التريند', 12],
    ['تريندات مصر', 14], ['تريند جوجل مصر', 16], ['مواقع التواصل', 10],
    ['رواد مواقع التواصل', 12], ['اشعلت مواقع التواصل', 12],
    ['الشارع المصري', 10], ['سعر الذهب', 9], ['سعر الدهب', 9],
    ['اسعار الذهب', 9], ['الدولار', 7], ['البنزين', 8], ['جيميل', 8],
    ['طقس مصر', 8], ['الطقس اليوم', 8], ['سائق مصري', 9],
    ['فيديو يشغل', 10], ['جدل السوشيال', 11], ['تصدر الترند', 12],
    ['حجم بحث', 10], ['google trends', 12], ['viral', 9], ['trending', 9],
  ],
  niche_marketing: [
    ['تسويق', 6], ['التسويق', 6], ['تسويق رقمي', 8], ['التسويق الرقمي', 8],
    ['التسويق الالكتروني', 8], ['صناعه المحتوي', 9], ['محتوي', 5],
    ['كوبي', 8], ['copywriting', 9], ['copywriter', 9], ['اعلان', 5],
    ['اعلانات', 6], ['حمله اعلانيه', 8], ['مبيعات', 5], ['براند', 5],
    ['علامه تجاريه', 6], ['سوشيال ميديا', 7], ['فيسبوك', 4],
    ['انستجرام', 5], ['لينكدان', 6], ['تيك توك', 5], ['خوارزميه', 7],
    ['خوارزميات', 7], ['ذكاء اصطناعي', 7], ['الذكاء الاصطناعي', 7],
    ['marketing', 7], ['advertising', 7], ['meta', 6], ['social media', 7],
    ['linkedin', 6], ['instagram', 6], ['tiktok', 6], ['seo', 7],
    ['algorithm', 7], ['creator', 6], ['ai', 5], ['openai', 6],
    ['gemini', 6], ['chatgpt', 6], ['conversion', 7], ['funnel', 7],
  ],
  niche_fb: [
    ['مطعم', 8], ['مطاعم', 8], ['برجر', 9], ['شاورما', 8], ['كريب', 8],
    ['مشويات', 9], ['كفته', 8], ['ساندوتش', 8], ['سندوتش', 8],
    ['اكل الشارع', 9], ['وجبات سريعه', 8], ['منيو', 7], ['دليفري', 6],
    ['حواوشي', 8], ['كبده', 7], ['فراخ', 6], ['لحوم', 6], ['مطبخ', 6],
    ['فود بلوجر', 8], ['كفر الزيات', 10], ['شيش بيف', 12],
    ['restaurant', 7], ['burger', 8], ['fast food', 7], ['food', 5],
  ],
  niche_gaming: [
    ['crossfire', 14], ['ragegames', 14], ['كروس فاير', 13],
    ['العاب فيديو', 9], ['العاب الفيديو', 9], ['العاب الكترونيه', 9],
    ['الالعاب الالكترونيه', 9], ['رياضات الكترونيه', 9],
    ['الرياضات الالكترونيه', 9], ['esports', 9], ['gaming', 8],
    ['gamers', 8], ['جيمرز', 9], ['جيمنج', 9], ['سيرفر', 7],
    ['رانكد', 9], ['ranked', 8], ['fps', 8], ['valorant', 8],
    ['pubg', 7], ['gta', 7], ['ببجي', 7], ['ديسكورد', 7], ['سايبر', 6],
  ],
  niche_suez: [
    ['السويس', 12], ['محافظه السويس', 14], ['العين السخنه', 11],
    ['السخنه', 8], ['قناه السويس', 8], ['كورنيش السويس', 12],
    ['السويس الجديده', 12], ['بورتوفيق', 10], ['شارع الالبان', 12],
    ['قطمه فينو', 14], ['سويسي', 9], ['محافظ السويس', 11], ['suez', 10],
  ],
  niche_fashion: [
    ['ملابس', 9], ['ازياء', 9], ['الازياء', 9], ['تيشيرت', 9],
    ['هودي', 9], ['اوفرسايز', 10], ['oversize', 9], ['براند ملابس', 10],
    ['براندات مصريه', 10], ['العلامات المحليه', 10], ['ملابس رجالي', 10],
    ['ملابس اونلاين', 10], ['تجاره الكترونيه', 9], ['التجاره الالكترونيه', 9],
    ['ايكومرس', 9], ['ecommerce', 9], ['الدفع عند الاستلام', 9],
    ['eleven 11', 14], ['fashion', 7], ['apparel', 7], ['streetwear', 8],
  ],
  niche_edtech: [
    ['تعلم الانجليزيه', 11], ['اللغه الانجليزيه', 10], ['انجليزي', 8],
    ['الانجليزيه', 9], ['english', 8], ['ielts', 9], ['كورس', 7],
    ['كورسات', 8], ['تعليم عن بعد', 9], ['التعليم عن بعد', 9],
    ['منصات التعليم', 9], ['تحفيظ القران', 12], ['تعليم القران', 12],
    ['قران كريم', 10], ['القران الكريم', 10], ['تجويد', 10],
    ['مقراه', 10], ['حفظ القران', 12], ['english bloom', 14],
    ['اكاديميه اجيال', 14],
  ],
});

const CLIENT_BOOST_KEYWORDS = Object.freeze({
  'client-mahmoud-workshop': [
    ['كوبي', 10], ['copywriting', 10], ['اعلانات', 7], ['مبيعات', 6],
    ['خوارزميات', 7], ['ذكاء اصطناعي', 7], ['تسويق', 6],
    ['صناعه المحتوي', 9], ['marketing', 7], ['تريند', 8], ['ترند', 8],
  ],
  'client-rage': [
    ['crossfire', 15], ['ragegames', 15], ['كروس فاير', 14],
    ['esports', 9], ['fps', 8], ['جيمرز', 9], ['العاب', 7], ['سيرفر', 7],
  ],
  'client-shish-beef': [
    ['شيش بيف', 15], ['كفر الزيات', 14], ['برجر', 9], ['مشويات', 9],
    ['مطاعم', 8], ['اكل الشارع', 8], ['ساندوتش', 7],
  ],
  'client-qatma-fino': [
    ['قطمه فينو', 15], ['السويس', 12], ['العين السخنه', 10],
    ['شارع الالبان', 14], ['مطاعم السويس', 13], ['محافظه السويس', 12],
  ],
  'client-eleven11': [
    ['eleven 11', 15], ['ملابس', 9], ['ازياء', 9], ['تيشيرت', 10],
    ['اوفرسايز', 10], ['براندات مصريه', 10], ['العلامات المحليه', 10],
  ],
  'client-english-bloom': [
    ['english bloom', 15], ['انجليزي', 10], ['الانجليزيه', 10],
    ['english', 9], ['ielts', 9], ['كورسات', 7], ['منصات التعليم', 8],
  ],
  'client-ajyal': [
    ['اكاديميه اجيال', 15], ['قران', 12], ['القران', 12], ['تحفيظ', 12],
    ['تجويد', 11], ['مقراه', 11], ['ترتيل', 10],
  ],
});

/* ==========================================================================
   2. PURE WEB-STANDARD XML PARSING, TEXT CLEANING & SHA-1 HASHING
   ========================================================================== */

const NAMED_ENTITIES = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
});

function decodeXmlEntities(str) {
  if (!str) return '';
  return String(str).replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (m, code) => {
    if (code.startsWith('#x') || code.startsWith('#X')) {
      const cp = Number.parseInt(code.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    if (code.startsWith('#')) {
      const cp = Number.parseInt(code.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? m;
  });
}

function cleanHtmlText(raw) {
  if (!raw) return '';
  const unwrapped = String(raw).replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1');
  const decodedOnce = decodeXmlEntities(unwrapped);
  const stripped = decodedOnce.replace(/<[^>]+>/g, ' ');
  return decodeXmlEntities(stripped).replace(/\s+/g, ' ').trim();
}

function normalizeArabicEnglish(text) {
  if (!text) return '';
  return decodeXmlEntities(String(text))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeUrl(rawUrl) {
  if (!rawUrl) return '';
  try {
    const u = new URL(String(rawUrl).trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.toString();
  } catch {
    return '';
  }
}

function normalizeUrlForHash(rawUrl) {
  const u = new URL(rawUrl.trim());
  const scheme = u.protocol.replace(/:$/, '').toLowerCase();
  const host = u.host.toLowerCase();
  const path = u.pathname.replace(/\/+$/, '') || '/';
  const kept = [];
  for (const [k, v] of u.searchParams.entries()) {
    const kl = k.toLowerCase();
    if (!kl.startsWith('utm_') && !['fbclid', 'gclid', 'mc_cid', 'mc_eid'].includes(kl)) {
      kept.push([k, v]);
    }
  }
  kept.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
  const qs = kept.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `${scheme}://${host}${path}${qs ? `?${qs}` : ''}`;
}

async function computeUrlHash(url) {
  const norm = normalizeUrlForHash(url);
  const bytes = new TextEncoder().encode(norm);
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 12);
}

function titleDedupeKey(title) {
  return normalizeArabicEnglish(title)
    .replace(/[^\w\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
}

function isBlockedNoise(title, summary) {
  const norm = normalizeArabicEnglish(`${title} ${summary}`);
  return BLOCKED_NOISE_TOKENS.some((tok) => norm.includes(tok));
}

function parseDateToIso(rawDate, fallbackIso) {
  if (!rawDate) return fallbackIso;
  const ms = Date.parse(String(rawDate).trim());
  if (!Number.isFinite(ms)) return fallbackIso;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function extractTagContent(block, tagNames) {
  for (const name of tagNames) {
    const re = new RegExp(`<(?:[a-z0-9_-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-z0-9_-]+:)?${name}>`, 'i');
    const m = block.match(re);
    if (m && m[1] && m[1].trim()) {
      return m[1].trim();
    }
  }
  return '';
}

function extractAtomLink(block) {
  const alt = block.match(/<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (alt && alt[1]) return alt[1].trim();
  const anyHref = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (anyHref && anyHref[1]) return anyHref[1].trim();
  return extractTagContent(block, ['link']);
}

function cleanGoogleNewsTitle(title, sourceName) {
  let cleanTitle = title;
  let cleanSource = sourceName;
  if (cleanSource) {
    const suffix = ` - ${cleanSource}`;
    if (cleanTitle.endsWith(suffix) && cleanTitle.length > suffix.length + 8) {
      cleanTitle = cleanTitle.slice(0, -suffix.length).trim();
    }
    const pipeSuffix = `| ${cleanSource}`;
    if (cleanTitle.endsWith(pipeSuffix) && cleanTitle.length > pipeSuffix.length + 8) {
      cleanTitle = cleanTitle.slice(0, -pipeSuffix.length).trim();
    }
  } else {
    const idx = cleanTitle.lastIndexOf(' - ');
    if (idx >= 12 && cleanTitle.length - idx - 3 <= 60) {
      cleanSource = cleanTitle.slice(idx + 3).trim();
      cleanTitle = cleanTitle.slice(0, idx).trim();
    }
  }
  return { title: cleanTitle, sourceName: cleanSource };
}

function truncateTitle(title, maxLen = 140) {
  if (!title || title.length <= maxLen) return title;
  const slice = title.slice(0, maxLen - 3);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= 40 ? slice.slice(0, lastSpace).trimEnd() : slice.trimEnd();
  return `${cut}...`;
}

function parseGoogleTrendsBlock(block, feedCfg, fallbackIso) {
  // Remove nested news_item blocks temporarily when reading top-level trend term
  const withoutNews = block.replace(/<ht:news_item\b[\s\S]*?<\/ht:news_item>/gi, '');
  const trendTerm = cleanHtmlText(extractTagContent(withoutNews, ['title']));
  if (!trendTerm) return null;

  const traffic = cleanHtmlText(extractTagContent(withoutNews, ['approx_traffic']));
  const rawPub = extractTagContent(withoutNews, ['pubDate', 'published', 'updated']);

  const newsMatches = [...block.matchAll(/<ht:news_item\b[^>]*>([\s\S]*?)<\/ht:news_item>/gi)];
  let newsTitle = '';
  let newsUrl = '';
  let newsSource = '';
  let newsSnippet = '';

  for (const nm of newsMatches) {
    const nb = nm[1];
    const candSource = cleanHtmlText(extractTagContent(nb, ['news_item_source']));
    if (/[\u4E00-\u9FFF]/.test(candSource)) continue;
    const candTitle = cleanHtmlText(extractTagContent(nb, ['news_item_title']));
    const candUrl = sanitizeUrl(cleanHtmlText(extractTagContent(nb, ['news_item_url'])));
    if (candTitle || candUrl) {
      newsTitle = candTitle;
      newsUrl = candUrl;
      newsSource = candSource;
      newsSnippet = cleanHtmlText(extractTagContent(nb, ['news_item_snippet']));
      break;
    }
  }

  const arabicChars = (`${trendTerm} ${newsTitle}`).match(/[\u0600-\u06FF]/g) || [];
  if (arabicChars.length < 3) return null;
  if (/[\u4E00-\u9FFF]/.test(newsSource)) return null;

  const url =
    newsUrl ||
    sanitizeUrl(`https://trends.google.com/trending?geo=EG&q=${encodeURIComponent(trendTerm)}`);
  if (!url) return null;

  const rawCombinedTitle = newsTitle
    ? normalizeArabicEnglish(newsTitle).includes(normalizeArabicEnglish(trendTerm))
      ? `تريند جوجل مصر · ${newsTitle}`
      : `تريند جوجل مصر · ${trendTerm} — ${newsTitle}`
    : `تريند جوجل مصر · ${trendTerm}`;
  const title = truncateTitle(rawCombinedTitle);

  const sourceName = newsSource ? `Google Trends مصر · ${newsSource}` : feedCfg.name;
  const trafficLabel = traffic ? `بحجم بحث ${traffic}` : 'بزخم بحث متصاعد';
  let summary = newsSnippet
    ? `تريند جوجل مصر ${trafficLabel} — ${newsSnippet}`
    : `تريند بحث لحظي في مصر ${trafficLabel} عبر ${newsSource || 'Google Trends'} — اربطه بزاوية تحليلية في #تحت_البرواز أو ملاحظة عفوية في #كواليس_الورشة`;
  if (summary.length > 220) {
    summary = `${summary.slice(0, 217).trimEnd()}...`;
  }

  if (isBlockedNoise(title, summary)) return null;

  return {
    title,
    summary,
    sourceName,
    url,
    publishedAt: parseDateToIso(rawPub, fallbackIso),
    hintNiche: feedCfg.hintNiche,
    hintClient: feedCfg.hintClient,
    feedId: feedCfg.id,
    bucketGroup: feedCfg.bucketGroup,
  };
}

export function parseFeedXml(xmlText, feedCfg, fallbackIso) {
  const items = [];
  if (!xmlText || typeof xmlText !== 'string') return items;

  const isGtrends = feedCfg.id === 'gtrends_eg' || feedCfg.url.includes('trends.google.com');
  const rssMatches = [...xmlText.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)];

  if (rssMatches.length > 0) {
    for (const match of rssMatches.slice(0, 25)) {
      const block = match[1];
      if (isGtrends) {
        const gt = parseGoogleTrendsBlock(block, feedCfg, fallbackIso);
        if (gt) items.push(gt);
        continue;
      }

      const rawTitle = extractTagContent(block, ['title']);
      const rawLink = extractTagContent(block, ['link']);
      const rawDesc = extractTagContent(block, ['description', 'encoded', 'summary']);
      const rawPub = extractTagContent(block, ['pubDate', 'date', 'published', 'updated']);
      const rawSource = extractTagContent(block, ['source']);

      const url = sanitizeUrl(cleanHtmlText(rawLink));
      const baseTitle = cleanHtmlText(rawTitle);
      if (!url || !baseTitle) continue;

      const cleaned = cleanGoogleNewsTitle(baseTitle, cleanHtmlText(rawSource));
      const title = truncateTitle(cleaned.title);
      const sourceName = cleaned.sourceName || feedCfg.name;

      let summary = cleanHtmlText(rawDesc);
      const normTitle = normalizeArabicEnglish(title);
      const normSummary = normalizeArabicEnglish(summary);
      const normSource = normalizeArabicEnglish(sourceName);
      if (
        !summary ||
        normSummary === normTitle ||
        (normTitle &&
          normSummary.includes(normTitle) &&
          normSummary.length <= normTitle.length + normSource.length + 24)
      ) {
        summary = '';
      } else if (summary.length > 220) {
        summary = `${summary.slice(0, 217).trimEnd()}...`;
      }

      if (isBlockedNoise(title, summary)) continue;

      items.push({
        title,
        summary,
        sourceName,
        url,
        publishedAt: parseDateToIso(rawPub, fallbackIso),
        hintNiche: feedCfg.hintNiche,
        hintClient: feedCfg.hintClient,
        feedId: feedCfg.id,
        bucketGroup: feedCfg.bucketGroup,
      });
    }
    return items;
  }

  // Atom fallback
  const atomMatches = [...xmlText.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)];
  for (const match of atomMatches.slice(0, 25)) {
    const block = match[1];
    const title = truncateTitle(cleanHtmlText(extractTagContent(block, ['title'])));
    const url = sanitizeUrl(cleanHtmlText(extractAtomLink(block)));
    if (!url || !title) continue;
    let summary = cleanHtmlText(extractTagContent(block, ['summary', 'content']));
    if (summary.length > 220) summary = `${summary.slice(0, 217).trimEnd()}...`;
    if (isBlockedNoise(title, summary)) continue;

    items.push({
      title,
      summary,
      sourceName: feedCfg.name,
      url,
      publishedAt: parseDateToIso(extractTagContent(block, ['published', 'updated']), fallbackIso),
      hintNiche: feedCfg.hintNiche,
      hintClient: feedCfg.hintClient,
      feedId: feedCfg.id,
      bucketGroup: feedCfg.bucketGroup,
    });
  }
  return items;
}

/* ==========================================================================
   3. BOUNDED STREAM READER & PARALLEL FEED FETCHER
   ========================================================================== */

async function readBoundedText(response, maxBytes) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let received = 0;
  let result = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        const overflow = received - maxBytes;
        const allowed = value.subarray(0, Math.max(0, value.byteLength - overflow));
        result += decoder.decode(allowed, { stream: false });
        await reader.cancel();
        break;
      }
      result += decoder.decode(value, { stream: true });
    }
    result += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  return result;
}

async function fetchSingleFeed(feedCfg, fallbackIso) {
  try {
    const res = await fetch(feedCfg.url, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
        'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
      },
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
    });

    if (!res.ok) {
      console.error(
        JSON.stringify({
          message: 'upstream feed non-2xx',
          feedId: feedCfg.id,
          status: res.status,
        })
      );
      return { ok: false, items: [] };
    }

    const xmlText = await readBoundedText(res, MAX_FEED_BYTES);
    const parsed = parseFeedXml(xmlText, feedCfg, fallbackIso);
    return { ok: true, items: parsed };
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'upstream feed fetch error',
        feedId: feedCfg.id,
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return { ok: false, items: [] };
  }
}

/* ==========================================================================
   4. DETERMINISTIC 7-NICHE / 7-BRAND / DUAL-PERSONA CLASSIFIER
   ========================================================================== */

function scoreKeywords(normText, kwList) {
  let score = 0;
  for (const [kw, weight] of kwList) {
    const normKw = normalizeArabicEnglish(kw);
    if (!normKw) continue;
    if (/^[a-z0-9]+$/.test(normKw) && normKw.length <= 3) {
      const re = new RegExp(`(^|[^a-z0-9])${normKw}($|[^a-z0-9])`, 'i');
      if (re.test(normText)) score += weight;
    } else if (normText.includes(normKw)) {
      score += weight;
    }
  }
  return score;
}

function buildStrategyFields(clientId, nicheId, normText) {
  if (nicheId === 'niche_egypt_trends') {
    const proSignals = [
      'ذهب', 'دهب', 'دولار', 'اسعار', 'بنزين', 'سولار', 'جيميل', 'gmail',
      'تطبيق', 'تحديث', 'اقتصاد', 'فجوه سعريه', 'بورصه', 'ضرائب', 'شركات',
      'وظائف', 'ذكاء اصطناعي', 'سوق', 'سعر',
    ];
    if (proSignals.some((k) => normText.includes(k))) {
      return {
        suggestedSeries: '#تحت_البرواز',
        suggestedAngle:
          'اربط تريند مصر ده بقرار الشراء عند المستهلك المصري تحت ضغط الأسعار أو تغيّر العادات اشرح لصاحب البيزنس في #تحت_البرواز إزاي التحول ده يأثر على Offer وتوقيت الشراء واختم بقاعدة تسويقية واضحة',
        personaTag: 'mahmoud_pro',
        styleHookId: 'style-egypt-street',
      };
    }
    return {
      suggestedSeries: '#كواليس_الورشة',
      suggestedAngle:
        'التقط نبض الشارع المصري في التريند ده واحكيه بروح #كواليس_الورشة القريبة من الناس اربط الموقف الإنساني البسيط بعين صاحب الورشة اللي بيفهم دماغ المستهلك المصري قبل ما يكتب كلمة',
      personaTag: 'mahmoud_human',
      styleHookId: 'style-egypt-street',
    };
  }

  if (clientId === 'client-mahmoud-workshop') {
    if (['اعلان', 'meta', 'ads', 'conversion', 'campaign', 'كوبي', 'copy'].some((k) => normText.includes(k))) {
      return {
        suggestedSeries: '#ورشة_اللحام',
        suggestedAngle:
          'افتح الخبر ده من زاوية تشريح عطل البيع مش نقل الخبر نفسه اشرح لصاحب البيزنس إزاي التغيير ده يأثر على تكلفة المحادثة وجودة Copy و Offer وقدم مقارنة قبل وبعد بعين المشتري الشكاك',
        personaTag: 'mahmoud_pro',
        styleHookId: 'style-hozaifa-dr',
      };
    }
    if (['صناعه المحتوي', 'creator', 'مؤثرين', 'سوشيال', 'خوارزم', 'وظائف'].some((k) => normText.includes(k))) {
      return {
        suggestedSeries: '#كواليس_الورشة',
        suggestedAngle:
          'خد الجدل الدائر حول صناعة المحتوى وحوله لزاوية كواليس حقيقية من شغل الورشة فرّق بوضوح بين صانع الترند الفاضي وبين الكاتب اللي بيشخّص عطل المبيعات قبل أول سطر بصورة موبايل حقيقية',
        personaTag: 'mahmoud_human',
        styleHookId: 'style-kareem-builder',
      };
    }
    return {
      suggestedSeries: '#تحت_البرواز',
      suggestedAngle:
        'اربط التحديث ده بعقلية صاحب الورشة بعيداً عن كلام الكتب اسأل إيه الخسارة الصامتة للبراندات في مصر والخليج لما يتجاهلوا التحول ده وقدّم تشخيصاً جراحياً قصيراً يجذب رسائل B2B',
      personaTag: 'mahmoud_pro',
      styleHookId: 'style-ontrack-marwa',
    };
  }

  if (clientId === 'client-rage') {
    return {
      suggestedSeries: 'RAGE Hype',
      suggestedAngle:
        'استغل موجة الجيمنج دي لاستفزاز Ego لاعبي CrossFire في RAGE ببوست تحدي 1VS1 أو ميم سايبر بلهجة مصرية حية بدون يا أبطال واسحب النقاش لديسكورد #chat-عربي بعملة RP فقط',
      personaTag: 'client_work',
      styleHookId: 'style-egypt-street',
    };
  }

  if (clientId === 'client-shish-beef') {
    return {
      suggestedSeries: 'محتوى عميل',
      suggestedAngle:
        'اربط ترند الأكل والمطاعم ده بميزة المطبخ المفتوح واللحمة الفريش في شيش بيف كفر الزيات صوّر الساندوتش مقسوم نصين وثبّت المنيو ومواعيد السهرة لحد 3 الفجر على 01003335341',
      personaTag: 'client_work',
      styleHookId: 'style-hozaifa-dr',
    };
  }

  if (clientId === 'client-qatma-fino') {
    return {
      suggestedSeries: 'محتوى عميل',
      suggestedAngle:
        'التقط الحدث المحلي في السويس وحوّله لمدخل ذكي لقيمة قطمة فينو بالسعر الكامل من شارع الألبان مع إثبات بصري لحجم الحشو وصنعة الشيف عبدالله بدون حرق أسعار',
      personaTag: 'client_work',
      styleHookId: 'style-egypt-street',
    };
  }

  if (clientId === 'client-eleven11') {
    return {
      suggestedSeries: 'محتوى عميل',
      suggestedAngle:
        'اربط موجة البراندات المحلية والملابس أونلاين بهجوم مباشر على كليشيه قطن 100% ركز في Eleven 11 على المتانة بعد الغسيل وضمان المعاينة المجانية قدام المندوب قبل الدفع',
      personaTag: 'client_work',
      styleHookId: 'style-hozaifa-dr',
    };
  }

  if (clientId === 'client-ajyal') {
    return {
      suggestedSeries: 'محتوى عميل',
      suggestedAngle:
        'طمّن الأم في الخليج ومصر وعالج خوف تشتت الطفل أونلاين بزاوية الحصة التجريبية المجانية في أكاديمية أجيال عشان تحكم بنفسها على حب الطفل للمعلم قبل أي التزام مالي',
      personaTag: 'client_work',
      styleHookId: 'style-ontrack-marwa',
    };
  }

  return {
    suggestedSeries: 'محتوى عميل',
    suggestedAngle:
      'اقلب اهتمام الجمهور بتعلم الإنجليزي لزاوية من التردد للكلام بدون خوف من الإحراج خاطب المتعلم في السعودية والخليج بمساحة ممارسة آمنة في English Bloom بدل الجرامر الجاف',
    personaTag: 'client_work',
    styleHookId: 'style-ontrack-marwa',
  };
}

export async function classifyItem(rawItem) {
  const combinedText = `${rawItem.title} ${rawItem.summary} ${rawItem.sourceName} ${rawItem.url}`;
  const normText = normalizeArabicEnglish(combinedText);

  let bestNicheId = rawItem.hintNiche || 'niche_marketing';
  let bestNicheScore = -1;

  for (const [nid, kwList] of Object.entries(NICHE_KEYWORDS)) {
    let score = scoreKeywords(normText, kwList);
    if (nid === rawItem.hintNiche) {
      score += rawItem.hintNiche === 'niche_egypt_trends' ? 12 : 5;
    }
    if (score > bestNicheScore || (score === bestNicheScore && nid === rawItem.hintNiche)) {
      bestNicheScore = score;
      bestNicheId = nid;
    }
  }

  let bestClientId = NICHES[bestNicheId]?.defaultClientId || 'client-mahmoud-workshop';
  let bestClientScore = 0;

  if (bestNicheId === 'niche_egypt_trends') {
    bestClientId = 'client-mahmoud-workshop';
    bestClientScore = scoreKeywords(normText, CLIENT_BOOST_KEYWORDS['client-mahmoud-workshop']) + 6;
  } else if (bestNicheId === 'niche_edtech') {
    const isAjyal = ['قران', 'القران', 'تحفيظ', 'تجويد', 'مقراه', 'مصحف', 'ترتيل', 'اكاديميه اجيال'].some((k) =>
      normText.includes(k)
    );
    bestClientId =
      isAjyal || (rawItem.hintClient === 'client-ajyal' && !['انجليز', 'english', 'ielts'].some((k) => normText.includes(k)))
        ? 'client-ajyal'
        : 'client-english-bloom';
    bestClientScore = scoreKeywords(normText, CLIENT_BOOST_KEYWORDS[bestClientId]) + 6;
  } else {
    const candidates = Object.keys(CLIENTS).filter((cid) => CLIENTS[cid].nicheId === bestNicheId);
    for (const cid of candidates) {
      let cscore = scoreKeywords(normText, CLIENT_BOOST_KEYWORDS[cid] || []) + 6;
      if (cid === rawItem.hintClient) cscore += 4;
      if (cscore >= bestClientScore) {
        bestClientScore = cscore;
        bestClientId = cid;
      }
    }
  }

  const rawSignal = bestNicheScore + Math.min(bestClientScore, 18);
  const confidence = Math.max(58, Math.min(98, 52 + Math.floor(rawSignal * 1.45)));
  const strategy = buildStrategyFields(bestClientId, bestNicheId, normText);

  const summary =
    rawItem.summary ||
    `رصد حي من ${rawItem.sourceName} ضمن ${NICHES[bestNicheId].label} — راجع المصدر الأصلي للتفاصيل قبل كتابة البوست`;

  const urlHash = await computeUrlHash(rawItem.url);

  return {
    id: `auto-${urlHash}`,
    urlHash,
    title: rawItem.title,
    summary,
    sourceName: rawItem.sourceName,
    url: rawItem.url,
    publishedAt: rawItem.publishedAt,
    matchedClientId: bestClientId,
    matchedClientName: CLIENTS[bestClientId].name,
    matchedNicheId: bestNicheId,
    matchedNicheLabel: NICHES[bestNicheId].label,
    confidence,
    personaTag: strategy.personaTag,
    styleHookId: strategy.styleHookId,
    suggestedSeries: strategy.suggestedSeries,
    suggestedAngle: strategy.suggestedAngle,
    _bucketGroup: rawItem.bucketGroup || 'local',
  };
}

async function buildLiveFeedPayload() {
  const generatedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const results = await Promise.allSettled(FEEDS.map((cfg) => fetchSingleFeed(cfg, generatedAt)));

  let succeededFeeds = 0;
  const rawPool = [];
  for (const res of results) {
    if (res.status === 'fulfilled' && res.value.ok) {
      succeededFeeds += 1;
      rawPool.push(...res.value.items);
    }
  }

  const seenHashes = new Set();
  const seenTitles = new Set();
  const classified = [];

  for (const rawItem of rawPool) {
    const tkey = titleDedupeKey(rawItem.title);
    if (tkey && seenTitles.has(tkey)) continue;
    const item = await classifyItem(rawItem);
    if (seenHashes.has(item.urlHash)) continue;
    seenHashes.add(item.urlHash);
    if (tkey) seenTitles.add(tkey);
    classified.push(item);
  }

  classified.sort((a, b) => {
    if (a.publishedAt !== b.publishedAt) return b.publishedAt.localeCompare(a.publishedAt);
    return b.confidence - a.confidence;
  });

  const nicheBuckets = Object.fromEntries(Object.keys(NICHES).map((nid) => [nid, []]));
  for (const item of classified) {
    if (nicheBuckets[item.matchedNicheId]) {
      nicheBuckets[item.matchedNicheId].push(item);
    }
  }

  const selected = [];
  for (const nid of Object.keys(NICHES)) {
    const bucket = nicheBuckets[nid];
    if (nid === 'niche_egypt_trends') {
      const gt = bucket.filter((x) => x._bucketGroup === 'gtrends').slice(0, MAX_GTRENDS_EGYPT);
      const viral = bucket
        .filter((x) => x._bucketGroup !== 'gtrends')
        .slice(0, MAX_PER_NICHE - MAX_GTRENDS_EGYPT);
      const chosen = [...gt, ...viral];
      const chosenIds = new Set(chosen.map((x) => x.id));
      for (const extra of bucket) {
        if (chosen.length >= MAX_PER_NICHE) break;
        if (!chosenIds.has(extra.id)) {
          chosen.push(extra);
          chosenIds.add(extra.id);
        }
      }
      selected.push(...chosen.slice(0, MAX_PER_NICHE));
    } else if (nid === 'niche_edtech') {
      const bloom = bucket.filter((x) => x.matchedClientId === 'client-english-bloom').slice(0, MAX_PER_CLIENT_EDTECH);
      const ajyal = bucket.filter((x) => x.matchedClientId === 'client-ajyal').slice(0, MAX_PER_CLIENT_EDTECH);
      const chosen = [...bloom, ...ajyal];
      const chosenIds = new Set(chosen.map((x) => x.id));
      for (const extra of bucket) {
        if (chosen.length >= MAX_PER_NICHE) break;
        if (!chosenIds.has(extra.id)) {
          chosen.push(extra);
          chosenIds.add(extra.id);
        }
      }
      selected.push(...chosen.slice(0, MAX_PER_NICHE));
    } else {
      selected.push(...bucket.slice(0, MAX_PER_NICHE));
    }
  }

  selected.sort((a, b) => {
    if (a.publishedAt !== b.publishedAt) return b.publishedAt.localeCompare(a.publishedAt);
    return b.confidence - a.confidence;
  });

  const countsByNiche = Object.fromEntries(Object.keys(NICHES).map((nid) => [nid, 0]));
  const countsByClient = Object.fromEntries(Object.keys(CLIENTS).map((cid) => [cid, 0]));
  const countsByPersona = { mahmoud_pro: 0, mahmoud_human: 0, client_work: 0 };

  const cleanItems = selected.slice(0, MAX_TOTAL_ITEMS).map((item) => {
    const { _bucketGroup, ...rest } = item;
    countsByNiche[rest.matchedNicheId] = (countsByNiche[rest.matchedNicheId] || 0) + 1;
    countsByClient[rest.matchedClientId] = (countsByClient[rest.matchedClientId] || 0) + 1;
    countsByPersona[rest.personaTag] = (countsByPersona[rest.personaTag] || 0) + 1;
    return rest;
  });

  return {
    schemaVersion: 1,
    generatedAt,
    sourceCount: succeededFeeds,
    totalItems: cleanItems.length,
    countsByNiche,
    countsByClient,
    countsByPersona,
    items: cleanItems,
  };
}

/* ==========================================================================
   5. WORKER FETCH HANDLER (CORS + 15-MIN EDGE CACHE + STRUCTURED LOGS)
   ========================================================================== */

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    if (url.pathname === '/health') {
      return jsonResponse({
        ok: true,
        service: 'mastara-live-radar',
        cacheTtlSeconds: CACHE_TTL_SECONDS,
        endpoints: ['/live-feed', '/health'],
      });
    }

    if (url.pathname !== '/live-feed') {
      return jsonResponse(
        {
          error: 'Not found',
          hint: 'Use GET /live-feed or GET /health',
        },
        404
      );
    }

    try {
      const bypassCache = url.searchParams.get('nocache') === '1';
      const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
      const cacheKeyUrl = new URL('/live-feed', url.origin);
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });

      if (cache && !bypassCache) {
        const cached = await cache.match(cacheKey);
        if (cached) {
          console.log(
            JSON.stringify({
              message: 'live-feed served from edge cache',
              path: url.pathname,
              cache: 'HIT',
            })
          );
          const hitHeaders = new Headers(cached.headers);
          for (const [k, v] of Object.entries(CORS_HEADERS)) {
            hitHeaders.set(k, v);
          }
          hitHeaders.set('X-Mastara-Cache', 'HIT');
          return new Response(cached.body, {
            status: cached.status,
            headers: hitHeaders,
          });
        }
      }

      const payload = await buildLiveFeedPayload();
      const response = jsonResponse(payload, 200, {
        'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}, s-maxage=${CACHE_TTL_SECONDS}`,
        'X-Mastara-Cache': 'MISS',
      });

      if (cache && payload.totalItems > 0 && ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(cache.put(cacheKey, response.clone()));
      }

      console.log(
        JSON.stringify({
          message: 'live-feed built fresh',
          path: url.pathname,
          cache: 'MISS',
          sourceCount: payload.sourceCount,
          totalItems: payload.totalItems,
        })
      );

      return response;
    } catch (err) {
      console.error(
        JSON.stringify({
          message: 'unhandled error in mastara-live-radar',
          path: url.pathname,
          error: err instanceof Error ? err.message : String(err),
        })
      );
      return jsonResponse({ error: 'Internal server error' }, 500);
    }
  },
};
