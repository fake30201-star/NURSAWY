// لوحة استيراد PDF: بتقرا الملف في المتصفح، تستخرج الخطوات (من قائمة جاهزة أو من محتوى
// محاضرة)، وتورّيها في شاشة مراجعة قابلة للتعديل. مفيش حاجة بتتحفظ غير لما تدوس حفظ.
import React, { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileUp, Loader2, Plus, Save, Sparkles, Trash2, ArrowUp, ArrowDown, FileText } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useOsceSkills } from '../context/OsceSkillsContext';
import {
  deriveStepsFromLecture,
  detectMode,
  extractPdfText,
  parseChecklistSteps,
  translateMissingArabic,
  type ParsedStep,
  type PdfMode,
} from '../lib/pdfImport';
import type { OsceStep } from '../types';

const inputClass =
  'w-full rounded-xl bg-slate-950 border border-purple-500/20 text-slate-100 py-2 px-3 text-xs focus:outline-none focus:border-purple-500/60';

type Phase = 'idle' | 'reading' | 'analyzing' | 'review' | 'saving' | 'done';

interface Report {
  fileName: string;
  pages: number;
  chars: number;
  extractMs: number;
  analyzeMs: number;
  mode: PdfMode;
  signals: string[];
  note: string;
  chunks: number;
}

