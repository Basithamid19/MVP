// Invented pros, used in two places. Both always say so on the page.
//  • Homepage Top-rated: example profiles until enough listed pros have real
//    reviews (app/page.tsx). They can't be opened or booked.
//  • Find a pro: preview deployments only, behind `SAMPLE_DATA_ON`.
export const SAMPLE_DATA_ON = process.env.VERCEL_ENV
  ? process.env.VERCEL_ENV === 'preview'
  : process.env.NODE_ENV === 'development' && process.env.SAMPLE_PROS === '1';

const pro = (
  key: string, name: string, slug: string, area: string, rating: number, reviews: number, jobs: number, rate: number,
  specialty: string, bio: string, quote?: { text: string; name: string; area: string }, portrait = true,
) => ({
  id: `sample-${key}`,
  isSample: true,
  bio,
  serviceArea: area,
  ratingAvg: rating,
  completedJobs: jobs,
  isVerified: true,
  user: { id: `sample-${key}`, name, image: portrait ? `/images/sample/${key}.jpg` : null },
  categories: [{ id: slug, name: slug, slug }],
  offerings: [{ name: specialty, price: rate, priceType: 'HOURLY' }],
  responseTime: '~1 h',
  _count: { reviews },
  quote: quote ?? null,
});

export const SAMPLE_PROS = [
  pro('tomas', 'Tomas Petrauskas', 'electrician', 'Naujamiestis', 4.9, 64, 203, 45, 'Fuse panels & EV chargers', 'Certified residential and commercial electrician in Vilnius. Specializing in fuse panel upgrades, EV charger installation, recessed lighting, and smart home diagnostics with clean finishing.', { text: 'Replaced our entire apartment breaker panel in one afternoon and left the hallway spotless.', name: 'Dovydas K.', area: 'Naujamiestis' }),
  pro('laura', 'Laura Kazlauskaitė', 'cleaning', 'Užupis', 5.0, 51, 142, 30, 'Deep & post-renovation cleaning', 'Professional house cleaner offering deep cleans, post-renovation cleanup, and regular maintenance for apartments and family homes.', { text: 'The flat was spotless after our renovation, even the window frames.', name: 'Ieva S.', area: 'Užupis' }),
  pro('paulius', 'Paulius Balsys', 'electrician', 'Žvėrynas', 4.9, 48, 167, 40, 'Architectural lighting & faults', 'Licensed electrician focused on troubleshooting power faults, installing warm architectural lighting, and modernizing older apartment wiring safely and on schedule.', { text: 'Diagnosed a flickering kitchen circuit in twenty minutes and wired three new sconces cleanly.', name: 'Mantas V.', area: 'Žvėrynas' }),
  pro('jonas', 'Jonas Urbonas', 'plumber', 'Antakalnis', 4.8, 37, 115, 45, 'Tap repairs & heating', 'General plumbing and heating systems, from dripping taps to radiator replacements. Emergency call-outs available.', { text: 'Came the same evening, fixed the leak and showed me the shut-off valve.', name: 'Darius P.', area: 'Antakalnis' }),
  pro('viktorija', 'Viktorija Jankauskienė', 'cleaning', 'Senamiestis', 4.9, 33, 98, 32, 'Plant-based home cleaning', 'Office and residential cleaning with plant-based products. Flexible scheduling for weekly and one-off visits.', { text: 'Always on time, and no harsh chemical smell afterwards.', name: 'Lina M.', area: 'Senamiestis' }),
  pro('marius', 'Marius Jonaitis', 'plumber', 'Žirmūnai', 4.8, 29, 87, 42, 'Bathroom renovations', 'Experienced plumber with 10+ years in Vilnius. Specializing in bathroom renovations and pipe installations.', undefined, false),
  pro('andrius', 'Andrius Mackevičius', 'moving-help', 'Šnipiškės', 4.7, 26, 74, 50, 'Packing & transport', 'Moving specialist. Careful packing, loading, and transport across Vilnius and Lithuania.'),
  pro('egle', 'Eglė Stankevičienė', 'handyman', 'Pašilaičiai', 4.7, 21, 58, 35, 'Painting & small repairs', 'Handyman services for all home repairs. Furniture assembly, painting, and minor renovations.', undefined, false),
  pro('ruta', 'Rūta Dimšaitė', 'furniture-assembly', 'Lazdynai', 4.6, 12, 31, 40, 'IKEA & flat-pack', 'IKEA and flat-pack furniture assembly expert. Fast, affordable, and tidy.', undefined, false),
];
