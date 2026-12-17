import React from 'react';
import {
  ArrowLeft,
  Activity,
  CheckCircle2,
  Globe,
  Lock,
  Pill,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Stethoscope,
  Zap,
} from 'lucide-react';
import { CONTENT_SECTIONS, SECTIONS_COUNT, fallbackCard } from '../data/siteSections';
import { HeroShowcase, type HeroShot } from './HeroShowcase';

// صفحة الهبوط العامة: اللي بيشوفها الزائر قبل ما يسجل دخول.
// بتعرّف بالمنصة، بتعرض صور حقيقية من الموقع، وبتودّي على فورم تسجيل الدخول نفسه (مش بتستبدله).

const OVERVIEW_SHOT = '/landing/overview.webp';

// رابط تحميل تطبيق الأندرويد: "latest release" عشان أي نسخة جديدة تتنشر تاخد مكانها
// من غير ما نلمس الكود. المهم إن ملف الـAPK في كل إصدار يتسمى nursawy.apk.
const APP_APK_URL =
  'https://github.com/fake30201-star/NURSAWY/releases/latest/download/nursawy.apk';

// الكروت وعدد الأقسام وصور الشاشات كلها بتتقرأ من src/data/siteSections.ts
const FEATURE_CARDS = CONTENT_SECTIONS.map((section) => ({
  id: section.id,
  ...(section.card ?? fallbackCard(section)),
}));

const HERO_SHOT =
  (CONTENT_SECTIONS.find((section) => section.hero) ?? CONTENT_SECTIONS[0]).card?.screenshot ?? OVERVIEW_SHOT;

const GALLERY_SHOTS = CONTENT_SECTIONS.filter(
  (section) => section.card?.screenshot && !section.hero && section.inGallery !== false
).map((section) => ({
  src: section.card!.screenshot as string,
  alt: section.card!.title,
  caption: section.card!.title,
}));

const PHARMACY_SHOT = CONTENT_SECTIONS.find((section) => section.id === 'pharmacy')?.card?.screenshot;

// صور الهيرو: صورة الحاسبة الأول (زي ما هي من غير أي تغيير)، وبعدها شاشات الأقسام
const HERO_SHOTS: HeroShot[] = [
  { src: HERO_SHOT, alt: 'حاسبة معدل التقطير داخل منصة Nursawy' },
  ...GALLERY_SHOTS.map((shot) => ({
    src: shot.src,
    alt: `${shot.alt} داخل منصة Nursawy`,
  })),
];

const STEPS = [
  {
    n: '1',
    title: 'سجّل حسابك',
    desc: 'بإيميلك وكلمة مرور، في أقل من دقيقة. الحساب مجاني بالكامل دلوقتي لطلاب وممارسي التمريض.',
  },
  {
    n: '2',
    title: 'افتح اللي محتاجه',
    desc: 'قاموس، حاسبة، OSCE، طوارئ، SBAR، أدلة سريرية، أو شرح محاضرة — كله من نفس المكان.',
  },
  {
    n: '3',
    title: 'اشتغل بثقة',
    desc: 'كل أداة بتطلع لك خطوات أو نتيجة واضحة تقدر تطبّقها على طول في الكلينيكال.',
  },
];

const FAQ = [
  {
    q: 'المنصة مجانية؟',
    a: 'أيوه، كل حاجة في المنصة مجانية بالكامل دلوقتي لطلاب وممارسي التمريض.',
  },
  {
    q: 'محتاج أحمل حاجة؟',
    a: 'لأ. Nursawy بتفتح من المتصفح على الموبايل والكمبيوتر من غير تحميل. ولو تحب تفتحها كتطبيق، فيه نسخة أندرويد تنزّلها من زرار «حمّل التطبيق» اللي فوق.',
  },
  {
    q: 'الأدوات شغالة بالعربي؟',
    a: 'المنصة عربي بالكامل من اليمين للشمال، والمصطلحات العلمية بتظهر بالإنجليزي جنب العربي عشان تفضل دقيقة.',
  },
  {
    q: 'أنا صيدلية، أعمل إيه؟',
    a: 'اختار "صيدلية" وقت إنشاء الحساب، وحدد موقع صيدليتك على الخريطة، وهتستقبل طلبات المرضى القريبين منك.',
  },
  {
    q: 'المحتوى ده بديل عن الطبيب؟',
    a: 'لأ. Nursawy أداة تعليمية ومساعدة للقرار التمريضي، والقرار النهائي دايمًا للفريق الطبي المعالج.',
  },
];

