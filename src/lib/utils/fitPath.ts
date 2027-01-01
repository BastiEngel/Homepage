// Fits the hand-drawn lines to pages that are taller than the drawing, which
// is the case on every window narrower than the 1440px design width: the
// drawing shrinks with the width while the content grows in height.
//
// Instead of stretching the drawing (loops turn into tall ovals) or appending
// generic curves, the line drifts downwards while it is being drawn: every bit
// of downward length adds a bit of extra height. Curves and loops keep their
// size and character, they only sit further apart.

export type P = [number, number];
export type Seg = [P, P, P, P];

/**
 * The drawings match content at full size. Where the project pages are scaled down, the line
 * shrinks as much as the text column does, seen from the lower edge of the cover (`origin`).
 */
export function contentFit(svg: Element | undefined) {
	const style = getComputedStyle(document.documentElement);
	const scale = parseFloat(style.getPropertyValue('--project-scale')) || 1;
	const rem = parseFloat(style.fontSize);
	const column = (zoom: number) => Math.min(56 * rem * zoom, window.innerWidth - 6 * rem * zoom);
	const main = svg?.parentElement;
	const cover = main?.querySelector('.hero-media');
	return {
		scale: Math.min(1, column(scale) / column(1)),
		origin: main && cover ? cover.getBoundingClientRect().bottom - main.getBoundingClientRect().top : 0
	};
}

export const DESIGN_WIDTH = 1440;

// Project pages: distance from the end of the line to the page end, just above the footer
export const END_GAP = 480;

/** Parses the M/L/c/C commands used by the drawings into absolute cubics. */
export function parseCubics(d: string): Seg[] {
	const tokens = d.match(/[A-Za-z]|[-+]?[0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?/g) || [];
	const segs: Seg[] = [];
	let cx = 0, cy = 0, i = 0;
	const isNumber = () => i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]);
	const point = (ox: number, oy: number): P => [ox + parseFloat(tokens[i++]), oy + parseFloat(tokens[i++])];
	while (i < tokens.length) {
		const cmd = tokens[i++];
		if (cmd === 'M') {
			while (isNumber()) [cx, cy] = point(0, 0);
		} else if (cmd === 'L') {
			while (isNumber()) {
				const a: P = [cx, cy];
				[cx, cy] = point(0, 0);
				const at = (t: number): P => [a[0] + (cx - a[0]) * t, a[1] + (cy - a[1]) * t];
				segs.push([a, at(1 / 3), at(2 / 3), [cx, cy]]);
			}
		} else if (cmd === 'C' || cmd === 'c') {
			while (isNumber()) {
				const ox = cmd === 'c' ? cx : 0;
				const oy = cmd === 'c' ? cy : 0;
				const seg: Seg = [[cx, cy], point(ox, oy), point(ox, oy), point(ox, oy)];
				segs.push(seg);
				[cx, cy] = seg[3];
			}
		} else {
			while (isNumber()) i++;
		}
	}
	return segs;
}

export function scaleSegs(segs: Seg[], sx: number, sy: number): Seg[] {
	return segs.map((seg) => seg.map(([x, y]) => [x * sx, y * sy]) as Seg);
}

export function toPathD(segs: Seg[]): string {
	if (!segs.length) return '';
	const f = ([x, y]: P) => `${x.toFixed(2)},${y.toFixed(2)}`;
	return `M${f(segs[0][0])}` + segs.map(([, a, b, c]) => `C${f(a)} ${f(b)} ${f(c)}`).join('');
}

function pointAt([a, b, c, d]: Seg, t: number): P {
	const u = 1 - t;
	const k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
	return [
		k0 * a[0] + k1 * b[0] + k2 * c[0] + k3 * d[0],
		k0 * a[1] + k1 * b[1] + k2 * c[1] + k3 * d[1]
	];
}

export interface Sample { x: number; y: number; s: number }

