import React, { useState, useEffect, useRef } from 'react';
import { Header } from './components/Header';
import { LoginPage } from './components/LoginPage';
import { LandingPage } from './components/LandingPage';
import { HomeSection } from './components/HomeSection';
import { AiDictionarySection } from './components/AiDictionarySection';
import { LectureExplainerSection } from './components/LectureExplainerSection';
import { OsceSkillsSection } from './components/OsceSkillsSection';
import { DripCalculatorSection } from './components/DripCalculatorSection';
import { EmergencySection } from './components/EmergencySection';
import { HandoverSection } from './components/HandoverSection';
import { ClinicalCaseSimulator } from './components/ClinicalCaseSimulator';
import { ClinicalGuidesSection } from './components/ClinicalGuidesSection';
import { PharmacySection } from './components/PharmacySection';
import { PharmacyDashboard } from './components/PharmacyDashboard';
import { AdminDashboard } from './components/AdminDashboard';
import { MyProgressSection } from './components/MyProgressSection';
import { RemindersSection } from './components/RemindersSection';
import { ContactSection } from './components/ContactSection';
import { AnnouncementBanner } from './components/AnnouncementBanner';
import { EditableText } from './components/EditableText';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OsceSkillsProvider, useOsceSkills } from './context/OsceSkillsContext';
import {
  LEGACY_LOCAL_PROGRESS_KEY,
  LOCAL_PROGRESS_KEY,
  fromPositional,
  migrateLegacyLocal,
  overallPercent,
  toPositional,
  type ProgressMap,
} from './lib/osceProgress';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SiteContentProvider } from './context/SiteContentContext';
import { supabase } from './lib/supabaseClient';
import { useReminderAlerts } from './hooks/useReminderAlerts';


