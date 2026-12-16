import {
  BookOpen,
  Video,
  Calculator,
  AlertTriangle,
  FileText,
  Bot,
  Library,
  Upload,
  Pill,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

// ============================================================================
// قائمة أقسام الموقع في مكان واحد.
// الهيدر بيبني منها التابات، وصفحة الهبوط بتبني منها كروت المميزات وعدد الأقسام
// وصور الشاشات — فلو اتضاف قسم جديد هنا بيتعدل كله لوحده.
//
// كل قسم بيقدر يحدد بيانات الكارت (عنوان، وصف، أيقونة، لون، صورة شاشة).
// لو قسم مالوش بيانات كارت، صفحة الهبوط بتعرض كارت بكلام التاب نفسه (شوف LandingPage).
// ============================================================================

export interface SectionCard {
  title: string;
  desc: string;
  icon: LucideIcon;
  color: string;
  /** صورة الشاشة الحقيقية داخل public/landing */
  screenshot?: string;
}

export interface AppSection {
  /** نفس الـ id اللي App.tsx بيعرض بيه القسم */
  id: string;
  /** اسم التاب في الهيدر */
  label: string;
  /** اسم التاب لو الحساب حساب صيدلية */
  labelWhenPharmacy?: string;
  card?: SectionCard;
  /** القسم اللي صورته بتظهر في أول صفحة الهبوط (الهيرو) */
  hero?: boolean;
  /** false لو القسم ليه بلوك خاص بيه في صفحة الهبوط، فمش بيتكرر في معرض الصور */
  inGallery?: boolean;
}

export const CONTENT_SECTIONS: AppSection[] = [
  {
    id: 'dictionary',
    label: 'القاموس والذكاء الاصطناعي 🩺',
    card: {
      title: 'القاموس الإكلينيكي والاستشارة الذكية',
      desc: 'ابحث عن أي دواء أو مرض أو تحليل، وتاخد الآلية المرضية وخطة الرعاية التمريضية بالذكاء الاصطناعي.',
      icon: BookOpen,
      color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
      screenshot: '/landing/dictionary.webp',
    },
  },
  {
    id: 'lecture-explainer',
    label: 'اشرح لي المحاضرة 📚',
    card: {
      title: 'اشرح لي المحاضرة',
      desc: 'ارفع محاضرة PDF أو PowerPoint، وتطلع لك مادة مذاكرة نقطة بالإنجليزي وتحتها الترجمة والشرح.',
      icon: Upload,
      color: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
      screenshot: '/landing/lecture.webp',
    },
  },
  {
    id: 'skills',
    label: 'مهارات OSCE',
    card: {
      title: 'محاكاة مهارات OSCE',
      desc: 'قوائم تدقيق تفاعلية لتركيب الكانيولا والرايل وقياس الحرارة والنبض، مع تقييم لكل خطوة.',
      icon: Video,
      color: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
      screenshot: '/landing/osce.webp',
    },
  },
  {
    id: 'calculator',
    label: 'حاسبة المحاليل 🧮',
    card: {
      title: 'حاسبة معدل التقطير',
      desc: 'احسب عدد القطرات في الدقيقة (Micro/Macro) بدقة، مع فحص أمان وإرشادات التدفّق.',
      icon: Calculator,
      color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
      screenshot: '/landing/drip.webp',
    },
    hero: true,
  },
  {
    id: 'emergency',
    label: 'طوارئ ⚡',
    card: {
      title: 'بروتوكولات كود بلو والطوارئ',
      desc: 'خطوات الإنعاش القلبي (CPR)، استخدام الـ AED، الصدمة التحسسية، واختناق مجرى الهواء.',
      icon: AlertTriangle,
      color: 'text-red-400 bg-red-500/10 border-red-500/20',
      screenshot: '/landing/emergency.webp',
    },
  },
  {
    id: 'handover',
    label: 'المناوبات SBAR 📝',
    card: {
      title: 'تسليم المناوبات بـ SBAR',
      desc: 'دوّن ملاحظات الشيفت، وحوّلها بنقرة واحدة لتقرير تسليم SBAR منظّم ومعتمد.',
      icon: FileText,
      color: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
      screenshot: '/landing/sbar.webp',
    },
  },
  {
    id: 'case-sim',
    label: 'محاكي الحالات 🎓',
    card: {
      title: 'محاكي الحالات الإكلينيكية',
      desc: 'سيناريوهات حية تفاعلية تختبر قراراتك التمريضية السريعة وبتوريك النتيجة.',
      icon: Bot,
      color: 'text-pink-400 bg-pink-500/10 border-pink-500/20',
    },
  },
  {
    id: 'clinical-guides',
    label: 'الأدلة السريرية 📚',
    card: {
      title: 'الأدلة السريرية المتقدمة',
      desc: 'تفاعلات الأدوية الحرجة، مفسر التحاليل، التجهيز للفحوصات، العزل ومكافحة العدوى، والتسمم.',
      icon: Library,
      color: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
      screenshot: '/landing/guides.webp',
    },
  },
  {
    id: 'pharmacy',
    label: 'اطلب من الصيدلية 💊',
    labelWhenPharmacy: 'لوحة الصيدلية 💊',
    inGallery: false,
    card: {
      title: 'اطلب أدويتك من أقرب صيدلية',
      desc: 'حدد موقعك، ابعت صورة الروشتة لأقرب الصيدليات، وقارن الأسعار وتابع التوصيل.',
      icon: Pill,
      color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
      screenshot: '/landing/pharmacy.webp',
    },
  },
];

// كارت احتياطي لأي قسم جديد لسه مالوش كارت مكتوب
export function fallbackCard(section: AppSection): SectionCard {
  return {
    title: section.label.replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, '').trim(),
    desc: 'قسم جديد جوه Nursawy.',
    icon: Sparkles,
    color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
  };
}

export const SECTIONS_COUNT = CONTENT_SECTIONS.length;
