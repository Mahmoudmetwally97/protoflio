#!/usr/bin/env python3
"""
مسطرة الورشة v7 — Automated Idea Harvester, Egypt Trends Radar & Deterministic Classifier.

Zero external dependencies (Python 3 standard library only) so GitHub Actions
executes in <12 seconds without pip installs.

Outputs:
    mastara/data/auto_feed.json (UTF-8, schemaVersion 1)
"""

from __future__ import annotations

import datetime
import email.utils
import hashlib
import html
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any


# =============================================================================
# 1. EXACT SHARED TAXONOMY (MUST MATCH mastara/niche-classifier.js 100%)
# =============================================================================

CLIENTS: dict[str, dict[str, Any]] = {
    "client-mahmoud-workshop": {
        "id": "client-mahmoud-workshop",
        "name": "ورشة محمود متولي — البراند الشخصي",
        "nicheId": "niche_marketing",
    },
    "client-rage": {
        "id": "client-rage",
        "name": "RAGE Mena — CrossFire",
        "nicheId": "niche_gaming",
    },
    "client-shish-beef": {
        "id": "client-shish-beef",
        "name": "شيش بيف — مطاعم",
        "nicheId": "niche_fb",
    },
    "client-qatma-fino": {
        "id": "client-qatma-fino",
        "name": "قطمة فينو — السويس",
        "nicheId": "niche_suez",
    },
    "client-eleven11": {
        "id": "client-eleven11",
        "name": "Eleven 11 — ملابس رجالي",
        "nicheId": "niche_fashion",
    },
    "client-english-bloom": {
        "id": "client-english-bloom",
        "name": "English Bloom — إنجليزي الخليج",
        "nicheId": "niche_edtech",
    },
    "client-ajyal": {
        "id": "client-ajyal",
        "name": "أكاديمية أجيال — تعليم قرآن",
        "nicheId": "niche_edtech",
    },
}

NICHES: dict[str, dict[str, str]] = {
    "niche_egypt_trends": {
        "id": "niche_egypt_trends",
        "label": "تريندات مصر والشارع",
        "defaultClientId": "client-mahmoud-workshop",
    },
    "niche_marketing": {
        "id": "niche_marketing",
        "label": "تسويق وكوبي وAI",
        "defaultClientId": "client-mahmoud-workshop",
    },
    "niche_fb": {
        "id": "niche_fb",
        "label": "مطاعم وأكل",
        "defaultClientId": "client-shish-beef",
    },
    "niche_gaming": {
        "id": "niche_gaming",
        "label": "جيمنج وميمز",
        "defaultClientId": "client-rage",
    },
    "niche_suez": {
        "id": "niche_suez",
        "label": "السويس ومحلي",
        "defaultClientId": "client-qatma-fino",
    },
    "niche_fashion": {
        "id": "niche_fashion",
        "label": "ملابس وإيكومرس",
        "defaultClientId": "client-eleven11",
    },
    "niche_edtech": {
        "id": "niche_edtech",
        "label": "أكاديميات وكورسات",
        "defaultClientId": "client-english-bloom",
    },
}


# =============================================================================
# 2. LIVE PUBLIC RSS / ATOM SOURCES (NO AUTH, FAULT-TOLERANT)
# =============================================================================

def _gnews_eg_ar(query: str) -> str:
    encoded = urllib.parse.quote(query, safe="")
    return f"https://news.google.com/rss/search?q={encoded}&hl=ar&gl=EG&ceid=EG:ar"


FEEDS: list[dict[str, str]] = [
    {
        "id": "gtrends_eg",
        "name": "Google Trends مصر — التريند اللحظي",
        "url": "https://trends.google.com/trending/rss?geo=EG",
        "hintNiche": "niche_egypt_trends",
        "hintClient": "client-mahmoud-workshop",
        "bucketGroup": "gtrends",
    },
    {
        "id": "gnews_viral_eg",
        "name": "Google News مصر — تريندات الشارع والسوشيال",
        "url": _gnews_eg_ar(
            '("ترند" OR "التريند" OR "السوشيال ميديا" OR "مواقع التواصل" '
            'OR "رواد مواقع التواصل" OR "تصدّر الترند") مصر when:14d'
        ),
        "hintNiche": "niche_egypt_trends",
        "hintClient": "client-mahmoud-workshop",
        "bucketGroup": "viral_news",
    },
    {
        "id": "gnews_marketing_eg",
        "name": "Google News مصر — التسويق والذكاء الاصطناعي",
        "url": _gnews_eg_ar(
            '("التسويق الرقمي" OR "التسويق الإلكتروني" OR "صناعة المحتوى" '
            'OR "إعلانات السوشيال" OR "الذكاء الاصطناعي") مصر when:45d'
        ),
        "hintNiche": "niche_marketing",
        "hintClient": "client-mahmoud-workshop",
        "bucketGroup": "local",
    },
    {
        "id": "gnews_fb_eg",
        "name": "Google News مصر — المطاعم والأكل",
        "url": _gnews_eg_ar(
            '("مطاعم" OR "الوجبات السريعة" OR "أكل الشارع" OR "ساندوتش" '
            'OR "مشويات" OR "برجر" OR "كريب") مصر when:90d'
        ),
        "hintNiche": "niche_fb",
        "hintClient": "client-shish-beef",
        "bucketGroup": "local",
    },
    {
        "id": "gnews_suez_eg",
        "name": "Google News مصر — السويس",
        "url": _gnews_eg_ar(
            '("محافظة السويس" OR "كورنيش السويس" OR "السويس الجديدة" '
            'OR "العين السخنة" OR "مطاعم السويس") when:45d'
        ),
        "hintNiche": "niche_suez",
        "hintClient": "client-qatma-fino",
        "bucketGroup": "local",
    },
    {
        "id": "gnews_gaming_mena",
        "name": "Google News مصر — الجيمنج والإيسبورتس",
        "url": _gnews_eg_ar(
            '("ألعاب الفيديو" OR "الألعاب الإلكترونية" OR "الرياضات الإلكترونية" '
            'OR esports OR CrossFire OR "جيمرز") (مصر OR السعودية) when:90d'
        ),
        "hintNiche": "niche_gaming",
        "hintClient": "client-rage",
        "bucketGroup": "local",
    },
    {
        "id": "gnews_fashion_eg",
        "name": "Google News مصر — الملابس والإيكومرس",
        "url": _gnews_eg_ar(
            '("التجارة الإلكترونية" OR "ملابس أونلاين" OR "براندات مصرية" '
            'OR "سوق الملابس" OR "الأزياء في مصر" OR "العلامات المحلية") مصر when:90d'
        ),
        "hintNiche": "niche_fashion",
        "hintClient": "client-eleven11",
        "bucketGroup": "local",
    },
    {
        "id": "gnews_edtech_english",
        "name": "Google News — الإنجليزي والكورسات",
        "url": _gnews_eg_ar(
            '("اللغة الإنجليزية" OR "تعلم الإنجليزية" OR "كورسات أونلاين" '
            'OR "منصات التعليم" OR "التعليم عن بعد") (مصر OR السعودية) when:90d'
        ),
        "hintNiche": "niche_edtech",
        "hintClient": "client-english-bloom",
        "bucketGroup": "local",
    },
    {
        "id": "gnews_edtech_quran",
        "name": "Google News — تعليم القرآن أونلاين",
        "url": _gnews_eg_ar(
            '("تحفيظ القرآن" OR "تعليم القرآن" OR "حفظ القرآن" OR "المقرأة الإلكترونية") when:90d'
        ),
        "hintNiche": "niche_edtech",
        "hintClient": "client-ajyal",
        "bucketGroup": "local",
    },
    {
        "id": "socialmediatoday",
        "name": "Social Media Today",
        "url": "https://www.socialmediatoday.com/feeds/news/",
        "hintNiche": "niche_marketing",
        "hintClient": "client-mahmoud-workshop",
        "bucketGroup": "global",
    },
    {
        "id": "marketingdive",
        "name": "Marketing Dive",
        "url": "https://www.marketingdive.com/feeds/news/",
        "hintNiche": "niche_marketing",
        "hintClient": "client-mahmoud-workshop",
        "bucketGroup": "global",
    },
]


