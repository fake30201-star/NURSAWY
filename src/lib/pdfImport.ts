// قراءة PDF وتحويله لخطوات مهارة — كله في المتصفح: الملف مبيترفعش لأي سيرفر،
// والنص بيتقري بـ pdf.js (مجاني، مفتوح المصدر). الذكاء الاصطناعي المستخدم هو نفسه
// المستخدم في باقي الموقع (Puter.js، من غير مفتاح API ولا اشتراك).
import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { askPuterAI } from './puterAi';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

export type PdfMode = 'checklist' | 'lecture';

export interface ParsedStep {
  en: string;
  ar: string;
}

export interface Extraction {
  text: string;
  pages: number;
  ms: number;
}

/** يقرا نص الـPDF كله من المتصفح */
export async function extractPdfText(file: File): Promise<Extraction> {
  const started = performance.now();
  const buffer = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    // pdf.js بيرجّع النص أجزاء مش سطور: بنجمّع الأجزاء اللي على نفس السطر (نفس الإحداثي الرأسي)
    // وبنرتبها من الشمال لليمين، عشان السطر يبان بترتيبه الصح سواء كان إنجليزي أو عربي أو الاتنين.
    const parts: { text: string; x: number; y: number }[] = [];
    for (const item of content.items as { str?: string; transform?: number[] }[]) {
      if (typeof item.str !== 'string' || !item.str.trim()) continue;
      const transform = Array.isArray(item.transform) ? item.transform : [0, 0, 0, 0, 0, 0];
      parts.push({ text: item.str, x: Number(transform[4]) || 0, y: Number(transform[5]) || 0 });
    }
    const rows = new Map<number, { text: string; x: number }[]>();
    for (const part of parts) {
      const key = Math.round(part.y / 3);
      const row = rows.get(key) ?? [];
      row.push({ text: part.text, x: part.x });
      rows.set(key, row);
    }
    const lines = [...rows.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([, row]) =>
        row
          .sort((a, b) => a.x - b.x)
          .map((cell) => cell.text.trim())
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
      )
      .filter(Boolean);
    pages.push(lines.join('\n'));
  }
  return { text: pages.join('\n\n'), pages: doc.numPages, ms: Math.round(performance.now() - started) };
}

const IMPERATIVE_VERBS = [
  'introduce', 'identify', 'verify', 'confirm', 'wash', 'wear', 'apply', 'insert', 'assess', 'explain',
  'document', 'perform', 'check', 'clean', 'cleanse', 'prepare', 'position', 'remove', 'dispose',
  'attach', 'obtain', 'monitor', 'ensure', 'connect', 'label', 'flush', 'secure', 'gather', 'place',
  'hold', 'release', 'measure', 'record', 'observe', 'administer', 'select', 'stabilize', 'discard',
];

const CHECKLIST_WORDS = /checklist|check list|steps|step by step|procedure|قائمة تدقيق|خطوات|الخطوات/i;
const ARABIC_RUN = /[\u0600-\u06FF][\u0600-\u06FF\s،.:()\u064B-\u0652]*/g;
const ARABIC_CHARS = /[\u0600-\u06FF\u064B-\u0652]/g;

/**
 * بيفصل سطر واحد من الـPDF لرقمه ونصه الإنجليزي وترجمته العربية، مهما كان ترتيبهم
 * في الملف (بعض الملفات بتخزّن الجزء العربي الأول، وده اللي بيلخبط الترتيب).
 */
export function splitLineParts(line: string): { order: number | null; en: string; ar: string } {
  let numMatch = line.match(/(\d{1,2})\s*[.)]/);
  // في سطور فيها عربي، الرقم ساعات بيتحرك لآخر السطر (".2") بسبب اتجاه الكتابة
  if (!numMatch && /[\u0600-\u06FF]/.test(line)) numMatch = line.match(/\.(\d{1,2})\s*$/);
  const order = numMatch ? Number(numMatch[1]) : null;

  const ar = (line.match(ARABIC_RUN) || [])
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+/, '')
    .trim();

  let en = line
    .replace(ARABIC_CHARS, ' ')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  en = en
    .replace(/^[.\s]+/, '')
    .replace(/^\d{1,2}[.)]\s*/, '')
    .replace(/\s+\.\d{1,2}$/, '')
    .replace(/[\s.]+$/, '')
    .trim();

  return { order, en, ar };
}

