import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  FileText,
  Sparkles,
  Loader2,
  AlertCircle,
  Download,
  Play,
  Pause,
  Square,
  Volume2,
  BookOpen,
  RotateCcw,
  Trash2,
  ClipboardPaste,
  X,
  ListChecks,
  ExternalLink,
} from 'lucide-react';
import { askPuterAI } from '../lib/puterAi';

// ============================================================================
// قسم "اشرح لي المحاضرة": بياخد ملف محاضرة (PDF أو PowerPoint) ويطلّع منه مادة
// مذاكرة: كل نقطة بالإنجليزي زي ما هي، وتحتها الترجمة العربية، وتحتها شرح بالمصري،
// مع تحميل النتيجة PDF وسماع الشرح بصوت الجهاز.
//
// كل حاجة هنا مجانية: الشرح بيروح للذكاء الاصطناعي عن طريق Puter (زي باقي الموقع)،
// والصوت من متصفح الجهاز نفسه (speechSynthesis). مفيش أي مفتاح API مدفوع.
// ============================================================================

// أدوات قراءة الملفات (pdf.js و JSZip) بنحمّلها من الإنترنت وقت الحاجة بس،
// عشان مفيش أي مكتبة جديدة تتضاف للمشروع ولا npm install جديد.
const PDFJS_VERSION = '3.11.174';
const PDFJS_URL = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.min.js`;
const PDFJS_WORKER_URL = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.worker.min.js`;
const JSZIP_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';

// موقع الكويزات بتاعه — بنفتحه في تاب جديد من غير أي توليد أسئلة
const QUIZ_SITE_URL = 'https://lecturequiz-azure.vercel.app/';

// أقل عدد حروف نعتبر بعده إن السلايد فيها نص فعلي. أقل من كده = سلايد صورة/رسمة.
const SPARSE_TEXT_CHARS = 40;
// حجم الجزء اللي بنبعته للذكاء الاصطناعي في المرة (حروف) وعدد السلايدات كحد أقصى
const CHUNK_MAX_CHARS = 3200;
const CHUNK_MAX_PAGES = 5;

declare global {
  interface Window {
    pdfjsLib?: any;
    JSZip?: any;
  }
}

export interface LecturePoint {
  en: string;
  ar: string;
  ex: string;
}

export interface LectureSection {
  title: string;
  points: LecturePoint[];
}

export interface LectureDoc {
  fileName: string;
  createdAt: string;
  sections: LectureSection[];
}

// سلايد واحدة بعد ما قريناها من الملف
interface ExtractedPage {
  label: string; // "سلايد 3"
  text: string;
  image?: Blob; // بتتحط لو السلايد صورة/رسمة مفيهاش نص
}

interface Chunk {
  text: string;
  from: string;
  to: string;
}

// ------------------------------- تحميل الأدوات -------------------------------

const scriptPromises: Record<string, Promise<void>> = {};

function loadScriptOnce(src: string): Promise<void> {
  if (scriptPromises[src]) return scriptPromises[src];
  scriptPromises[src] = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[data-nursawy-src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.nursawySrc = src;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('تعذر تحميل أداة قراءة الملفات من الإنترنت. اتأكد من النت وجرب تاني.'));
    document.head.appendChild(script);
  });
  return scriptPromises[src];
}

async function ensurePdfJs(): Promise<any> {
  if (window.pdfjsLib) return window.pdfjsLib;
  await loadScriptOnce(PDFJS_URL);
  if (!window.pdfjsLib) throw new Error('أداة قراءة PDF مش اتحملتش. جرب تحدّث الصفحة.');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
  return window.pdfjsLib;
}

async function ensureJSZip(): Promise<any> {
  if (window.JSZip) return window.JSZip;
  await loadScriptOnce(JSZIP_URL);
  if (!window.JSZip) throw new Error('أداة قراءة PowerPoint مش اتحملتش. جرب تحدّث الصفحة.');
  return window.JSZip;
}

// ------------------------------- قراءة ملف PDF -------------------------------

// بنجمع كلمات كل سطر مع بعض حسب ارتفاعها على الصفحة، عشان النص يطلع سطور
// مفهومة مش كلمات مبعترة.
function groupPdfTextItems(items: any[]): string {
  type Line = { y: number; height: number; parts: { x: number; str: string }[] };
  const lines: Line[] = [];

  for (const item of items) {
    const str = String(item?.str ?? '');
    if (!str.trim()) continue;
    const transform = item.transform || [1, 0, 0, 1, 0, 0];
    const y = Number(transform[5]) || 0;
    const x = Number(transform[4]) || 0;
    const height = Math.abs(Number(item.height) || Number(transform[3]) || 10);
    let line = lines.find((l) => Math.abs(l.y - y) <= Math.max(2, height * 0.4));
    if (!line) {
      line = { y, height, parts: [] };
      lines.push(line);
    }
    line.parts.push({ x, str });
  }

  lines.sort((a, b) => b.y - a.y);

  let out = '';
  let previousY: number | null = null;
  let previousHeight = 12;
  for (const line of lines) {
    const text = line.parts
      .sort((a, b) => a.x - b.x)
      .map((p) => p.str)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    if (previousY !== null) {
      const gap = previousY - line.y;
      if (gap > previousHeight * 1.9) out += '\n\n';
      else out += '\n';
    }
    out += text;
    previousY = line.y;
    previousHeight = line.height || 12;
  }
  return out.trim();
}

async function renderPdfPageToBlob(page: any): Promise<Blob | null> {
  try {
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(3, Math.max(1.2, 1500 / base.width));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: context, viewport }).promise;
    return await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85));
  } catch (error) {
    console.error('تعذر تحويل السلايد لصورة:', error);
    return null;
  }
}

// هل السلايد فيها صور/رسومات؟ (عشان منبعتش سلايد عنوانها قصير للذكاء الاصطناعي من غير داعي)
async function pdfPageHasImages(page: any, pdfjs: any): Promise<boolean> {
  try {
    const operatorList = await page.getOperatorList();
    const ops = pdfjs?.OPS || {};
    const imageOps = [
      ops.paintImageXObject,
      ops.paintInlineImageXObject,
      ops.paintImageMaskXObject,
      ops.paintJpegXObject,
      ops.paintImageXObjectRepeat,
    ].filter((value: any) => typeof value === 'number');
    if (imageOps.length === 0) return true;
    return (operatorList.fnArray || []).some((fn: number) => imageOps.includes(fn));
  } catch {
    return true;
  }
}

async function readPdfPages(
  file: File,
  onPage: (done: number, total: number) => void
): Promise<ExtractedPage[]> {
  const pdfjs = await ensurePdfJs();
  const data = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data }).promise;
  const pages: ExtractedPage[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    onPage(i, pdf.numPages);
    const page = await pdf.getPage(i);
    let text = '';
    try {
      const content = await page.getTextContent();
      text = groupPdfTextItems(content.items || []);
    } catch (error) {
      console.error('تعذر قراءة نص السلايد', i, error);
    }
    const page_: ExtractedPage = { label: `سلايد ${i}`, text };
    if (text.trim().length < SPARSE_TEXT_CHARS && (await pdfPageHasImages(page, pdfjs))) {
      const image = await renderPdfPageToBlob(page);
      if (image) page_.image = image;
    }
    pages.push(page_);
  }
  return pages;
}

// ----------------------------- قراءة ملف PowerPoint -----------------------------

function slideNumberFromPath(path: string): number {
  const match = path.match(/slide(\d+)\.xml$/);
  return match ? parseInt(match[1], 10) : 0;
}

