// محرر مهارة OSCE: تعديل نص الخطوة وترجمتها، إضافة/حذف/ترتيب الخطوات.
// كل خطوة ليها معرّف ثابت، والتعديل هنا بيمسك المعرّفات دي زي ما هي —
// عشان علامات الطلاب تفضل على خطواتها حتى لو اتضافت خطوة في النص أو اترتبت الخطوات.
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, ChevronDown, ChevronUp, Loader2, Plus, Save, Trash2, TriangleAlert } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useOsceSkills } from '../context/OsceSkillsContext';
import type { OsceSkill, OsceStep } from '../types';

const inputClass =
  'w-full rounded-xl bg-slate-950 border border-purple-500/20 text-slate-100 py-2 px-3 text-xs focus:outline-none focus:border-purple-500/60';

export const OsceSkillEditor: React.FC<{ skill: OsceSkill }> = ({ skill }) => {
  const { reload } = useOsceSkills();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(skill.title);
  const [category, setCategory] = useState(skill.category);
  const [description, setDescription] = useState(skill.description);
  const [videoUrl, setVideoUrl] = useState(skill.videoUrl);
  const [steps, setSteps] = useState<OsceStep[]>(skill.steps);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openEditor = () => {
    setTitle(skill.title);
    setCategory(skill.category);
    setDescription(skill.description);
    setVideoUrl(skill.videoUrl);
    setSteps(skill.steps);
    setError(null);
    setSaved(false);
    setOpen(true);
  };

  const updateStep = (index: number, patch: Partial<OsceStep>) => {
    setSteps((prev) => prev.map((step, i) => (i === index ? { ...step, ...patch } : step)));
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    setSteps((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const addStepAfter = (index: number | null) => {
    const step: OsceStep = { id: crypto.randomUUID(), en: '', ar: '' };
    setSteps((prev) => {
      if (index === null) return [...prev, step];
      const next = [...prev];
      next.splice(index + 1, 0, step);
      return next;
    });
  };

  const removeStep = (index: number) => {
    const step = steps[index];
    if (!confirm(`تحذف الخطوة دي؟\n\n${step.en || '(بدون نص)'}`)) return;
    setSteps((prev) => prev.filter((_, i) => i !== index));
  };

  const save = async () => {
    if (steps.some((step) => !step.en.trim())) {
      setError('فيه خطوة من غير نص إنجليزي. اكتب نصها أو احذفها قبل الحفظ.');
      return;
    }
    setSaving(true);
    setError(null);
    const { error: saveError } = await supabase
      .from('osce_skills')
      .update({
        title: title.trim(),
        category: category.trim(),
        description: description.trim(),
        video_url: videoUrl.trim(),
        steps: steps.map((step) => ({ id: step.id, en: step.en.trim(), ar: step.ar.trim() })),
        updated_at: new Date().toISOString(),
      })
      .eq('id', skill.id);
    if (saveError) {
      setError('حصل خطأ أثناء الحفظ: ' + saveError.message);
    } else {
      setSaved(true);
      await reload();
      setTimeout(() => setSaved(false), 3000);
    }
    setSaving(false);
  };

  return (
    <div className="border-t border-purple-500/10 first:border-t-0">
      <div className="p-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-200 truncate">{skill.title}</p>
          <p className="text-[11px] text-slate-500">
            {skill.steps.length} خطوة · {skill.id}
          </p>
        </div>
        <button
          onClick={() => (open ? setOpen(false) : openEditor())}
          className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
        >
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {open ? 'إغلاق' : 'تعديل الخطوات'}
        </button>
      </div>

      {open && (
        <div className="px-4 pb-5 space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 font-bold">اسم المهارة</span>
              <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 font-bold">التصنيف</span>
              <input className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)} />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-slate-400 font-bold">الوصف</span>
              <input className={inputClass} value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-slate-400 font-bold">رابط الفيديو</span>
              <input dir="ltr" className={inputClass} value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
            </label>
          </div>

          <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 flex gap-2">
            <TriangleAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p className="text-[11px] text-amber-200/90 leading-relaxed">
              تعديل النص أو ترتيب الخطوات أو إضافة خطوة في النص مش بيأثر على تقدم الطلاب: علامة كل طالب مربوطة
              بمعرّف الخطوة، مش بترتيبها. لو حذفت خطوة، علامتها بتتشال من العرض بس وبتفضل محفوظة لو رجّعتها.
            </p>
          </div>

          <div className="space-y-3">
            {steps.map((step, index) => (
              <div key={step.id} className="rounded-xl border border-purple-500/15 bg-slate-950/40 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-cyan-300">خطوة {index + 1}</span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => moveStep(index, -1)}
                      disabled={index === 0}
                      className="p-1.5 rounded-lg bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
                      title="لأعلى"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => moveStep(index, 1)}
                      disabled={index === steps.length - 1}
                      className="p-1.5 rounded-lg bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
                      title="لأسفل"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => addStepAfter(index)}
                      className="p-1.5 rounded-lg bg-slate-800 text-emerald-300 cursor-pointer"
                      title="أضف خطوة بعد دي"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => removeStep(index)}
                      className="p-1.5 rounded-lg bg-slate-800 text-red-400 cursor-pointer"
                      title="احذف الخطوة"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <textarea
                  dir="ltr"
                  rows={2}
                  className={`${inputClass} resize-none`}
                  value={step.en}
                  onChange={(e) => updateStep(index, { en: e.target.value })}
                  placeholder="English step text"
                />
                <textarea
                  rows={2}
                  className={`${inputClass} resize-none`}
                  value={step.ar}
                  onChange={(e) => updateStep(index, { ar: e.target.value })}
                  placeholder="الترجمة العربية"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => addStepAfter(null)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> أضف خطوة في الآخر
            </button>
            <button
              onClick={save}
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              حفظ المهارة
            </button>
            {saved && (
              <span className="flex items-center gap-1 text-emerald-400 text-xs font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" /> اتحفظ
              </span>
            )}
          </div>
          {error && <p className="text-[11px] text-red-400 font-bold">{error}</p>}
        </div>
      )}
    </div>
  );
};

