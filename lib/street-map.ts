/* ─── Street maps ───────────────────────────────────────────────────────────
 * Two moving drawings of an invented neighbourhood: dots walking to a front
 * door (Find a pro) and the top-rated pros' portraits doing the same
 * (homepage). Decoration, not live tracking: never feed them real locations.
 * The same seed and size always give the same streets.
 * ────────────────────────────────────────────────────────────────────────── */

type Ctx = CanvasRenderingContext2D;

/** What components/MapCanvas.tsx plays: a still layer and a moving one. */
export interface MapDrawing {
  /** River and streets. These never move, so they are drawn once. */
  drawStreets(c: Ctx): void;
  /** Everything that moves, at time t in seconds. */
  drawVisits(c: Ctx, t: number): void;
}

interface Corner { x: number; y: number; next: number[] }
interface Walk {
  path:   Corner[];
  dist:   number[];   // distance walked at each corner
  length: number;
}
interface Visit extends Walk {
  start:  number;     // seconds
  speed:  number;     // px per second
}

const PINE  = '28,68,56';
const OCHRE = '217,164,65';
const RIVER = '196,216,211';
const SMALL = 600;    // below this the map sits behind the text, so it is fainter

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smooth(from: number, to: number, x: number) {
  const f = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return f * f * (3 - 2 * f);
}

/** A bent street grid that covers w × h, with some streets left out. */
function layStreets(w: number, h: number, block: number, rand: () => number) {
  const cols  = Math.ceil(w / block) + 2;
  const rows  = Math.ceil(h / block) + 2;

  const corners: Corner[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      corners.push({
        x: (i - 0.5 + (rand() - 0.5) * 0.5) * block + Math.sin(j * 0.7) * 16,
        y: (j - 0.5 + (rand() - 0.5) * 0.5) * block + Math.sin(i * 0.5) * 18,
        next: [],
      });
    }
  }

  const streets: { a: Corner; b: Corner; main: boolean }[] = [];
  const connect = (a: number, b: number) => {
    corners[a].next.push(b);
    corners[b].next.push(a);
    streets.push({ a: corners[a], b: corners[b], main: rand() < 0.2 });
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const at = j * cols + i;
      if (i < cols - 1 && rand() < 0.86) connect(at, at + 1);
      if (j < rows - 1 && rand() < 0.8) connect(at, at + cols);
      if (i < cols - 1 && j < rows - 1 && rand() < 0.1) connect(at, at + cols + 1);
    }
  }
  return { corners, streets };
}