/** Points along the line with their distance from its start. */
export function sampleSegs(segs: Seg[], perSeg = 16): Sample[] {
	if (!segs.length) return [];
	let [x, y] = segs[0][0];
	let s = 0;
	const out: Sample[] = [{ x, y, s }];
	for (const seg of segs) {
		for (let k = 1; k <= perSeg; k++) {
			const [nx, ny] = pointAt(seg, k / perSeg);
			s += Math.hypot(nx - x, ny - y);
			x = nx;
			y = ny;
			out.push({ x, y, s });
		}
	}
	return out;
}

export interface Measured { length: number; at: (distance: number) => { x: number; y: number } }

/** Same as getTotalLength() and getPointAtLength(), which take half a millisecond per call on long paths. */
export function measureSegs(segs: Seg[]): Measured {
	const pts = sampleSegs(segs, 64);
	const length = pts.length ? pts[pts.length - 1].s : 0;
	return {
		length,
		at(distance) {
			let low = 0;
			let high = pts.length - 1;
			while (high - low > 1) {
				const middle = (low + high) >> 1;
				if (pts[middle].s <= distance) low = middle;
				else high = middle;
			}
			const a = pts[low], b = pts[high];
			const t = b.s > a.s ? Math.min(1, Math.max(0, (distance - a.s) / (b.s - a.s))) : 0;
			return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
		}
	};
}

/** Points at equal distances of about `gap` px, both ends included. */
export function spacedPoints({ length, at }: Measured, gap: number) {
	const count = Math.max(2, Math.ceil(length / gap));
	const step = length / count;
	return { points: Array.from({ length: count + 1 }, (_, i) => at(i * step)), step };
}

export function splitSeg([p0, p1, p2, p3]: Seg): [Seg, Seg] {
	const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
	const q0 = mid(p0, p1), q1 = mid(p1, p2), q2 = mid(p2, p3);
	const r0 = mid(q0, q1), r1 = mid(q1, q2);
	const s = mid(r0, r1);
	return [[p0, q0, r0, s], [s, r1, q2, p3]];
}

/** Extra height by distance along the line, as lookup over the segment ends. */
export interface Drift { s: number[]; dy: number[] }

function driftAt({ s, dy }: Drift, at: number): number {
	const i = s.findIndex((v) => v >= at);
	if (i < 0) return dy[dy.length - 1];
	if (i === 0) return dy[0];
	return dy[i - 1] + ((dy[i] - dy[i - 1]) * (at - s[i - 1])) / Math.max(1e-6, s[i] - s[i - 1]);
}

/**
 * Lets the line end at `endY`. The first `keep` px of height stay exactly as
 * drawn, since that part already matches the content next to it. `splits`
 * halves every piece that often, so the drift can follow the line closely.
 */
export function fitSegs(drawn: Seg[], endY: number, keep: number, splits = 3): { segs: Seg[]; drift: Drift } {
	let segs = drawn;
	for (let i = 0; i < splits; i++) segs = segs.flatMap(splitSeg);
	const s = [0];
	for (const seg of segs) {
		const pts = sampleSegs([seg], 4);
		s.push(s[s.length - 1] + pts[pts.length - 1].s);
	}
	const length = s[s.length - 1];
	const kept = segs.findIndex((seg) => seg[0][1] > keep);
	const from = Math.min(length * 0.5, s[Math.max(0, kept)]);
	const ramp = (length - from) * 0.25;

	// Full drift where the line runs down, none where it runs up: loops stay loops
	const weight = (a: P, b: P, at: number) => {
		const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const u = Math.min(1, Math.max(0, (at - from) / ramp));
		return len > 0 ? u * u * (3 - 2 * u) * (0.5 + (b[1] - a[1]) / len / 2) : 0;
	};
	const w0 = segs.map((seg, i) => weight(seg[0], seg[1], s[i]));
	const w1 = segs.map((seg, i) => weight(seg[2], seg[3], s[i + 1]));
	const sum = [0];
	segs.forEach((_, i) => sum.push(sum[i] + ((w0[i] + w1[i]) / 2) * (s[i + 1] - s[i])));

	const extra = segs.length ? endY - segs[segs.length - 1][3][1] : 0;
	const rate = extra / Math.max(1, sum[sum.length - 1]);
	const dy = sum.map((v) => v * rate);
	return {
		// Handles move in proportion to their length, so the joins stay smooth
		segs: segs.map(([a, b, c, d], i): Seg => [
			[a[0], a[1] + dy[i]],
			[b[0], b[1] + dy[i] + rate * w0[i] * Math.hypot(b[0] - a[0], b[1] - a[1])],
			[c[0], c[1] + dy[i + 1] - rate * w1[i] * Math.hypot(d[0] - c[0], d[1] - c[1])],
			[d[0], d[1] + dy[i + 1]]
		]),
		drift: { s, dy }
	};
}

