// منطق التقدم في OSCE في مكان واحد: التقدم بيتخزن كمعرّفات خطوات (مش أرقام ترتيب)،
// وفيه هنا التحويل من الشكل القديم (مصفوفة true/false بالترتيب) للشكل الجديد.
import type { OsceSkill } from '../types';

/** معرّفات الخطوات اللي الطالب خلّصها في مهارة واحدة */
export type SkillProgress = string[];
export type ProgressMap = Record<string, SkillProgress>;

export const LOCAL_PROGRESS_KEY = 'nursawy_osce_progress_v2';
/** المفتاح القديم — بنقراه مرة واحدة بس للتحويل، وما بنمسحوش */
export const LEGACY_LOCAL_PROGRESS_KEY = 'nursawy_osce_progress';

export function idsFor(progress: ProgressMap, skillId: string): string[] {
  return progress[skillId] || [];
}

export function percentFor(skill: OsceSkill, ids: SkillProgress): number {
  if (skill.steps.length === 0) return 0;
  const done = new Set(ids);
  const completed = skill.steps.filter((step) => done.has(step.id)).length;
  return Math.round((completed / skill.steps.length) * 100);
}

/** معرّفات مكتملة ← مصفوفة true/false بترتيب الخطوات الحالي (عشان العمود القديم يفضل مقروء) */
export function toPositional(skill: OsceSkill, ids: SkillProgress): boolean[] {
  const done = new Set(ids);
  return skill.steps.map((step) => done.has(step.id));
}

/** مصفوفة true/false قديمة ← معرّفات، باستخدام ترتيب الخطوات الحالي */
export function fromPositional(skill: OsceSkill, flags: unknown): SkillProgress {
  if (!Array.isArray(flags)) return [];
  return skill.steps.filter((_, index) => flags[index] === true).map((step) => step.id);
}

/**
 * تحويل التقدم المحفوظ على الجهاز من الشكل القديم للجديد.
 * بيقبل الشكلين: مصفوفة بوليان (قديم) أو مصفوفة معرّفات (جديد)، وأي مهارة
 * مش موجودة في القائمة الحالية بتتساب زي ما هي بدل ما تضيع.
 */
export function migrateLegacyLocal(raw: unknown, skills: OsceSkill[]): ProgressMap {
  const out: ProgressMap = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [skillId, value] of Object.entries(raw as Record<string, unknown>)) {
    const skill = skills.find((s) => s.id === skillId);
    if (!Array.isArray(value)) continue;
    if (value.every((v) => typeof v === 'boolean')) {
      if (skill) out[skillId] = fromPositional(skill, value);
    } else if (value.every((v) => typeof v === 'string')) {
      out[skillId] = value as string[];
    }
  }
  return out;
}

/** إجمالي التقدم على كل المهارات */
export function overallPercent(skills: OsceSkill[], progress: ProgressMap): number {
  let total = 0;
  let done = 0;
  for (const skill of skills) {
    const ids = new Set(idsFor(progress, skill.id));
    total += skill.steps.length;
    done += skill.steps.filter((step) => ids.has(step.id)).length;
  }
  return total > 0 ? Math.round((done / total) * 100) : 0;
}
