import type { Swing } from './swing';

export interface Body {
	swing: Swing;
	/** Where the ring hangs in px, y points down */
	x: number;
	y: number;
	fan: number;
	/** Size of one block in px */
	cell: number;
}

// All sizes in cells
// From the hole to the center of the round end, the place where neighbours meet
const FOOT = 38;
// Hard plastic clicks, but it doesn't bounce for long
const BOUNCE = 0.45;
const SPIN = 0.022;
// Plates that touch turn together
const RUB = 0.04;

/** A place on the axis of the plate in page directions, `along` cells below the ring. */
function place({ swing, x, y, fan, cell }: Body, along: number) {
	const p = swing.point(along);
	const cos = Math.cos(fan);
	const sin = Math.sin(fan);
	return {
		x: x / cell + p.x * cos - p.y * sin,
		y: -y / cell + p.x * sin + p.y * cos,
		vx: p.vx * cos - p.vy * sin,
		vy: p.vx * sin + p.vy * cos
	};
}

/** How far the foot of one plate is from the axis of the other, negative once they have passed each other. */
function measure(foot: Body, plate: Body, side: 1 | -1) {
	const tip = place(foot, FOOT);
	const top = place(plate, 0);
	const end = place(plate, FOOT);
	const ux = (end.x - top.x) / FOOT;
	const uy = (end.y - top.y) / FOOT;
	// Points from the foot to the plate
	const nx = -uy * side;
	const ny = ux * side;
	const along = (tip.x - top.x) * ux + (tip.y - top.y) * uy;
	return { gap: (top.x - tip.x) * nx + (top.y - tip.y) * ny, along: Math.min(Math.max(along, 0), FOOT + 4), nx, ny, tip };
}

const closest = (left: Body, right: Body) => {
	const a = measure(left, right, 1);
	const b = measure(right, left, -1);
	return a.gap < b.gap
		? { ...a, foot: left, plate: right, side: 1 }
		: { ...b, foot: right, plate: left, side: -1 };
};

function rub(a: Swing, b: Swing) {
	const yaw = (b.state.tagYaw - a.state.tagYaw) * RUB * 0.5;
	const speed = (b.turnSpeed() - a.turnSpeed()) * RUB * 0.5;
	a.turn(yaw, speed);
	b.turn(-yaw, -speed);
}

/** Lets neighbours, ordered from left to right, bump into and lean on each other. Their heads overlap on the line. */
export function collide(bodies: Body[], plateWidth: number) {
	for (let i = 0; i < bodies.length - 1; i++) {
		const { foot, plate, side, gap, along, nx, ny, tip } = closest(bodies[i], bodies[i + 1]);
		// A plate that is turned away is narrower
		const width = (body: Body) => (plateWidth / 2) * Math.abs(Math.cos(body.swing.state.tagYaw));
		const depth = width(foot) + width(plate) - gap;
		if (depth <= 0) continue;
		rub(foot.swing, plate.swing);

		const hit = place(plate, along);
		const speed = (tip.vx - hit.vx) * nx + (tip.vy - hit.vy) * ny;
		const give = foot.swing.give(FOOT) + plate.swing.give(along);
		// Slow contacts just lean on each other
		const bounce = speed > 4 ? 1 + BOUNCE : 1;
		const impulse = (Math.max(speed, 0) * bounce) / give;
		const shift = (depth * 0.25) / give;
		const push = (body: Body, at: number, way: number) => {
			const cos = Math.cos(body.fan);
			const sin = Math.sin(body.fan);
			const x = (nx * cos + ny * sin) * way;
			const y = (ny * cos - nx * sin) * way;
			body.swing.hit(at, x, y, impulse, shift, speed > 4 ? way * side * impulse * SPIN : 0);
		};
		push(foot, FOOT, -1);
		push(plate, along, 1);
	}
}