/**
 * Moves branches along with a drifted main line: every branch follows the
 * point it grows out of, on the main line or on another branch.
 */
export function driftBranches(main: Seg[], branches: Seg[][], drift: Drift): Seg[][] {
	const mainPts = sampleSegs(main);
	const samples = branches.map((b) => sampleSegs(b));
	const nearest = (pts: Sample[], p: Sample) => {
		let best = Infinity, s = 0;
		for (const q of pts) {
			const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
			if (d < best) { best = d; s = q.s; }
		}
		return { best, s };
	};
	const onMain = samples.map((pts) => {
		const a = nearest(mainPts, pts[0]);
		const b = nearest(mainPts, pts[pts.length - 1]);
		return a.best <= b.best ? a : b;
	});
	// Attach to the closest line first, so chains always lead back to the main line
	const shifts: number[] = new Array(branches.length);
	const link = onMain.map((m) => ({ best: m.best, shift: driftAt(drift, m.s) }));
	const open = new Set(branches.keys());
	while (open.size) {
		let next = -1;
		for (const i of open) if (next < 0 || link[i].best < link[next].best) next = i;
		open.delete(next);
		shifts[next] = link[next].shift;
		for (const i of open) {
			const pts = samples[i];
			const best = Math.min(
				nearest(samples[next], pts[0]).best,
				nearest(samples[next], pts[pts.length - 1]).best
			);
			if (best < link[i].best) link[i] = { best, shift: shifts[next] };
		}
	}
	return branches.map((segs, i) =>
		segs.map((seg) => seg.map(([x, y]) => [x, y + shifts[i]]) as Seg)
	);
}

/**
 * Share of the line that is drawn when its tip should be at height y. Averaged
 * over `smooth` px so the tip does not race through horizontal stretches.
 */
export function makeReveal(segs: Seg[], smooth: number): (y: number) => number {
	const pts = sampleSegs(segs, 4);
	const length = pts.length ? pts[pts.length - 1].s : 0;
	if (length <= 0) return () => 1;
	const STEP = 10;
	const y0 = pts.reduce((m, p) => Math.min(m, p.y), Infinity);
	const y1 = pts.reduce((m, p) => Math.max(m, p.y), -Infinity);
	const n = Math.ceil((y1 - y0) / STEP) + 1;
	const first: number[] = [];
	for (let i = 0, k = 0; i < n; i++) {
		while (k < pts.length - 1 && pts[k].y < y0 + i * STEP) k++;
		first.push(pts[k].s / length);
	}
	const r = Math.round(smooth / 2 / STEP);
	const sum = [0];
	for (const v of first) sum.push(sum[sum.length - 1] + v);
	const smoothed = first.map((_, i) => {
		const q = Math.min(r, i, n - 1 - i);
		return (sum[i + q + 1] - sum[i - q]) / (2 * q + 1);
	});
	smoothed[n - 1] = 1;
	return (y) => {
		const t = (y - y0) / STEP;
		if (t <= 0) return 0;
		if (t >= n - 1) return 1;
		const i = Math.floor(t);
		return smoothed[i] + (smoothed[i + 1] - smoothed[i]) * (t - i);
	};
}

/**
 * Page height the tip of the line should have reached: 60% down the window, the bottom edge at the end.
 * The higher `late`, the longer it stays at 60%.
 */
export function revealTipY(scrollY: number, innerH: number, pageH: number, late = 1): number {
	const progress = Math.min(1, Math.max(0, scrollY / Math.max(1, pageH - innerH)));
	return scrollY + innerH * (0.6 + 0.4 * progress ** late);
}
