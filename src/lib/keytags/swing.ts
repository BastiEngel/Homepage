/**
 * Small pendulum physics for one keytag, in cells and seconds.
 * The ring swings on the line, tag and key swing on the ring, so every part pulls on the others.
 */
export interface SwingOptions {
	/** From the line to the point where tag and key lie on the ring */
	ringLength: number;
	/** The angle at which the key rests beside the tag */
	keyRest: number;
	/** Strength of the breeze */
	breeze?: number;
	/** Different start for the breeze */
	phase?: number;
}

const GRAVITY = 520;
/** The longest time that is calculated at once */
export const STEP = 1 / 120;
const TAG_LENGTH = 24;
const KEY_LENGTH = 15;
// However hard the tag is hit, it never flips over
const MAX_SPEED = 70;
const MAX_TURN = 3.4;
// Beyond this the plate hits the ring and pushes it along
const TAG_LIMIT = 0.9;
// Between tag and ring plane, otherwise the ring would cut through the walls of the hole
const YAW_MIN = 1;
const YAW_MAX = Math.PI - YAW_MIN;

interface Weight {
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** Inverse mass */
	w: number;
}

// Keeps two weights at a fixed distance, the lighter one gives way more
function hold(a: Weight, b: Weight, length: number) {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const distance = Math.hypot(dx, dy) || 1;
	const pull = (distance - length) / distance / (a.w + b.w);
	a.x += dx * pull * a.w;
	a.y += dy * pull * a.w;
	b.x -= dx * pull * b.w;
	b.y -= dy * pull * b.w;
}

const angle = (from: Weight, to: Weight) => Math.atan2(to.x - from.x, from.y - to.y);

export type Swing = ReturnType<typeof createSwing>;

export function createSwing({ ringLength, keyRest, breeze: strength = 1, phase = 0 }: SwingOptions) {
	const weight = (x: number, y: number, w: number): Weight => ({ x, y, vx: 0, vy: 0, w });
	const line = weight(0, 0, 0);
	const contact = weight(0, -ringLength, 5);
	const tag = weight(0, -ringLength - TAG_LENGTH, 1);
	const key = weight(Math.sin(keyRest) * KEY_LENGTH, -ringLength - Math.cos(keyRest) * KEY_LENGTH, 4);
	const moving = [contact, tag, key];

	const state = { ring: 0, tag: 0, key: keyRest, tagYaw: 0, ringYaw: YAW_MIN + 0.05 };
	let yawSpeed = 0;
	// Where the tag is pulled to, 0 is straight down
	let pull = 0;
	// From 0 to 1, a held tag swings less
	let grip = 0;
	let time = phase * 10;

	function step(dt: number) {
		time += dt;
		const breeze = (Math.sin(time * 1.1) * 7 + Math.sin(time * 2.7 + phase) * 5) * strength * (1 - grip * 0.8);
		const drag = 1 - (0.7 + grip * 2) * dt;
		// The key leans on the tag instead of hanging straight down
		const lean = Math.sin(keyRest) * GRAVITY;
		const before = moving.map(({ x, y }) => [x, y]);
		for (const m of moving) {
			m.vx += (breeze + (m === key ? lean : 0)) * dt;
			const down = m === tag ? pull : 0;
			m.vx += Math.sin(down) * GRAVITY * dt;
			m.vy -= Math.cos(down) * GRAVITY * dt;
			m.vx *= drag;
			m.vy *= drag;
			m.x += m.vx * dt;
			m.y += m.vy * dt;
		}
		for (let i = 0; i < 6; i++) {
			hold(line, contact, ringLength);
			hold(contact, tag, TAG_LENGTH);
			hold(contact, key, KEY_LENGTH);
		}
		const ringAngle = angle(line, contact);
		const over = angle(contact, tag) - ringAngle;
		if (Math.abs(over) > TAG_LIMIT) {
			const to = ringAngle + Math.sign(over) * TAG_LIMIT;
			tag.x = contact.x + Math.sin(to) * TAG_LENGTH;
			tag.y = contact.y - Math.cos(to) * TAG_LENGTH;
		}
		moving.forEach((m, i) => {
			m.vx = (m.x - before[i][0]) / dt;
			m.vy = (m.y - before[i][1]) / dt;
		});

		const calm = Math.sin(time * 0.6 + phase * 2) * (0.28 + 0.02 * strength);
		yawSpeed += ((calm - state.tagYaw) * 8 - yawSpeed * 1.1) * dt;
		state.tagYaw += yawSpeed * dt;
		state.ringYaw = Math.min(Math.max(state.ringYaw, state.tagYaw + YAW_MIN), state.tagYaw + YAW_MAX);
	}

	return {
		state,
		/** Hits the tag: sideways speed in cells per second and a turn in radians per second. */
		push(speed: number, turn = 0) {
			tag.vx = Math.min(Math.max(tag.vx + speed, -MAX_SPEED), MAX_SPEED);
			yawSpeed = Math.min(Math.max(yawSpeed + turn, -MAX_TURN), MAX_TURN);
		},
		/** The line under the ring changes its speed, everything on it lags behind. */
		jolt(vx: number, vy: number) {
			for (const m of moving) {
				m.vx -= vx;
				m.vy -= vy;
			}
		},
		/** Position and speed of the place on the tag that is `along` cells below the ring. */
		point(along: number) {
			const t = along / TAG_LENGTH;
			return {
				x: contact.x + (tag.x - contact.x) * t,
				y: contact.y + (tag.y - contact.y) * t,
				vx: contact.vx + (tag.vx - contact.vx) * t,
				vy: contact.vy + (tag.vy - contact.vy) * t
			};
		},
		/** How easily the tag moves when it is hit at this place. */
		give: (along: number) => (along / TAG_LENGTH) ** 2,
		/** Another tag bumps into this place from the direction x, y. */
		hit(along: number, x: number, y: number, impulse: number, turn: number) {
			const t = along / TAG_LENGTH;
			tag.vx += x * impulse * t;
			tag.vy += y * impulse * t;
			yawSpeed = Math.min(Math.max(yawSpeed + turn, -MAX_TURN), MAX_TURN);
		},
		/** Turns the tag a bit further and faster. */
		turn(yaw: number, speed: number) {
			state.tagYaw += yaw;
			yawSpeed += speed;
		},
		turnSpeed: () => yawSpeed,
		/** The angle of ring and tag together, seen from the line. */
		angle: () => angle(line, tag),
		/** Keeps the tag at this angle although nothing supports it, `strength` goes from 0 to 1. */
		keepAt(angle: number, strength: number) {
			pull = angle * strength;
			grip = strength;
		},
		update(seconds: number) {
			// Every frame moves by its exact time, otherwise the motion stutters
			const time = Math.min(seconds, 0.1);
			const steps = Math.ceil(time / STEP - 0.2);
			for (let i = 0; i < steps; i++) step(time / steps);
			state.ring = angle(line, contact);
			state.tag = angle(contact, tag);
			state.key = angle(contact, key);
			return state;
		}
	};
}