function resolveMediaPath(slidePath: string, target: string): string {
  if (target.startsWith('/')) return target.replace(/^\//, '');
  const parts = slidePath.split('/');
  parts.pop();
  for (const piece of target.split('/')) {
    if (piece === '..') parts.pop();
    else if (piece !== '.' && piece !== '') parts.push(piece);
  }
  return parts.join('/');
}

async function readPptxPages(
  file: File,
  onPage: (done: number, total: number) => void
): Promise<ExtractedPage[]> {
  const JSZip = await ensureJSZip();
  let zip: any;
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer());
  } catch {
    throw new Error(
      'الملف ده مش PowerPoint حديث (pptx). لو صيغته ppt قديمة: افتحه واعمل Save As بصيغة pptx أو PDF وارفعه تاني.'
    );
  }

  const slidePaths = Object.keys(zip.files)
    .filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path))
    .sort((a, b) => slideNumberFromPath(a) - slideNumberFromPath(b));

  if (slidePaths.length === 0) {
    throw new Error('مفيش سلايدات جوه الملف ده. اتأكد إنه ملف PowerPoint فعلاً.');
  }

  const pages: ExtractedPage[] = [];
  for (let index = 0; index < slidePaths.length; index++) {
    onPage(index + 1, slidePaths.length);
    const slidePath = slidePaths[index];
    const label = `سلايد ${index + 1}`;
    const xml = await zip.file(slidePath).async('string');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');

    // نص السلايد: بنجمع كل باراجراف (a:p) وكل قطعة نص جواه (a:t)
    const paragraphs = Array.from(doc.getElementsByTagName('a:p'));
    const lines: string[] = [];
    for (const paragraph of paragraphs) {
      const pieces = Array.from(paragraph.getElementsByTagName('a:t')).map((node) => node.textContent || '');
      const line = pieces.join('').replace(/\s+/g, ' ').trim();
      if (line) lines.push(line);
    }
    let text = lines.join('\n');

    // صور السلايد (بتفيدنا لو السلايد صورة/رسمة)
    const fileName = slidePath.split('/').pop() as string;
    const relsPath = `ppt/slides/_rels/${fileName}.rels`;
    const images: Blob[] = [];
    const relsFile = zip.file(relsPath);
    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const relsDoc = new DOMParser().parseFromString(relsXml, 'application/xml');
      const relationships = Array.from(relsDoc.getElementsByTagName('Relationship'));
      for (const relationship of relationships) {
        const type = relationship.getAttribute('Type') || '';
        if (!type.includes('/image')) continue;
        const target = relationship.getAttribute('Target') || '';
        if (!target) continue;
        const mediaFile = zip.file(resolveMediaPath(slidePath, target));
        if (!mediaFile) continue;
        const blob: Blob = await mediaFile.async('blob');
        if (blob.size < 8000) continue; // أيقونات صغيرة مش مفيدة
        images.push(blob);
      }
    }

    const page: ExtractedPage = { label, text };
    if (text.trim().length < SPARSE_TEXT_CHARS && images.length > 0) {
      images.sort((a, b) => b.size - a.size);
      page.image = images[0];
    }
    pages.push(page);
  }
  return pages;
}

// ------------------------- قراءة سلايد صورة بالذكاء الاصطناعي -------------------------

function extractPuterText(response: any): string {
  if (typeof response === 'string') return response;
  const content = response?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    const joined = content
      .map((part: any) => (typeof part === 'string' ? part : part?.text || ''))
      .join(' ')
      .trim();
    if (joined) return joined;
  }
  if (typeof response?.toString === 'function') {
    const asString = response.toString();
    if (asString && asString !== '[object Object]') return asString;
  }
  return '';
}