# =============================================================================
# 3. BRAND-SAFETY & OFF-TOPIC NOISE FILTER
# =============================================================================

BLOCKED_NOISE_TOKENS: tuple[str, ...] = (
    "تصادم",
    "حريق",
    "مصرع",
    "مقتل",
    "انتحار",
    "اغتيال",
    "انفجار",
    "جريمه قتل",
    "مذبحة",
    "مذبحه",
    "القوائم الماليه",
    "طرح اسهمها في البورصه",
    "انتاج الاسمده",
    "الاسلاموفوبيا",
    "الاسلام السياسي",
    "منتخب السويس بتروجت",
    "منتخب السويس بتروجيت",
    "حراسه مرمي الاهلي",
    "اشرف بن شرقي",
    "جون برجر",
    "مواجهات واعتقالات",
    "القبض علي",
    "سقوط عصابه",
    "حادث سير",
    "وفاه",
    "جنازه",
    "رئاسه مجلس الوزراء",
    "المركز الاعلامي لمجلس الوزراء",
    "licensable picture",
    "voetbal",
)


# =============================================================================
# 4. WEIGHTED ARABIC + ENGLISH KEYWORD SCORING TABLES
# =============================================================================

NICHE_KEYWORDS: dict[str, list[tuple[str, int]]] = {
    "niche_egypt_trends": [
        ("ترند", 12), ("الترند", 12), ("تريند", 12), ("التريند", 12),
        ("تريندات مصر", 14), ("تريند جوجل مصر", 16), ("مواقع التواصل", 10),
        ("رواد مواقع التواصل", 12), ("اشعلت مواقع التواصل", 12),
        ("سوشيال ميديا مصر", 10), ("الشارع المصري", 10), ("في مصر", 5),
        ("سعر الذهب", 9), ("سعر الدهب", 9), ("اسعار الذهب", 9),
        ("الدولار", 7), ("البنزين", 8), ("جيميل", 8), ("طقس مصر", 8),
        ("الطقس اليوم", 8), ("سائق مصري", 9), ("قصة", 4), ("فيديو يشغل", 10),
        ("جدل السوشيال", 11), ("تتصدر الترند", 12), ("تصدر الترند", 12),
        ("حجم بحث", 10), ("google trends", 12), ("viral", 9), ("trending", 9),
    ],
    "niche_marketing": [
        ("تسويق", 6), ("التسويق", 6), ("تسويق رقمي", 8), ("التسويق الرقمي", 8),
        ("التسويق الالكتروني", 8), ("صناعه المحتوي", 9), ("محتوي", 5),
        ("كوبي", 8), ("copywriting", 9), ("copywriter", 9), ("اعلان", 5),
        ("اعلانات", 6), ("حمله اعلانيه", 8), ("حملات", 4), ("مبيعات", 5),
        ("براند", 5), ("علامه تجاريه", 6), ("سوشيال ميديا", 7), ("فيسبوك", 4),
        ("انستجرام", 5), ("لينكدان", 6), ("تيك توك", 5), ("خوارزميه", 7),
        ("خوارزميات", 7), ("ذكاء اصطناعي", 7), ("الذكاء الاصطناعي", 7),
        ("marketing", 7), ("advertising", 7), ("meta", 6), ("social media", 7),
        ("linkedin", 6), ("instagram", 6), ("tiktok", 6), ("facebook", 5),
        ("snapchat", 5), ("youtube", 5), ("seo", 7), ("google", 4),
        ("algorithm", 7), ("creator", 6), ("content", 5), ("brand", 5),
        ("ai", 5), ("openai", 6), ("gemini", 6), ("chatgpt", 6),
        ("conversion", 7), ("funnel", 7), ("ad spend", 7), ("campaign", 6),
        ("وكاله اعلانيه", 7), ("رياده اعمال", 5), ("مؤثرين", 5), ("انفلونسر", 5),
    ],
    "niche_fb": [
        ("مطعم", 8), ("مطاعم", 8), ("برجر", 9), ("شاورما", 8), ("كريب", 8),
        ("مشويات", 9), ("كفته", 8), ("ساندوتش", 8), ("سندوتش", 8),
        ("اكل الشارع", 9), ("اكلات", 6), ("طعام", 5), ("اطعمه", 6),
        ("وجبات", 6), ("وجبات سريعه", 8), ("منيو", 7), ("دليفري", 6),
        ("شيف", 6), ("كافيه", 5), ("حواوشي", 8), ("كبده", 7), ("فراخ", 6),
        ("لحوم", 6), ("مطبخ", 6), ("طعميه", 7), ("حمام محشي", 7),
        ("فاتوره عشاء", 8), ("فود بلوجر", 8), ("كفر الزيات", 10),
        ("شيش بيف", 12), ("restaurant", 7), ("burger", 8), ("fast food", 7),
        ("food", 5), ("cafe", 5), ("grill", 6), ("delivery", 5),
    ],
    "niche_gaming": [
        ("crossfire", 14), ("ragegames", 14), ("كروس فاير", 13), ("ريج", 6),
        ("العاب فيديو", 9), ("العاب الفيديو", 9), ("العاب الكترونيه", 9),
        ("الالعاب الالكترونيه", 9), ("رياضات الكترونيه", 9),
        ("الرياضات الالكترونيه", 9), ("esports", 9), ("gaming", 8),
        ("gamer", 8), ("gamers", 8), ("جيمرز", 9), ("جيمر", 8),
        ("جيمينج", 9), ("جيمنج", 9), ("سيرفر", 7), ("رانكد", 9),
        ("ranked", 8), ("fps", 8), ("valorant", 8), ("cs2", 7),
        ("pubg", 7), ("efootball", 7), ("gta", 7), ("ببجي", 7),
        ("فورتنايت", 6), ("بلايستيشن", 7), ("اكس بوكس", 6), ("ستيم", 6),
        ("steam", 6), ("ديسكورد", 7), ("discord", 7), ("بطوله", 5),
        ("كلان", 7), ("سايبر", 6), ("ميمز", 7), ("game awards", 8),
    ],
    "niche_suez": [
        ("السويس", 12), ("محافظه السويس", 14), ("العين السخنه", 11),
        ("السخنه", 8), ("قناه السويس", 8), ("كورنيش السويس", 12),
        ("السويس الجديده", 12), ("بورتوفيق", 10), ("الاربعين", 7),
        ("فيصل السويس", 10), ("عتاقه", 9), ("الجناين", 9),
        ("شارع الالبان", 12), ("قطمه فينو", 14), ("سويسي", 9),
        ("محافظ السويس", 11), ("اهل السويس", 11), ("ميناء السويس", 9),
        ("ميناء العين السخنه", 11), ("suez", 10),
    ],
    "niche_fashion": [
        ("ملابس", 9), ("ازياء", 9), ("الازياء", 9), ("موضه", 7),
        ("تيشيرت", 9), ("هودي", 9), ("اوفرسايز", 10), ("oversize", 9),
        ("قطن", 6), ("قماش", 6), ("براند ملابس", 10), ("براندات مصريه", 10),
        ("العلامات المحليه", 10), ("local brands", 10), ("ملابس رجالي", 10),
        ("ملابس اونلاين", 10), ("متجر الكتروني", 8), ("تجاره الكترونيه", 9),
        ("التجاره الالكترونيه", 9), ("ايكومرس", 9), ("ecommerce", 9),
        ("e-commerce", 9), ("تسوق اونلاين", 8), ("الشراء اونلاين", 8),
        ("الدفع عند الاستلام", 9), ("اخفاء الاسعار", 8), ("مرتجعات", 7),
        ("eleven 11", 14), ("fashion", 7), ("apparel", 7), ("streetwear", 8),
        ("clothing", 7), ("shopify", 6), ("تسوق الكتروني", 8),
    ],
    "niche_edtech": [
        ("تعلم الانجليزيه", 11), ("اللغه الانجليزيه", 10), ("انجليزي", 8),
        ("الانجليزيه", 9), ("english", 8), ("ielts", 9), ("toefl", 8),
        ("كورس", 7), ("كورسات", 8), ("دورات تدريبيه", 8), ("دورات اونلاين", 8),
        ("تعليم عن بعد", 9), ("التعليم عن بعد", 9), ("تعليم اونلاين", 9),
        ("منصه تعليميه", 9), ("منصات التعليم", 9), ("تدريس", 7), ("معلم", 5),
        ("اكاديميه", 7), ("تحفيظ القران", 12), ("تعليم القران", 12),
        ("قران كريم", 10), ("القران الكريم", 10), ("تجويد", 10),
        ("مقراه", 10), ("الترتيل", 10), ("حفظ القران", 12),
        ("تطوير الذات", 5), ("مهارات", 5), ("edtech", 9),
        ("english bloom", 14), ("اكاديميه اجيال", 14), ("تحدث الانجليزيه", 10),
    ],
}

