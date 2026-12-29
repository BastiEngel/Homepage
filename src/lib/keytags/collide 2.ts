import { TAG_SIZE } from './keytag';
import type { Swing } from './swing';

export interface Body {
	swing: Swing;
	/** Where the ring hangs in px, y points down */
	x: number;
	y: number;
	fan: number;
	/** Size of one block in px */
	cell: number;
	/** From 0 to 1, a lifted tag is out of the way of the others */
	lift: number;
}

// All sizes in cells
// From the hole to the place where the distance to the neighbour is measured
const SHOULDER = 24;
// The contact is slightly springy, a hard one would flicker while the tags lean on each other
const STIFFNESS = 1100;
const DAMPING = 45;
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

/** How far the shoulder of one plate is from the axis of the other, negative once they have passed each other. */
function measure(shoulder: Body, plate: Body, side: 1 | -1) {
	const tip = place(shoulder, SHOULDER);
	const top = place(plate, 0);
	const end = place(plate, SHOULDER);
	const ux = (end.x - top.x) / SHOULDER;
	const uy = (end.y - top.y) / SHOULDER;
	// Points from the shoulder to the plate
	const nx = -uy * side;
	const ny = ux * side;
	const along = (tip.x - top.x) * ux + (tip.y - top.y) * uy;
	return { gap: (top.x - tip.x) * nx + (top.y - tip.y) * ny, along: Math.min(Math.max(along, 0), SHOULDER + 4), nx, ny, tip };
}

const closest = (left: Body, right: Body) => {
	const a = measure(left, right, 1);
	const b = measure(right, left, -1);
	return a.gap < b.gap
		? { ...a, shoulder: left, plate: right, side: 1 }
		: { ...b, shoulder: right, plate: left, side: -1 };
};

function rub(a: Swing, b: Swing, touch: number) {
	const yaw = (b.state.tagYaw - a.state.tagYaw) * RUB * touch * 0.5;
	const speed = (b.turnSpeed() - a.turnSpeed()) * RUB * touch * 0.5;
	a.turn(yaw, speed);
	b.turn(-yaw, -speed);
}

function lean(left: Body, right: Body, distance: number, seconds: number) {
	const { shoulder, plate, side, gap, along, nx, ny, tip } = closest(left, right);
	// A plate that is turned away is narrower
	const width = (body: Body) => TAG_SIZE.width * 0.5 * Math.abs(Math.cos(body.swing.state.tagYaw));
	const room = distance * (1 - 2 * Math.max(left.lift, right.lift));
	const depth = room - TAG_SIZE.width + width(shoulder) + width(plate) - gap;
	if (depth <= 0) return;
	const touch = Math.min(depth, 1);
	rub(shoulder.swing, plate.swing, touch);

	const hit = place(plate, along);
	const speed = (tip.vx - hit.vx) * nx + (tip.vy - hit.vy) * ny;
	const give = shoulder.swing.give(SHOULDER) + plate.swing.give(along);
	const impulse = Math.max((depth * STIFFNESS + speed * touch * DAMPING) * seconds, 0) / give;
	// Only a real hit turns them, the breeze doesn't
	const push = (body: Body, at: number, way: number) => {
		const cos = Math.cos(body.fan);
		const sin = Math.sin(body.fan);
		const x = (nx * cos + ny * sin) * way;
		const y = (ny * cos - nx * sin) * way;
		body.swing.hit(at, x, y, impulse, speed > 15 ? way * side * impulse * SPIN : 0);
	};
	push(shoulder, SHOULDER, -1);
	push(plate, along, 1);
}

/**
 * Lets neighbours, ordered from left to right, bump into and lean on each other. With a `distance`
 * above their width they only touch near the ring and fan out below.
 */
export function collide(bodies: Body[], distance: number, seconds: number) {
	for (let i = 0; i < bodies.length - 1; i++) {
		lean(bodies[i], bodies[i + 1], distance, seconds);
		// Without the lifted tag between them its neighbours close the gap
		if (bodies[i + 1].lift && bodies[i + 2]) lean(bodies[i], bodies[i + 2], distance, seconds);
	}
}
