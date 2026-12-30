import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { TextBlock } from './text';
import { usefulOutline } from './outline';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfDoc = pdfjs.PDFDocumentProxy;

// Decodificadores (JBIG2 y JPEG 2000 de los escaneos), fuentes estándar y tablas de caracteres.
const asset = (p: string) => new URL(`./pdfjs/${p}/`, location.href).href;

export function openPdf(data: ArrayBuffer): Promise<PdfDoc> {
  return pdfjs.getDocument({
    data: new Uint8Array(data),
    wasmUrl: asset('wasm'),
    standardFontDataUrl: asset('standard_fonts'),
    cMapUrl: asset('cmaps'),
    cMapPacked: true,
    iccUrl: asset('iccs'),
  } as any).promise;
}

/** Texto de cada página, con los títulos del índice del PDF como capítulos. */
export async function pdfText(doc: PdfDoc, onPage?: (n: number) => void): Promise<{ blocks: TextBlock[]; textPages: number }> {
  const headingsByPage = new Map<number, string[]>();
  try {
    const all = (await doc.getOutline()) ?? [];
    const outline = usefulOutline(all.map((o) => o.title), doc.numPages) ? all : [];
    for (const item of outline) {
      const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
      if (!dest || !dest[0]) continue;
      const pageIndex = await doc.getPageIndex(dest[0] as any);
      const list = headingsByPage.get(pageIndex + 1) ?? [];
      list.push(item.title);
      headingsByPage.set(pageIndex + 1, list);
    }
  } catch { /* sin índice */ }

  const blocks: TextBlock[] = [];
  let textPages = 0;
  for (let p = 1; p <= doc.numPages; p++) {
    onPage?.(p);
    for (const h of headingsByPage.get(p) ?? []) blocks.push({ text: h, page: p, heading: true });
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    let text = '';
    let raw = '';
    let lastY: number | null = null;
    for (const item of content.items as any[]) {
      if (!('str' in item)) continue;
      const y = item.transform?.[5];
      if (lastY !== null && y !== undefined && Math.abs(y - lastY) > 2) { text += '\n'; raw += '\n'; }
      else if (text && !text.endsWith(' ') && item.str && !item.str.startsWith(' ')) text += ' ';
      text += item.str;
      raw += item.str;
      if (item.hasEOL) text += '\n';
      lastY = y ?? lastY;
    }
    if (text.replace(/\s/g, '').length > 150) textPages++;
    blocks.push({ text, raw, page: p });
    page.cleanup();
  }
  return { blocks, textPages };
}

export async function renderPage(doc: PdfDoc, n: number, canvas: HTMLCanvasElement, width: number) {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const scale = (width * window.devicePixelRatio) / base.width;
  const viewport = page.getViewport({ scale });
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${viewport.height / window.devicePixelRatio}px`;
  await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
}