CLIENT_BOOST_KEYWORDS: dict[str, list[tuple[str, int]]] = {
    "client-mahmoud-workshop": [
        ("كوبي", 10), ("copywriting", 10), ("اعلانات", 7), ("مبيعات", 6),
        ("خوارزميات", 7), ("لينكدان", 7), ("ذكاء اصطناعي", 7), ("تسويق", 6),
        ("صناعه المحتوي", 9), ("social media", 6), ("meta", 6), ("google", 5),
        ("marketing", 7), ("تريند", 8), ("ترند", 8), ("مواقع التواصل", 7),
    ],
    "client-rage": [
        ("crossfire", 15), ("ragegames", 15), ("كروس فاير", 14),
        ("esports", 9), ("fps", 8), ("جيمرز", 9), ("العاب", 7), ("سيرفر", 7),
        ("valorant", 7), ("pubg", 7), ("gta", 7),
    ],
    "client-shish-beef": [
        ("شيش بيف", 15), ("كفر الزيات", 14), ("برجر", 9), ("مشويات", 9),
        ("مطاعم", 8), ("اكل الشارع", 8), ("كريب", 7), ("ساندوتش", 7),
        ("طعام", 6), ("اطعمه", 6),
    ],
    "client-qatma-fino": [
        ("قطمه فينو", 15), ("السويس", 12), ("العين السخنه", 10),
        ("شارع الالبان", 14), ("بورتوفيق", 9), ("مطاعم السويس", 13),
        ("محافظه السويس", 12),
    ],
    "client-eleven11": [
        ("eleven 11", 15), ("ملابس", 9), ("ازياء", 9), ("تيشيرت", 10),
        ("هودي", 10), ("اوفرسايز", 10), ("براندات مصريه", 10),
        ("العلامات المحليه", 10), ("التجاره الالكترونيه", 8),
    ],
    "client-english-bloom": [
        ("english bloom", 15), ("انجليزي", 10), ("الانجليزيه", 10),
        ("english", 9), ("ielts", 9), ("تدريس", 7), ("كورسات", 7),
        ("منصات التعليم", 8), ("التعليم عن بعد", 7),
    ],
    "client-ajyal": [
        ("اكاديميه اجيال", 15), ("قران", 12), ("القران", 12), ("تحفيظ", 12),
        ("تجويد", 11), ("مقراه", 11), ("تلاوه", 10), ("ترتيل", 10),
        ("صحح قراءتك", 11), ("مصحف", 10), ("حفظ", 7),
    ],
}


# =============================================================================
# 5. TEXT CLEANING, NORMALIZATION & URL HASHING
# =============================================================================

_ARABIC_DIACRITICS_RE = re.compile(r"[\u064B-\u065F\u0670\u0640]")
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_MULTI_SPACE_RE = re.compile(r"\s+")
_PUNCT_STRIP_RE = re.compile(r"[^\w\u0600-\u06FF\s]")


def normalize_arabic_english(text: str) -> str:
    """Normalize Arabic letters (alef/taa marbuta/yaa/diacritics) and lowercase English."""
    if not text:
        return ""
    s = html.unescape(text)
    s = _ARABIC_DIACRITICS_RE.sub("", s)
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
    s = s.replace("ة", "ه").replace("ى", "ي").replace("ؤ", "و").replace("ئ", "ي")
    s = s.lower()
    s = _MULTI_SPACE_RE.sub(" ", s).strip()
    return s


def clean_html_text(raw: str) -> str:
    """Strip HTML tags, unescape HTML entities, and collapse whitespace."""
    if not raw:
        return ""
    unescaped = html.unescape(raw)
    no_tags = _HTML_TAG_RE.sub(" ", unescaped)
    no_tags = html.unescape(no_tags)
    cleaned = _MULTI_SPACE_RE.sub(" ", no_tags).strip()
    return cleaned


