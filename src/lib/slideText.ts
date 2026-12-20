// تحويل نص السلايدات لسطور مفهومة.
//
// المشكلة اللي الملف ده بيحلها: استخراج النص العادي بيرتّب الكلام بالقراءة،
// فالصف في الجدول بيتحول سطر واحد فيه كل الأعمدة متلزقة في بعض
// ("9 Scalds Epidermis, upper dermis. Pain ...")، والعمود بيضيع.
//
// الحل هنا: بنستخدم إحداثيات النص نفسه.
// - في PDF: كل قطعة نص ليها مكان (x) وارتفاع (y). بنجمع القطع اللي على نفس
//   السطر، وبعدين لو بين قطعتين مسافة أفقية كبيرة (أكبر من حد معتمد على ارتفاع
//   الخط) بنعتبرها خانتين منفصلتين في جدول، وبنفصل بينهم بـ " | ".
// - في PowerPoint: الجداول موجودة في الملف نفسه كعناصر <a:tbl>، فبنقرا
//   الصفوف والخانات من الـ XML مباشرة بدل ما نستخرج كل خانة سطر لوحدها.
//
// الطريقة دي حتمية (deterministic): مش بتبعت الصورة لنموذج يقراها، فمفيش أي
// احتمال إن رقم أو اسم دوا يتغيّر وانت بتنسخه.

export type PdfTextItem = {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
};

type Part = { x: number; w: number; str: string };
type Line = { y: number; height: number; parts: Part[] };

/** المسافة الأفقية اللي بعدها بنعتبر إننا دخلنا خانة تانية في الجدول */
function cellGapThreshold(height: number): number {
  return Math.max(6, height * 0.9);
}

/** تقدير عرض القطعة لو الـ PDF ما بعتش عرضها */
function partWidth(item: PdfTextItem, str: string, height: number): number {
  const declared = Number(item?.width);
  if (Number.isFinite(declared) && declared > 0) return declared;
  return str.length * height * 0.5;
}

function buildLines(items: PdfTextItem[]): Line[] {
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
    line.parts.push({ x, w: partWidth(item, str, height), str });
    if (height > line.height) line.height = height;
  }

  lines.sort((a, b) => b.y - a.y);
  return lines;
}

/** تقسيم سطر واحد لخانات حسب المسافات الأفقية بين القطع */
type Cell = { x: number; w: number; text: string };

function lineCells(line: Line): Cell[] {
  const parts = [...line.parts].sort((a, b) => a.x - b.x);
  const threshold = cellGapThreshold(line.height);
  const cells: Cell[] = [];
  let current: Part[] = [];
  let previousEnd: number | null = null;

  const push = () => {
    if (current.length === 0) return;
    const text = current.map((p) => p.str).join(' ').replace(/\s+/g, ' ').trim();
    if (text) cells.push({ x: current[0].x, w: 0, text });
    current = [];
  };

  for (const part of parts) {
    if (previousEnd !== null && part.x - previousEnd > threshold) push();
    current.push(part);
    previousEnd = part.x + part.w;
  }
  push();
  return cells;
}

