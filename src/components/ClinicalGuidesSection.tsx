import React, { useEffect, useMemo, useState } from 'react';
import {
  Pill,
  FlaskConical,
  ClipboardList,
  ShieldAlert,
  Skull,
  Search,
  ArrowRightLeft,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronDown,
  X,
  Info,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  DRUG_COMPATIBILITY_GUIDE,
  LAB_VALUES_GUIDE,
  DIAGNOSTIC_PREP_GUIDE,
  INFECTION_CONTROL_GUIDE,
  TOXICOLOGY_GUIDE,
} from '../data/clinicalGuidesData';

type GuideId = 'compat' | 'labs' | 'diagnostic' | 'isolation' | 'toxicology';

const GUIDES: { id: GuideId; label: string; icon: React.ReactNode; color: string }[] = [
  { id: 'compat', label: 'التفاعلات الدوائية 💉', icon: <ArrowRightLeft className="w-4 h-4" />, color: 'purple' },
  { id: 'labs', label: 'مفسر التحاليل 🧪', icon: <FlaskConical className="w-4 h-4" />, color: 'cyan' },
  { id: 'diagnostic', label: 'التجهيز للفحوصات 📋', icon: <ClipboardList className="w-4 h-4" />, color: 'emerald' },
  { id: 'isolation', label: 'العزل ومكافحة العدوى 🦠', icon: <ShieldAlert className="w-4 h-4" />, color: 'amber' },
  { id: 'toxicology', label: 'التسمم والجرعات الزائدة ☠️', icon: <Skull className="w-4 h-4" />, color: 'red' },
];

