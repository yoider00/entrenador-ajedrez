import JSZip from 'jszip';
import type { TextBlock } from './text';

/** Lee un EPUB en orden de lectura; los títulos h1–h3 marcan capítulos. */
export async function epubText(data: ArrayBuffer): Promise<{ title: string; blocks: TextBlock[] }> {
  const zip = await JSZip.loadAsync(data);
  const read = async (p: string) => {
    const f = zip.file(p) ?? zip.file(decodeURIComponent(p));
    if (!f) throw new Error(`Falta ${p} dentro del EPUB`);
    return f.async('string');
  };
  const parser = new DOMParser();
  const container = parser.parseFromString(await read('META-INF/container.xml'), 'application/xml');
  const opfPath = container.querySelector('rootfile')?.getAttribute('full-path');
  if (!opfPath) throw new Error('El EPUB no indica su contenido (container.xml)');
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const opf = parser.parseFromString(await read(opfPath), 'application/xml');
  const title = opf.querySelector('metadata > *|title, title')?.textContent?.trim() || 'Libro EPUB';
  const manifest = new Map<string, string>();
  opf.querySelectorAll('manifest > item').forEach((it) => manifest.set(it.getAttribute('id')!, it.getAttribute('href')!));

  const blocks: TextBlock[] = [];
  let section = 0;
  for (const ref of Array.from(opf.querySelectorAll('spine > itemref'))) {
    const href = manifest.get(ref.getAttribute('idref') ?? '');
    if (!href) continue;
    section++;
    let html: Document;
    try {
      html = parser.parseFromString(await read(base + href.split('#')[0]), 'application/xhtml+xml');
      if (html.querySelector('parsererror')) throw new Error();
    } catch {
      html = parser.parseFromString(await read(base + href.split('#')[0]), 'text/html');
    }
    const body = html.body ?? html.documentElement;
    body.querySelectorAll('h1, h2, h3, p, li, td, div:not(:has(p, div, h1, h2, h3))').forEach((el) => {
      const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!text) return;
      blocks.push({ text, page: section, heading: /^H[1-3]$/.test(el.tagName.toUpperCase()) });
    });
  }
  return { title, blocks };
}
