/** ¿El índice del PDF sirve como capítulos? Los escaneos suelen traer uno por página con nombres de archivo. */
export function usefulOutline(titles: string[], numPages: number): boolean {
  if (!titles.length) return false;
  if (titles.length > Math.max(40, numPages * 0.5)) return false;
  const junk = titles.filter((t) => /(_page|page_|\.bmp|\.jpe?g|\.tiff?|\.png|explorar|scan|copia|^\s*[\d\s_.-]+\s*$|_\d[LR]$)/i.test(t)).length;
  return junk < titles.length * 0.3;
}
