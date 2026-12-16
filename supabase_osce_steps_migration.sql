-- ==========================================================
-- Nursawy — ترقية تقدم OSCE: من "ترتيب الخطوة" لـ"معرّف الخطوة"
-- الغرض: بعد الترقية دي، لو أضفت خطوة في النص أو رتّبت الخطوات تاني،
-- علامات الطلاب تفضل على خطواتها الصح بدل ما تتزحلق لخطوة تانية.
--
-- طريقة الاستخدام (من الموبايل عادي، الكود قصير):
--   1) شغّل الجزء الأول (النسخة الاحتياطية) — سطرين.
--   2) شغّل الجزء التاني (المعاينة) واقرا الأرقام.
--   3) شغّل الجزء التالت (التطبيق) مرة واحدة.
-- الكود آمن لو اتشغّل أكتر من مرة: مش بيلمس أي صف اتحوّل قبل كده.
-- ==========================================================

-- ---------- 1) النسخة الاحتياطية (شغّلها الأول) ----------
create table if not exists public.osce_progress_backup_20261216 as
  select * from public.osce_progress;
create table if not exists public.osce_skills_backup_20261216 as
  select * from public.osce_skills;

-- ---------- 2) المعاينة (قراءة فقط، مش بتغيّر أي حاجة) ----------
select
  (select count(*) from public.osce_skills) as "المهارات",
  (select count(*) from public.osce_skills where jsonb_typeof(steps->0) = 'string') as "مهارات لسه بالشكل القديم",
  (select count(*) from public.osce_progress) as "صفوف التقدم",
  (select count(*) from public.osce_progress where completed_steps is not null) as "فيها تقدم محفوظ";

-- ---------- 3) التطبيق ----------
-- (أ) كل خطوة تاخد معرّف ثابت: <معرّف المهارة>:<رقم الخطوة وقت الترقية>
--     الرقم ده ثابت للأبد بعد كده، مهما اترتبت الخطوات أو اتضاف غيرها.
update public.osce_skills s
set steps = (
  select jsonb_agg(
           jsonb_build_object(
             'id', s.id || ':' || t.ord::text,
             'en', split_part(t.value, '||', 1),
             'ar', coalesce(nullif(split_part(t.value, '||', 2), ''), '')
           )
           order by t.ord
         )
  from jsonb_array_elements_text(s.steps) with ordinality as t(value, ord)
)
where jsonb_typeof(s.steps->0) = 'string';

-- (ب) عمود جديد للتقدم بالمعرّفات. العمود القديم (completed_steps) بيفضل زي ما هو،
--     والموقع بيفضل يحدّثه لحد ما نتأكد إن كل حاجة تمام.
alter table public.osce_progress
  add column if not exists completed_step_ids text[] not null default '{}';

-- (ج) تحويل التقدم القديم: كل علامة true بتتحول لمعرّف الخطوة اللي كانت في نفس المكان.
--     to_jsonb بتشتغل سواء العمود boolean[] أو jsonb.
update public.osce_progress p
set completed_step_ids = coalesce((
  select array_agg(s.steps->((t.ord - 1)::int)->>'id' order by t.ord)
  from jsonb_array_elements(to_jsonb(p.completed_steps)) with ordinality as t(value, ord)
  join public.osce_skills s on s.id = p.skill_id
  where t.value = 'true'::jsonb
    and s.steps->((t.ord - 1)::int) is not null
), '{}')
where coalesce(array_length(p.completed_step_ids, 1), 0) = 0
  and p.completed_steps is not null;

-- ---------- 4) التأكيد (اقرا الأرقام دي) ----------
select
  count(*) as "كل صفوف التقدم",
  count(*) filter (where array_length(completed_step_ids, 1) > 0) as "فيها علامات بالشكل الجديد",
  count(*) filter (
    where array_length(completed_step_ids, 1) >
          coalesce((select count(*) from jsonb_array_elements(to_jsonb(completed_steps)) e where e = 'true'::jsonb), 0)
  ) as "فيها معرّفات أكتر من العلامات (لازم تكون صفر)"
from public.osce_progress;
