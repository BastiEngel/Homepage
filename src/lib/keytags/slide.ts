import type { GarlandPoint } from '$lib/types';

/** The line the keys hang on, in page px. `angle` is its direction in radians, y points down. */
export interface Rail { at: (distance: number) => { x: number; y: number; angle: number } }

const STEP = 1 / 240;
// In px per second squared, for blocks of one px
const GRAVITY = 430;
const DRAG = 1.5;
// Pulls every key to its own place once it got there
const SPRING = 26;
const SETTLE = 5;
const BOUNCE = 0.35;
// Seconds between two keys
const DELAY = 0.11;

/** Lets keys slide down a line like beads on a wire until each one rests at its point. */
export function createSlide(rail: Rail, points: GarlandPoint[], cell: number, above: number) {
	const last = points.length - 1;
	const beads = points.map((point, i) => ({
		// Already in a row
		at: -above - points[last].distance + point.distance,
		speed: 60 * cell,
		rest: point.distance,
		// The one in front has the longest way
		wait: (last - i) * DELAY,
		arrived: 0,
		vx: 0,
		vy: 0
	}));

	function step(dt: number) {
		for (const bead of beads) {
			if ((bead.wait -= dt) > 0) continue;
			const { angle } = rail.at(bead.at);
			if (bead.at > bead.rest) bead.arrived = Math.max(bead.arrived, 0.001);
			if (bead.arrived) bead.arrived = Math.min(1, bead.arrived + dt * 0.7);
			const hold = bead.arrived;
			bead.speed += Math.sin(angle) * GRAVITY * cell * (1 - hold) * dt;
			bead.speed += (bead.rest - bead.at) * SPRING * hold * dt;
			bead.speed *= 1 - (DRAG + SETTLE * hold) * dt;
			bead.at += bead.speed * dt;
		}
		for (let i = 0; i < last; i++) {
			const [a, b] = [beads[i], beads[i + 1]];
			if (a.wait > 0) continue;
			const overlap = (b.rest - a.rest) * 0.8 - (b.at - a.at);
			if (overlap <= 0) continue;
			a.at -= overlap / 2;
			b.at += overlap / 2;
			const hit = a.speed - b.speed;
			if (hit <= 0) continue;
			// Bumping into the next one also means that the place is reached
			if (b.arrived) a.arrived = Math.max(a.arrived, 0.001);
			a.speed -= (hit * (1 + BOUNCE)) / 2;
			b.speed += (hit * (1 + BOUNCE)) / 2;
		}
	}

	return {
		/** Calls `move` for every key with its place and how much its speed changed. */
		update(seconds: number, move: (index: number, place: ReturnType<Rail['at']>, dvx: number, dvy: number) => void) {
			const steps = Math.ceil(seconds / STEP);
			for (let i = 0; i < steps; i++) step(seconds / steps);
			beads.forEach((bead, i) => {
				const place = rail.at(bead.at);
				const speed = bead.wait > 0 ? 0 : bead.speed;
				const vx = Math.cos(place.angle) * speed;
				const vy = Math.sin(place.angle) * speed;
				move(i, place, vx - bead.vx, vy - bead.vy);
				Object.assign(bead, { vx, vy });
			});
		},
		started: () => beads.some(({ wait }) => wait <= 0),
		done: () => beads.every(({ at, rest, speed, arrived }) => arrived === 1 && Math.abs(rest - at) < 0.3 && Math.abs(speed) < 3)
	};
}
