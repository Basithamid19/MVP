// Invented pros for judging the design with full data. Never served to
// customers: `SAMPLE_DATA_ON` is false on the production deployment, whichever
// branch it was built from. Pages that show these also print a visible notice.
export const SAMPLE_DATA_ON = process.env.VERCEL_ENV
  ? process.env.VERCEL_ENV === 'preview'
  : process.env.NODE_ENV === 'development' && process.env.SAMPLE_PROS === '1';

const pro = (
  key: string, name: string, slug: string, area: string, rating: number, reviews: number, jobs: number, rate: number,
  bio: string, quote?: { text: string; name: string }, portrait = true,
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
  offerings: [{ price: rate, priceType: 'HOURLY' }],
  _count: { reviews },
  quote: quote ?? null,
});

export const SAMPLE_PROS = [
  pro('tomas', 'Tomas Petrauskas', 'electrician', 'Naujamiestis', 4.9, 64, 203, 45, 'Certified electrician. Wiring, panel upgrades, EV charger installation, and smart home setups.', { text: 'Replaced our old fuse panel in one morning and labelled every circuit.', name: 'Rasa' }),
  pro('laura', 'Laura Kazlauskaitė', 'cleaning', 'Užupis', 5.0, 51, 142, 30, 'Professional house cleaner. Deep cleaning, post-renovation, and regular maintenance packages available.', { text: 'The flat was spotless after our renovation, even the window frames.', name: 'Ieva' }),
  pro('paulius', 'Paulius Balsys', 'electrician', 'Žvėrynas', 4.9, 48, 167, 40, 'Electrician with commercial and residential experience. Fast turnaround times.', { text: 'Diagnosed a flickering kitchen circuit in twenty minutes and wired three new sconces cleanly.', name: 'Mantas' }),
  pro('jonas', 'Jonas Urbonas', 'plumber', 'Antakalnis', 4.8, 37, 115, 45, 'General plumbing and heating systems. Emergency call-outs available 24/7.', { text: 'Came the same evening, fixed the leak and showed me the shut-off valve.', name: 'Darius' }),
  pro('viktorija', 'Viktorija Jankauskienė', 'cleaning', 'Senamiestis', 4.9, 33, 98, 32, 'Office and residential cleaning. Eco-friendly products. Flexible scheduling.', { text: 'Always on time, and no harsh chemical smell afterwards.', name: 'Lina' }),
  pro('marius', 'Marius Jonaitis', 'plumber', 'Žirmūnai', 4.8, 29, 87, 42, 'Experienced plumber with 10+ years in Vilnius. Specializing in bathroom renovations and pipe installations.', undefined, false),
  pro('andrius', 'Andrius Mackevičius', 'moving-help', 'Šnipiškės', 4.7, 26, 74, 50, 'Moving specialist. Careful packing, loading, and transport across Vilnius and Lithuania.'),
  pro('egle', 'Eglė Stankevičienė', 'handyman', 'Pašilaičiai', 4.7, 21, 58, 35, 'Handyman services for all home repairs. Furniture assembly, painting, and minor renovations.', undefined, false),
  pro('ruta', 'Rūta Dimšaitė', 'furniture-assembly', 'Lazdynai', 4.6, 12, 31, 40, 'IKEA and flat-pack furniture assembly expert. Fast, affordable, and tidy.', undefined, false),
];