export const PdfImportPanel: React.FC = () => {
  const { skills, reload } = useOsceSkills();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [steps, setSteps] = useState<ParsedStep[]>([]);
  const [report, setReport] = useState<Report | null>(null);

  // هدف الحفظ
  const [target, setTarget] = useState<'new' | string>('new');
  const [newId, setNewId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newVideo, setNewVideo] = useState('');
  const [replaceSteps, setReplaceSteps] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const reset = () => {
    setPhase('idle');
    setSteps([]);
    setReport(null);
    setError(null);
    setSaveMessage(null);
    if (fileInput.current) fileInput.current.value = '';
  };

  const handleFile = async (file: File) => {
    setError(null);
    setSaveMessage(null);
    setSteps([]);
    setReport(null);
    setPhase('reading');
    try {
      const extraction = await extractPdfText(file);
      if (!extraction.text.trim()) {
        setError('الملف مفيهوش نص قابل للقراءة (يمكن يكون صور ممسوحة). جرّب PDF فيه نص.');
        setPhase('idle');
        return;
      }
      const detection = detectMode(extraction.text);
      setPhase('analyzing');

      let parsed: ParsedStep[] = [];
      let analyzeMs = 0;
      let note = '';
      let chunks = 0;

      if (detection.mode === 'checklist') {
        const started = performance.now();
        parsed = parseChecklistSteps(extraction.text);
        if (parsed.some((step) => step.en && !step.ar)) {
          parsed = await translateMissingArabic(parsed);
        }
        analyzeMs = Math.round(performance.now() - started);
      } else {
        const derived = await deriveStepsFromLecture(extraction.text);
        parsed = derived.steps;
        analyzeMs = derived.ms;
        note = derived.note;
        chunks = derived.chunks;
      }

      setReport({
        fileName: file.name,
        pages: extraction.pages,
        chars: extraction.text.length,
        extractMs: extraction.ms,
        analyzeMs,
        mode: detection.mode,
        signals: detection.signals,
        note,
        chunks,
      });
      setSteps(parsed);
      if (parsed.length === 0) {
        setError('مفيش خطوات اتكوّنت من الملف ده. جرّب ملف تاني أو اكتب الخطوات يدويًا.');
        setPhase('review');
      } else {
        setPhase('review');
      }
      if (!newTitle) {
        setNewTitle(file.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').slice(0, 80));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حصل خطأ أثناء قراءة الملف.');
      setPhase('idle');
    }
  };

  const updateStep = (index: number, patch: Partial<ParsedStep>) => {
    setSteps((prev) => prev.map((step, i) => (i === index ? { ...step, ...patch } : step)));
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    setSteps((prev) => {
      const next = [...prev];
      const to = index + direction;
      if (to < 0 || to >= next.length) return prev;
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
  };

  const save = async () => {
    setError(null);
    setSaveMessage(null);
    const cleaned = steps
      .map((step) => ({ en: step.en.trim(), ar: step.ar.trim() }))
      .filter((step) => step.en.length > 0);
    if (cleaned.length === 0) {
      setError('مفيش خطوة فيها نص إنجليزي. راجع الخطوات قبل الحفظ.');
      return;
    }
    setPhase('saving');
    try {
      if (target === 'new') {
        const slug = newId.trim().toLowerCase();
        if (!/^[a-z0-9-]{3,}$/.test(slug)) {
          setError('معرّف المهارة لازم حروف إنجليزية صغيرة وأرقام وشرطات (3 حروف على الأقل).');
          setPhase('review');
          return;
        }
        if (!newTitle.trim()) {
          setError('اكتب اسم المهارة.');
          setPhase('review');
          return;
        }
        const { error: insertError } = await supabase.from('osce_skills').insert({
          id: slug,
          sort_order: 999,
          title: newTitle.trim(),
          category: newCategory.trim(),
          description: newDescription.trim(),
          video_url: newVideo.trim(),
          steps: cleaned.map<OsceStep>((step) => ({ id: crypto.randomUUID(), ...step })),
          is_active: true,
        });
        if (insertError) throw new Error(insertError.message);
        setSaveMessage(`اتضافت مهارة جديدة "${newTitle.trim()}" بـ${cleaned.length} خطوة.`);
      } else {
        const skill = skills.find((item) => item.id === target);
        if (!skill) throw new Error('المهارة مش موجودة.');
        const byText = new Map(skill.steps.map((step) => [step.en.trim().toLowerCase(), step.id]));
        const merged: OsceStep[] = replaceSteps
          ? cleaned.map((step) => ({ id: byText.get(step.en.toLowerCase()) ?? crypto.randomUUID(), ...step }))
          : [...skill.steps, ...cleaned.map<OsceStep>((step) => ({ id: crypto.randomUUID(), ...step }))];
        const { error: updateError } = await supabase
          .from('osce_skills')
          .update({ steps: merged, updated_at: new Date().toISOString() })
          .eq('id', skill.id);
        if (updateError) throw new Error(updateError.message);
        setSaveMessage(
          replaceSteps
            ? `اتبدلت خطوات "${skill.title}" بـ${cleaned.length} خطوة (علامات الطلاب على الخطوات اللي نصها زي ما هو فضلت مكانها).`
            : `اتضافت ${cleaned.length} خطوة لآخر "${skill.title}" (${merged.length} خطوة دلوقتي).`
        );
      }
      await reload();
      setPhase('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حصل خطأ أثناء الحفظ.');
      setPhase('review');
    }
  };

  return (
    <div className="border-t border-purple-500/10">
      <div className="p-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-cyan-400" />
          <p className="text-sm font-bold text-slate-200">استيراد مهارة من PDF</p>
        </div>
        <button
          onClick={() => {
            setOpen((value) => !value);
            if (open) reset();
          }}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
        >
          <FileUp className="w-3.5 h-3.5" /> {open ? 'إغلاق' : 'ارفع PDF'}
        </button>
      </div>

      {open && (
        <div className="px-4 pb-5 space-y-3">
          <div className="rounded-xl border border-purple-500/20 bg-slate-950/40 p-3 space-y-2">
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
              }}
              className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-2 file:text-xs file:font-bold file:text-slate-200"
            />
            <p className="text-[11px] text-slate-500 leading-relaxed">
              الملف بيتقرا في متصفحك ومبيترفعش لأي سيرفر. لو الـPDF فيه قائمة خطوات بنحافظ عليها بترتيبها،
              ولو محاضرة بنستخرج الخطوات منها بالذكاء الاصطناعي — وفي الحالتين مفيش حاجة بتتحفظ غير لما تراجعها وتدوس حفظ.
            </p>
          </div>

          {phase === 'reading' && (
            <p className="flex items-center gap-2 text-xs text-slate-300">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> جارِ قراءة نص الـPDF...
            </p>
          )}
          {phase === 'analyzing' && (
            <p className="flex items-center gap-2 text-xs text-slate-300">
              <Sparkles className="w-3.5 h-3.5 animate-pulse" /> جارِ استخراج الخطوات...
            </p>
          )}

          {report && (
            <div className="rounded-xl border border-slate-700/60 bg-slate-950/60 p-3 text-[11px] text-slate-400 space-y-1">
              <p className="text-slate-200 font-bold">{report.fileName}</p>
              <p>
                {report.pages} صفحة · {report.chars.toLocaleString('ar-EG')} حرف · قراءة{' '}
                {(report.extractMs / 1000).toFixed(1)} ثانية · تحليل {(report.analyzeMs / 1000).toFixed(1)} ثانية
              </p>
              <p>
                النوع المكتشف:{' '}
                <span className="text-cyan-300 font-bold">
                  {report.mode === 'checklist' ? 'قائمة خطوات جاهزة' : 'محاضرة (الخطوات مستخرجة بالذكاء الاصطناعي)'}
                </span>
                {report.mode === 'lecture' && report.chunks > 1 ? ` · ${report.chunks} أجزاء` : ''}
              </p>
              <p>المؤشرات: {report.signals.join(' · ')}</p>
              {report.note && <p className="text-amber-300">ملاحظة الموديل: {report.note}</p>}
            </div>
          )}

          {error && (
            <p className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-[11px] text-red-200 font-bold">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {error}
            </p>
          )}

          {(phase === 'review' || phase === 'saving' || phase === 'done') && steps.length > 0 && (
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 flex gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-200/90 leading-relaxed">
                  دي مسودة مستخرجة من الملف. راجع كل سطر وعدّل اللي مش دقيق قبل الحفظ — اللي هيتحفظ هو اللي الطلاب هيشوفوه.
                </p>
              </div>

              {steps.map((step, index) => (
                <div key={index} className="rounded-xl border border-purple-500/15 bg-slate-950/40 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-cyan-300">
                      خطوة {index + 1}
                      {(step.en.length > 90 || step.ar.length > 110) && (
                        <span className="mr-2 text-amber-400 font-bold">طويلة — اختصرها</span>
                      )}
                    </span>
                    <div className="flex items-center gap-1">
                      <button onClick={() => moveStep(index, -1)} disabled={index === 0} className="p-1.5 rounded-lg bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer" title="لأعلى">
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => moveStep(index, 1)} disabled={index === steps.length - 1} className="p-1.5 rounded-lg bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer" title="لأسفل">
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => setSteps((prev) => prev.filter((_, i) => i !== index))} className="p-1.5 rounded-lg bg-slate-800 text-red-400 cursor-pointer" title="احذف الخطوة">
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
                    placeholder="English step"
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

              <button
                onClick={() => setSteps((prev) => [...prev, { en: '', ar: '' }])}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> أضف خطوة
              </button>

              <div className="rounded-xl border border-purple-500/20 bg-slate-950/40 p-3 space-y-2">
                <p className="text-xs font-bold text-slate-200">تحفظ فين؟</p>
                <select value={target} onChange={(e) => setTarget(e.target.value)} className={inputClass}>
                  <option value="new">مهارة جديدة</option>
                  {skills.map((skill) => (
                    <option key={skill.id} value={skill.id}>
                      أضف لمهارة موجودة: {skill.title}
                    </option>
                  ))}
                </select>

                {target === 'new' ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input className={inputClass} dir="ltr" placeholder="skill-id (بالإنجليزي)" value={newId} onChange={(e) => setNewId(e.target.value)} />
                    <input className={inputClass} placeholder="اسم المهارة" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
                    <input className={inputClass} placeholder="التصنيف" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
                    <input className={inputClass} dir="ltr" placeholder="رابط الفيديو (اختياري)" value={newVideo} onChange={(e) => setNewVideo(e.target.value)} />
                    <input className={`${inputClass} sm:col-span-2`} placeholder="الوصف" value={newDescription} onChange={(e) => setNewDescription(e.target.value)} />
                  </div>
                ) : (
                  <label className="flex items-center gap-2 text-[11px] text-slate-300">
                    <input type="checkbox" checked={replaceSteps} onChange={(e) => setReplaceSteps(e.target.checked)} className="accent-emerald-500" />
                    استبدل خطوات المهارة بالخطوات دي (بدل ما تضيفها في الآخر)
                  </label>
                )}

                <button
                  onClick={save}
                  disabled={phase === 'saving'}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {phase === 'saving' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  احفظ الخطوات
                </button>
              </div>
            </div>
          )}

          {saveMessage && (
            <p className="flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" /> {saveMessage}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
