// مهارات OSCE بقت بتتحمّل من جدول osce_skills على Supabase، عشان الأدمن يقدر
// يعدّل رابط فيديو أي مهارة من لوحة التحكم من غير ما يلمس الكود.
//
// قاعدة الأمان: لو الجدول لسه مش موجود، أو فاضي، أو حصل أي خطأ/بطء في القراءة،
// بنرجع فورًا للنسخة المدمجة اللي جوه clinicalData.ts (نفس الـ14 مهارة) —
// يعني قسم OSCE مايقفش ولا يفضل معلّق لأي طالب في أي حالة.

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { OSCE_SKILLS as BUNDLED_SKILLS } from '../data/clinicalData';
import { useAuth } from './AuthContext';
import type { OsceSkill, OsceStep } from '../types';

export interface OsceSkillRow {
  id: string;
  sort_order: number | null;
  title: string | null;
  category: string | null;
  video_url: string | null;
  description: string | null;
  steps: unknown;
  is_active?: boolean | null;
}

interface OsceSkillsValue {
  skills: OsceSkill[];
  loading: boolean;
  /** منين جت القائمة دلوقتي: من الجدول ولا من النسخة المدمجة */
  source: 'supabase' | 'bundled';
  error: string | null;
  reload: () => Promise<void>;
}

const OsceSkillsContext = createContext<OsceSkillsValue | undefined>(undefined);

// لو القراءة اتأخرت أكتر من كده، منستناش أكتر وبنشتغل بالنسخة المدمجة
const LOAD_TIMEOUT_MS = 8000;

export const OSCE_SKILL_COLUMNS =
  'id, sort_order, title, category, video_url, description, steps, is_active';

/**
 * الخطوات بتتقري من الجدول بشكلين:
 * - الشكل الجديد: { id, en, ar } — وده اللي بيمشي عليه كل حاجة دلوقتي.
 * - الشكل القديم (وقت الترقية): نص واحد "EN||AR" — بنقسّمه ونديله id مؤقت
 *   بنفس قاعدة الترقية `<skill_id>:<رقمه>`، عشان التقدم مايتلخبطش في الفترة بين
 *   نشر الكود وتشغيل سكريبت الترقية.
 */
export function normalizeSteps(raw: unknown, skillId: string): OsceStep[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, index) => {
      if (typeof item === 'string') {
        const [en, ar] = item.split('||');
        return { id: `${skillId}:${index + 1}`, en: en || '', ar: ar || '' };
      }
      if (item && typeof item === 'object') {
        const step = item as { id?: unknown; en?: unknown; ar?: unknown };
        return {
          id: typeof step.id === 'string' && step.id ? step.id : `${skillId}:${index + 1}`,
          en: typeof step.en === 'string' ? step.en : '',
          ar: typeof step.ar === 'string' ? step.ar : '',
        };
      }
      return null;
    })
    .filter((step): step is OsceStep => step !== null);
}

export function rowToSkill(row: OsceSkillRow): OsceSkill {
  return {
    id: row.id,
    title: row.title || '',
    category: row.category || '',
    videoUrl: row.video_url || '',
    description: row.description || '',
    steps: normalizeSteps(row.steps, row.id),
  };
}

/**
 * تحقق بسيط من رابط الفيديو: إما فاضي (يعني مسح الفيديو)، أو رابط يوتيوب.
 * الغرض إن أي لصق بالغلط مايتحفظش ويظهر للطلاب كفيديو مش شغال.
 */
export function isValidVideoUrl(url: string): boolean {
  const value = url.trim();
  if (!value) return true;
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    return (
      host === 'youtu.be' ||
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com'
    );
  } catch {
    return false;
  }
}

export const OsceSkillsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const [skills, setSkills] = useState<OsceSkill[]>(BUNDLED_SKILLS);
  const [source, setSource] = useState<'supabase' | 'bundled'>('bundled');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    // الزائر اللي مش مسجل دخول مش شايف قسم OSCE أصلًا، فمفيش داعي لطلب شبكة
    if (!user) {
      setSkills(BUNDLED_SKILLS);
      setSource('bundled');
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const query = supabase
        .from('osce_skills')
        .select(OSCE_SKILL_COLUMNS)
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS)
      );

      const { data, error: queryError } = (await Promise.race([query, timeout])) as Awaited<
        typeof query
      >;

      if (queryError) {
        setSkills(BUNDLED_SKILLS);
        setSource('bundled');
        setError(queryError.message);
      } else if (!data || data.length === 0) {
        setSkills(BUNDLED_SKILLS);
        setSource('bundled');
        setError(null);
      } else {
        setSkills((data as OsceSkillRow[]).map(rowToSkill));
        setSource('supabase');
        setError(null);
      }
    } catch (err) {
      setSkills(BUNDLED_SKILLS);
      setSource('bundled');
      setError(err instanceof Error ? err.message : 'تعذر تحميل المهارات');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    reload();
  }, [authLoading, reload]);

  return (
    <OsceSkillsContext.Provider value={{ skills, loading, source, error, reload }}>
      {children}
    </OsceSkillsContext.Provider>
  );
};

export function useOsceSkills(): OsceSkillsValue {
  const ctx = useContext(OsceSkillsContext);
  if (!ctx) throw new Error('useOsceSkills لازم يكون جوه OsceSkillsProvider');
  return ctx;
}