def sanitize_url(url: str) -> str:
    """Allow strictly http:// or https:// URLs."""
    if not url:
        return ""
    trimmed = url.strip()
    try:
        parsed = urllib.parse.urlsplit(trimmed)
    except ValueError:
        return ""
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        return ""
    return trimmed


def normalize_url_for_hash(url: str) -> str:
    """Normalize URL by lowercasing scheme/host and removing tracking query params."""
    parsed = urllib.parse.urlsplit(url.strip())
    scheme = parsed.scheme.lower()
    netloc = parsed.netloc.lower()
    path = parsed.path.rstrip("/") or "/"
    query_pairs = urllib.parse.parse_qsl(parsed.query, keep_blank_values=False)
    filtered_pairs = [
        (k, v)
        for k, v in query_pairs
        if not k.lower().startswith("utm_")
        and k.lower() not in ("fbclid", "gclid", "mc_cid", "mc_eid")
    ]
    filtered_pairs.sort()
    query = urllib.parse.urlencode(filtered_pairs)
    return urllib.parse.urlunsplit((scheme, netloc, path, query, ""))


def compute_url_hash(url: str) -> str:
    norm = normalize_url_for_hash(url)
    return hashlib.sha1(norm.encode("utf-8")).hexdigest()[:12]


def title_dedupe_key(title: str) -> str:
    norm = normalize_arabic_english(title)
    norm = _PUNCT_STRIP_RE.sub(" ", norm)
    norm = _MULTI_SPACE_RE.sub(" ", norm).strip()
    return norm[:90]


def is_blocked_noise(title: str, summary: str) -> bool:
    norm = normalize_arabic_english(f"{title} {summary}")
    return any(tok in norm for tok in BLOCKED_NOISE_TOKENS)


def parse_date_to_iso(raw_date: str | None, fallback_dt: datetime.datetime) -> str:
    """Parse RSS RFC-2822 or Atom ISO-8601 date into UTC ISO-8601 string."""
    if not raw_date:
        return fallback_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    raw = raw_date.strip()
    try:
        dt = email.utils.parsedate_to_datetime(raw)
        if dt is not None:
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=datetime.timezone.utc)
            return dt.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except (TypeError, ValueError):
        pass
    try:
        iso_candidate = raw.replace("Z", "+00:00")
        dt = datetime.datetime.fromisoformat(iso_candidate)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except ValueError:
        return fallback_dt.strftime("%Y-%m-%dT%H:%M:%SZ")


# =============================================================================
# 6. RSS / ATOM FETCHER & PARSER (STDLIB ONLY — INCLUDES GOOGLE TRENDS EG)
# =============================================================================

USER_AGENT = (
    "Mozilla/5.0 (compatible; MastaraAutoRadar/7.0; "
    "+https://mahmoudmetwally97.github.io/protoflio/mastara/)"
)


def _strip_ns(tag: str) -> str:
    if "}" in tag:
        return tag.split("}", 1)[1].lower()
    return tag.lower()


def _child_text(elem: ET.Element, names: tuple[str, ...]) -> str:
    for child in elem:
        if _strip_ns(child.tag) in names:
            if child.text and child.text.strip():
                return child.text.strip()
    return ""


def _extract_atom_link(entry: ET.Element) -> str:
    fallback = ""
    for child in entry:
        if _strip_ns(child.tag) == "link":
            href = (child.attrib.get("href") or "").strip()
            rel = (child.attrib.get("rel") or "alternate").lower()
            if href:
                if rel == "alternate":
                    return href
                if not fallback:
                    fallback = href
            elif child.text and child.text.strip():
                fallback = child.text.strip()
    return fallback


def _clean_google_news_title(title: str, source_name: str) -> tuple[str, str]:
    """Strip duplicate trailing ' - SourceName' even when SourceName contains dashes."""
    if source_name:
        suffix = f" - {source_name}"
        if title.endswith(suffix) and len(title) > len(suffix) + 8:
            title = title[: -len(suffix)].strip()
        pipe_suffix = f"| {source_name}"
        if title.endswith(pipe_suffix) and len(title) > len(pipe_suffix) + 8:
            title = title[: -len(pipe_suffix)].strip()
    elif " - " in title:
        head_part, tail_part = title.rsplit(" - ", 1)
        if len(head_part) >= 12 and len(tail_part) <= 60:
            source_name = tail_part.strip()
            title = head_part.strip()
    return title, source_name


_ARABIC_CHAR_RE = re.compile(r"[\u0600-\u06FF]")
_CJK_CHAR_RE = re.compile(r"[\u4E00-\u9FFF]")


def truncate_title(title: str, max_len: int = 140) -> str:
    if len(title) <= max_len:
        return title
    cut = title[: max_len - 3].rsplit(" ", 1)[0].rstrip()
    return (cut if len(cut) >= 40 else title[: max_len - 3].rstrip()) + "..."


def _parse_google_trends_item(
    item: ET.Element,
    feed_cfg: dict[str, str],
    now_utc: datetime.datetime,
) -> dict[str, Any] | None:
    """Parse Google Trends Daily RSS <item> with nested <ht:news_item> and <ht:approx_traffic>."""
    trend_term = clean_html_text(_child_text(item, ("title",)))
    if not trend_term:
        return None
    traffic = clean_html_text(_child_text(item, ("approx_traffic",)))
    raw_pub = _child_text(item, ("pubdate", "date", "published", "updated"))

    news_title = ""
    news_url = ""
    news_source = ""
    news_snippet = ""
    for child in item:
        if _strip_ns(child.tag) == "news_item":
            cand_url = sanitize_url(_child_text(child, ("news_item_url",)))
            cand_title = clean_html_text(_child_text(child, ("news_item_title",)))
            cand_source = clean_html_text(_child_text(child, ("news_item_source",)))
            cand_snippet = clean_html_text(_child_text(child, ("news_item_snippet",)))
            if cand_source and _CJK_CHAR_RE.search(cand_source):
                continue
            if cand_title or cand_url:
                news_title = cand_title
                news_url = cand_url
                news_source = cand_source
                news_snippet = cand_snippet
                break

    if len(_ARABIC_CHAR_RE.findall(f"{trend_term} {news_title}")) < 3:
        return None
    if news_source and _CJK_CHAR_RE.search(news_source):
        return None

    url = news_url or f"https://trends.google.com/trending?geo=EG&q={urllib.parse.quote(trend_term, safe='')}"
    url = sanitize_url(url)
    if not url:
        return None

    if news_title:
        if normalize_arabic_english(trend_term) in normalize_arabic_english(news_title):
            title = f"تريند جوجل مصر · {news_title}"
        else:
            title = f"تريند جوجل مصر · {trend_term} — {news_title}"
    else:
        title = f"تريند جوجل مصر · {trend_term}"
    title = truncate_title(title)

    source_name = f"Google Trends مصر · {news_source}" if news_source else feed_cfg["name"]

    traffic_label = f"بحجم بحث {traffic}" if traffic else "بزخم بحث متصاعد"
    if news_snippet:
        summary = f"تريند جوجل مصر {traffic_label} — {news_snippet}"
    else:
        summary = (
            f"تريند بحث لحظي في مصر {traffic_label} عبر {news_source or 'Google Trends'} "
            "— اربطه بزاوية تحليلية في #تحت_البرواز أو ملاحظة عفوية في #كواليس_الورشة"
        )
    if len(summary) > 220:
        summary = summary[:217].rstrip() + "..."

    if is_blocked_noise(title, summary):
        return None

    return {
        "title": title,
        "summary": summary,
        "sourceName": source_name,
        "url": url,
        "publishedAt": parse_date_to_iso(raw_pub, now_utc),
        "hintNiche": feed_cfg["hintNiche"],
        "hintClient": feed_cfg["hintClient"],
        "feedId": feed_cfg["id"],
        "bucketGroup": feed_cfg.get("bucketGroup", "gtrends"),
    }


