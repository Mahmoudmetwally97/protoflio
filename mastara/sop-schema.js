/**
 * مسطرة الورشة — SOP Analysis Schema & Reference Constants
 * Pure ES module (zero external dependencies)
 * Grounded in Mahmoud Metwally's Strategy & Content Audit SOP + Workshop Brand IP.
 */

export const SOP_DIMENSIONS = [
  {
    id: 'competitor_gap',
    labelAr: 'فجوة المنافس',
    labelEn: 'Competitor Gap',
    promptHintAr: 'إيه اللي المنافس مقصّر فيه أو مش بيعرف يوصّله للزبون ونقدر نعمله أحسن منه',
    color: '#FF6A00',
  },
  {
    id: 'brand_opportunity',
    labelAr: 'فرصة البراند',
    labelEn: 'Brand Opportunity',
    promptHintAr: 'إيه نقطة القوة أو الزاوية اللي براند العميل يقدر يتفرّد بيها ويكسب بيها ثقة السوق',
    color: '#22C55E',
  },
  {
    id: 'voc_pain',
    labelAr: 'كلام الزبون',
    labelEn: 'VoC & Pain',
    promptHintAr: 'انقل جملة العميل أو شكواه الحرفية من الكومنتات والريفيوهات بنفس ألفاظه ووجعه الحقيقي',
    color: '#F43F5E',
  },
  {
    id: 'hook_angle',
    labelAr: 'الهوك والزاوية',
    labelEn: 'Hook & Angle',
    promptHintAr: 'إيه الجملة الأولى أو الفتحة اللي وقّفتك في السكرول وخلّتك تكمل قراءة أو فرجة',
    color: '#F59E0B',
  },
  {
    id: 'offer_risk',
    labelAr: 'العرض وتقليل المخاطرة',
    labelEn: 'Offer & Risk Reversal',
    promptHintAr: 'إيه الباكدج أو الضمان أو تجربة البدء اللي بتشيل خوف العميل قبل ما يدفع',
    color: '#06B6D4',
  },
  {
    id: 'objection',
    labelAr: 'اعتراض الشراء',
    labelEn: 'Objection',
    promptHintAr: 'ليه العميل متردد يشتري دلوقتي — سعر ولا جودة ولا وقت توصيل ولا خوف من الندم',
    color: '#A855F7',
  },
  {
    id: 'best_poc',
    labelAr: 'أقوى عينة',
    labelEn: 'Best POC',
    promptHintAr: 'أنجح بوست أو ريل أو إعلان جاب تفاعل ورسائل فعلاً — وليه نجح كفكرة أو فورمات',
    color: '#3B82F6',
  },
  {
    id: 'funnel_cta',
    labelAr: 'مسار التحويل و CTA',
    labelEn: 'Funnel & CTA',
    promptHintAr: 'العميل بيروح فين بعد ما يشوف الإعلان — واتساب ولا صفحة هبوط ولا كومنت وكم خطوة لحد الشراء',
    color: '#EC4899',
  },
];

export const PLATFORMS = [
  { id: 'facebook', labelAr: 'فيسبوك', labelEn: 'Facebook' },
  { id: 'instagram', labelAr: 'إنستجرام', labelEn: 'Instagram' },
  { id: 'tiktok', labelAr: 'تيك توك', labelEn: 'TikTok' },
  { id: 'linkedin', labelAr: 'لينكدإن', labelEn: 'LinkedIn' },
  { id: 'x', labelAr: 'إكس', labelEn: 'X' },
  { id: 'website', labelAr: 'موقع أو صفحة هبوط', labelEn: 'Website/Landing' },
  { id: 'other', labelAr: 'منصة أخرى', labelEn: 'Other' },
];

export const AWARENESS_STAGES = [
  {
    id: 'unaware',
    labelAr: 'غير واعٍ بالمشكلة · لسه ميعرفنيش',
    labelEn: 'Unaware',
    shortAr: 'لسه ميعرفنيش',
  },
  {
    id: 'problem_aware',
    labelAr: 'واعٍ بالمشكلة · حاسس بالوجع',
    labelEn: 'Problem-Aware',
    shortAr: 'حاسس بالمشكلة',
  },
  {
    id: 'solution_aware',
    labelAr: 'واعٍ بالحلول · بيدور ويقارن',
    labelEn: 'Solution-Aware',
    shortAr: 'بيدور على حل',
  },
  {
    id: 'product_aware',
    labelAr: 'واعٍ بالمنتج · عرف البراند وبيفكر',
    labelEn: 'Product-Aware',
    shortAr: 'عرف البراند وبيفكر',
  },
  {
    id: 'most_aware',
    labelAr: 'جاهز للشراء · مستني العرض',
    labelEn: 'Most-Aware',
    shortAr: 'جاهز للشراء',
  },
];

const _nowIso = new Date().toISOString();

export const DEFAULT_STARTER_CLIENT = {
  id: 'client-demo',
  name: 'مساحة تجريبية — عدّلها باسم عميلك',
  niche: 'ابدأ أول تحليل هنا',
  competitors: ['منافس 1'],
  createdAt: _nowIso,
  updatedAt: _nowIso,
};

export const SOP_DIMENSION_MAP = Object.fromEntries(
  SOP_DIMENSIONS.map((dim) => [dim.id, dim])
);

export const PLATFORM_MAP = Object.fromEntries(
  PLATFORMS.map((platform) => [platform.id, platform])
);

export const AWARENESS_STAGE_MAP = Object.fromEntries(
  AWARENESS_STAGES.map((stage) => [stage.id, stage])
);

export function getDimensionById(id) {
  return SOP_DIMENSION_MAP[id] || null;
}

export function getPlatformById(id) {
  if (!id) return null;
  const key = String(id).trim().toLowerCase();
  return (
    PLATFORM_MAP[key] ||
    PLATFORMS.find(
      (p) =>
        p.labelEn.toLowerCase() === key || p.labelAr === String(id).trim()
    ) ||
    null
  );
}

export function getAwarenessStageById(id) {
  if (!id) return null;
  const key = String(id).trim().toLowerCase();
  return (
    AWARENESS_STAGE_MAP[key] ||
    AWARENESS_STAGES.find(
      (s) =>
        s.labelEn.toLowerCase() === key ||
        s.labelAr === String(id).trim() ||
        s.shortAr === String(id).trim()
    ) ||
    null
  );
}