const statusBadge: Record<string, { label: string; cls: string; icon: React.ReactNode }> = {
  compatible: { label: 'متوافق', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  incompatible: { label: 'ممنوع الخلط', cls: 'bg-red-500/15 text-red-300 border-red-500/30', icon: <XCircle className="w-3.5 h-3.5" /> },
  caution: { label: 'يستلزم حذر', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
};

// ============================================================
// قاعدة التفاعلات الدوائية: DDInter 2.0
// البيانات مرخّصة CC BY-NC-SA 4.0 — https://ddinter2.scbdd.com/
// الملف بيتحمّل مرة واحدة بس عند أول فتح للقسم، وبعدها بيفضل في الذاكرة.
// ============================================================
const DDINTER_FILE = 'ddinter-pairs.json';
const DDINTER_URL = 'https://ddinter2.scbdd.com/';

// أسماء شائعة في مصر/بريطانيا بتختلف عن الاسم اللي في القاعدة (الاسم الأمريكي).
// دي مجرد بدائل للاسم، مش بيانات تفاعل.
const DRUG_ALIASES: Record<string, string[]> = {
  Acetaminophen: ['Paracetamol'],
  'Acetylsalicylic acid': ['Aspirin'],
  Epinephrine: ['Adrenaline'],
  Furosemide: ['Frusemide'],
  Lidocaine: ['Lignocaine'],
  Meperidine: ['Pethidine'],
  Norepinephrine: ['Noradrenaline'],
  Nitroglycerin: ['Glyceryl trinitrate', 'GTN'],
  Rifampicin: ['Rifampin'],
  Cyclosporine: ['Cyclosporin'],
  Salbutamol: ['Albuterol'],
  Sulfamethoxazole: ['Co-trimoxazole', 'Cotrimoxazole'],
  'Insulin human (regular)': ['Insulin regular', 'Soluble insulin'],
  Hydrocortisone: ['Cortisol'],
  Praziquantel: ['Biltricide'],
};

interface DdinterData {
  drugs: string[];
  pairs: Int32Array;
  count: number;
  index: Map<string, number>;
  search: string[]; // نص البحث لكل دوا (الاسم + البدائل) بحروف صغيرة
  aliases: string[][];
}

let ddinterPromise: Promise<DdinterData> | null = null;

const loadDdinter = (): Promise<DdinterData> => {
  if (ddinterPromise) return ddinterPromise;
  ddinterPromise = fetch(`${import.meta.env.BASE_URL}${DDINTER_FILE}`)
    .then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then((raw: { drugs: string[]; pairs: number[] }) => {
      const drugs = raw.drugs;
      const index = new Map<string, number>();
      const search: string[] = [];
      const aliases: string[][] = [];
      drugs.forEach((name, i) => {
        index.set(name, i);
        const al = DRUG_ALIASES[name] || [];
        aliases.push(al);
        search.push((name + ' ' + al.join(' ')).toLowerCase());
      });
      const pairs = Int32Array.from(raw.pairs);
      return { drugs, pairs, count: Math.floor(pairs.length / 3), index, search, aliases };
    })
    .catch((e) => {
      ddinterPromise = null;
      throw e;
    });
  return ddinterPromise;
};

const ddinterLevel = (d: DdinterData, nameA: string, nameB: string): number => {
  const ia = d.index.get(nameA);
  const ib = d.index.get(nameB);
  if (ia === undefined || ib === undefined) return -1; // دوا مش في القاعدة
  let a = ia;
  let b = ib;
  if (a > b) {
    const t = a;
    a = b;
    b = t;
  }
  // البحث الثنائي على أول صف فيه drugA = a
  let lo = 0;
  let hi = d.count - 1;
  let first = d.count;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (d.pairs[mid * 3] < a) lo = mid + 1;
    else {
      first = mid;
      hi = mid - 1;
    }
  }
  for (let i = first; i < d.count && d.pairs[i * 3] === a; i++) {
    if (d.pairs[i * 3 + 1] === b) return d.pairs[i * 3 + 2];
  }
  return 0; // مفيش تفاعل مسجّل
};

const DDINTER_LEVELS: Record<number, { label: string; cls: string; guidance: string; icon: React.ReactNode }> = {
  3: {
    label: 'تفاعل خطير',
    cls: 'bg-red-500/15 text-red-300 border-red-500/30',
    guidance: 'الأفضل تتجنّب الجمع بينهم. لو لازم يتاخدوا مع بعض، يبقى بقرار الطبيب ومع مراقبة لصيقة للمريض.',
    icon: <XCircle className="w-3.5 h-3.5" />,
  },
  2: {
    label: 'تفاعل متوسط',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    guidance: 'ينفع مع الحذر: راقب المريض، وتابع أي أعراض جديدة، وبلّغ الطبيب.',
    icon: <AlertTriangle className="w-3.5 h-3.5" />,
  },
  1: {
    label: 'تفاعل بسيط',
    cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    guidance: 'غالبًا مش خطير، بس يستحسن المتابعة وتوثيق الملاحظات.',
    icon: <Info className="w-3.5 h-3.5" />,
  },
};

// أسماء قايمة الخلط الوريدي اليدوية (مش كلها أدوية في DDInter، زي المحاليل)
const MIXING_NAMES: string[] = Array.from(
  new Set(DRUG_COMPATIBILITY_GUIDE.flatMap((e) => [e.drugA, e.drugB]))
).sort((a, b) => a.localeCompare(b, 'ar'));

interface PickOption {
  value: string;
  label: string;
  sub?: string;
  hay: string;
}

const fieldStyles = {
  a: { ring: 'focus-within:border-purple-400', label: 'text-purple-300' },
  b: { ring: 'focus-within:border-cyan-400', label: 'text-cyan-300' },
};

const MAX_OPTIONS = 40;

const DrugSelect: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  accent: 'a' | 'b';
  options: PickOption[];
  loading: boolean;
  totalDrugs: number;
}> = ({ label, value, onChange, accent, options, loading, totalDrugs }) => {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const s = fieldStyles[accent];

  const { shown, matches } = useMemo(() => {
    const t = term.trim().toLowerCase();
    if (!t) {
      // قبل ما يكتب: أسماء الخلط الوريدي بس، لأنها قليلة ومألوفة
      const quick = options.filter((o) => o.sub === 'قايمة الخلط الوريدي');
      return { shown: quick, matches: quick.length };
    }
    const out: PickOption[] = [];
    let n = 0;
    for (const o of options) {
      if (o.hay.includes(t)) {
        n++;
        if (out.length < MAX_OPTIONS) out.push(o);
      }
    }
    return { shown: out, matches: n };
  }, [term, options]);

  const close = () => {
    setOpen(false);
    setTerm('');
  };

  return (
    <div className="relative flex-1 min-w-0">
      <p className={`text-[11px] font-extrabold mb-1 ${s.label}`}>{label}</p>

      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-right transition-colors cursor-pointer ${s.ring}`}
      >
        <span className={`line-clamp-2 text-right text-xs font-bold leading-snug break-words ${value ? 'text-white' : 'text-slate-500'}`}>
          {value || 'اختار دوا'}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {value && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
                close();
              }}
              className="text-slate-500 hover:text-red-300 p-0.5"
              aria-label="مسح الاختيار"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={close} />
          <div className="absolute z-20 mt-1 right-0 left-0 bg-slate-900 border border-purple-500/30 rounded-xl shadow-2xl shadow-black/60 overflow-hidden">
            <div className="relative p-2 border-b border-slate-700">
              <Search className="absolute right-4 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                autoFocus
                type="text"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="اكتب حروف من اسم الدوا..."
                className="w-full pr-8 pl-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white text-xs focus:border-purple-400 focus:outline-none"
              />
            </div>

            {loading && (
              <p className="flex items-center justify-center gap-2 px-3 py-4 text-[11px] text-slate-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                بيحمّل قايمة الأدوية...
              </p>
            )}

            {!loading && !term.trim() && (
              <p className="px-3 pt-2 pb-1 text-[10px] font-bold text-slate-500">
                قايمة الخلط الوريدي — أو اكتب حروف من اسم أي دوا من {totalDrugs.toLocaleString('ar-EG')} دوا
              </p>
            )}

            <div className="max-h-56 overflow-y-auto">
              {shown.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => {
                    onChange(o.value);
                    close();
                  }}
                  className={`w-full text-right px-3 py-2 text-xs font-bold border-b border-slate-800 last:border-0 cursor-pointer ${
                    o.value === value ? 'bg-purple-600/20 text-white' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span className="block truncate">{o.label}</span>
                  {o.sub && <span className="block text-[10px] font-medium text-slate-500 truncate">{o.sub}</span>}
                </button>
              ))}
              {!loading && shown.length === 0 && (
                <p className="px-3 py-4 text-center text-[11px] text-slate-500">مفيش دوا بالاسم ده في القاعدة.</p>
              )}
            </div>

            {!loading && term.trim() && matches > shown.length && (
              <p className="px-3 py-1.5 text-[10px] text-slate-500 border-t border-slate-800">
                بيبان أول {MAX_OPTIONS} من {matches.toLocaleString('ar-EG')} نتيجة — كمّل كتابة الاسم.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
};

const PairResult: React.FC<{ data: DdinterData | null; drugA: string; drugB: string }> = ({ data, drugA, drugB }) => {
  if (!drugA || !drugB) {
    return (
      <div className="flex items-center gap-2 px-3 py-3 rounded-xl bg-slate-950 border border-dashed border-slate-700 text-[11px] text-slate-500 font-bold">
        <ArrowRightLeft className="w-4 h-4 shrink-0" />
        اختار الدواين من القايمتين وهتطلعلك النتيجة هنا.
      </div>
    );
  }

  if (drugA === drugB) {
    return (
      <div className="flex items-start gap-2 px-3 py-3 rounded-xl bg-slate-950 border border-slate-700 text-[11px] text-slate-300 font-bold">
        <Info className="w-4 h-4 shrink-0 text-cyan-300 mt-0.5" />
        اختارت نفس الدوا في الخانتين. اختار دواين مختلفين عشان تطلع النتيجة.
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center gap-2 px-3 py-3 rounded-xl bg-slate-950 border border-slate-700 text-[11px] text-slate-400 font-bold">
        <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
        بيحمّل قاعدة التفاعلات...
      </div>
    );
  }

  const level = ddinterLevel(data, drugA, drugB);
  const missing = [drugA, drugB].filter((n) => !data.index.has(n));

  const mixing = DRUG_COMPATIBILITY_GUIDE.find(
    (e) => (e.drugA === drugA && e.drugB === drugB) || (e.drugA === drugB && e.drugB === drugA)
  );

  return (
    <div className="space-y-2">
      {/* التفاعل الدوائي من DDInter */}
      {level > 0 && DDINTER_LEVELS[level] && (
        <div className="space-y-2 px-3 py-3 rounded-xl bg-slate-950 border border-purple-500/30">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-slate-500">التفاعل الدوائي — DDInter</span>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${DDINTER_LEVELS[level].cls}`}>
              {DDINTER_LEVELS[level].icon}
              {DDINTER_LEVELS[level].label}
            </span>
          </div>
          <p className="text-xs font-extrabold text-white leading-snug break-words">
            {drugA} <span className="text-slate-500">×</span> {drugB}
          </p>
          <p className="text-[11px] text-slate-300 leading-relaxed">{DDINTER_LEVELS[level].guidance}</p>
        </div>
      )}

      {level === 0 && (
        <div className="space-y-1.5 px-3 py-3 rounded-xl bg-slate-950 border border-slate-600">
          <p className="flex items-center gap-2 text-xs font-extrabold text-slate-200">
            <Info className="w-4 h-4 shrink-0 text-slate-400" />
            مفيش تفاعل مسجّل بين الدواين دول في DDInter
          </p>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            ده <strong className="text-amber-300">مش معناه إنهم آمنين مع بعض</strong> — قاعدة DDInter نفسها بتقول إن غياب التفاعل مش دليل على عدم
            وجوده. راجع الطبيب أو الصيدلي قبل الجمع بينهم.
          </p>
        </div>
      )}

      {level === -1 && !(missing.length === 2 && mixing) && (
        <div className="space-y-1.5 px-3 py-3 rounded-xl bg-slate-950 border border-slate-600">
          <p className="flex items-center gap-2 text-xs font-extrabold text-slate-200">
            <Info className="w-4 h-4 shrink-0 text-slate-400" />
            {missing.length === 2 ? 'الدواين مش موجودين في قاعدة DDInter' : 'دوا من الاتنين مش موجود في قاعدة DDInter'}
          </p>
          <p className="text-[11px] text-slate-400 leading-relaxed break-words">
            {missing.length === 2
              ? 'مش في القاعدة، فمفيش نتيجة نقدر نأكدها. جرّب الاسم العلمي التاني للدوا.'
              : `${missing[0]} مش في القاعدة، فمفيش نتيجة نقدر نأكدها. جرّب الاسم العلمي التاني للدوا.`}
          </p>
        </div>
      )}

      {/* الخلط في نفس الخط (القايمة اليدوية) */}
      {mixing && (
        <div className="space-y-2 px-3 py-3 rounded-xl bg-slate-950 border border-purple-500/30">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-slate-500">الخلط في نفس الخط (IV)</span>
            <span className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge[mixing.status].cls}`}>
              {statusBadge[mixing.status].icon}
              {statusBadge[mixing.status].label}
            </span>
          </div>
          <p className="text-xs font-extrabold text-white leading-snug break-words">
            {mixing.drugA} <span className="text-slate-500">×</span> {mixing.drugB}
          </p>
          <p className="text-[11px] text-cyan-300 font-bold">{mixing.route}</p>
          <p className="text-[11px] text-slate-300 leading-relaxed">{mixing.notes}</p>
        </div>
      )}
    </div>
  );
};

export const ClinicalGuidesSection: React.FC = () => {
  const [activeGuide, setActiveGuide] = useState<GuideId>('compat');
  const [query, setQuery] = useState('');
  const [pickA, setPickA] = useState('');
  const [pickB, setPickB] = useState('');

  const [ddData, setDdData] = useState<DdinterData | null>(null);
  const [ddError, setDdError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (activeGuide !== 'compat' || ddData) return;
    let alive = true;
    setDdError(false);
    loadDdinter()
      .then((d) => {
        if (alive) setDdData(d);
      })
      .catch(() => {
        if (alive) setDdError(true);
      });
    return () => {
      alive = false;
    };
  }, [activeGuide, ddData, retryTick]);

  // قايمة الاختيار: أدوية DDInter + أسماء قايمة الخلط الوريدي اللي مش موجودة فيها
  const options = useMemo<PickOption[]>(() => {
    const out: PickOption[] = [];
    const seen = new Set<string>();
    if (ddData) {
      ddData.drugs.forEach((name, i) => {
        const al = ddData.aliases[i];
        const sub = al.length ? al.join(' / ') : undefined;
        out.push({ value: name, label: name, sub, hay: ddData.search[i] });
        seen.add(name.toLowerCase());
      });
    }
    MIXING_NAMES.forEach((name) => {
      if (seen.has(name.toLowerCase())) return;
      out.push({ value: name, label: name, sub: 'قايمة الخلط الوريدي', hay: name.toLowerCase() });
    });
    return out;
  }, [ddData]);

  const filteredCompat = useMemo(
    () =>
      DRUG_COMPATIBILITY_GUIDE.filter((e) =>
        `${e.drugA} ${e.drugB} ${e.notes}`.toLowerCase().includes(query.toLowerCase())
      ),
    [query]
  );
  const filteredLabs = useMemo(
    () => LAB_VALUES_GUIDE.filter((e) => `${e.test} ${e.category}`.toLowerCase().includes(query.toLowerCase())),
    [query]
  );
  const filteredDx = useMemo(
    () => DIAGNOSTIC_PREP_GUIDE.filter((e) => `${e.procedure} ${e.category}`.toLowerCase().includes(query.toLowerCase())),
    [query]
  );
  const filteredIso = useMemo(
    () => INFECTION_CONTROL_GUIDE.filter((e) => `${e.type} ${e.typeEn} ${e.examples}`.toLowerCase().includes(query.toLowerCase())),
    [query]
  );
  const filteredTox = useMemo(
    () => TOXICOLOGY_GUIDE.filter((e) => `${e.agent} ${e.category}`.toLowerCase().includes(query.toLowerCase())),
    [query]
  );

  const retry = () => {
    ddinterPromise = null;
    setDdError(false);
    setRetryTick((n) => n + 1);
  };

  return (
    <div className="space-y-6 dir-rtl">
      {/* Header */}
      <div className="relative overflow-hidden rounded-3xl bg-slate-900 border border-purple-500/30 p-6 sm:p-8 shadow-2xl shadow-purple-950/40">
        <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-purple-500 via-cyan-400 to-emerald-400" />
        <div className="flex items-center gap-3 mb-2">
          <div className="p-3 rounded-2xl bg-purple-500/10 text-purple-300 border border-purple-500/30">
            <Pill className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-white">الأدلة والأدوات السريرية المتقدمة</h2>
            <p className="text-xs sm:text-sm text-slate-400">مراجع سريعة عند السرير: التفاعلات الدوائية، التحاليل، التجهيز للفحوصات، العزل، والتسمم.</p>
            <p className="text-[11px] sm:text-xs text-amber-300/80 mt-1">
              للمراجعة السريعة، والمرجع هو بروتوكول قسمك والمرجع الدوائي المعتمد.{' '}
              <a href="/disclaimer" className="underline hover:text-amber-200">إخلاء المسؤولية الطبي</a>
            </p>
          </div>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-900 p-3 rounded-2xl border border-purple-500/20">
        <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto no-scrollbar pb-1 sm:pb-0">
          {GUIDES.map((g) => (
            <button
              key={g.id}
              onClick={() => setActiveGuide(g.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap ${
                activeGuide === g.id
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {g.icon}
              {g.label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث في الدليل..."
            className="w-full pr-9 pl-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs font-medium focus:border-purple-400 focus:outline-none"
          />
        </div>
      </div>

      {/* 1) Drug Compatibility */}
      {activeGuide === 'compat' && (
        <div className="space-y-5">
          {/* اختيار دواين */}
          <div className="bg-slate-900/90 border border-purple-500/30 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-purple-300" />
              <h3 className="text-sm font-extrabold text-white">اختار دواين وشوف التفاعل بينهم</h3>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
              <DrugSelect
                label="الدواء الأول"
                value={pickA}
                onChange={setPickA}
                accent="a"
                options={options}
                loading={!ddData && !ddError}
                totalDrugs={ddData ? ddData.drugs.length : 0}
              />
              <span className="hidden sm:flex items-center justify-center pb-2.5 px-1 text-slate-500">
                <X className="w-4 h-4" />
              </span>
              <DrugSelect
                label="الدواء الثاني"
                value={pickB}
                onChange={setPickB}
                accent="b"
                options={options}
                loading={!ddData && !ddError}
                totalDrugs={ddData ? ddData.drugs.length : 0}
              />
            </div>

            {ddError && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 rounded-xl bg-slate-950 border border-amber-500/30">
                <p className="text-[11px] font-bold text-amber-300">مش قادر أحمّل قاعدة التفاعلات. اتأكد من النت وجرب تاني.</p>
                <button
                  type="button"
                  onClick={retry}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-200 border border-amber-500/30 text-[11px] font-extrabold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  جرب تاني
                </button>
              </div>
            )}

            <PairResult data={ddData} drugA={pickA} drugB={pickB} />

            <p className="text-[10px] leading-relaxed text-slate-500">
              بيانات التفاعلات الدوائية من{' '}
              <a href={DDINTER_URL} target="_blank" rel="noopener noreferrer" className="text-cyan-400 underline">
                DDInter 2.0
              </a>{' '}
              — مرخّصة بـ CC BY-NC-SA 4.0. القاعدة أداة مساعدة، وغياب التفاعل مش دليل على عدم وجوده.
            </p>
          </div>

          {/* البحث القديم زي ما هو */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredCompat.map((e) => (
              <div key={e.id} className="bg-slate-900/90 border border-purple-500/20 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-extrabold text-white text-sm">
                    {e.drugA} <span className="text-slate-500">×</span> {e.drugB}
                  </h3>
                  <span className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge[e.status].cls}`}>
                    {statusBadge[e.status].icon}
                    {statusBadge[e.status].label}
                  </span>
                </div>
                <p className="text-[11px] text-cyan-300 font-bold">{e.route}</p>
                <p className="text-xs text-slate-300 leading-relaxed">{e.notes}</p>
              </div>
            ))}
            {filteredCompat.length === 0 && <EmptyState />}
          </div>
        </div>
      )}

      {/* 2) Lab Values */}
      {activeGuide === 'labs' && (
        <div className="grid grid-cols-1 gap-4">
          {filteredLabs.map((e) => (
            <div key={e.id} className="bg-slate-900/90 border border-cyan-500/20 rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="font-extrabold text-white text-sm">{e.test}</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                  {e.category}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                <strong className="text-slate-200">المعدل الطبيعي:</strong> {e.normalRange}
              </p>
              <p className="text-xs text-amber-300">
                <strong>عند الارتفاع:</strong> <span className="text-slate-300">{e.highMeaning}</span>
              </p>
              <p className="text-xs text-sky-300">
                <strong>عند الانخفاض:</strong> <span className="text-slate-300">{e.lowMeaning}</span>
              </p>
              <p className="text-xs bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2 text-red-300">
                <strong>إجراء طارئ:</strong> {e.criticalAction}
              </p>
            </div>
          ))}
          {filteredLabs.length === 0 && <EmptyState />}
        </div>
      )}

      {/* 3) Diagnostic Prep */}
      {activeGuide === 'diagnostic' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredDx.map((e) => (
            <div key={e.id} className="bg-slate-900/90 border border-emerald-500/20 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-extrabold text-white text-sm">{e.procedure}</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  {e.category}
                </span>
              </div>
              <div>
                <p className="text-[11px] font-bold text-cyan-300 mb-1">قبل الإجراء</p>
                <ul className="space-y-1">
                  {e.beforeCare.map((s, i) => (
                    <li key={i} className="text-xs text-slate-300 flex items-start gap-2">
                      <span className="text-emerald-400 mt-0.5">•</span>
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-[11px] font-bold text-purple-300 mb-1">بعد الإجراء</p>
                <ul className="space-y-1">
                  {e.afterCare.map((s, i) => (
                    <li key={i} className="text-xs text-slate-300 flex items-start gap-2">
                      <span className="text-purple-400 mt-0.5">•</span>
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
              <p className="text-xs bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2 text-red-300">
                ⚠️ {e.alerts}
              </p>
            </div>
          ))}
          {filteredDx.length === 0 && <EmptyState />}
        </div>
      )}

      {/* 4) Infection Control */}
      {activeGuide === 'isolation' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredIso.map((e) => (
            <div key={e.id} className="bg-slate-900/90 border border-amber-500/20 rounded-2xl p-5 space-y-3">
              <h3 className="font-extrabold text-white text-sm">
                {e.type} <span className="text-slate-500 font-mono text-[11px]">({e.typeEn})</span>
              </h3>
              <p className="text-xs text-slate-400"><strong className="text-slate-200">أمثلة:</strong> {e.examples}</p>
              <div className="flex flex-wrap gap-1.5">
                {e.ppe.map((p, i) => (
                  <span key={i} className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    {p}
                  </span>
                ))}
              </div>
              <p className="text-xs text-slate-300"><strong className="text-cyan-300">تجهيز الغرفة:</strong> {e.roomSetup}</p>
              <div>
                <p className="text-[11px] font-bold text-red-300 mb-1">ترتيب خلع المهمات الوقائية</p>
                <ol className="space-y-1 list-decimal list-inside">
                  {e.doffingOrder.map((s, i) => (
                    <li key={i} className="text-xs text-slate-300">{s}</li>
                  ))}
                </ol>
              </div>
            </div>
          ))}
          {filteredIso.length === 0 && <EmptyState />}
        </div>
      )}

      {/* 5) Toxicology */}
      {activeGuide === 'toxicology' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredTox.map((e) => (
            <div key={e.id} className="bg-slate-900/90 border border-red-500/20 rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-extrabold text-white text-sm">{e.agent}</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-300 border border-red-500/30">
                  {e.category}
                </span>
              </div>
              <p className="text-xs text-slate-300"><strong className="text-amber-300">الأعراض:</strong> {e.symptoms}</p>
              <p className="text-xs text-slate-300"><strong className="text-cyan-300">الإجراء الفوري:</strong> {e.immediateAction}</p>
              <p className="text-xs bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-3 py-2 text-emerald-300">
                <strong>الترياق:</strong> {e.antidote}
              </p>
            </div>
          ))}
          {filteredTox.length === 0 && <EmptyState />}
        </div>
      )}
    </div>
  );
};

const EmptyState: React.FC = () => (
  <div className="col-span-full text-center py-10 text-slate-500 text-sm">لا توجد نتائج مطابقة للبحث.</div>
);