def fetch_feed(feed_cfg: dict[str, str], now_utc: datetime.datetime) -> tuple[bool, list[dict[str, Any]]]:
    """Fetch and parse a single RSS or Atom feed with 12s timeout and fault tolerance."""
    req = urllib.request.Request(
        feed_cfg["url"],
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5",
            "Accept-Language": "ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            raw_bytes = resp.read()
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        print(f"[WARN] Feed '{feed_cfg['id']}' fetch failed: {exc}", file=sys.stderr)
        return False, []

    try:
        root = ET.fromstring(raw_bytes)
    except ET.ParseError as exc:
        print(f"[WARN] Feed '{feed_cfg['id']}' XML parse failed: {exc}", file=sys.stderr)
        return False, []

    parsed_items: list[dict[str, Any]] = []
    root_name = _strip_ns(root.tag)
    is_gtrends = feed_cfg["id"] == "gtrends_eg" or "trends.google.com" in feed_cfg["url"]

    if root_name in ("rss", "rdf"):
        elements = [el for el in root.iter() if _strip_ns(el.tag) == "item"]
        for item in elements[:30]:
            if is_gtrends:
                gt_item = _parse_google_trends_item(item, feed_cfg, now_utc)
                if gt_item is not None:
                    parsed_items.append(gt_item)
                continue

            raw_title = _child_text(item, ("title",))
            raw_link = _child_text(item, ("link",))
            raw_desc = _child_text(item, ("description", "encoded", "summary"))
            raw_pub = _child_text(item, ("pubdate", "date", "published", "updated"))
            raw_source = _child_text(item, ("source",))

            url = sanitize_url(raw_link)
            title = truncate_title(clean_html_text(raw_title))
            if not url or not title:
                continue

            source_name = clean_html_text(raw_source)
            title, source_name = _clean_google_news_title(title, source_name)
            title = truncate_title(title)
            if not source_name:
                source_name = feed_cfg["name"]

            summary = clean_html_text(raw_desc)
            norm_title = normalize_arabic_english(title)
            norm_summary = normalize_arabic_english(summary)
            norm_source = normalize_arabic_english(source_name)
            if (
                not summary
                or norm_summary == norm_title
                or (
                    norm_title
                    and norm_title in norm_summary
                    and len(norm_summary) <= len(norm_title) + len(norm_source) + 24
                )
            ):
                summary = ""
            elif len(summary) > 220:
                summary = summary[:217].rstrip() + "..."

            if is_blocked_noise(title, summary):
                continue

            parsed_items.append(
                {
                    "title": title,
                    "summary": summary,
                    "sourceName": source_name,
                    "url": url,
                    "publishedAt": parse_date_to_iso(raw_pub, now_utc),
                    "hintNiche": feed_cfg["hintNiche"],
                    "hintClient": feed_cfg["hintClient"],
                    "feedId": feed_cfg["id"],
                    "bucketGroup": feed_cfg.get("bucketGroup", "local"),
                }
            )
    elif root_name == "feed":
        elements = [el for el in root if _strip_ns(el.tag) == "entry"]
        for entry in elements[:30]:
            raw_title = _child_text(entry, ("title",))
            raw_link = _extract_atom_link(entry)
            raw_desc = _child_text(entry, ("summary", "content"))
            raw_pub = _child_text(entry, ("published", "updated"))

            url = sanitize_url(raw_link)
            title = truncate_title(clean_html_text(raw_title))
            if not url or not title:
                continue

            summary = clean_html_text(raw_desc)
            if len(summary) > 220:
                summary = summary[:217].rstrip() + "..."

            if is_blocked_noise(title, summary):
                continue

            parsed_items.append(
                {
                    "title": title,
                    "summary": summary,
                    "sourceName": feed_cfg["name"],
                    "url": url,
                    "publishedAt": parse_date_to_iso(raw_pub, now_utc),
                    "hintNiche": feed_cfg["hintNiche"],
                    "hintClient": feed_cfg["hintClient"],
                    "feedId": feed_cfg["id"],
                    "bucketGroup": feed_cfg.get("bucketGroup", "local"),
                }
            )

    return True, parsed_items


# =============================================================================
# 7. DETERMINISTIC CLASSIFIER, DUAL PERSONA, STYLE HOOK & ANGLE ROUTER
# =============================================================================

def _score_keywords(norm_text: str, kw_list: list[tuple[str, int]]) -> tuple[int, list[str]]:
    score = 0
    hits: list[str] = []
    for kw, weight in kw_list:
        norm_kw = normalize_arabic_english(kw)
        if not norm_kw:
            continue
        if norm_kw.isascii() and len(norm_kw) <= 3:
            if re.search(rf"(?<![a-z0-9]){re.escape(norm_kw)}(?![a-z0-9])", norm_text):
                score += weight
                hits.append(kw)
        else:
            if norm_kw in norm_text:
                score += weight
                hits.append(kw)
    return score, hits


def _build_suggested_series_angle_persona_style(
    client_id: str,
    niche_id: str,
    norm_text: str,
) -> tuple[str, str, str, str]:
    """
    Return (suggestedSeries, suggestedAngle, personaTag, styleHookId).
    Zero Copy DNA leaks (no الـ+English, no backwards arrows, brand-grounded Arabic).
    """
    if niche_id == "niche_egypt_trends":
        # Route Egypt street/human stories -> mahmoud_human; market/price/tech shifts -> mahmoud_pro
        pro_signals = (
            "ذهب", "دهب", "دولار", "اسعار", "بنزين", "سولار", "جيميل", "gmail",
            "تطبيق", "تحديث", "اقتصاد", "فجوه سعريه", "بورصه", "ضرائب", "شركات",
            "وظائف", "ذكاء اصطناعي", "سوق", "سعر",
        )
        if any(k in norm_text for k in pro_signals):
            return (
                "#تحت_البرواز",
                "اربط تريند مصر ده بقرار الشراء عند المستهلك المصري تحت ضغط الأسعار أو تغيّر العادات "
                "اشرح لصاحب البيزنس في #تحت_البرواز إزاي الفجوة السعرية أو التغيير ده يأثر على Offer وتوقيت الشراء "
                "واختم بقاعدة تسويقية واضحة تفتح نقاشاً مهنياً على فيسبوك ولينكدإن",
                "mahmoud_pro",
                "style-egypt-street",
            )
        return (
            "#كواليس_الورشة",
            "التقط نبض الشارع المصري في التريند ده واحكيه بروح #كواليس_الورشة القريبة من الناس "
            "اربط الموقف الإنساني البسيط بعين صاحب الورشة اللي بيفهم دماغ المستهلك المصري قبل ما يكتب كلمة "
            "استخدم Double Meaning نظيف وملاحظة إنسانية صادقة بدون بيع فج أو كلام محفوظ",
            "mahmoud_human",
            "style-egypt-street",
        )

    if client_id == "client-mahmoud-workshop":
        if any(k in norm_text for k in ("اعلان", "meta", "ads", "ad ", "conversion", "campaign", "كوبي", "copy")):
            return (
                "#ورشة_اللحام",
                "افتح الخبر ده من زاوية تشريح عطل البيع مش نقل الخبر نفسه "
                "اشرح لصاحب البيزنس إزاي التغيير ده يأثر على تكلفة المحادثة وجودة Copy و Offer "
                "وقدم مقارنة قبل وبعد بعين المشتري الشكاك لفيسبوك ولينكدإن بدون نسخ",
                "mahmoud_pro",
                "style-hozaifa-dr",
            )
        if any(k in norm_text for k in ("صناعه المحتوي", "creator", "مؤثرين", "سوشيال", "خوارزم", "وظائف", "مسار")):
            return (
                "#كواليس_الورشة",
                "خد الجدل الدائر حول صناعة المحتوى وحوله لزاوية كواليس حقيقية من شغل الورشة "
                "فرّق بوضوح بين صانع الترند الفاضي وبين الكاتب اللي بيشخّص عطل المبيعات قبل أول سطر "
                "بصورة شغل حقيقية من موبايلك مش صورة AI",
                "mahmoud_human",
                "style-kareem-builder",
            )
        if any(k in norm_text for k in ("ai", "ذكاء اصطناعي", "chatgpt", "gemini", "openai")):
            return (
                "#تحت_البرواز",
                "حوّل ترند AI هنا لتحليل تحت البرواز على LinkedIn وحكاية شارع على Facebook "
                "اكشف ليه الأداة لوحدها مش بتصلّح Positioning بايظ أو Offer ضعيف "
                "واختم بقرار عملي واحد يحمي ميزانية صاحب البراند",
                "mahmoud_pro",
                "style-ontrack-marwa",
            )
        return (
            "#تحت_البرواز",
            "اربط التحديث ده بعقلية صاحب الورشة بعيداً عن كلام الكتب "
            "اسأل إيه الخسارة الصامتة اللي بتحصل للبراندات في مصر والخليج لما يتجاهلوا التحول ده "
            "وقدّم تشخيص جراحي قصير يثبت خبرتك ويجذب رسائل B2B",
            "mahmoud_pro",
            "style-ontrack-marwa",
        )

    if client_id == "client-rage":
        if any(k in norm_text for k in ("بطول", "esports", "الرياضات الالكترونيه", "ranked", "رانكد", "شراكه")):
            return (
                "RAGE Hype",
                "استغل موجة الإيسبورتس والبطولات عشان تستفز Ego لاعبي CrossFire في RAGE "
                "اعمل بوست تحدي 1VS1 أو Sniper بلهجة الجيمرز المصرية بدون يا أبطال "
                "واسحب النقاش لديسكورد #chat-عربي مع ذكر عملة RP فقط",
                "client_work",
                "style-egypt-street",
            )
        if any(k in norm_text for k in ("حجب", "gta", "جدل", "تحذير", "برلمان")):
            return (
                "RAGE Hype",
                "اقلب جدل الجيمنج ده لبوست نقاش خفيف وميم سايبر يخلي كل لاعب يعمل Tag لصاحبه "
                "اسأل مين في التيم سبب كل المصايب في الماتش بدون إعلان مباشر "
                "واربط الفضول بتحديات RAGE الأسبوعية كل خميس وجمعة وسبت",
                "client_work",
                "style-egypt-street",
            )
        return (
            "RAGE Hype",
            "حوّل خبر الجيمنج ده لموقف حي من سيبرات مصر وماتشات RAGE "
            "افتح باب كومنتات وتاجات الشلة وبعدها وجّه اللاعبين الجدد لباكدج البداية 300k RP "
            "مع تذكير بدعم فودافون كاش وإنستاباي في رسائل الصفحة",
            "client_work",
            "style-egypt-street",
        )

    if client_id == "client-shish-beef":
        if any(k in norm_text for k in ("رقاب", "تضبط", "لحوم", "مجهول", "صحه", "خطر")):
            return (
                "محتوى عميل",
                "استغل قلق الناس من جودة الأكل بره لصالح ميزة المطبخ المفتوح في شيش بيف كفر الزيات "
                "صوّر التجهيز واللحمة الفريش قدام الكاميرا بموبايل عادي بدون تنظير "
                "وخلّي الزبون يشوف نضافة لقمته بعينه بدل ما نكتب شعارات محفوظة",
                "client_work",
                "style-hozaifa-dr",
            )
        if any(k in norm_text for k in ("اسعار", "فاتوره", "غلاء", "تكاليف", "سعر")):
            return (
                "محتوى عميل",
                "اربط جدل أسعار المطاعم في مصر بقيمة اللقمة اللي تشبع بجد بالسعر العادي في شيش بيف "
                "صوّر الساندوتش مقسوم نصين عشان تنسف خوف الحجم الصغير "
                "وثبّت المنيو والأسعار ومواعيد السهرة لحد 3 الفجر بدون جملة بيخلص بسرعة",
                "client_work",
                "style-hozaifa-dr",
            )
        return (
            "محتوى عميل",
            "حوّل ترند الأكل والمطاعم ده لزاوية قريبة من شباب وعائلات كفر الزيات "
            "اربطه بسهرة الكورنيش وميدان أوسكار وبالمطبخ المفتوح في شيش بيف "
            "مع دليل بصري حقيقي من الجريل وخطوة طلب مباشرة على 01003335341",
            "client_work",
            "style-egypt-street",
        )

    if client_id == "client-qatma-fino":
        if any(k in norm_text for k in ("لحوم", "تموين", "رقاب", "مطاعم")):
            return (
                "محتوى عميل",
                "استثمر حساسية أهل السويس ناحية نضافة المطاعم وافتح الرغيف قدام الكاميرا في قطمة فينو "
                "اعرض صنعة الشيف عبدالله ونضافة الحشو على الطبيعة من شارع الألبان "
                "عشان تثبت إن السعر الكامل يستاهل كل جنيه قدام 81% مشاهدين جدد",
                "client_work",
                "style-hozaifa-dr",
            )
        if any(k in norm_text for k in ("ميكروباص", "العين السخنه", "السويس الجديده", "كورنيش", "محافظ")):
            return (
                "محتوى عميل",
                "اربط الخبر السويسي ده بيوم وخروجة أهل السويس بطريقة خفيفة وابن بلد بدون بيع فج "
                "افتح كومنتات جروبات السويس بسؤال سويسي واقعي "
                "وبعدها قدّم بوست تعريف واضح لشارع الألبان وطريقة الطلب على 01055906961",
                "client_work",
                "style-egypt-street",
            )
        return (
            "محتوى عميل",
            "التقط الحدث المحلي في السويس وحوّله لمدخل ذكي لقيمة قطمة فينو بالسعر الكامل "
            "ركز على وضوح الحشو والمنيو بدون حرق أسعار أو عروض وهمية "
            "عشان تحوّل غير المتابعين في السويس لطلبات حقيقية",
            "client_work",
            "style-egypt-street",
        )

    if client_id == "client-eleven11":
        if any(k in norm_text for k in ("اخفاء الاسعار", "ضرائب", "مستهلك", "ثقه")):
            return (
                "محتوى عميل",
                "استثمر جدل الشفافية وثقة الشراء أونلاين في مصر لصالح صراحة Eleven 11 "
                "وضّح السعر والمقاس الواقعي من الأول وأبرز ضمان المعاينة المجانية قدام المندوب قبل دفع جنيه "
                "عشان تكسر خوف المشتري المصري من طلب COD",
                "client_work",
                "style-hozaifa-dr",
            )
        return (
            "محتوى عميل",
            "اربط موجة البراندات المحلية والملابس أونلاين بهجوم مباشر على كليشيه قطن 100% "
            "ركز في Eleven 11 على إن الأوفرسايز مش بيكش ولا يبهت بعد الغسيل "
            "مع عكس المخاطرة الكامل بالمعاينة عند باب البيت قبل الدفع",
            "client_work",
            "style-hozaifa-dr",
        )

    if client_id == "client-ajyal":
        if any(k in norm_text for k in ("عن بعد", "منصه", "مقراه", "اونلاين", "الازهر")):
            return (
                "محتوى عميل",
                "استغل توسع الثقة في تحفيظ القرآن عن بُعد عشان تطمّن الأم في الخليج ومصر "
                "عالج خوفها الحقيقي من تشتت الطفل قدام الشاشة بزاوية الحصة التجريبية المجانية الأول "
                "عشان تحكم بنفسها على حب ابنها للمعلم قبل أي التزام مالي",
                "client_work",
                "style-ontrack-marwa",
            )
        return (
            "محتوى عميل",
            "اربط أجواء مسابقات وتكريم حفظة القرآن برسالة تربوية دافئة لأولياء الأمور "
            "ورّي الأم إن البداية الصح هي تحبيب الطفل في الحلقة والمعلم بدل الضغط اليومي في البيت "
            "واختم بدعوة بسيطة لحجز الحصة التجريبية المجانية في أكاديمية أجيال",
            "client_work",
            "style-ontrack-marwa",
        )

    # Default: client-english-bloom
    if any(k in norm_text for k in ("تمثيل", "فكاه", "طريقه", "تفاعلي", "مختلف")):
        return (
            "محتوى عميل",
            "استغل تفاعل الناس مع طرق التدريس التفاعلية ضد الملل الأكاديمي الجاف "
            "حوّل الفكرة لسكريبت Reel يوضح فرق English Bloom في الخليج كمساحة آمنة للغلط والتحدث "
            "بدل حفظ قواعد جرامر بتتبخر وقت أول اجتماع شغل",
            "client_work",
            "style-ontrack-marwa",
        )
    return (
        "محتوى عميل",
        "اقلب اهتمام الجمهور بتعلم الإنجليزي لزاوية من التردد للكلام بدون خوف من الإحراج "
        "خاطب الموظف والطالب في السعودية والخليج اللي فاهم في دماغه لكن بيتجمد وقت الرد "
        "وقدّم خطوة تسجيل بسيطة في مساحة ممارسة آمنة",
        "client_work",
        "style-ontrack-marwa",
    )


def classify_item(raw_item: dict[str, Any]) -> dict[str, Any]:
    """Deterministically score across 7 niches & 7 brands and attach personaTag + styleHookId."""
    combined_text = f"{raw_item['title']} {raw_item['summary']} {raw_item['sourceName']} {raw_item['url']}"
    norm_text = normalize_arabic_english(combined_text)

    hint_niche = raw_item["hintNiche"]
    hint_client = raw_item["hintClient"]

    niche_scores: dict[str, int] = {}
    for nid, kw_list in NICHE_KEYWORDS.items():
        score, _ = _score_keywords(norm_text, kw_list)
        if nid == hint_niche:
            score += 12 if hint_niche == "niche_egypt_trends" else 5
        niche_scores[nid] = score

    best_niche_id = max(
        niche_scores.keys(),
        key=lambda nid: (niche_scores[nid], 1 if nid == hint_niche else 0),
    )
    best_niche_score = niche_scores[best_niche_id]

    client_scores: dict[str, int] = {}
    for cid, kw_list in CLIENT_BOOST_KEYWORDS.items():
        cscore, _ = _score_keywords(norm_text, kw_list)
        if CLIENTS[cid]["nicheId"] == best_niche_id:
            cscore += 6
        if cid == hint_client:
            cscore += 4
        client_scores[cid] = cscore

    if best_niche_id == "niche_egypt_trends":
        best_client_id = "client-mahmoud-workshop"
    elif best_niche_id == "niche_edtech":
        ajyal_hits = any(
            k in norm_text
            for k in (
                "قران", "القران", "تحفيظ", "تجويد", "مقراه", "مصحف",
                "تلاوه", "ترتيل", "صحح قراءتك", "اكاديميه اجيال",
            )
        )
        if ajyal_hits:
            best_client_id = "client-ajyal"
        elif hint_client == "client-ajyal" and not any(
            k in norm_text for k in ("انجليز", "english", "ielts", "toefl")
        ):
            best_client_id = "client-ajyal"
        else:
            best_client_id = "client-english-bloom"
    else:
        candidates = [cid for cid, meta in CLIENTS.items() if meta["nicheId"] == best_niche_id]
        best_client_id = max(
            candidates,
            key=lambda cid: (client_scores[cid], 1 if cid == hint_client else 0),
        )

    raw_signal = best_niche_score + min(client_scores.get(best_client_id, 0), 18)
    confidence = max(58, min(98, 52 + int(raw_signal * 1.45)))

    suggested_series, suggested_angle, persona_tag, style_hook_id = (
        _build_suggested_series_angle_persona_style(best_client_id, best_niche_id, norm_text)
    )

    summary = raw_item["summary"]
    if not summary:
        niche_label = NICHES[best_niche_id]["label"]
        summary = (
            f"رصد حي من {raw_item['sourceName']} ضمن {niche_label} "
            "— راجع المصدر الأصلي للتفاصيل قبل كتابة البوست"
        )

    url_hash = compute_url_hash(raw_item["url"])

    return {
        "id": f"auto-{url_hash}",
        "urlHash": url_hash,
        "title": raw_item["title"],
        "summary": summary,
        "sourceName": raw_item["sourceName"],
        "url": raw_item["url"],
        "publishedAt": raw_item["publishedAt"],
        "matchedClientId": best_client_id,
        "matchedClientName": CLIENTS[best_client_id]["name"],
        "matchedNicheId": best_niche_id,
        "matchedNicheLabel": NICHES[best_niche_id]["label"],
        "confidence": confidence,
        "personaTag": persona_tag,
        "styleHookId": style_hook_id,
        "suggestedSeries": suggested_series,
        "suggestedAngle": suggested_angle,
        "_bucketGroup": raw_item.get("bucketGroup", "local"),
    }


# =============================================================================
# 8. HARVEST PIPELINE, BALANCED CAPPING ACROSS 7 NICHES & ATOMIC JSON WRITE
# =============================================================================

MAX_TOTAL_ITEMS = 56
MAX_PER_NICHE = 8
MAX_PER_CLIENT_EDTECH = 4
MAX_GLOBAL_MARKETING = 4
MAX_GTRENDS_EGYPT = 4


def harvest_all() -> dict[str, Any]:
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    succeeded_feeds = 0
    raw_pool: list[dict[str, Any]] = []

    for feed_cfg in FEEDS:
        ok, items = fetch_feed(feed_cfg, now_utc)
        if ok:
            succeeded_feeds += 1
            raw_pool.extend(items)
            print(f"[OK] {feed_cfg['id']}: {len(items)} clean items")

    seen_hashes: set[str] = set()
    seen_titles: set[str] = set()
    classified: list[dict[str, Any]] = []

    for raw_item in raw_pool:
        url_hash = compute_url_hash(raw_item["url"])
        tkey = title_dedupe_key(raw_item["title"])
        if url_hash in seen_hashes or (tkey and tkey in seen_titles):
            continue
        seen_hashes.add(url_hash)
        if tkey:
            seen_titles.add(tkey)
        classified.append(classify_item(raw_item))

    # Sort newest first, then highest confidence
    classified.sort(key=lambda x: (x["publishedAt"], x["confidence"]), reverse=True)

    selected: list[dict[str, Any]] = []
    niche_buckets: dict[str, list[dict[str, Any]]] = {nid: [] for nid in NICHES}
    for item in classified:
        niche_buckets[item["matchedNicheId"]].append(item)

    for nid in NICHES:
        bucket = niche_buckets[nid]
        if nid == "niche_egypt_trends":
            gt_items = [x for x in bucket if x.get("_bucketGroup") == "gtrends"]
            viral_items = [x for x in bucket if x.get("_bucketGroup") != "gtrends"]
            chosen = gt_items[:MAX_GTRENDS_EGYPT] + viral_items[: MAX_PER_NICHE - MAX_GTRENDS_EGYPT]
            if len(chosen) < MAX_PER_NICHE:
                chosen_ids = {x["id"] for x in chosen}
                for extra in bucket:
                    if extra["id"] not in chosen_ids and len(chosen) < MAX_PER_NICHE:
                        chosen.append(extra)
                        chosen_ids.add(extra["id"])
            selected.extend(chosen[:MAX_PER_NICHE])
        elif nid == "niche_edtech":
            bloom_items = [x for x in bucket if x["matchedClientId"] == "client-english-bloom"]
            ajyal_items = [x for x in bucket if x["matchedClientId"] == "client-ajyal"]
            chosen = bloom_items[:MAX_PER_CLIENT_EDTECH] + ajyal_items[:MAX_PER_CLIENT_EDTECH]
            if len(chosen) < MAX_PER_NICHE:
                chosen_ids = {x["id"] for x in chosen}
                for extra in bucket:
                    if extra["id"] not in chosen_ids and len(chosen) < MAX_PER_NICHE:
                        chosen.append(extra)
                        chosen_ids.add(extra["id"])
            selected.extend(chosen[:MAX_PER_NICHE])
        elif nid == "niche_marketing":
            local_mkt = [x for x in bucket if x.get("_bucketGroup") != "global"]
            global_mkt = [x for x in bucket if x.get("_bucketGroup") == "global"]
            chosen = local_mkt[: MAX_PER_NICHE - MAX_GLOBAL_MARKETING] + global_mkt[:MAX_GLOBAL_MARKETING]
            if len(chosen) < MAX_PER_NICHE:
                chosen_ids = {x["id"] for x in chosen}
                for extra in bucket:
                    if extra["id"] not in chosen_ids and len(chosen) < MAX_PER_NICHE:
                        chosen.append(extra)
                        chosen_ids.add(extra["id"])
            selected.extend(chosen[:MAX_PER_NICHE])
        else:
            selected.extend(bucket[:MAX_PER_NICHE])

    selected.sort(key=lambda x: (x["publishedAt"], x["confidence"]), reverse=True)
    selected = selected[:MAX_TOTAL_ITEMS]

    clean_items: list[dict[str, Any]] = []
    counts_by_niche = {nid: 0 for nid in NICHES}
    counts_by_client = {cid: 0 for cid in CLIENTS}
    counts_by_persona = {"mahmoud_pro": 0, "mahmoud_human": 0, "client_work": 0}
    for item in selected:
        item_out = {k: v for k, v in item.items() if not k.startswith("_")}
        clean_items.append(item_out)
        counts_by_niche[item_out["matchedNicheId"]] = counts_by_niche.get(item_out["matchedNicheId"], 0) + 1
        counts_by_client[item_out["matchedClientId"]] = counts_by_client.get(item_out["matchedClientId"], 0) + 1
        counts_by_persona[item_out["personaTag"]] = counts_by_persona.get(item_out["personaTag"], 0) + 1

    return {
        "schemaVersion": 1,
        "generatedAt": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sourceCount": succeeded_feeds,
        "totalItems": len(clean_items),
        "countsByNiche": counts_by_niche,
        "countsByClient": counts_by_client,
        "countsByPersona": counts_by_persona,
        "items": clean_items,
    }


def main() -> int:
    script_dir = Path(__file__).resolve().parent
    output_path = script_dir.parent / "data" / "auto_feed.json"
    output_path.parent.mkdir(parents=True, exist_ok=True)

    payload = harvest_all()
    if payload["totalItems"] == 0:
        print(
            "[ERROR] Harvested 0 items across all feeds; preserving previous auto_feed.json.",
            file=sys.stderr,
        )
        return 1

    tmp_path = output_path.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8", newline="\n") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    tmp_path.replace(output_path)

    print(
        f"[DONE] Wrote {payload['totalItems']} items from {payload['sourceCount']} live feeds -> {output_path}"
    )
    print(f"[NICHES] {json.dumps(payload['countsByNiche'], ensure_ascii=False)}")
    print(f"[CLIENTS] {json.dumps(payload['countsByClient'], ensure_ascii=False)}")
    print(f"[PERSONAS] {json.dumps(payload['countsByPersona'], ensure_ascii=False)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