function AppShell() {
  const { user, isLoggedIn, loading: authLoading, isPharmacy } = useAuth();
  // المهارات بتيجي من جدول osce_skills على Supabase، وبترجع للنسخة المدمجة لو الجدول مش جاهز
  const { skills: osceSkills } = useOsceSkills();
  const [activeTab, setActiveTab] = useState<string>('home');
  const [darkMode, setDarkMode] = useState<boolean>(true);

  // بيراقب تذكيرات المستخدم في الخلفية طول ما هو داخل الموقع، حتى لو مش فاتح
  // صفحة التذكيرات، وبيبعت إشعار أول ما ميعاد أي تذكير يستحق.
  useReminderAlerts(isLoggedIn ? user?.id : null);

  // OSCE Skills state: { skillId: [true, false, ...] }
  // تقدم OSCE: { skillId: [stepId, ...] } — بيتخزن بمعرّفات الخطوات، مش بترتيبها،
  // عشان لو اتضافت خطوة في النص أو الخطوات اترتبت تاني، علامات الطالب تفضل على خطواتها.
  const [progress, setProgress] = useState<ProgressMap>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_PROGRESS_KEY);
      if (saved) return JSON.parse(saved) as ProgressMap;
    } catch (e) {
      console.error(e);
    }
    return {};
  });

  // بيمنع إن أول تحميل للتقدم من Supabase يترفع تاني فورًا كـ "حفظ" لنفس البيانات
  const skipNextRemoteWrite = useRef(false);
  const progressLoadedForUser = useRef<string | null>(null);
  const legacyLocalChecked = useRef(false);

  // تحويل التقدم القديم المحفوظ على الجهاز (مصفوفة true/false) لمعرّفات خطوات.
  // بيستنى لحد ما المهارات تتحمّل عشان يعرف ترتيب الخطوات، وبيشتغل مرة واحدة بس،
  // وبيقرا المفتاح القديم من غير ما يمسحه.
  useEffect(() => {
    if (legacyLocalChecked.current || osceSkills.length === 0) return;
    legacyLocalChecked.current = true;
    try {
      if (localStorage.getItem(LOCAL_PROGRESS_KEY)) return;
      const legacy = localStorage.getItem(LEGACY_LOCAL_PROGRESS_KEY);
      if (!legacy) return;
      const migrated = migrateLegacyLocal(JSON.parse(legacy), osceSkills);
      if (Object.keys(migrated).length > 0) setProgress(migrated);
    } catch (e) {
      console.error(e);
    }
  }, [osceSkills]);

  // لو المستخدم مسجل دخوله: نجيب تقدمه المحفوظ من Supabase، أو نرفع تقدمه المحلي أول مرة لو حسابه جديد
  useEffect(() => {
    if (authLoading || osceSkills.length === 0) return;

    if (!isLoggedIn || !user) {
      progressLoadedForUser.current = null;
      return;
    }

    if (progressLoadedForUser.current === user.id) return; // متعملش تحميل تاني لنفس المستخدم
    progressLoadedForUser.current = user.id;

    (async () => {
      const { data, error } = await supabase
        .from('osce_progress')
        .select('skill_id, completed_step_ids, completed_steps')
        .eq('user_id', user.id);

      if (error) {
        console.error('تعذر تحميل تقدم OSCE من الحساب:', error.message);
        return;
      }

      if (data && data.length > 0) {
        // فيه تقدم محفوظ في الحساب بالفعل: نستخدمه هو.
        // الأفضلية لمعرّفات الخطوات، ولو الصف لسه بالشكل القديم (مصفوفة بوليان)
        // بنحوّله بترتيب الخطوات الحالي — يعني الطالب اللي ما فتحش الموقع بعد التحديث
        // تقدمه بيظهر صح من أول مرة.
        const remoteMap: ProgressMap = {};
        for (const row of data) {
          const skill = osceSkills.find((s) => s.id === row.skill_id);
          const ids = Array.isArray(row.completed_step_ids)
            ? (row.completed_step_ids as string[])
            : [];
          remoteMap[row.skill_id] =
            ids.length > 0 ? ids : skill ? fromPositional(skill, row.completed_steps) : [];
        }
        skipNextRemoteWrite.current = true;
        setProgress(remoteMap);
      } else {
        // حساب جديد مفيهوش تقدم محفوظ لسه: نرفع أي تقدم محلي موجود على الجهاز ده كبداية لحسابه
        const rows = (Object.entries(progress) as [string, string[]][])
          .filter(([, ids]) => ids.length > 0)
          .map(([skill_id, ids]) => {
            const skill = osceSkills.find((s) => s.id === skill_id);
            return {
              user_id: user.id,
              skill_id,
              completed_step_ids: ids,
              completed_steps: skill ? toPositional(skill, ids) : [],
              updated_at: new Date().toISOString(),
            };
          });
        if (rows.length > 0) {
          await supabase.from('osce_progress').upsert(rows);
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn, user?.id, authLoading, osceSkills]);

  // حفظ التقدم محليًا دايمًا (نسخة احتياطية سريعة، وتشتغل حتى للزوار الغير مسجلين)
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_PROGRESS_KEY, JSON.stringify(progress));
    } catch (e) {
      console.error(e);
    }
  }, [progress]);

  // نسبة الإنجاز الكلية
  const overallProgress = overallPercent(osceSkills, progress);

  // بيحفظ تعديل مهارة واحدة في حساب المستخدم على Supabase (لو مسجل دخوله).
  // بنكتب العمودين: completed_step_ids (الجديد، اللي الموقع بيقرا منه) و
  // completed_steps (القديم، بنسيبه محدّث لحد ما نتأكد إن الترقية تمام).
  const persistSkillProgress = async (skillId: string, ids: string[]) => {
    if (skipNextRemoteWrite.current) {
      skipNextRemoteWrite.current = false;
      return;
    }
    if (!isLoggedIn || !user) return;
    const skill = osceSkills.find((s) => s.id === skillId);
    const { error } = await supabase.from('osce_progress').upsert({
      user_id: user.id,
      skill_id: skillId,
      completed_step_ids: ids,
      completed_steps: skill ? toPositional(skill, ids) : [],
      updated_at: new Date().toISOString(),
    });
    if (error) console.error('تعذر حفظ تقدم المهارة في الحساب:', error.message);
  };

  const handleToggleStep = (skillId: string, stepId: string) => {
    setProgress((prev) => {
      const current = prev[skillId] || [];
      const next = current.includes(stepId)
        ? current.filter((id) => id !== stepId)
        : [...current, stepId];
      persistSkillProgress(skillId, next);
      return { ...prev, [skillId]: next };
    });
  };

  const handleResetSkill = (skillId: string) => {
    setProgress((prev) => {
      persistSkillProgress(skillId, []);
      return { ...prev, [skillId]: [] };
    });
  };

  // بوابة الدخول الإجبارية: لسه بيتحقق من الجلسة، نعرض شاشة تحميل بسيطة بدل ما نفلاش صفحة الدخول غلط.
  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950">
        <div className="flex flex-col items-center gap-3 text-slate-400">
          <div className="w-10 h-10 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm">جارِ التحقق من حسابك...</p>
        </div>
      </div>
    );
  }

  // المستخدم لازم يسجل دخول قبل ما يشوف أي محتوى في الموقع خالص.
  if (!isLoggedIn) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 font-sans dir-rtl">
        <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
          <div className="absolute top-0 right-1/4 w-[500px] h-[500px] bg-purple-600/10 rounded-full blur-[120px] animate-pulse" />
          <div className="absolute bottom-1/3 left-1/4 w-[500px] h-[500px] bg-cyan-600/10 rounded-full blur-[120px] animate-pulse" />
        </div>
        {/* صفحة الهبوط العامة: بتظهر للزائر قبل تسجيل الدخول، وفورم الدخول نفسه زي ما هو تحتها */}
        <div className="relative z-10">
          <ErrorBoundary sectionName="الصفحة التعريفية">
            <LandingPage />
          </ErrorBoundary>
        </div>

        <section id="login" className="relative z-10 scroll-mt-16 border-t border-purple-500/10">
          <header className="relative z-10 flex items-center justify-center gap-3 py-8">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-cyan-400 p-[2px] shadow-lg shadow-purple-500/30">
              <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center text-cyan-400 font-black text-lg">
                N
              </div>
            </div>
            <span className="font-extrabold text-2xl tracking-tight bg-gradient-to-r from-white via-purple-200 to-cyan-300 bg-clip-text text-transparent">
              Nursawy
            </span>
          </header>
          <main className="relative z-10 px-4 pb-12">
            <ErrorBoundary sectionName="تسجيل الدخول">
              <LoginPage onSuccess={() => setActiveTab('home')} />
            </ErrorBoundary>
          </main>
        </section>
      </div>
    );
  }

  return (
    <div className={`min-h-screen transition-colors duration-300 font-sans ${darkMode ? 'dark bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      
      {/* Background Ambient Mesh Glow */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute top-0 right-1/4 w-[500px] h-[500px] bg-purple-600/10 rounded-full blur-[120px] animate-pulse" />
        <div className="absolute bottom-1/3 left-1/4 w-[500px] h-[500px] bg-cyan-600/10 rounded-full blur-[120px] animate-pulse" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 w-[400px] h-[400px] bg-emerald-600/10 rounded-full blur-[100px]" />
      </div>

      {/* Main Header */}
      <ErrorBoundary sectionName="الهيدر">
        <Header
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          darkMode={darkMode}
          setDarkMode={setDarkMode}
        />
      </ErrorBoundary>

      {/* Announcements Banner */}
      <ErrorBoundary sectionName="التنبيهات">
        <AnnouncementBanner />
      </ErrorBoundary>

      {/* Main Content Area */}
      <main className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeTab === 'home' && (
          <ErrorBoundary sectionName="الرئيسية">
            <HomeSection onNavigate={setActiveTab} overallProgress={overallProgress} />
          </ErrorBoundary>
        )}

        {activeTab === 'dictionary' && (
          <ErrorBoundary sectionName="القاموس والذكاء الاصطناعي">
            <AiDictionarySection />
          </ErrorBoundary>
        )}

        {activeTab === 'skills' && (
          <ErrorBoundary sectionName="مهارات OSCE">
            <OsceSkillsSection
              progress={progress}
              onToggleStep={handleToggleStep}
              onResetSkill={handleResetSkill}
            />
          </ErrorBoundary>
        )}

        {activeTab === 'calculator' && (
          <ErrorBoundary sectionName="حاسبة المحاليل">
            <DripCalculatorSection />
          </ErrorBoundary>
        )}

        {activeTab === 'emergency' && (
          <ErrorBoundary sectionName="الطوارئ">
            <EmergencySection />
          </ErrorBoundary>
        )}

        {activeTab === 'handover' && (
          <ErrorBoundary sectionName="المناوبات SBAR">
            <HandoverSection />
          </ErrorBoundary>
        )}

        {activeTab === 'case-sim' && (
          <ErrorBoundary sectionName="محاكي الحالات">
            <ClinicalCaseSimulator />
          </ErrorBoundary>
        )}

        {activeTab === 'clinical-guides' && (
          <ErrorBoundary sectionName="الأدلة السريرية">
            <ClinicalGuidesSection />
          </ErrorBoundary>
        )}

        {activeTab === 'pharmacy' && (
          <ErrorBoundary sectionName="الصيدلية">
            {isPharmacy ? <PharmacyDashboard /> : <PharmacySection />}
          </ErrorBoundary>
        )}

        {activeTab === 'reminders' && (
          <ErrorBoundary sectionName="التذكيرات">
            <RemindersSection />
          </ErrorBoundary>
        )}

        {activeTab === 'contact' && (
          <ErrorBoundary sectionName="تواصل معنا">
            <ContactSection />
          </ErrorBoundary>
        )}

        {activeTab === 'admin' && (
          <ErrorBoundary sectionName="لوحة التحكم">
            <AdminDashboard />
          </ErrorBoundary>
        )}

        {activeTab === 'my-progress' && (
          <ErrorBoundary sectionName="تقدمي">
            <MyProgressSection />
          </ErrorBoundary>
        )}
        {activeTab === 'lecture-explainer' && (
  <ErrorBoundary sectionName="اشرح لي المحاضرة">
    <LectureExplainerSection />
  </ErrorBoundary>
)}
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-purple-500/10 py-6 text-center text-xs text-slate-500 dir-rtl">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <EditableText
            contentKey="footer.copyright"
            defaultValue="© 2026 Nursawy - منصة التمريض الإكلينيكي والتشخيص السريري بالذكاء الاصطناعي"
            as="p"
          />
          <div className="flex items-center gap-4 text-slate-400">
            <EditableText
              contentKey="footer.supervision"
              defaultValue="إشراف وتطوير إكلينيكي: محمد ⚡"
              as="span"
            />
            <EditableText
              contentKey="footer.poweredBy"
              defaultValue="مدعوم بالذكاء الاصطناعي"
              as="span"
            />
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 mt-3 flex items-center justify-center gap-4">
          <a href="/privacy" className="hover:text-cyan-300">سياسة الخصوصية</a>
          <span aria-hidden="true">·</span>
          <a href="/disclaimer" className="hover:text-cyan-300">إخلاء المسؤولية الطبي</a>
        </div>
      </footer>

    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <OsceSkillsProvider>
        <SiteContentProvider>
          <AppShell />
        </SiteContentProvider>
      </OsceSkillsProvider>
    </AuthProvider>
  );
}
