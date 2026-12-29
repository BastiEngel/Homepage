// One shared RAF loop driving all animations of a page, at ~30 fps unless they ask for more.
// Avoids N separate requestAnimationFrame chains running in parallel.

type TickFn = (now: number, dt: number) => void;

// Shortest time between two ticks in ms. A bit less than the exact time, otherwise
// frames that come slightly early are skipped and the motion stutters
const HALF_RATE = 30;
export const FULL_RATE = 14;

const fns = new Map<TickFn, { gap: number; last: number }>();
let rafId = 0;

function tick(now: number) {
	rafId = requestAnimationFrame(tick);
	for (const [fn, timing] of fns) {
		if (now - timing.last < timing.gap) continue;
		const dt = timing.last === 0 ? 16.667 : Math.min(now - timing.last, 50);
		timing.last = now;
		fn(now, dt);
	}
}

export function addTicker(fn: TickFn, gap = HALF_RATE) {
	fns.set(fn, { gap, last: 0 });
	if (fns.size === 1) rafId = requestAnimationFrame(tick);
}

export function removeTicker(fn: TickFn) {
	fns.delete(fn);
	if (fns.size === 0) {
		cancelAnimationFrame(rafId);
		rafId = 0;
	}
}