function shortestWalk(corners: Corner[], from: number, door: number, open: (i: number) => boolean = () => true): Walk | null {
  const cameFrom = new Map([[from, -1]]);
  const queue = [from];
  while (queue.length && !cameFrom.has(door)) {
    const at = queue.shift()!;
    for (const n of corners[at].next) {
      if (!cameFrom.has(n) && open(n)) { cameFrom.set(n, at); queue.push(n); }
    }
  }
  if (!cameFrom.has(door)) return null;

  const path: Corner[] = [];
  for (let at = door; at !== -1; at = cameFrom.get(at)!) path.unshift(corners[at]);
  const dist = [0];
  for (let i = 1; i < path.length; i++) {
    dist.push(dist[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  }
  return { path, dist, length: dist[dist.length - 1] };
}

function pointAt({ path, dist }: Walk, walked: number) {
  let i = 1;
  while (i < dist.length - 1 && dist[i] < walked) i++;
  const f = Math.min(1, Math.max(0, (walked - dist[i - 1]) / (dist[i] - dist[i - 1])));
  return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * f, y: path[i - 1].y + (path[i].y - path[i - 1].y) * f };
}

function drawRiver(c: Ctx, w: number, h: number, small: boolean, x: (y: number) => number, faint: number) {
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const water = c.createLinearGradient(0, 0, w, 0);
  water.addColorStop(small ? 0 : 0.35, `rgba(${RIVER},${small ? faint : 0})`);
  water.addColorStop(small ? 1 : 0.65, `rgba(${RIVER},0.7)`);
  c.strokeStyle = water;
  c.lineWidth = small ? 20 : 32;
  c.beginPath();
  for (let y = -30; y <= h + 30; y += 10) c.lineTo(x(y), y);
  c.stroke();
}

function drawRoads(c: Ctx, streets: ReturnType<typeof layStreets>['streets'], shownAt: (x: number) => number) {
  for (const { a, b, main } of streets) {
    const shown = shownAt((a.x + b.x) / 2);
    if (shown < 0.02) continue;
    c.strokeStyle = `rgba(${PINE},${0.17 * shown})`;
    c.lineWidth = main ? 3.2 : 1.4;
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }
}

/** A little house, s px from centre to wall, with a lit door from 0 to 1. */
function drawHouse(c: Ctx, { x, y }: { x: number; y: number }, s: number, alpha: number, lit: number) {
  c.fillStyle = `rgba(${PINE},${alpha})`;
  c.beginPath();
  c.moveTo(x - s, y);
  c.lineTo(x, y - s * 8 / 7);
  c.lineTo(x + s, y);
  c.lineTo(x + s, y + s);
  c.lineTo(x - s, y + s);
  c.fill();
  if (lit > 0) {
    c.fillStyle = `rgba(${OCHRE},${lit})`;
    c.fillRect(x - s * 2 / 7, y + s / 7, s * 4 / 7, s * 6 / 7);
  }
}

function drawRing(c: Ctx, { x, y }: { x: number; y: number }, radius: number, alpha: number) {
  c.strokeStyle = `rgba(${OCHRE},${alpha})`;
  c.lineWidth = 2;
  c.beginPath();
  c.arc(x, y, radius, 0, Math.PI * 2);
  c.stroke();
}

/** Find a pro: dots on their way to front doors, beside the heading. */
export function createStreetMap(w: number, h: number): MapDrawing {
  const rand  = seeded(11);
  const small = w < SMALL;
  const { corners, streets } = layStreets(w, h, small ? 58 : 78, rand);

  // Visits stay clear of the edges and, on wider screens, of the text.
  const reachable = corners.flatMap(({ x, y, next }, i) =>
    (x > w * (small ? 0.1 : 0.5) && x < w - 24 && y > 24 && y < h - 24 && next.length ? [i] : []));
  // On phones the text sits on the map, so doors keep to the right of it.
  const doors = small ? reachable.filter(i => corners[i].x > w * 0.68) : reachable;

  const riverBend = rand() * 6;
  const riverX    = w * (0.62 + rand() * 0.16);

  const planVisit = (start: number): Visit | null => {
    if (reachable.length < 2 || !doors.length) return null;
    for (let attempt = 0; attempt < 30; attempt++) {
      const from = reachable[Math.floor(rand() * reachable.length)];
      const door = doors[Math.floor(rand() * doors.length)];
      const walk = shortestWalk(corners, from, door);
      if (walk && walk.path.length >= 4) return { ...walk, start, speed: 46 + rand() * 26 };
    }
    return null;
  };
  const visits = Array.from({ length: small ? 4 : 7 }, (_, i) => planVisit(-i * 1.1));

  const dot = (c: Ctx, x: number, y: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };

  return {
    drawStreets(c) {
      drawRiver(c, w, h, small, y => riverX + Math.sin(y * 0.011 + riverBend) * w * 0.09 + y * 0.12, 0.35);
      drawRoads(c, streets, x => (small ? 0.4 : smooth(0.3, 0.62, x / w)));
    },

    drawVisits(c, t) {
      const strength = small ? 0.55 : 1;
      visits.forEach((v, i) => {
        if (!v) return;
        const walked = (t - v.start) * v.speed;
        const arrived = (walked - v.length) / v.speed;   // seconds since arrival
        if (arrived > 2.6) { visits[i] = planVisit(t + rand() * 1.5); return; }
        if (walked < 0) return;

        const door = v.path[v.path.length - 1];
        const left = strength * (1 - smooth(1.4, 2.6, arrived));
        drawHouse(c, door, 7, 0.85 * left, arrived > 0 ? left : 0);
        if (arrived > 0) drawRing(c, door, 8 + arrived * 20, strength * (1 - smooth(0, 1.5, arrived)));
        for (let step = 14; step > 0; step--) {
          const behind = walked - step * 6;
          if (behind < 0 || behind > v.length) continue;
          const p = pointAt(v, behind);
          dot(c, p.x, p.y, 2.4, `rgba(${PINE},${0.4 * strength * (1 - step / 14)})`);
        }
        if (arrived < 0) {
          const p = pointAt(v, walked);
          dot(c, p.x, p.y, 4.6, `rgba(${PINE},${strength})`);
        }
      });
    },
  };
}

export interface MapPerson {
  initials: string;
  /** Null, or not loaded yet: the initials are drawn instead. */
  photo: HTMLImageElement | null;
}

/** Where the portraits stand, as shares of the map's width and height. */
const HOMES       = [[0.3, 0.32], [0.42, 0.56], [0.57, 0.3], [0.73, 0.52], [0.9, 0.34]];
const HOMES_SMALL = [[0.12, 0.42], [0.32, 0.7], [0.5, 0.4], [0.7, 0.68], [0.88, 0.42]];
const PACE     = 95;    // px per second
const AT_DOOR  = 1.8;   // seconds spent there before walking back

/** Homepage: the chosen pro walks to a door, its light comes on, they return.
 *  `people` and `chosen` are read on every frame, so choosing someone else
 *  changes who walks without redrawing the streets. `linkOnMap` keeps the
 *  portraits clear of the "View all" link at the lower right. */
export function createProMap(w: number, h: number, people: () => MapPerson[], chosen: () => number, linkOnMap = false): MapDrawing {
  const rand  = seeded(31);
  const small = w < SMALL;
  const { corners, streets } = layStreets(w, h, small ? 52 : 60, rand);
  const size  = small ? 15 : 21;

  // Corners where a portrait is fully visible, inside the faded edges.
  const room = size * 1.3;
  const inside = corners.map(({ x, y, next }) =>
    next.length > 0 && x > room && x < w - room && y > h * 0.12 + room && y < h * 0.82 - room
      && (!linkOnMap || y < h * 0.58 || x < w * 0.7));
  const onMap = corners.map(({ x, y }) => x > size && x < w - size && y > size && y < h - size);
  const apart = (a: Corner, b: Corner) => Math.hypot(a.x - b.x, a.y - b.y) > size * 2.5;

  const homes: number[] = [];
  for (const [fx, fy] of small ? HOMES_SMALL : HOMES) {
    let best = -1, bestGap = Infinity;
    corners.forEach((corner, i) => {
      if (!inside[i] || homes.some(k => !apart(corners[k], corner))) return;
      const gap = Math.hypot(corner.x - fx * w, corner.y - fy * h);
      if (gap < bestGap) { best = i; bestGap = gap; }
    });
    if (best >= 0) homes.push(best);
  }

  // Faded streets on the left are no place for a door.
  const doors = corners.flatMap((corner, i) =>
    (inside[i] && (!linkOnMap || corner.x > w * 0.2) && homes.every(k => apart(corners[k], corner)) ? [i] : []));

  const planWalk = (who: number): Walk | null => {
    if (homes[who] === undefined || !doors.length) return null;
    for (let attempt = 0; attempt < 80; attempt++) {
      // Some corners are boxed in: after a while, let the way there leave the
      // clear area, though both ends stay inside it.
      const open = (i: number) => inside[i] || (attempt >= 50 && onMap[i]);
      const walk = shortestWalk(corners, homes[who], doors[Math.floor(rand() * doors.length)], open);
      if (walk && walk.path.length > 2 && walk.path.length < 9) return walk;
    }
    return null;
  };

  let who = -1;
  let walk: Walk | null = null;
  let start = 0;

  const drawPortrait = (c: Ctx, person: MapPerson, x: number, y: number, active: boolean) => {
    const radius = active ? size * 1.22 : size;
    c.save();
    c.shadowColor = 'rgba(21,32,28,0.22)';
    c.shadowBlur = 9;
    c.shadowOffsetY = 3;
    c.fillStyle = active ? `rgb(${PINE})` : '#fff';
    c.beginPath();
    c.arc(x, y, radius + 3, 0, Math.PI * 2);
    c.fill();
    c.restore();

    c.save();
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.clip();
    const { photo, initials } = person;
    if (photo?.complete && photo.naturalWidth) {
      const scale = (radius * 2) / Math.min(photo.naturalWidth, photo.naturalHeight);
      const pw = photo.naturalWidth * scale, ph = photo.naturalHeight * scale;
      c.drawImage(photo, x - pw / 2, y - ph / 2, pw, ph);
    } else {
      c.fillStyle = '#ece6db';
      c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      c.fillStyle = `rgb(${PINE})`;
      c.font = `500 ${Math.round(radius * 0.72)}px ${getComputedStyle(c.canvas).fontFamily}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(initials, x, y + 1);
    }
    c.restore();
  };

  return {
    drawStreets(c) {
      drawRiver(c, w, h, small, y => w * (small ? 0.6 : 0.52) + Math.sin(y * 0.012 + 1) * w * 0.07, 0.7);
      // Beside the heading the map fades out at both ends.
      drawRoads(c, streets, x => (linkOnMap ? smooth(0.1, 0.36, x / w) * (1 - smooth(0.9, 1, x / w)) : 1) * 1.15);
    },

    drawVisits(c, t) {
      if (chosen() !== who) {
        // The first pro is already on their way, so a still map shows a walk.
        start = who < 0 ? t - 2 : t + 0.4;
        who = chosen();
        walk = planWalk(who);
      }
      const pace = walk ? walk.length / PACE : 0;   // seconds one way
      if (walk && t - start > pace * 2 + AT_DOOR + 1.2) {
        walk = planWalk(who);
        start = t + 0.2;
      }

      let walked = 0;
      if (walk) {
        const out = t - start;
        const arrived = out - pace;
        const back = arrived - AT_DOOR;
        walked = back > 0 ? walk.length - back * PACE : out * PACE;
        const shown = smooth(0, 0.4, out) * (1 - smooth(pace, pace + 0.8, back));
        c.setLineDash([1, 8]);
        c.lineCap = 'round';
        c.strokeStyle = `rgba(${PINE},${0.75 * shown})`;
        c.lineWidth = 2.6;
        c.beginPath();
        for (const { x, y } of walk.path) c.lineTo(x, y);
        c.stroke();
        c.setLineDash([]);
        const door = walk.path[walk.path.length - 1];
        drawHouse(c, door, 10, shown, arrived > 0 ? shown : 0);
        if (arrived > 0 && arrived < 1.3) drawRing(c, door, 14 + arrived * 30, 1 - arrived / 1.3);
      }

      const all = people();
      homes.forEach((home, i) => {
        if (i !== who && all[i]) drawPortrait(c, all[i], corners[home].x, corners[home].y, false);
      });
      if (!all[who] || homes[who] === undefined) return;
      const at = walk ? pointAt(walk, walked) : corners[homes[who]];
      // Stand beside the door, never over its light or off the map's edge.
      const side = walk && walk.path[walk.path.length - 1].x < size * 4 ? -1 : 1;
      const aside = walk ? side * smooth(walk.length - size * 3, walk.length, walked) * size * 1.9 : 0;
      drawPortrait(c, all[who], at.x - aside, at.y, true);
    },
  };
}
