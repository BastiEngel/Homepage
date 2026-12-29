/**
 * Small pendulum physics for one keytag, in cells and seconds.
 * The ring swings on the line, tag and key swing on the ring, so every part pulls on the others.
 */
export interface SwingOptions {
	/** From the line to the point where tag and key lie on the ring */
	ringLength: number;
	/** The angle at which the key rests beside the tag */
	keyRest: number;
	/** Different start for the breeze */
	phase?: number;
}

const GRAVITY = 520;
const STEP = 1 / 120;
const TAG_LENGTH = 24;
const KEY_LENGTH = 15;
// However hard the tag is hit, it never flips over
const MAX_SPEED = 70;
const MAX_TURN = 2.5;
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

export function createSwing({ ringLength, keyRest, phase = 0 }: SwingOptions) {
	const weight = (x: number, y: number, w: number): Weight => ({ x, y, vx: 0, vy: 0, w });
	const line = weight(0, 0, 0);
	const contact = weight(0, -ringLength, 5);
	const tag = weight(0, -ringLength - TAG_LENGTH, 1);
	const key = weight(Math.sin(keyRest) * KEY_LENGTH, -ringLength - Math.cos(keyRest) * KEY_LENGTH, 4);
	const moving = [contact, tag, key];

	const state = { ring: 0, tag: 0, key: keyRest, tagYaw: 0, ringYaw: YAW_MIN + 0.05 };
	let yawSpeed = 0;
	let time = phase * 10;
	let rest = 0;

	function step() {
		time += STEP;
		const breeze = Math.sin(time * 1.1) * 7 + Math.sin(time * 2.7 + phase) * 5;
		// The key leans on the tag instead of hanging straight down
		const lean = Math.sin(keyRest) * GRAVITY;
		const before = moving.map(({ x, y }) => [x, y]);
		for (const m of moving) {
			m.vx += (breeze + (m === key ? lean : 0)) * STEP;
			m.vy -= GRAVITY * STEP;
			m.vx *= 1 - 0.7 * STEP;
			m.vy *= 1 - 0.7 * STEP;
			m.x += m.vx * STEP;
			m.y += m.vy * STEP;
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
			m.vx = (m.x - before[i][0]) / STEP;
			m.vy = (m.y - before[i][1]) / STEP;
		});

		const calm = Math.sin(time * 0.6 + phase * 2) * 0.22;
		yawSpeed += ((calm - state.tagYaw) * 14 - yawSpeed * 1.5) * STEP;
		state.tagYaw += yawSpeed * STEP;
		state.ringYaw = Math.min(Math.max(state.ringYaw, state.tagYaw + YAW_MIN), state.tagYaw + YAW_MAX);
	}

	return {
		state,
		/** Hits the tag: sideways speed in cells per second and a turn in radians per second. */
		push(speed: number, turn = 0) {
			tag.vx = Math.min(Math.max(tag.vx + speed, -MAX_SPEED), MAX_SPEED);
			yawSpeed = Math.min(Math.max(yawSpeed + turn, -MAX_TURN), MAX_TURN);
		},
		update(seconds: number) {
			rest = Math.min(rest + seconds, 0.1);
			for (; rest >= STEP; rest -= STEP) step();
			state.ring = angle(line, contact);
			state.tag = angle(contact, tag);
			state.key = angle(contact, key);
			return state;
		}
	};
}