/** هل الـPDF فيه قائمة خطوات جاهزة، ولا محاضرة محتاجة استخراج؟ */
export function detectMode(text: string): { mode: PdfMode; signals: string[]; score: number } {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const numberedOrders = new Set<number>();
  let imperative = 0;
  let bullets = 0;
  for (const line of lines) {
    const { order, en } = splitLineParts(line);
    if (order !== null) numberedOrders.add(order);
    if (/^[•\-*·]\s*/.test(line)) bullets += 1;
    const firstWord = (en || line).split(/\s+/)[0]?.toLowerCase() ?? '';
    if (IMPERATIVE_VERBS.includes(firstWord)) imperative += 1;
  }
  const numberedSteps = numberedOrders.size;
  const hasChecklistWord = CHECKLIST_WORDS.test(text);

  const checklistScore =
    (numberedSteps >= 4 ? 2 : numberedSteps >= 2 ? 1 : 0) +
    (imperative >= 3 ? 2 : imperative >= 1 ? 1 : 0) +
    (hasChecklistWord ? 1 : 0);
  const lectureScore =
    (bullets >= 8 ? 2 : bullets >= 3 ? 1 : 0) + (imperative === 0 ? 1 : 0) + (numberedSteps === 0 ? 1 : 0);

  const signals = [
    `سطور مرقّمة: ${numberedSteps}`,
    `سطور بتبدأ بفعل أمر: ${imperative}`,
    `نقط (•): ${bullets}`,
    hasChecklistWord ? 'فيها كلمة checklist/خطوات' : 'مفيش كلمة checklist',
  ];
  return {
    mode: checklistScore > lectureScore ? 'checklist' : 'lecture',
    signals,
    score: checklistScore - lectureScore,
  };
}

function cleanStepText(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/^[•\-*·\d.)\s]+/, '').trim();
}

/** لما الـPDF نفسه فيه قائمة خطوات: بنحافظ على خطواته وترتيبه زي ما هو */
export function parseChecklistSteps(text: string): ParsedStep[] {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const numbered: { order: number; en: string; ar: string }[] = [];
  for (const line of lines) {
    const parts = splitLineParts(line);
    if (parts.order !== null && parts.en.length >= 8) {
      numbered.push({ order: parts.order, en: parts.en, ar: parts.ar });
    }
  }

  if (numbered.length >= 4) {
    const seenOrders = new Set<number>();
    return numbered
      .filter((item) => {
        if (seenOrders.has(item.order)) return false;
        seenOrders.add(item.order);
        return true;
      })
      .sort((a, b) => a.order - b.order)
      .map((item) => ({ en: item.en, ar: item.ar }));
  }

  const seen = new Set<string>();
  const steps: ParsedStep[] = [];
  for (const line of lines.filter((row) => /^[•\-*·]\s*\S/.test(row))) {
    const parts = splitLineParts(line);
    if (parts.en.length < 8) continue;
    const key = parts.en.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    steps.push({ en: parts.en, ar: parts.ar });
  }
  return steps;
}

export function chunkText(text: string, size = 5000): string[] {
  const clean = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (clean.length <= size) return [clean];
  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < clean.length) {
    let end = Math.min(cursor + size, clean.length);
    if (end < clean.length) {
      const breakAt = clean.lastIndexOf('\n', end);
      if (breakAt > cursor + size * 0.5) end = breakAt;
    }
    chunks.push(clean.slice(cursor, end));
    cursor = end;
  }
  return chunks;
}

/** أي نداء ذكاء اصطناعي بيسيب مدة معقولة، وبعدها بنقول للمستخدم بصراحة إنه ماردّش */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('الذكاء الاصطناعي ماخدش رد في الوقت المتوقع. جرّب تاني، أو ارفع PDF فيه قائمة خطوات جاهزة.')), ms)
    ),
  ]);
}