function SectionTitle({ kicker, title, desc }: { kicker: string; title: string; desc?: string }) {
  return (
    <div className="text-center max-w-2xl mx-auto space-y-3 mb-10">
      <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-purple-500/15 text-purple-300 border border-purple-500/30">
        <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
        {kicker}
      </span>
      <h2 className="text-2xl sm:text-3xl font-extrabold text-white leading-tight">{title}</h2>
      {desc && <p className="text-slate-400 text-sm sm:text-base leading-relaxed">{desc}</p>}
    </div>
  );
}

function Shot({ src, alt, caption }: { src: string; alt: string; caption?: string }) {
  return (
    <figure className="rounded-2xl overflow-hidden border border-purple-500/20 bg-slate-900/70 shadow-xl shadow-purple-950/30">
      <img src={src} alt={alt} loading="lazy" className="w-full h-auto block" />
      {caption && (
        <figcaption className="px-4 py-2.5 text-[11px] text-slate-400 border-t border-purple-500/10">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

export const LandingPage: React.FC = () => {
  return (
    <div className="dir-rtl">
      {/* شريط علوي */}
      <div className="sticky top-0 z-40 backdrop-blur-xl bg-slate-950/85 border-b border-purple-500/20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <a href="#top" className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-cyan-400 p-[2px]">
              <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center text-cyan-400">
                <Stethoscope className="w-4 h-4" />
              </div>
            </div>
            <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-white via-purple-200 to-cyan-300 bg-clip-text text-transparent">
              Nursawy
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-xs font-bold text-slate-300">
            <a href="#features" className="hover:text-cyan-300 transition-colors">المميزات</a>
            <a href="#inside" className="hover:text-cyan-300 transition-colors">من جوّه المنصة</a>
            <a href="#how" className="hover:text-cyan-300 transition-colors">إزاي تبدأ</a>
            <a href="#pharmacies" className="hover:text-cyan-300 transition-colors">للصيدليات</a>
            <a href="#faq" className="hover:text-cyan-300 transition-colors">أسئلة شائعة</a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={APP_APK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 border border-purple-500/30 text-slate-200 text-xs font-bold hover:border-cyan-400/50 hover:text-cyan-300 transition-all"
            >
              <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
              حمّل التطبيق
            </a>
            <a
              href="#login"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-white text-xs font-bold shadow-lg shadow-purple-600/30 hover:scale-105 transition-all"
            >
              تسجيل الدخول
              <ArrowLeft className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>

      {/* الهيرو */}
      <section id="top" className="relative px-4 sm:px-6 lg:px-8 pt-12 pb-16 sm:pt-16 sm:pb-20">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14 items-center">
          <div className="space-y-5">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-purple-500/15 text-purple-200 border border-purple-500/30">
              <Activity className="w-3.5 h-3.5 text-emerald-400" />
              منصة التمريض الإكلينيكي بالذكاء الاصطناعي
            </span>

            <h1 className="text-3xl sm:text-5xl font-extrabold text-white leading-tight">
              كل اللي محتاجه في الشيفت
              <span className="block mt-2 bg-gradient-to-l from-cyan-300 via-purple-300 to-cyan-300 bg-clip-text text-transparent">
                في منصة واحدة
              </span>
            </h1>

            <p className="text-slate-300 text-sm sm:text-lg leading-relaxed max-w-xl">
              Nursawy بتجمع القاموس الإكلينيكي الذكي، مهارات OSCE، حاسبة المحاليل، بروتوكولات الطوارئ،
              وتسليم المناوبات بـ SBAR — عربي، سريع، وشغال من الموبايل في أي وقت.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#login"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-500 text-white font-bold text-sm shadow-xl shadow-purple-600/30 hover:scale-105 transition-all"
              >
                ابدأ الآن مجانًا
                <ArrowLeft className="w-4 h-4" />
              </a>
              <a
                href="#features"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-slate-900 border border-purple-500/30 text-slate-200 font-bold text-sm hover:border-cyan-400/50 hover:text-cyan-300 transition-all"
              >
                شوف المميزات
              </a>
              <a
                href={APP_APK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-slate-900 border border-cyan-500/30 text-slate-200 font-bold text-sm hover:border-cyan-400/60 hover:text-cyan-300 transition-all"
              >
                <Smartphone className="w-4 h-4 text-cyan-400" />
                حمّل التطبيق
              </a>
            </div>

            <p className="text-[11px] sm:text-xs text-slate-400">
              تطبيق Nursawy متاح لأندرويد — نزّله من هنا وسطّبه على الموبايل.
            </p>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-[11px] sm:text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> حساب مجاني
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-cyan-400" /> يشتغل على الموبايل
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-purple-400" /> عربي بالكامل
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-400" /> بياناتك محفوظة في حسابك
              </span>
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-6 bg-gradient-to-tr from-purple-600/20 via-transparent to-cyan-500/20 blur-2xl rounded-[32px]" />
            <div className="relative rounded-2xl overflow-hidden border border-purple-500/30 shadow-2xl shadow-purple-950/50">
              <HeroShowcase shots={HERO_SHOTS} />
            </div>
          </div>
        </div>
      </section>

      {/* أرقام سريعة */}
      <section className="px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {[
            { v: String(SECTIONS_COUNT), l: 'أقسام إكلينيكية' },
            { v: 'AI', l: 'مساعد ذكي لكل أداة' },
            { v: '100%', l: 'عربي و RTL' },
            { v: '24/7', l: 'متاح من أي جهاز' },
          ].map((s) => (
            <div
              key={s.l}
              className="rounded-2xl border border-purple-500/20 bg-slate-900/60 px-4 py-5 text-center"
            >
              <div className="text-2xl sm:text-3xl font-black text-cyan-300">{s.v}</div>
              <div className="text-[11px] sm:text-xs text-slate-400 mt-1">{s.l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* المميزات */}
      <section id="features" className="px-4 sm:px-6 lg:px-8 py-16 sm:py-20 scroll-mt-20">
        <div className="max-w-7xl mx-auto">
          <SectionTitle
            kicker="المميزات"
            title="أدوات بتستخدمها فعلاً في الكلينيكال"
            desc="كل قسم في Nursawy اتعمل عشان يوفّر عليك وقت ويقلل الأخطاء، من أول البحث عن دواء لحد تسليم الشيفت."
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {FEATURE_CARDS.map((f) => (
              <div
                key={f.title}
                className="rounded-2xl border border-purple-500/20 bg-slate-900/80 p-5 sm:p-6 hover:border-cyan-400/40 hover:bg-slate-900 transition-all space-y-3"
              >
                <div className={`w-11 h-11 rounded-xl border flex items-center justify-center ${f.color}`}>
                  <f.icon className="w-5 h-5" />
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-white">{f.title}</h3>
                <p className="text-slate-400 text-xs sm:text-sm leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* من جوّه المنصة */}
      <section id="inside" className="px-4 sm:px-6 lg:px-8 pb-16 sm:pb-20 scroll-mt-20">
        <div className="max-w-6xl mx-auto">
          <SectionTitle
            kicker="صور حقيقية"
            title="دي شاشات المنصة زي ما هي"
            desc="مش موك أب ولا رسومات — دي صور من داخل الموقع نفسه."
          />
          <div className="space-y-5">
            <Shot
              src={OVERVIEW_SHOT}
              alt="الصفحة الرئيسية بأقسام منصة Nursawy"
              caption="الرئيسية: كل الأقسام في شاشة واحدة"
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {GALLERY_SHOTS.map((shot) => (
                <React.Fragment key={shot.src}>
                  <Shot src={shot.src} alt={shot.alt} caption={shot.caption} />
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* إزاي تبدأ */}
      <section id="how" className="px-4 sm:px-6 lg:px-8 pb-16 sm:pb-20 scroll-mt-20">
        <div className="max-w-6xl mx-auto">
          <SectionTitle kicker="البداية" title="تلات خطوات وتكون جوه" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
            {STEPS.map((s) => (
              <div key={s.n} className="rounded-2xl border border-purple-500/20 bg-slate-900/80 p-6 space-y-3">
                <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-purple-600 to-cyan-500 text-white font-black flex items-center justify-center">
                  {s.n}
                </div>
                <h3 className="font-extrabold text-white">{s.title}</h3>
                <p className="text-slate-400 text-xs sm:text-sm leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* للصيدليات */}
      <section id="pharmacies" className="px-4 sm:px-6 lg:px-8 pb-16 sm:pb-20 scroll-mt-20">
        <div className="max-w-6xl mx-auto rounded-3xl border border-emerald-500/25 bg-gradient-to-l from-emerald-950/40 via-slate-900/80 to-slate-900/80 p-6 sm:p-10">
          <div className="grid grid-cols-1 gap-6">
            <div className="space-y-4 max-w-2xl">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <Pill className="w-3.5 h-3.5" />
                للصيدليات
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white leading-tight">
                صيدليتك على خريطة Nursawy
              </h2>
              <p className="text-slate-300 text-sm leading-relaxed">
                اعمل حساب صيدلية، حدد موقعك، وهتستقبل روشتات المرضى القريبين منك — تقدر تحدد السعر،
                تتواصل مع المريض، وتتابع التوصيل من لوحة تحكم واحدة.
              </p>
              <a
                href="#login"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition-all"
              >
                سجّل صيدليتك
                <ArrowLeft className="w-4 h-4" />
              </a>
            </div>
            {PHARMACY_SHOT && (
              <Shot src={PHARMACY_SHOT} alt="خريطة الصيدليات في Nursawy" caption="خريطة الصيدليات القريبة من المريض" />
            )}
          </div>
        </div>
      </section>

      {/* أسئلة شائعة */}
      <section id="faq" className="px-4 sm:px-6 lg:px-8 pb-16 sm:pb-20 scroll-mt-20">
        <div className="max-w-3xl mx-auto">
          <SectionTitle kicker="أسئلة شائعة" title="أسئلة بتتكرر" />
          <div className="space-y-3">
            {FAQ.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl border border-purple-500/20 bg-slate-900/70 px-5 py-4"
              >
                <summary className="cursor-pointer list-none flex items-center justify-between gap-3 text-sm font-bold text-slate-100">
                  {item.q}
                  <span className="text-cyan-400 group-open:rotate-45 transition-transform text-lg leading-none">+</span>
                </summary>
                <p className="mt-3 text-xs sm:text-sm text-slate-400 leading-relaxed">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* دعوة أخيرة */}
      <section className="px-4 sm:px-6 lg:px-8 pb-16">
        <div className="max-w-4xl mx-auto rounded-3xl border border-purple-500/30 bg-slate-900/80 p-8 sm:p-12 text-center space-y-5">
          <div className="inline-flex items-center gap-2 text-emerald-400 text-xs font-bold">
            <ShieldCheck className="w-4 h-4" /> جاهز تبدأ؟
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            افتح حسابك وسجّل دخولك في دقيقة
          </h2>
          <p className="text-slate-400 text-sm max-w-lg mx-auto leading-relaxed">
            كل أدوات Nursawy مستنياك: القاموس الذكي، OSCE، حاسبة المحاليل، الطوارئ، SBAR، والأدلة السريرية.
          </p>
          <a
            href="#login"
            className="inline-flex items-center gap-2 px-8 py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-500 text-white font-bold text-sm shadow-xl shadow-purple-600/30 hover:scale-105 transition-all"
          >
            <Zap className="w-4 h-4" />
            سجّل دخولك الآن
          </a>
        </div>
      </section>

      <footer className="border-t border-purple-500/10 py-8 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© 2026 Nursawy — منصة التمريض الإكلينيكي والتشخيص السريري بالذكاء الاصطناعي</p>
          <div className="flex items-center gap-4 text-slate-400">
            <a href="#features" className="hover:text-cyan-300">المميزات</a>
            <a href="#faq" className="hover:text-cyan-300">أسئلة شائعة</a>
            <a href="#login" className="hover:text-cyan-300">تسجيل الدخول</a>
          </div>
        </div>
      </footer>
    </div>
  );
};
