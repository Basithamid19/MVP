/* ─── Street map ────────────────────────────────────────────────────────────
 * The moving drawing behind the Find a pro heading: an invented neighbourhood
 * where dots walk the shortest path to a front door, which lights up. It is
 * decoration, not live tracking — never feed it real pros or addresses.
 * The same seed and size always give the same streets.
 * ────────────────────────────────────────────────────────────────────────── */

interface Corner { x: number; y: number; next: number[] }
interface Visit {
  path:   Corner[];
  dist:   number[];   // distance walked at each corner
  length: number;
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

export function createStreetMap(w: number, h: number, seed = 11) {
  const rand  = seeded(seed);
  const small = w < SMALL;
  const block = small ? 58 : 78;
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
      const cameFrom = new Map([[from, -1]]);
      const queue = [from];
      while (queue.length && !cameFrom.has(door)) {
        const at = queue.shift()!;
        for (const n of corners[at].next) {
          if (!cameFrom.has(n)) { cameFrom.set(n, at); queue.push(n); }
        }
      }
      if (!cameFrom.has(door)) continue;

      const path: Corner[] = [];
      for (let at = door; at !== -1; at = cameFrom.get(at)!) path.unshift(corners[at]);
      if (path.length < 4) continue;

      const dist = [0];
      for (let i = 1; i < path.length; i++) {
        dist.push(dist[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
      }
      return { path, dist, length: dist[dist.length - 1], start, speed: 46 + rand() * 26 };
    }
    return null;
  };
  const visits = Array.from({ length: small ? 4 : 7 }, (_, i) => planVisit(-i * 1.1));

  const pointAt = ({ path, dist }: Visit, walked: number) => {
    let i = 1;
    while (i < dist.length - 1 && dist[i] < walked) i++;
    const f = (walked - dist[i - 1]) / (dist[i] - dist[i - 1]);
    return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * f, y: path[i - 1].y + (path[i].y - path[i - 1].y) * f };
  };

  const dot = (c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };

  return {
    /** River and streets. These never move, so draw them once. */
    drawStreets(c: CanvasRenderingContext2D) {
      c.lineCap = 'round';
      c.lineJoin = 'round';
      const water = c.createLinearGradient(0, 0, w, 0);
      water.addColorStop(small ? 0 : 0.35, `rgba(${RIVER},${small ? 0.35 : 0})`);
      water.addColorStop(small ? 1 : 0.65, `rgba(${RIVER},0.7)`);
      c.strokeStyle = water;
      c.lineWidth = small ? 20 : 32;
      c.beginPath();
      for (let y = -30; y <= h + 30; y += 10) {
        c.lineTo(riverX + Math.sin(y * 0.011 + riverBend) * w * 0.09 + y * 0.12, y);
      }
      c.stroke();

      for (const { a, b, main } of streets) {
        const shown = small ? 0.4 : smooth(0.3, 0.62, (a.x + b.x) / 2 / w);
        if (shown < 0.02) continue;
        c.strokeStyle = `rgba(${PINE},${0.17 * shown})`;
        c.lineWidth = main ? 3.2 : 1.4;
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      }
    },

    /** Doors and the dots on their way to them, at time t in seconds. */
    drawVisits(c: CanvasRenderingContext2D, t: number) {
      const strength = small ? 0.55 : 1;
      visits.forEach((v, i) => {
        if (!v) return;
        const walked = (t - v.start) * v.speed;
        const arrived = (walked - v.length) / v.speed;   // seconds since arrival
        if (arrived > 2.6) { visits[i] = planVisit(t + rand() * 1.5); return; }
        if (walked < 0) return;

        const { x, y } = v.path[v.path.length - 1];
        const left = strength * (1 - smooth(1.4, 2.6, arrived));
        c.fillStyle = `rgba(${PINE},${0.85 * left})`;
        c.beginPath();
        c.moveTo(x - 7, y);
        c.lineTo(x, y - 8);
        c.lineTo(x + 7, y);
        c.lineTo(x + 7, y + 7);
        c.lineTo(x - 7, y + 7);
        c.fill();

        if (arrived > 0) {
          c.fillStyle = `rgba(${OCHRE},${left})`;
          c.fillRect(x - 2, y + 1, 4, 6);
          c.strokeStyle = `rgba(${OCHRE},${strength * (1 - smooth(0, 1.5, arrived))})`;
          c.lineWidth = 2;
          c.beginPath();
          c.arc(x, y, 8 + arrived * 20, 0, Math.PI * 2);
          c.stroke();
        }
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