const LECTURE_SYSTEM_PROMPT = `أنت مدرّب تمريض إكلينيكي خبير في صياغة قوائم تدقيق OSCE.
هتوصلك محاضرة، والمطلوب تستخرج منها الخطوات العملية اللي الممرض بيعملها فعلاً (تقييم، تجهيز، تنفيذ، توثيق) بترتيب منطقي.

قواعد صارمة:
- كل خطوة لازم تكون مدعومة بالنص اللي في المحاضرة. ممنوع تألّف خطوات أو معلومات مش موجودة.
- لو المحاضرة نظرية ومفيهاش خطوات عملية كفاية، رجّع خطوات أقل، واكتب السبب في note.
- كل خطوة قصيرة ومحددة: جملة إنجليزية واحدة تبدأ بفعل أمر، 12 كلمة كحد أقصى، من غير شرح ولا أسباب ولا فقرات منسوخة من المحاضرة.
- ar: ترجمة عربية قصيرة بنفس المعنى وبنفس المصطلحات العلمية، بنفس طول الخطوة الإنجليزية تقريبًا.
- من 5 لـ 12 خطوة كحد أقصى، ومن غير ترقيم جوه النص.

ارجع JSON فقط بالشكل ده:
{"steps":[{"en":"...","ar":"..."}],"note":"..."}`;

export function parseAiSteps(raw: string): { steps: ParsedStep[]; note: string } {
  const candidate = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
  try {
    const parsed = JSON.parse(candidate) as { steps?: unknown; note?: unknown };
    const steps = Array.isArray(parsed.steps)
      ? parsed.steps
          .map((item) => {
            const step = item as { en?: unknown; ar?: unknown };
            return {
              en: typeof step.en === 'string' ? cleanStepText(step.en) : '',
              ar: typeof step.ar === 'string' ? step.ar.trim() : '',
            };
          })
          .filter((step) => step.en.length > 5)
      : [];
    return { steps, note: typeof parsed.note === 'string' ? parsed.note : '' };
  } catch {
    return { steps: [], note: '' };
  }
}

/** محاضرة مفيهاش قائمة: بنطلب من الذكاء الاصطناعي يستخرج الخطوات من المحتوى */
export async function deriveStepsFromLecture(
  text: string,
  onProgress?: (done: number, total: number) => void
): Promise<{ steps: ParsedStep[]; note: string; ms: number; chunks: number }> {
  const started = performance.now();
  const chunks = chunkText(text);
  const collected: ParsedStep[] = [];
  const notes: string[] = [];
  const AI_TIMEOUT_MS = 90000;
  for (let index = 0; index < chunks.length; index += 1) {
    const raw = await withTimeout(
      askPuterAI(
      LECTURE_SYSTEM_PROMPT,
        `المحاضرة (جزء ${index + 1} من ${chunks.length}):\n\n${chunks[index]}`,
        true
      ),
      AI_TIMEOUT_MS
    );
    const parsed = parseAiSteps(raw);
    collected.push(...parsed.steps);
    if (parsed.note) notes.push(parsed.note);
    onProgress?.(index + 1, chunks.length);
  }
  const seen = new Set<string>();
  const steps = collected.filter((step) => {
    const key = step.en.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 12);
  return { steps, note: notes.join(' · '), ms: Math.round(performance.now() - started), chunks: chunks.length };
}

/** ترجمة عربية للخطوات اللي جاية إنجليزي بس (قائمة جاهزة من غير ترجمة) */
export async function translateMissingArabic(steps: ParsedStep[]): Promise<ParsedStep[]> {
  const missing = steps.filter((step) => step.en && !step.ar);
  if (missing.length === 0) return steps;
  const raw = await askPuterAI(
    'أنت مترجم طبي. ترجم كل خطوة للعربية بنفس المعنى والمصطلحات العلمية، وارجع JSON فقط بالشكل {"steps":[{"en":"...","ar":"..."}]} بنفس الترتيب ونفس نص en.',
    JSON.stringify({ steps: missing.map((step) => ({ en: step.en })) }),
    true
  );
  const parsed = parseAiSteps(raw);
  const translations = new Map(parsed.steps.map((step) => [step.en.toLowerCase(), step.ar]));
  return steps.map((step) =>
    step.ar ? step : { ...step, ar: translations.get(step.en.toLowerCase()) ?? '' }
  );
}
