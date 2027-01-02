// The way the line takes on the first visit: out of the camera, once around the window and from above onto its path

export interface TrackPoint { x: number; y: number; cos: number; sin: number; scale: number }

// Places in shares of the window, `scale` is how much closer than the page the line is there
const WAY = [
	{ x: 0.02, y: -0.75, scale: 20 },
	{ x: 0.14, y: 0.19, scale: 12 },
	{ x: 0.4, y: 0.7, scale: 7.5 },
	{ x: 0.89, y: 0.66, scale: 4.5 },
	{ x: 1, y: -0.04, scale: 2.8 },
	{ x: -0.06, y: -0.42, scale: 1.7 }
];
const DURATION = 2800;
// The end of the line follows later, in shares of the duration
const TAIL = { from: 0.4, to: 1.1 };
// How much longer the close parts take, otherwise they would rush by
const SLOW = 0.75;

const curve = (p: number, q: number, r: number, s: number, t: number) =>
	q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)));
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Leads to the start of a path with points every `step` px. All distances are those of the line itself,
 * so close parts are longer on screen. They are negative and end at 0, where the path starts.
 * With a `closeness` below 1 the line stays thinner, in a small window it couldn't take the bends otherwise.
 */
export function createSwirl(path: Omit<TrackPoint, 'scale'>[], step: number, closeness: number, toPage: (x: number, y: number) => { x: number; y: number }) {
	const way = [...WAY.map(({ x, y, scale }) => ({ ...toPage(x, y), depth: Math.log(1 + (scale - 1) * closeness) })), { ...path[0], depth: 0 }];
	// Arrives in the direction of the path
	const last = way[way.length - 1];
	const next = { x: last.x + path[0].cos * 300, y: last.y + path[0].sin * 300, depth: 0 };

	// Backwards from the path, so its points keep their distances
	const points: TrackPoint[] = [];
	const times = [0];
	let previous = { ...last };
	let covered = 0;
	let time = 0;
	const SAMPLES = 400;
	for (let i = way.length - 2; i >= 0; i--) {
		const [a, b, c, d] = [way[i - 1] ?? way[i], way[i], way[i + 1], way[i + 2] ?? next];
		for (let k = SAMPLES - 1; k >= 0; k--) {
			const t = k / SAMPLES;
			const x = curve(a.x, b.x, c.x, d.x, t);
			const y = curve(a.y, b.y, c.y, d.y, t);
			const depth = Math.max(0, curve(a.depth, b.depth, c.depth, d.depth, t));
			const scale = Math.exp(depth);
			const [dx, dy] = [previous.x - x, previous.y - y];
			const way = Math.hypot(dx, dy);
			covered += way / scale;
			time += (way / scale) * scale ** SLOW;
			previous = { x, y, depth };
			if (covered < (points.length + 1) * step) continue;
			points.push({ x, y, cos: dx / way, sin: dy / way, scale });
			times.push(time);
		}
	}
	points.reverse();
	const start = -points.length * step;

	// From the time that has passed on the way to a distance, both are 0 where the path starts
	function distance(at: number) {
		if (at >= 0) return at;
		let i = 1;
		while (i < times.length - 1 && times[i] < -at) i++;
		return -step * (i - 1 + clamp((-at - times[i - 1]) / (times[i] - times[i - 1])));
	}
	const begin = -times[times.length - 1];

	return {
		points: [...points, ...path.map((point) => ({ ...point, scale: 1 }))],
		start,
		/** Both ends of the line after some milliseconds, it finally reaches from 0 to `end`. */
		at(ms: number, end: number) {
			const t = ms / DURATION;
			const head = 1 - (1 - clamp(t)) ** 2;
			const tail = clamp((t - TAIL.from) / (TAIL.to - TAIL.from)) ** 1.5;
			return {
				tail: distance(begin * (1 - tail)),
				head: distance(begin + (end - begin) * head),
				done: t >= TAIL.to
			};
		}
	};
}

export type Swirl = ReturnType<typeof createSwirl>;

let first = true;

// Project pages are loaded on their own, so the way back from them loads the main page as well
function arrivesFromOutside() {
	const [load] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
	if (!load || new URL(load.name).pathname !== location.pathname) return false;
	return load.type === 'reload' || (load.type === 'navigate' && !document.referrer.startsWith(location.origin));
}

/** Only when the main page is opened from outside or reloaded, and not for people who prefer less motion. */
export function playsIntro() {
	if (typeof window === 'undefined') return false;
	const plays = first && arrivesFromOutside() && !location.hash && !matchMedia('(prefers-reduced-motion: reduce)').matches;
	first = false;
	return plays;
}
