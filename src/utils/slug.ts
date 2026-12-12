const TRANSLIT_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh',
  з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
  п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts',
  ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

export function slugifyRu(text: string): string {
  const lower = (text || 'film').toLowerCase().trim();
  let transliterated = '';
  for (const ch of lower) {
    transliterated += TRANSLIT_MAP[ch] ?? ch;
  }
  const cleaned = transliterated
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'film';
}

export function buildFilmPath(id: number, title: string): string {
  return `/film/${id}-${slugifyRu(title)}`;
}

export function extractFilmIdFromParam(param: string | undefined): number | null {
  if (!param) return null;
  const match = param.match(/^(\d+)/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) && num > 0 ? num : null;
}
