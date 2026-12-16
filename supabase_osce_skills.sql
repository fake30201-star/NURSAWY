-- ==========================================================
-- Nursawy — مهارات OSCE القابلة للتعديل من لوحة التحكم
-- طريقة الاستخدام: supabase.com → SQL Editor → New query → الصق الكود كله → Run (مرة واحدة)
-- الكود ده مختصر عن قصد: الجدول والصلاحيات بس (مفيش لصق 14 مهارة).
-- آمن للتشغيل أكتر من مرة: create table if not exists و drop policy if exists.
-- المهارات نفسها بتتملى من لوحة التحكم بزرار "كمّل المهارات الناقصة".
-- ==========================================================

-- جدول المهارات (كل خطوة محفوظة بصيغة "EN||AR" زي ما الكود بيقراها)
create table if not exists public.osce_skills (
  id text primary key,
  sort_order integer not null default 0,
  title text not null,
  category text not null default '',
  video_url text not null default '',
  description text not null default '',
  steps jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create index if not exists osce_skills_order_idx on public.osce_skills (sort_order);

-- تفعيل الحماية على مستوى الصفوف
alter table public.osce_skills enable row level security;

-- ---------- صلاحيات جدول osce_skills ----------
-- أي طالب/ممرض مسجل دخول يقدر يقرأ المهارات (دي اللي بتظهر في قسم OSCE)
drop policy if exists "authenticated_read_skills" on public.osce_skills;
create policy "authenticated_read_skills" on public.osce_skills
  for select to authenticated using (true);

-- بس الأدمن (is_admin = true) هو اللي يقدر يضيف مهارة
drop policy if exists "admin_insert_skills" on public.osce_skills;
create policy "admin_insert_skills" on public.osce_skills
  for insert to authenticated with check (
    exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

-- بس الأدمن هو اللي يقدر يعدّل (تغيير رابط الفيديو أو الخطوات)
drop policy if exists "admin_update_skills" on public.osce_skills;
create policy "admin_update_skills" on public.osce_skills
  for update to authenticated using (
    exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  ) with check (
    exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

-- بس الأدمن هو اللي يقدر يحذف
drop policy if exists "admin_delete_skills" on public.osce_skills;
create policy "admin_delete_skills" on public.osce_skills
  for delete to authenticated using (
    exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

-- ==========================================================
-- ملحوظة: مفيش أي بيانات بتتضاف هنا. بعد ما تشغّل الكود ده، افتح الموقع
-- وادخل بحساب الأدمن → لوحة التحكم → "كمّل المهارات الناقصة"
-- وهتلاقي الـ14 مهارة و158 خطوة اتضافوا تلقائيًا من غير أي لصق.
-- الزرار ده بيضيف الناقص بس، ومايعدّلش أي مهارة عدّلتها قبل كده.
-- ==========================================================
