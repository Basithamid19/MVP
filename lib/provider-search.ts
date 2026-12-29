// Free-text matching for the Find pros list. People describe the job ("leaking
// tap", "varva čiaupas") rather than name the trade, so each category carries
// the stems of words that point to it, in English and Lithuanian (stems because
// Lithuanian inflects endings). Everything is compared without diacritics.

const CATEGORY_STEMS: Record<string, string[]> = {
  plumber: [
    'plumb', 'pipe', 'leak', 'drip', 'tap', 'faucet', 'sink', 'toilet', 'drain', 'boiler', 'shower', 'bath', 'heating',
    'santech', 'vamzd', 'nutek', 'varv', 'ciaup', 'kriaukl', 'tualet', 'unitaz', 'kanaliz', 'dus', 'voni', 'sildym',
  ],
  electrician: [
    'electric', 'wire', 'wiring', 'light', 'lamp', 'socket', 'outlet', 'fuse', 'switch', 'charger',
    'elektr', 'laid', 'apsviet', 'sviest', 'lemp', 'lizd', 'rozet', 'saugikl', 'jungikl',
  ],
  cleaning: ['clean', 'vacuum', 'dust', 'tidy', 'mop', 'valy', 'svar', 'tvark', 'siurb', 'plov'],
  handyman: [
    'handy', 'repair', 'fix', 'shelf', 'shelv', 'drill', 'paint', 'wallpaper', 'mount', 'hang', 'door',
    'meistr', 'remont', 'tais', 'lentyn', 'grez', 'dazy', 'tapet', 'pakabin', 'dur',
  ],
  'moving-help': ['move', 'moving', 'mover', 'transport', 'pack', 'truck', 'van', 'box', 'perkraust', 'kraust', 'perve', 'vez', 'pakav', 'dez'],
  'furniture-assembly': ['furnitur', 'assembl', 'ikea', 'wardrobe', 'desk', 'flatpack', 'bald', 'surink', 'spint', 'komod'],
};

// Words that say nothing about which pro is needed.
const STOP_WORDS = new Set([
  'a', 'an', 'and', 'the', 'my', 'me', 'i', 'in', 'on', 'of', 'for', 'to', 'is', 'it', 'at', 'with', 'need', 'help', 'want', 'some', 'someone', 'please', 'home', 'house', 'pro', 'pros',
  'ir', 'ar', 'su', 'man', 'mano', 'reikia', 'noriu', 'pagalba', 'pagalbos', 'prasau', 'del', 'per', 'prie', 'namai', 'namu', 'namams', 'namuose',
]);

const words = (text: string): string[] =>
  text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// Three-letter stems only match short words, so "tap" covers "taps" but not
// "tapetai" (wallpaper) and "van" doesn't match a surname like Vanagas.
const matchesStem = (term: string, stem: string) =>
  term.startsWith(stem) && (stem.length > 3 || term.length <= stem.length + 2);

type SearchableProvider = {
  bio?: string | null;
  serviceArea?: string | null;
  user?: { name?: string | null } | null;
  categories?: { name?: string | null; slug?: string | null }[] | null;
};

/**
 * Providers matching the most words of the query, in their original order.
 * Keeping only the best matches means "fix leaking tap" returns plumbers, not
 * everyone who fixes things. An empty query returns the list unchanged.
 */
export function searchProviders<T extends SearchableProvider>(providers: T[], query: string): T[] {
  const all = [...new Set(words(query))];
  if (!all.length) return providers;
  const meaningful = all.filter(w => !STOP_WORDS.has(w));
  const terms = meaningful.length ? meaningful : all;

  const scored = providers.map(p => {
    const cats = p.categories ?? [];
    const text = words([p.user?.name, p.bio, p.serviceArea, ...cats.map(c => c.name)].filter(Boolean).join(' '));
    const stems = cats.flatMap(c => CATEGORY_STEMS[c.slug ?? ''] ?? []);
    const score = terms.filter(term => text.some(w => w.startsWith(term)) || stems.some(s => matchesStem(term, s))).length;
    return { p, score };
  });
  const best = Math.max(0, ...scored.map(s => s.score));
  return best === 0 ? [] : scored.filter(s => s.score === best).map(s => s.p);
}