// السلايد اللي مفيهاش نص (صورة أو رسمة): بنبعت الصورة لنموذج بيشوف الصور،
// ونطلب منه يطلع النص الإنجليزي اللي جواها. لو النموذج مش متاح، بنرجّع فاضي
// والمستخدم يقدر يكتب النص بإيده.
async function readSlideImageText(blob: Blob): Promise<string> {
  if (!window.puter?.ai?.chat) {
    throw new Error('خدمة الذكاء الاصطناعي لم يتم تحميلها بعد. يرجى تحديث الصفحة والمحاولة مرة أخرى.');
  }
  const file = new File([blob], 'slide.jpg', { type: blob.type || 'image/jpeg' });
  const prompt =
    'اقرأ كل النص الإنجليزي اللي في صورة السلايد دي واكتبه زي ما هو، سطر في كل مرة، ' +
    'من غير أي ترجمة ومن غير أي شرح أو تعليق. لو السلايد فيها رسمة أو جدول، ' +
    'اكتب العناوين والأرقام والمصطلحات اللي عليها كسطور قصيرة. لو مفيهاش نص خالص اكتب كلمة EMPTY وبس.';

  const attempts: (string | undefined)[] = [undefined, 'gpt-4o-mini', 'gemini-2.0-flash', 'claude-3-5-sonnet'];
  let lastError: any = null;
  for (const model of attempts) {
    try {
      const response = await window.puter.ai.chat(
        prompt,
        file,
        false,
        model ? { model } : undefined
      );
      const text = extractPuterText(response).trim();
      if (text && !/^empty$/i.test(text)) return text;
      if (text) return '';
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('مقدرتش أقرا السلايد دي.');
}

// ------------------------------ تعليمات الذكاء الاصطناعي ------------------------------

const SYSTEM_PROMPT = `أنت مدرّس تمريض مصري خبير، بتشرح لطالب تمريض مصري محاضراته اللي بالإنجليزي.

هتستلم نص سلايدات محاضرة. المطلوب: تحوّله لمادة مذاكرة، كل نقطة فيها تلات حاجات:

EN: النص الإنجليزي زي ما هو بالحرف (متغيّرش كلمة، متختصرش، متصلّحش أخطاء، ومتحوّلش النص لعربي).
AR: ترجمة عربية دقيقة وواضحة (فصحى بسيطة، والمصطلح الطبي يفضل زي ما هو أو جنبه بالعربي).
EX: شرح قصير باللهجة المصرية العامية، من جملة لجملتين، يقول معنى النقطة طبياً وليه مهمة في التمريض، ولو فيها رقم أو جرعة أو علامة خطرة يذكرها.

صيغة الرد إجباري بالشكل ده بالظبط، ومفيش أي كلام قبل أو بعد:

@@ سلايد 3
=== 1
EN: ...
AR: ...
EX: ...
=== 2
EN: ...
AR: ...
EX: ...

@@ سلايد 4
=== 1
EN: ...
AR: ...
EX: ...

قواعد لازم تلتزم بيها:
- قبل نقاط كل سلايد اكتب سطر @@ و بعده رقم السلايد زي ما جالك في النص.
- النقطة = جملة أو فكرة واحدة. السلايد اللي فيها 5 سطور مهمة تبقى 5 نقاط.
- ممنوع تسيب سطر إنجليزي مهم من غير نقطة، وممنوع تدمج سطرين في نقطة واحدة.
- العناوين (Titles) بتتحول لنقاط برضه.
- ممنوع JSON، وممنوع علامات \`\`\`، وممنوع أي تعليق منك على الشغل.
- لو السطر مش إنجليزي (عربي مثلاً): سيب EN زي ما هو، وحط AR نفس النص، وEX الشرح بالمصري.
- الاختصارات الطبية زي BP و IV و NPO و PPH: فكّها في EX.
- AR و EX قصيرين ومباشرين، من غير مقدمات ولا خاتمة.
- لو حاجة في النص مش مفهومة أو ناقصة، اكتبها في EN زي ما هي ووضّح في EX إنها محتاجة مراجعة من المحاضرة.`;

// بيحول رد الذكاء الاصطناعي لقائمة أقسام ونقاط. لو الرد جه بصيغة غريبة،
// بنرجّعه كنص واحد عشان مفيش حاجة تضيع.
function parseExplanation(raw: string, fallbackTitle: string): { sections: LectureSection[]; parsed: boolean } {
  const cleaned = raw.replace(/\r/g, '').replace(/```[a-zA-Z]*/g, '').trim();
  const lines = cleaned.split('\n');

  const sections: LectureSection[] = [];
  let current: LectureSection | null = null;
  let point: LecturePoint | null = null;
  let field: 'en' | 'ar' | 'ex' | null = null;

  const flushPoint = () => {
    if (point && (point.en || point.ar || point.ex)) {
      if (!current) current = { title: fallbackTitle, points: [] };
      current.points.push(point);
    }
    point = null;
    field = null;
  };

  const flushSection = () => {
    flushPoint();
    if (current && current.points.length > 0) sections.push(current);
    current = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // سطر عنوان سلايد: @@ سلايد 3
    const sectionMatch = line.match(/^@{1,3}\s*(.+)$/);
    if (sectionMatch) {
      flushSection();
      current = { title: sectionMatch[1].trim(), points: [] };
      continue;
    }

    // سطر بداية نقطة جديدة: === 2
    if (/^=+\s*\d*\s*$/.test(line)) {
      flushPoint();
      continue;
    }

    const enMatch = line.match(/^(?:EN|ENG|ENGLISH|إنجليزي)\s*[:：\-]\s*(.*)$/i);
    if (enMatch) {
      if (point && point.en) flushPoint();
      if (!point) point = { en: '', ar: '', ex: '' };
      field = 'en';
      point.en = enMatch[1].trim();
      continue;
    }

    const arMatch = line.match(/^(?:AR|ARA|ARABIC|عربي|عربى|ترجمة|الترجمة)\s*[:：\-]\s*(.*)$/i);
    if (arMatch) {
      if (!point) point = { en: '', ar: '', ex: '' };
      field = 'ar';
      point.ar = arMatch[1].trim();
      continue;
    }

    const exMatch = line.match(/^(?:EX|EXP|EXPL|EXPLAIN|EXPLANATION|شرح|الشرح|بالمصري|تفسير)\s*[:：\-]\s*(.*)$/i);
    if (exMatch) {
      if (!point) point = { en: '', ar: '', ex: '' };
      field = 'ex';
      point.ex = exMatch[1].trim();
      continue;
    }

    // كلام مكمّل للسطر اللي فات
    if (point && field) {
      point[field] = `${point[field]} ${line}`.trim();
    }
  }

  flushSection();

  if (sections.length === 0) {
    return {
      sections: [{ title: fallbackTitle, points: [{ en: '', ar: '', ex: cleaned }] }],
      parsed: false,
    };
  }
  return { sections, parsed: true };
}

// بنقسّم السلايدات لأجزاء صغيرة، عشان المحاضرة الطويلة متتعبش الذكاء الاصطناعي
// وميضيعش جزء من النص.
// سلايد واحدة ممكن يكون فيها نص أطول من الحد، فبنقسّمها هي نفسها على أكتر من جزء
function splitLongText(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const out: string[] = [];
  let buffer = '';
  for (const line of text.split('\n')) {
    if (line.length > maxChars) {
      if (buffer.trim()) {
        out.push(buffer.trim());
        buffer = '';
      }
      for (let start = 0; start < line.length; start += maxChars) {
        out.push(line.slice(start, start + maxChars).trim());
      }
      continue;
    }
    if (buffer.length + line.length + 1 > maxChars && buffer.trim()) {
      out.push(buffer.trim());
      buffer = '';
    }
    buffer += `${line}\n`;
  }
  if (buffer.trim()) out.push(buffer.trim());
  return out.filter(Boolean);
}

function buildChunks(
  pages: ExtractedPage[],
  maxChars: number = CHUNK_MAX_CHARS,
  maxPages: number = CHUNK_MAX_PAGES
): Chunk[] {
  const chunks: Chunk[] = [];
  let buffer: string[] = [];
  let chars = 0;
  let from = '';
  let to = '';

  const flush = () => {
    if (buffer.length === 0) return;
    chunks.push({ text: buffer.join('\n\n'), from, to });
    buffer = [];
    chars = 0;
  };

  for (const page of pages) {
    const body = page.text.trim() || '(السلايد دي صورة أو رسمة من غير نص)';
    for (const segment of splitLongText(body, maxChars - 200)) {
      const block = `--- ${page.label} ---\n${segment}`;
      if (buffer.length > 0 && (chars + block.length > maxChars || buffer.length >= maxPages)) {
        flush();
      }
      if (buffer.length === 0) from = page.label;
      to = page.label;
      buffer.push(block);
      chars += block.length;
    }
  }
  flush();
  return chunks;
}

async function explainChunk(chunk: Chunk): Promise<{ sections: LectureSection[]; parsed: boolean }> {
  const userPrompt = `نص المحاضرة (${chunk.from} إلى ${chunk.to}):\n\n${chunk.text}`;
  const raw = await askPuterAI(SYSTEM_PROMPT, userPrompt, false);
  return parseExplanation(raw, `${chunk.from} - ${chunk.to}`);
}
// ------------------------------- تحميل النتيجة PDF -------------------------------
// مش بنستخدم أي مكتبة PDF مدفوعة: بنجهز نسخة مطبوعة من الشرح (صفحات A4 جاهزة،
// كل صفحة بارتفاع ورقة بالظبط وفيها رقم صفحتها)، وبعدين نفتح نافذة الطباعة في
// المتصفح ونختار "حفظ كـ PDF". النتيجة بتفضل نص حقيقي (ينفع يتظلل ويتنسخ) والحروف
// العربية طالعة صح لأن المتصفح هو اللي بيرسمها.

const MM_TO_PX = 96 / 25.4;
const PAGE_USABLE_PX = 248 * MM_TO_PX; // مساحة آمنة للكتابة جوه صفحة A4
const UNIT_GAP_PX = 6;

const PRINT_STYLES = `
.nursawy-print-root {
  position: fixed; top: 0; left: -10000px; width: 210mm;
  background: #fff; color: #111827; direction: rtl;
  font-family: 'Tajawal', 'Segoe UI', sans-serif; z-index: -1;
}
.nursawy-print-root .nlp-page {
  position: relative; width: 210mm; height: 297mm; box-sizing: border-box;
  padding: 14mm 14mm 18mm; background: #fff; color: #111827; overflow: hidden;
  page-break-after: always; break-after: page;
}
.nursawy-print-root .nlp-page:last-child { page-break-after: auto; break-after: auto; }
.nursawy-print-root .nlp-cover { border-bottom: 0.6mm solid #ddd6fe; padding-bottom: 4mm; margin-bottom: 4mm; }
.nursawy-print-root .nlp-title { font-size: 21pt; font-weight: 800; color: #4c1d95; margin: 0 0 2mm; line-height: 1.35; }
.nursawy-print-root .nlp-meta { font-size: 9pt; color: #4b5563; margin: 0 0 2mm; }
.nursawy-print-root .nlp-note { font-size: 8pt; color: #6b7280; margin: 0; }
.nursawy-print-root .nlp-runhead {
  display: flex; justify-content: space-between; gap: 4mm; font-size: 8pt; color: #6b7280;
  border-bottom: 0.3mm solid #e5e7eb; padding-bottom: 1.5mm; margin-bottom: 3mm;
}
.nursawy-print-root .nlp-sec {
  margin: 4mm 0 2.5mm; padding: 1.5mm 3mm; background: #f3e8ff; color: #5b21b6;
  border-radius: 1.5mm; font-size: 10pt; font-weight: 700;
}
.nursawy-print-root .nlp-fld { border-right: 0.8mm solid #ede9fe; padding-right: 2.5mm; }
.nursawy-print-root .nlp-num {
  display: inline-block; font-size: 8pt; font-weight: 700; color: #7c3aed;
  background: #f5f3ff; border-radius: 1mm; padding: 0 1.4mm; margin-left: 1.5mm;
}
.nursawy-print-root .nlp-en {
  direction: ltr; text-align: left; font-size: 9.5pt; font-weight: 600;
  color: #0f172a; line-height: 1.5; margin: 0 0 1mm;
}
.nursawy-print-root .nlp-ar { font-size: 10.5pt; color: #111827; line-height: 1.7; margin: 0 0 1.2mm; }
.nursawy-print-root .nlp-ex {
  font-size: 9.5pt; color: #065f46; background: #ecfdf5; border-radius: 1.5mm;
  padding: 1.2mm 2mm; line-height: 1.65; margin: 0 0 3.5mm;
}
.nursawy-print-root .nlp-small .nlp-en { font-size: 8pt; }
.nursawy-print-root .nlp-small .nlp-ar { font-size: 8.5pt; }
.nursawy-print-root .nlp-small .nlp-ex { font-size: 8pt; }
.nursawy-print-root .nlp-foot {
  position: absolute; bottom: 8mm; left: 14mm; right: 14mm; text-align: center;
  font-size: 8pt; color: #6b7280; border-top: 0.3mm solid #e5e7eb; padding-top: 1.5mm;
}
.nursawy-print-root .nlp-measure { position: absolute; top: 0; left: 0; width: 182mm; visibility: hidden; }
@media print {
  @page { size: A4; margin: 0; }
  html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
  body > #root { display: none !important; }
  .nursawy-print-root { position: static !important; left: auto !important; width: auto !important; z-index: auto !important; }
}
`;

type PrintUnit =
  | { kind: 'cover'; title: string; meta: string; note: string }
  | { kind: 'section'; text: string }
  | { kind: 'point'; field: 'en' | 'ar' | 'ex'; text: string; num: number; small?: boolean };

// النقطة الواحدة بتتجمّع مع بعضها (إنجليزي + ترجمة + شرح) عشان متتقطّعش على صفحتين
type PrintGroup =
  | { kind: 'cover'; unit: PrintUnit }
  | { kind: 'section'; unit: PrintUnit }
  | { kind: 'point'; units: PrintUnit[] };

function buildGroups(doc: LectureDoc): PrintGroup[] {
  const groups: PrintGroup[] = [];
  const totalPoints = doc.sections.reduce((sum, section) => sum + section.points.length, 0);
  groups.push({
    kind: 'cover',
    unit: {
      kind: 'cover',
      title: doc.fileName.replace(/\.(pdf|pptx|ppt|docx?|txt)$/i, ''),
      meta: `${doc.sections.length} قسم • ${totalPoints} نقطة • ${new Date(doc.createdAt).toLocaleDateString('ar-EG')}`,
      note: 'مادة مذاكرة مساعدة (إنجليزي + ترجمة عربية + شرح بالمصري) — راجع المحاضرة الأصلية دايماً.',
    },
  });
  for (const section of doc.sections) {
    groups.push({ kind: 'section', unit: { kind: 'section', text: section.title } });
    section.points.forEach((point, index) => {
      const num = index + 1;
      const units: PrintUnit[] = [];
      if (point.en.trim()) units.push({ kind: 'point', field: 'en', text: point.en.trim(), num });
      if (point.ar.trim()) units.push({ kind: 'point', field: 'ar', text: point.ar.trim(), num });
      if (point.ex.trim()) units.push({ kind: 'point', field: 'ex', text: point.ex.trim(), num });
      if (units.length > 0) groups.push({ kind: 'point', units });
    });
  }
  return groups;
}

function buildPrintNode(unit: PrintUnit): HTMLElement {
  if (unit.kind === 'cover') {
    const wrap = document.createElement('div');
    wrap.className = 'nlp-cover';
    const title = document.createElement('h1');
    title.className = 'nlp-title';
    title.textContent = unit.title;
    const meta = document.createElement('p');
    meta.className = 'nlp-meta';
    meta.textContent = unit.meta;
    const note = document.createElement('p');
    note.className = 'nlp-note';
    note.textContent = unit.note;
    wrap.append(title, meta, note);
    return wrap;
  }

  if (unit.kind === 'section') {
    const section = document.createElement('div');
    section.className = 'nlp-sec';
    section.textContent = unit.text;
    return section;
  }

  const block = document.createElement('div');
  block.className = 'nlp-fld';
  if (unit.small) block.classList.add('nlp-small');
  if (unit.field === 'en') {
    const text = document.createElement('p');
    text.className = 'nlp-en';
    const number = document.createElement('span');
    number.className = 'nlp-num';
    number.textContent = String(unit.num);
    text.append(number, document.createTextNode(' ' + unit.text));
    block.appendChild(text);
    return block;
  }
  const text = document.createElement('p');
  text.className = unit.field === 'ar' ? 'nlp-ar' : 'nlp-ex';
  text.textContent = unit.text;
  block.appendChild(text);
  return block;
}

function splitUnitText(text: string): [string, string] | null {
  const parts = text.match(/[^.!?؟\n]+[.!?؟]*\s*/g);
  if (!parts || parts.length < 2) return null;
  const half = Math.ceil(parts.length / 2);
  const first = parts.slice(0, half).join('').trim();
  const second = parts.slice(half).join('').trim();
  if (!first || !second) return null;
  return [first, second];
}

// بترتب المحتوى على صفحات A4 بالظبط، وبتحسب رقم كل صفحة من الإجمالي.
function paginateToPages(root: HTMLElement, doc: LectureDoc): number {
  root.textContent = '';

  const measure = document.createElement('div');
  measure.className = 'nlp-measure';
  root.appendChild(measure);

  const measureUnit = (unit: PrintUnit): number => {
    const node = buildPrintNode(unit);
    measure.appendChild(node);
    const height = node.getBoundingClientRect().height;
    measure.removeChild(node);
    return height + UNIT_GAP_PX;
  };

  const groups = buildGroups(doc);
  const pages: PrintUnit[][] = [[]];
  let used = 0;

  const push = (unit: PrintUnit, height: number) => {
    pages[pages.length - 1].push(unit);
    used += height;
  };
  const newPage = () => {
    pages.push([]);
    used = 0;
  };

  // بنحط عنصر واحد. لو مش داخل في الباقي، بنقسّم نصه لو ينفع، وإلا ننقله لصفحة جديدة.
  const placeUnit = (unit: PrintUnit): PrintUnit | null => {
    const height = measureUnit(unit);
    // عنوان سلايد لازم يبقى مع أول نقطة تحته، مش لوحده آخر الصفحة
    const needed = unit.kind === 'section' ? height + 90 : height;
    const remaining = PAGE_USABLE_PX - used;

    if (needed <= remaining) {
      push(unit, height);
      return null;
    }

    if (remaining > PAGE_USABLE_PX * 0.18 && unit.kind !== 'cover') {
      const split = splitUnitText(unit.text);
      if (split) {
        const firstPart: PrintUnit = { ...unit, text: split[0] } as PrintUnit;
        const firstHeight = measureUnit(firstPart);
        if (firstHeight <= remaining) {
          push(firstPart, firstHeight);
          newPage();
          return { ...unit, text: split[1] } as PrintUnit;
        }
      }
    }

    if (used === 0) {
      // عنصر واحد أطول من صفحة كاملة ومش بينقسم: نصغّر خطه شوية عشان يبان كله
      push({ ...unit, small: true } as PrintUnit, height);
      newPage();
      return null;
    }

    newPage();
    return unit;
  };

  for (const group of groups) {
    const groupUnits = group.kind === 'point' ? group.units : [group.unit];
    const heights = groupUnits.map(measureUnit);
    const total = heights.reduce((sum, height) => sum + height, 0);
    const gap = group.kind === 'section' ? 90 : 0;

    // النقطة كلها (إنجليزي + عربي + شرح) تدخل مع بعض
    if (total + gap <= PAGE_USABLE_PX - used) {
      groupUnits.forEach((unit, index) => push(unit, heights[index]));
      continue;
    }
    if (used > 0 && total <= PAGE_USABLE_PX) {
      newPage();
      groupUnits.forEach((unit, index) => push(unit, heights[index]));
      continue;
    }

    // النقطة أطول من صفحة، أو العنوان مش لاقي مكان: بنحطها عنصر عنصر
    let pending: PrintUnit[] = [...groupUnits];
    let guard = 0;
    while (pending.length > 0 && guard < 40) {
      guard += 1;
      const unit = pending[0];
      const leftover = placeUnit(unit);
      pending.shift();
      if (leftover) pending.unshift(leftover);
    }
  }

  if (pages.length > 1 && pages[pages.length - 1].length === 0) pages.pop();
  const total = pages.length;

  pages.forEach((pageUnits, index) => {
    const page = document.createElement('div');
    page.className = 'nlp-page';
    if (index > 0) {
      const head = document.createElement('div');
      head.className = 'nlp-runhead';
      const right = document.createElement('span');
      right.textContent = doc.fileName;
      const left = document.createElement('span');
      left.textContent = 'مادة مذاكرة — Nursawy';
      head.append(right, left);
      page.appendChild(head);
    }
    pageUnits.forEach((unit) => page.appendChild(buildPrintNode(unit)));
    const foot = document.createElement('div');
    foot.className = 'nlp-foot';
    foot.textContent = `صفحة ${index + 1} من ${total}`;
    page.appendChild(foot);
    root.appendChild(page);
  });

  return total;
}

// ------------------------------- أدوات صغيرة -------------------------------

const STORAGE_KEY = 'nursawy_lecture_explainer_v1';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// بنقسّم النص لجمل قصيرة، عشان الصوت يقرا جملة جملة (أسهل في الإيقاف والاستكمال).
function splitSentences(text: string): string[] {
  const parts = text.match(/[^.!?؟\n]+[.!?؟]*/g) || [];
  const out: string[] = [];
  let buffer = '';
  for (const part of parts) {
    const clean = part.trim();
    if (!clean) continue;
    buffer = buffer ? `${buffer} ${clean}` : clean;
    if (buffer.length > 160) {
      out.push(buffer);
      buffer = '';
    }
  }
  if (buffer) out.push(buffer);
  return out;
}

// عنوان المحاضرة الافتراضي: اسم الملف من غير الامتداد لو اسمه واضح،
// وإلا اسم عام — عشان ميطبعش حاجة زي "pph bu" في أول كل صفحة.
const FALLBACK_TITLE = 'ملخص المحاضرة';

function defaultPdfTitle(fileName: string): string {
  const base = (fileName || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const letters = base.replace(/[^\p{L}]/gu, '');
  if (base.length < 12 || letters.length < 8) return FALLBACK_TITLE;
  return base;
}

// نص ملصوق بإيده (مش ملف): بنقسمه لأجزاء عشان ينفع يتبعت للذكاء الاصطناعي على دفعات.
function pagesFromPastedText(text: string): ExtractedPage[] {
  const lines = text.split('\n');
  const pages: ExtractedPage[] = [];
  let buffer: string[] = [];
  let chars = 0;
  const flush = () => {
    if (buffer.length === 0) return;
    pages.push({ label: `جزء ${pages.length + 1}`, text: buffer.join('\n').trim() });
    buffer = [];
    chars = 0;
  };
  for (const line of lines) {
    buffer.push(line);
    chars += line.length + 1;
    if (chars > 1800) flush();
  }
  flush();
  return pages.filter((page) => page.text.length > 0);
}

// ================================= المكوّن =================================

export const LectureExplainerSection: React.FC = () => {
  const [fileName, setFileName] = useState('');
  const [pages, setPages] = useState<ExtractedPage[]>([]);
  const [sections, setSections] = useState<LectureSection[]>([]);
  const [createdAt, setCreatedAt] = useState('');
  const [stage, setStage] = useState<'idle' | 'reading' | 'ready' | 'explaining' | 'done'>('idle');
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [pastedText, setPastedText] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [pageCount, setPageCount] = useState(0);
  const [pdfTitle, setPdfTitle] = useState('');
  const [rangeFrom, setRangeFrom] = useState('1');
  const [rangeTo, setRangeTo] = useState('');

  // حالة الصوت
  const [speakingPoint, setSpeakingPoint] = useState<number | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const printRootRef = useRef<HTMLDivElement | null>(null);
  const cancelledRef = useRef(false);
  const utterIndexRef = useRef(0);
  const pausedAtRef = useRef<number | null>(null);
  const speakAtRef = useRef<(index: number) => void>(() => {});

  const flatPoints = useMemo(() => sections.flatMap((section) => section.points), [sections]);

  // كل جملة من الترجمة والشرح بقت عنصر في طابور الصوت، وكل عنصر عارف هو تابع لنقطة رقم كام
  const utterQueue = useMemo(() => {
    const list: { pointIndex: number; text: string }[] = [];
    flatPoints.forEach((point, index) => {
      const full = [point.ar, point.ex].filter((part) => part && part.trim()).join(' . ');
      splitSentences(full).forEach((sentence) => list.push({ pointIndex: index, text: sentence }));
    });
    return list;
  }, [flatPoints]);

  // صوت عربي لو الجهاز فيه واحد (مصري الأول، وبعده سعودي، وبعده أي عربي)
  const arabicVoice = useMemo(() => {
    const arabic = voices.filter((voice) => (voice.lang || '').toLowerCase().startsWith('ar'));
    return (
      arabic.find((voice) => /ar[-_]eg/i.test(voice.lang)) ||
      arabic.find((voice) => /ar[-_]sa/i.test(voice.lang)) ||
      arabic[0] ||
      null
    );
  }, [voices]);

  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const loadVoices = () => setVoices(synth.getVoices() || []);
    loadVoices();
    synth.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, []);

  // نسخة الطباعة بتتعمل مرة واحدة وبتفضل بره الشاشة، وبتظهر بس وقت الطباعة
  useEffect(() => {
    const root = document.createElement('div');
    root.className = 'nursawy-print-root';
    document.body.appendChild(root);
    printRootRef.current = root;

    const style = document.createElement('style');
    style.id = 'nursawy-lecture-print-style';
    style.textContent = PRINT_STYLES;
    document.head.appendChild(style);

    return () => {
      window.speechSynthesis?.cancel();
      root.remove();
      style.remove();
      printRootRef.current = null;
    };
  }, []);

  // بنجهز صفحات الـ PDF كل ما الشرح يتغير، عشان نعرف نقول للمستخدم عدد الصفحات
  useEffect(() => {
    const root = printRootRef.current;
    if (!root) return;
    if (sections.length === 0) {
      root.textContent = '';
      setPageCount(0);
      return;
    }
    let active = true;
    (async () => {
      try {
        await (document as any).fonts?.ready;
      } catch {
        /* مش مشكلة */
      }
      if (!active) return;
      const total = paginateToPages(root, {
        fileName: pdfTitle.trim() || FALLBACK_TITLE,
        createdAt: createdAt || new Date().toISOString(),
        sections,
      });
      if (active) setPageCount(total);
    })();
    return () => {
      active = false;
    };
  }, [sections, fileName, createdAt, pdfTitle]);

  // بنسترجع آخر شرح من الجهاز لو الصفحة اتعملها تحديث
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved) as LectureDoc;
      if (parsed?.sections?.length) {
        setFileName(parsed.fileName || 'محاضرة');
        setPdfTitle(defaultPdfTitle(parsed.fileName || ''));
        setCreatedAt(parsed.createdAt || new Date().toISOString());
        setSections(parsed.sections);
        setStage('done');
      }
    } catch {
      /* مفيش حاجة محفوظة */
    }
  }, []);

  useEffect(() => {
    if (stage !== 'done' || sections.length === 0) return;
    try {
      const doc: LectureDoc = {
        fileName: fileName || 'محاضرة',
        createdAt: createdAt || new Date().toISOString(),
        sections,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
    } catch {
      /* لو الذاكرة اتملت، مش مشكلة */
    }
  }, [sections, stage, fileName, createdAt]);

  // ------------------------------- قراءة الملف -------------------------------

  const handleFile = useCallback(async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.pptx')) {
      setError('الملف لازم يكون PDF أو PowerPoint بصيغة pptx.');
      return;
    }
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
    setSpeakingPoint(null);
    setError(null);
    setWarnings([]);
    setSections([]);
    setPages([]);
    setFileName(file.name);
    setStage('reading');
    setProgress({ done: 0, total: 0, label: 'بنفتح الملف...' });

    try {
      const reader = lower.endsWith('.pdf') ? readPdfPages : readPptxPages;
      const extracted = await reader(file, (done, total) =>
        setProgress({ done, total, label: 'بنقرا السلايدات' })
      );

      const filled: ExtractedPage[] = [];
      const notes: string[] = [];
      for (let index = 0; index < extracted.length; index++) {
        const page = extracted[index];
        const needsVision = page.image && page.text.trim().length < SPARSE_TEXT_CHARS;
        if (needsVision && page.image) {
          setProgress({
            done: index + 1,
            total: extracted.length,
            label: `بنقرا نص السلايد اللي فيها صور (${page.label})`,
          });
          try {
            const visionText = await readSlideImageText(page.image);
            if (visionText.trim()) filled.push({ ...page, text: visionText.trim() });
            else {
              filled.push(page);
              notes.push(`${page.label} فيها صورة بس مفيهاش نص واضح.`);
            }
          } catch {
            filled.push(page);
            notes.push(`${page.label} فيها صورة ومقدرتش أقرا اللي فيها. لو مهمة، اكتب نصها بإيدك في خانة "الصق النص".`);
          }
        } else {
          filled.push(page);
        }
      }

      const withText = filled.filter((page) => page.text.trim().length > 0);
      if (withText.length === 0) {
        throw new Error('مقدرتش أطلع أي نص من الملف ده. لو المحاضرة صور بس، جرّب تحوّلها PDF من الكمبيوتر أو الصق النص.');
      }
      setPages(filled);
      setPdfTitle(defaultPdfTitle(file.name));
      setWarnings(notes);
      setRangeFrom('1');
      setRangeTo(String(withText.length));
      setStage('ready');
      setProgress(null);
    } catch (err: any) {
      console.error(err);
      setError(err?.message || 'حصل خطأ وأنا بقرا الملف.');
      setStage('idle');
      setProgress(null);
    }
  }, []);

  const handlePasted = () => {
    const pagesFromText = pagesFromPastedText(pastedText);
    if (pagesFromText.length === 0) {
      setError('الصق نص المحاضرة الأول.');
      return;
    }
    setError(null);
    setWarnings([]);
    setSections([]);
    setFileName('محاضرة ملصوقة');
    setPdfTitle(FALLBACK_TITLE);
    setPages(pagesFromText);
    setRangeFrom('1');
    setRangeTo(String(pagesFromText.length));
    setStage('ready');
  };

  // ------------------------------- الشرح بالذكاء الاصطناعي -------------------------------

  const startExplanation = async () => {
    const usablePages = pages.filter((page) => page.text.trim().length > 0);
    const from = Math.max(1, parseInt(rangeFrom, 10) || 1);
    const to = Math.min(usablePages.length, parseInt(rangeTo, 10) || usablePages.length);
    const selected = usablePages.slice(from - 1, Math.max(from, to));
    const chunks = buildChunks(selected);
    if (chunks.length === 0) {
      setError('مفيش نص في السلايدات اللي اخترتها.');
      return;
    }

    cancelledRef.current = false;
    setError(null);
    setWarnings([]);
    setSections([]);
    setStage('explaining');
    setProgress({ done: 0, total: chunks.length, label: `بنشرح ${chunks[0].from} → ${chunks[0].to}` });

    const collected: LectureSection[] = [];
    const problems: string[] = [];

    for (let index = 0; index < chunks.length; index++) {
      if (cancelledRef.current) break;
      const chunk = chunks[index];
      setProgress({
        done: index,
        total: chunks.length,
        label: `بنشرح ${chunk.from} → ${chunk.to} (${index + 1} من ${chunks.length})`,
      });

      let result: { sections: LectureSection[]; parsed: boolean } | null = null;
      for (let attempt = 0; attempt < 2 && !result; attempt++) {
        try {
          result = await explainChunk(chunk);
        } catch (err: any) {
          if (attempt === 1) {
            problems.push(`${chunk.from} → ${chunk.to}: ${err?.message || 'الذكاء الاصطناعي مردش.'}`);
          } else {
            await sleep(1500);
          }
        }
      }

      if (result) {
        collected.push(...result.sections);
        if (!result.parsed) {
          problems.push(`${chunk.from} → ${chunk.to}: الرد جه بصيغة مختلفة، فبنعرضه زي ما هو.`);
        }
        setSections([...collected]);
      }
    }

    setProgress(null);
    setStage(collected.length > 0 ? 'done' : 'ready');
    setCreatedAt(new Date().toISOString());
    setWarnings(problems);
    if (collected.length === 0 && problems.length === 0) {
      setError('الذكاء الاصطناعي مرجّعش أي نتيجة. جرب تاني.');
    }
  };

  // ------------------------------- الصوت -------------------------------

  const speakAt = useCallback(
    (index: number) => {
      const synth = window.speechSynthesis;
      if (!synth) {
        setError('المتصفح ده مش بيدعم القراءة الصوتية.');
        return;
      }
      if (index >= utterQueue.length) {
        setIsSpeaking(false);
        setIsPaused(false);
        setSpeakingPoint(null);
        return;
      }
      const item = utterQueue[index];
      utterIndexRef.current = index;
      const utterance = new SpeechSynthesisUtterance(item.text);
      if (arabicVoice) utterance.voice = arabicVoice;
      utterance.lang = arabicVoice?.lang || 'ar-EG';
      utterance.rate = 0.95;
      utterance.onend = () => {
        if (!cancelledRef.current) speakAtRef.current(index + 1);
      };
      utterance.onerror = () => {
        if (!cancelledRef.current) speakAtRef.current(index + 1);
      };
      setSpeakingPoint(item.pointIndex);
      setIsSpeaking(true);
      setIsPaused(false);
      synth.speak(utterance);
    },
    [utterQueue, arabicVoice]
  );

  useEffect(() => {
    speakAtRef.current = speakAt;
  }, [speakAt]);

  const startPlayback = (pointIndex: number) => {
    const synth = window.speechSynthesis;
    if (!synth) {
      setError('المتصفح ده مش بيدعم القراءة الصوتية.');
      return;
    }
    cancelledRef.current = false;
    pausedAtRef.current = null;
    synth.cancel();
    let start = utterQueue.findIndex((item) => item.pointIndex === pointIndex);
    if (start < 0) start = 0;
    // بنستنى لحظة صغيرة بعد الإلغاء (بعض المتصفحات بتحتاج كده)
    setTimeout(() => speakAtRef.current(start), 80);
  };

  const togglePlayback = () => {
    if (isSpeaking && !isPaused) {
      const synth = window.speechSynthesis;
      if (!synth) return;
      synth.pause();
      setIsPaused(true);
      pausedAtRef.current = utterIndexRef.current;
      // لو المتصفح ماعندوش إيقاف مؤقت حقيقي، بنلغي ونفتكر مكاننا ونكمل من نفس الجملة
      setTimeout(() => {
        if (synth.speaking && !synth.paused) {
          synth.cancel();
        }
      }, 250);
      return;
    }
    if (isSpeaking && isPaused) {
      const synth = window.speechSynthesis;
      if (synth && synth.paused && synth.speaking) {
        synth.resume();
        setIsPaused(false);
        return;
      }
      cancelledRef.current = false;
      const resumeAt = pausedAtRef.current ?? utterIndexRef.current;
      speakAtRef.current(resumeAt);
      return;
    }
    startPlayback(speakingPoint ?? 0);
  };

  const stopPlayback = () => {
    cancelledRef.current = true;
    pausedAtRef.current = null;
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
    setIsPaused(false);
    setSpeakingPoint(null);
  };

  useEffect(() => {
    if (speakingPoint === null) return;
    const element = document.querySelector(`[data-lecture-point="${speakingPoint}"]`);
    if (!element) return;
    const rect = element.getBoundingClientRect();
    if (rect.top < 140 || rect.bottom > window.innerHeight - 80) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [speakingPoint]);

  // ------------------------------- تحميل PDF -------------------------------

  const handleExportPdf = async () => {
    if (sections.length === 0) return;
    stopPlayback();
    try {
      await (document as any).fonts?.ready;
    } catch {
      /* مش مشكلة */
    }
    const root = printRootRef.current;
    if (root) {
      const total = paginateToPages(root, {
        fileName: pdfTitle.trim() || FALLBACK_TITLE,
        createdAt: createdAt || new Date().toISOString(),
        sections,
      });
      setPageCount(total);
    }
    setTimeout(() => window.print(), 120);
  };

  const clearAll = () => {
    stopPlayback();
    setSections([]);
    setPages([]);
    setFileName('');
    setCreatedAt('');
    setStage('idle');
    setError(null);
    setWarnings([]);
    setPageCount(0);
    setPastedText('');
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* مش مشكلة */
    }
    if (printRootRef.current) printRootRef.current.textContent = '';
  };

  // ------------------------------- الشكل -------------------------------

  const totalPoints = flatPoints.length;
  const hasResults = sections.length > 0;

  let runningPointNumber = 0;

  return (
    <div className="space-y-6 dir-rtl pb-16">
      {/* العنوان */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-cyan-400 font-bold text-sm">
          <BookOpen className="w-5 h-5" />
          <span>من محاضرة لمادة مذاكرة</span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-black text-white">اشرح لي المحاضرة 📚</h2>
        <p className="text-slate-400 text-sm leading-relaxed">
          ارفع محاضرة PDF أو PowerPoint، وهيطلع لك كل نقطة بالإنجليزي زي ما هي، وتحتها الترجمة العربية،
          وتحتها شرح بالمصري. بعد كده تنزّل الشرح PDF أو تسمعه بصوت جهازك.
        </p>

        {/* زرار الكويزات: بيفتح موقع الكويز بتاعه في تاب جديد (مفيش أي توليد أسئلة هنا) */}
        <a
          href={QUIZ_SITE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white text-xs font-bold shadow-lg shadow-amber-500/20 cursor-pointer transition-all"
        >
          <ListChecks className="w-4 h-4" />
          الكويزات
          <ExternalLink className="w-3 h-3 opacity-80" />
        </a>
      </div>

      {/* رسالة خطأ */}
      {error && (
        <div className="flex items-start gap-3 bg-red-950/30 border border-red-500/30 rounded-2xl p-4">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <p className="text-sm text-red-200 leading-relaxed flex-1">{error}</p>
          <button onClick={() => setError(null)} className="text-red-300 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* تنبيهات (سلايدات صور مش مقروءة، أجزاء فشلت...) */}
      {warnings.length > 0 && (
        <div className="bg-amber-950/20 border border-amber-500/30 rounded-2xl p-4 space-y-1.5">
          <p className="text-xs font-bold text-amber-300">في حاجات محتاجة انتباهك:</p>
          {warnings.map((warning, index) => (
            <p key={index} className="text-[12px] text-amber-200/90 leading-relaxed">
              • {warning}
            </p>
          ))}
        </div>
      )}

      {/* رفع الملف */}
      {(stage === 'idle' || stage === 'reading') && (
        <div className="bg-slate-900/90 border border-purple-500/30 rounded-2xl p-4 sm:p-6 shadow-xl shadow-purple-950/20 space-y-4">
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') fileInputRef.current?.click();
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              const file = event.dataTransfer?.files?.[0];
              if (file) handleFile(file);
            }}
            className={`w-full rounded-2xl border-2 border-dashed p-6 sm:p-10 text-center transition-all cursor-pointer ${
              dragOver
                ? 'border-cyan-400 bg-cyan-500/10'
                : 'border-purple-500/40 bg-slate-950/40 hover:border-cyan-400/60 hover:bg-slate-900/60'
            }`}
          >
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-purple-600 to-cyan-500 p-[2px] shadow-lg shadow-purple-500/30">
              <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center text-cyan-300">
                <Upload className="w-6 h-6" />
              </div>
            </div>
            <p className="mt-3 font-bold text-white text-sm sm:text-base">
              اسحب ملف المحاضرة هنا، أو دوس تختار ملف
            </p>
            <p className="text-xs text-slate-400 mt-1">
              PDF أو PowerPoint (pptx) — ولو السلايدات صور بس، هنحاول نقرا اللي فيها
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) handleFile(file);
              }}
            />
          </div>

          {stage === 'reading' && progress && (
            <ProgressBar done={progress.done} total={progress.total} label={progress.label} />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowPaste((value) => !value)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold hover:bg-slate-700 cursor-pointer transition-all"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              أو الصق نص المحاضرة
            </button>
          </div>

          {showPaste && (
            <div className="space-y-2">
              <textarea
                value={pastedText}
                onChange={(event) => setPastedText(event.target.value)}
                placeholder="الصق هنا نص السلايدات (إنجليزي)، كل سطر في سطر..."
                dir="auto"
                className="w-full h-40 rounded-xl bg-slate-950 border border-slate-700 p-3 text-sm text-slate-100 outline-none focus:border-cyan-500/60"
              />
              <button
                onClick={handlePasted}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer transition-all"
              >
                <Sparkles className="w-3.5 h-3.5" />
                اشرح النص ده
              </button>
            </div>
          )}

          <p className="text-[11px] text-slate-500 leading-relaxed">
            الشرح بيتم بالذكاء الاصطناعي عن طريق Puter (زي باقي أقسام الموقع) — لو ظهرت نافذة تسجيل دخول
            Puter اقبلها الأول. مفيش أي رسوم عليك، والصوت من متصفح جهازك نفسه.
          </p>
        </div>
      )}

      {/* جاهز: اختيار المدى والبدء */}
      {stage === 'ready' && (
        <div className="bg-slate-900/90 border border-purple-500/30 rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm text-slate-200 font-bold">
            <FileText className="w-4 h-4 text-cyan-400" />
            <span className="truncate">{fileName}</span>
            <span className="text-slate-500 font-normal">
              ({pages.filter((page) => page.text.trim()).length} سلايد فيها نص)
            </span>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs text-slate-400">
              من سلايد
              <input
                type="number"
                min={1}
                value={rangeFrom}
                onChange={(event) => setRangeFrom(event.target.value)}
                className="block mt-1 w-20 rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500/60"
              />
            </label>
            <label className="text-xs text-slate-400">
              إلى سلايد
              <input
                type="number"
                min={1}
                value={rangeTo}
                onChange={(event) => setRangeTo(event.target.value)}
                className="block mt-1 w-20 rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500/60"
              />
            </label>
            <p className="text-[11px] text-slate-500 leading-relaxed max-w-sm">
              تقدر تشرح المحاضرة كلها مرة واحدة، أو جزء جزء (أسرع وأخف على حساب Puter المجاني).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={startExplanation}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-sm font-bold shadow-lg shadow-purple-500/30 cursor-pointer transition-all"
            >
              <Sparkles className="w-4 h-4" />
              ابدأ الشرح
            </button>
            <button
              onClick={clearAll}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold hover:bg-slate-700 cursor-pointer transition-all"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              غيّر الملف
            </button>
          </div>
        </div>
      )}

      {/* الشرح شغال */}
      {stage === 'explaining' && progress && (
        <div className="bg-slate-900/90 border border-purple-500/30 rounded-2xl p-4 sm:p-6 space-y-3">
          <ProgressBar done={progress.done} total={progress.total} label={progress.label} />
          <button
            onClick={() => {
              cancelledRef.current = true;
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold hover:bg-slate-700 cursor-pointer transition-all"
          >
            <Square className="w-3.5 h-3.5" />
            وقف هنا
          </button>
        </div>
      )}

      {/* شريط الأدوات: الأزرار بس هي اللي بتثبت فوق وقت التمرير */}
      {hasResults && (
        <div className="sticky top-[92px] z-30 -mx-1 px-1 py-1.5 bg-slate-950 rounded-2xl border border-purple-500/30 shadow-lg shadow-slate-950/40">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={handleExportPdf}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-[11px] font-bold shadow-lg shadow-emerald-500/20 cursor-pointer transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              تحميل PDF
            </button>
            <button
              onClick={togglePlayback}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-[11px] font-bold shadow-lg shadow-cyan-500/20 cursor-pointer transition-all"
            >
              {isSpeaking && !isPaused ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isSpeaking && !isPaused ? 'إيقاف مؤقت' : isPaused ? 'استكمال' : 'اسمع الشرح'}
            </button>
            <button
              onClick={stopPlayback}
              title="وقف الصوت"
              aria-label="وقف الصوت"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold hover:bg-slate-700 cursor-pointer transition-all"
            >
              <Square className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">وقف الصوت</span>
            </button>
          </div>
        </div>
      )}

      {/* معلومات صغيرة (مش بتثبت، بتتحرك مع الصفحة) */}
      {hasResults && (
        <div className="space-y-1.5 -mt-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-400">
              {totalPoints} نقطة • PDF في {pageCount} صفحة
            </span>
            <label className="flex items-center gap-1.5 text-[10px] text-slate-400">
              اسم الملف
              <input
                value={pdfTitle}
                onChange={(event) => setPdfTitle(event.target.value)}
                placeholder="اسم المحاضرة"
                className="w-36 rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-cyan-500/60"
              />
            </label>
            <button
              onClick={clearAll}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/70 border border-slate-700 text-slate-300 text-[10px] font-bold hover:bg-slate-700 cursor-pointer transition-all"
            >
              <Trash2 className="w-3 h-3" />
              امسح
            </button>
          </div>
          <p className="text-[10px] text-slate-500 leading-relaxed">
            تحميل PDF بيفتح نافذة الطباعة: اختار «Save as PDF / حفظ كـ PDF»، وخلي Margins = None عشان
            الصفحات تطلع مظبوطة وفيها أرقام صفحات.
            {voices.length > 0 && !arabicVoice && ' • جهازك مفيهوش صوت عربي مثبت، فالصوت هيكون بأقرب صوت متاح.'}
          </p>
        </div>
      )}

      {/* عرض الشرح */}
      {hasResults && (
        <div className="space-y-5">
          {sections.map((section, sectionIndex) => {
            const firstPointIndex = runningPointNumber;
            runningPointNumber += section.points.length;
            return (
            <div key={sectionIndex} className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-200 text-[11px] font-bold">
                  <FileText className="w-3 h-3" />
                  {section.title}
                </span>
                <div className="flex-1 h-px bg-gradient-to-l from-purple-500/30 to-transparent" />
              </div>

              {section.points.map((point, pointIndex) => {
                const flatIndex = firstPointIndex + pointIndex;
                const isActive = speakingPoint === flatIndex;
                return (
                  <div
                    key={pointIndex}
                    data-lecture-point={flatIndex}
                    aria-current={isActive ? 'true' : undefined}
                    className={`scroll-mt-40 rounded-2xl border p-3 sm:p-4 space-y-2 transition-all ${
                      isActive
                        ? 'border-cyan-400/60 bg-cyan-500/5 ring-1 ring-cyan-400/30'
                        : 'border-purple-500/15 bg-slate-900/50'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <button
                        onClick={() => startPlayback(flatIndex)}
                        title="اسمع النقطة دي"
                        className="mt-0.5 p-1 rounded-lg bg-slate-800 border border-slate-700 text-cyan-300 hover:bg-slate-700 cursor-pointer transition-all shrink-0"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                      <span className="mt-0.5 inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-lg bg-purple-500/20 text-purple-200 text-[11px] font-bold shrink-0">
                        {pointIndex + 1}
                      </span>
                      <p
                        dir="ltr"
                        className="flex-1 text-left text-[13px] sm:text-sm font-semibold text-cyan-100 leading-relaxed whitespace-pre-wrap break-words"
                      >
                        {point.en || '—'}
                      </p>
                    </div>

                    {point.ar && (
                      <p className="text-[14px] sm:text-[15px] text-slate-100 leading-8 whitespace-pre-wrap">
                        {point.ar}
                      </p>
                    )}

                    {point.ex && (
                      <p className="text-[13px] sm:text-sm text-emerald-200/95 leading-7 whitespace-pre-wrap bg-emerald-500/5 border border-emerald-500/15 rounded-xl px-3 py-2">
                        {point.ex}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            );
          })}

          <p className="text-[11px] text-slate-500 text-center pt-2">
            الشرح ده مساعدة للمذاكرة — راجع المحاضرة الأصلية قبل أي امتحان أو شغل إكلينيكي.
          </p>
        </div>
      )}
    </div>
  );
};

// شريط تقدم بسيط بيوضح إحنا فين في القراءة أو الشرح
function ProgressBar({ done, total, label }: { done: number; total: number; label: string }) {
  const percent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 8;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
          {label}
        </span>
        {total > 0 && (
          <span>
            {done} / {total}
          </span>
        )}
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-purple-500 to-cyan-400 transition-all duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