export const NewOsceSkillForm: React.FC = () => {
  const { reload } = useOsceSkills();
  const [open, setOpen] = useState(false);
  const [id, setId] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [firstEn, setFirstEn] = useState('');
  const [firstAr, setFirstAr] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const create = async () => {
    const slug = id.trim().toLowerCase();
    if (!/^[a-z0-9-]{3,}$/.test(slug)) {
      setMessage('المعرّف لازم يكون حروف إنجليزية صغيرة وأرقام وشرطات، 3 حروف على الأقل (مثال: blood-glucose).');
      return;
    }
    if (!title.trim()) {
      setMessage('اكتب اسم المهارة.');
      return;
    }
    setSaving(true);
    setMessage(null);
    const steps: OsceStep[] = firstEn.trim()
      ? [{ id: crypto.randomUUID(), en: firstEn.trim(), ar: firstAr.trim() }]
      : [];
    const { error } = await supabase.from('osce_skills').insert({
      id: slug,
      sort_order: 999,
      title: title.trim(),
      category: category.trim(),
      description: description.trim(),
      video_url: videoUrl.trim(),
      steps,
      is_active: true,
    });
    if (error) {
      setMessage(
        error.message.includes('duplicate')
          ? 'فيه مهارة بنفس المعرّف ده بالفعل.'
          : 'حصل خطأ: ' + error.message
      );
    } else {
      setMessage(`اتضافت المهارة "${title.trim()}".`);
      setId('');
      setTitle('');
      setCategory('');
      setDescription('');
      setVideoUrl('');
      setFirstEn('');
      setFirstAr('');
      await reload();
    }
    setSaving(false);
  };

  return (
    <div className="border-t border-purple-500/10">
      <div className="p-4 flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-slate-200">مهارة جديدة</p>
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> {open ? 'إغلاق' : 'أضف مهارة'}
        </button>
      </div>
      {open && (
        <div className="px-4 pb-5 space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 font-bold">المعرّف (بالإنجليزي، للكود)</span>
              <input dir="ltr" className={inputClass} value={id} onChange={(e) => setId(e.target.value)} placeholder="blood-glucose" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 font-bold">اسم المهارة</span>
              <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 font-bold">التصنيف</span>
              <input className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)} />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 font-bold">رابط الفيديو</span>
              <input dir="ltr" className={inputClass} value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-slate-400 font-bold">الوصف</span>
              <input className={inputClass} value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-slate-400 font-bold">أول خطوة (إنجليزي)</span>
              <input dir="ltr" className={inputClass} value={firstEn} onChange={(e) => setFirstEn(e.target.value)} />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-slate-400 font-bold">أول خطوة (عربي)</span>
              <input className={inputClass} value={firstAr} onChange={(e) => setFirstAr(e.target.value)} />
            </label>
          </div>
          <button
            onClick={create}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            أنشئ المهارة
          </button>
          {message && <p className="text-[11px] text-slate-300 font-bold">{message}</p>}
        </div>
      )}
    </div>
  );
};