/** أقرب عمود لخانة، أو -1 لو مفيش عمود قريب كفاية */
function nearestAnchor(x: number, anchors: number[], tolerance: number): number {
  let best = -1;
  let bestDistance = Infinity;
  anchors.forEach((anchor, index) => {
    const distance = Math.abs(anchor - x);
    if (distance <= tolerance && distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

/**
 * نص صفحة PDF كسطور. السطور العادية زي ما هي، والجداول بتطلع صف واحد لكل صف
 * حقيقي، وخاناته مفصولة بـ " | " — حتى لو الخانة نفسها اتكسرت على أكتر من سطر.
 */
export function pdfLinesFromItems(items: PdfTextItem[]): string {
  const lines = buildLines(items);

  type Row = { text: string; y: number; height: number; table: boolean };
  const rows: Row[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const cells = lineCells(line);

    if (cells.length < 2) {
      rows.push({ text: cells[0]?.text ?? '', y: line.y, height: line.height, table: false });
      index += 1;
      continue;
    }

    // بداية صف في جدول: بنجمع معاه السطور اللي تحته اللي هي امتداد لنفس الصف
    const anchors = cells.map((cell) => cell.x);
    const columns = cells.map((cell) => cell.text);
    let next = index + 1;

    while (next < lines.length) {
      const previous = lines[next - 1];
      const verticalGap = previous.y - lines[next].y;
      if (verticalGap > Math.max(previous.height, lines[next].height) * 1.35) break;

      const continuation = lineCells(lines[next]);
      if (continuation.length < 2) break;

      const tolerance = Math.max(20, lines[next].height * 2);
      const assigned = continuation.map((cell) => nearestAnchor(cell.x, anchors, tolerance));
      if (assigned.some((anchor) => anchor === -1)) break;

      continuation.forEach((cell, cellIndex) => {
        const anchor = assigned[cellIndex];
        columns[anchor] = `${columns[anchor]} ${cell.text}`.trim();
      });
      next += 1;
    }

    rows.push({ text: columns.join(' | '), y: line.y, height: line.height, table: true });
    index = next;
  }

  let out = '';
  let previous: Row | null = null;

  for (const row of rows) {
    if (!row.text) continue;
    if (previous) {
      // صفوف الجدول بتفضل ملزوقة في بعضها عشان تبان جدول واحد
      const sameTable = previous.table && row.table;
      const gap = previous.y - row.y;
      out += sameTable || gap <= previous.height * 1.9 ? '\n' : '\n\n';
    }
    out += row.text;
    previous = row;
  }

  return out.trim();
}

// ------------------------------ PowerPoint ------------------------------

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** نص قطعة XML: كل <a:t> جواها متلزقين ببعض (PowerPoint بيقسّم الكلمة الواحدة لقطع) */
function runsText(xml: string): string {
  const runs = xml.match(/<a:t(?:\s[^>]*)?>[\s\S]*?<\/a:t>/g) || [];
  const joined = runs
    .map((run) => decodeXmlEntities(run.replace(/^<a:t(?:\s[^>]*)?>/, '').replace(/<\/a:t>$/, '')))
    .join('');
  return joined.replace(/\s+/g, ' ').trim();
}

/** صفوف الجدول: كل صف سطر، والخانات مفصولة بـ " | " */
function tableRows(tableXml: string): string[] {
  const rows = tableXml.match(/<a:tr(?:\s[^>]*)?>[\s\S]*?<\/a:tr>/g) || [];
  const out: string[] = [];
  for (const row of rows) {
    const cells = row.match(/<a:tc(?:\s[^>]*)?>[\s\S]*?<\/a:tc>/g) || [];
    const values = cells.map((cell) => runsText(cell));
    if (values.some((value) => value.length > 0)) out.push(values.join(' | '));
  }
  return out;
}

/**
 * نص سلايد PowerPoint كسطور، بترتيب ظهورها في السلايد.
 * الجداول بتطلع صفوف بخانات مفصولة بـ " | "، وباقي النص زي ما هو.
 */
export function pptxLinesFromXml(xml: string): string[] {
  const out: string[] = [];
  const blockPattern = /<a:tbl(?:\s[^>]*)?>[\s\S]*?<\/a:tbl>|<a:p(?:\s[^>]*)?>[\s\S]*?<\/a:p>/g;
  let match: RegExpExecArray | null;

  while ((match = blockPattern.exec(xml)) !== null) {
    const block = match[0];
    if (block.startsWith('<a:tbl')) {
      for (const row of tableRows(block)) {
        if (row.trim()) out.push(row);
      }
    } else {
      const text = runsText(block);
      if (text) out.push(text);
    }
  }

  return out;
}
