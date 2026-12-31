import * as THREE from 'three';

// All in millimeters and seconds, the cloth hangs from the top of its geometry
const COLUMNS = 44;
const ROWS = 34;
// The drawn surface is this much finer than the one that is calculated, and so long is a step
const FINE = 3;
const STEP = 1 / 240;
// Its middle line is walked along in this many steps
const LINE = 400;
// After a long break it catches up only so many seconds
const CATCH_UP = 0.1;
const GRAVITY = 6200;
// Of the folds, the layers between them need their space
const RADIUS = 30;
// How much of its depth is left when it lies flat
const FLAT = 0.2;
// So deep are the folds at the hem
const PLEAT = 15;
// The part of the length that keeps its shape like on a hanger, below it gets loose
const STIFF = 0.07;
// How fast it follows its pose, per second: closely while it unfolds, at the shoulders and at the hem
const GUIDED = 45;
const FIRM = 14;
const LOOSE = 7;

const { lerp, smoothstep } = THREE.MathUtils;
// Falls open, swings a little too far and back, then comes to rest
const drop = (value: number) => {
	const past = Math.max(0, value - 1);
	return 1 - smoothstep(value, 0, 1) - 0.3 * past * Math.exp(-2.6 * past) * Math.sin(past * 6);
};
const mod = (value: number) => ((value % 1) + 1) % 1;

/**
 * Turns a garment, that is open at the front, into cloth that is folded twice like a letter at 0 seconds.
 * It unfolds in a fixed way, the matrix places it, and once it hangs it swings behind the movement.
 */
export function drape(geometry: THREE.BufferGeometry, size: number) {
	const scanned = geometry.getAttribute('position');
	const { count } = scanned;
	const index = geometry.index!.array;
	geometry.computeBoundingBox();
	const { min, max } = geometry.boundingBox!;
	const length = (max.y - min.y) * size;
	const middle = ((min.x + max.x) / 2) * size;

	// The texture splits points at its seams, they still have to share their normal
	const shared = new Map<string, number>();
	const point = new Uint32Array(count);
	const found: number[] = [];
	for (let i = 0; i < count; i++) {
		const at = [scanned.getX(i), scanned.getY(i), scanned.getZ(i)];
		const key = at.map((value) => Math.round(value * 10)).join();
		if (!shared.has(key)) {
			shared.set(key, shared.size);
			found.push(at[0] * size - middle, (max.y - at[1]) * size, at[2] * size);
		}
		point[i] = shared.get(key)!;
	}
	const rest = Float64Array.from(found);
	const points = rest.length / 3;
	const triangles = Uint32Array.from(index, (i) => point[i]);

	// ── The net ─────────────────────────────────────────────────────────────

	// Around the garment from one front edge to the other, 0 and 1 are the front
	const around = (i: number) => mod(Math.atan2(rest[i * 3], rest[i * 3 + 2]) / (Math.PI * 2));
	const slots = new Array(120).fill(0);
	for (let i = 0; i < points; i++) {
		const down = rest[i * 3 + 1] / length;
		if (down > 0.25 && down < 0.7) slots[Math.floor(around(i) * 120)]++;
	}
	let gap = 0;
	let start = 0;
	for (let i = -20; i < 20; i++) {
		let size = 0;
		while (size < 20 && slots[(i + size + 120) % 120] < 2) size++;
		if (size > gap) [gap, start] = [size, (i + size) / 120];
	}
	const span = 1 - gap / 120;
	const column = (i: number) => {
		const u = mod(around(i) - start) / span;
		// In the gap it belongs to the nearer edge
		return u <= 1 ? u : u - 1 < (1 / span - 1) / 2 ? 1 : 0;
	};

	// The distance from the middle in each part of the net
	const radius = new Float64Array(COLUMNS * ROWS);
	const weight = new Float64Array(COLUMNS * ROWS);
	for (let i = 0; i < points; i++) {
		const c = Math.round(column(i) * (COLUMNS - 1));
		const r = Math.round((rest[i * 3 + 1] / length) * (ROWS - 1));
		radius[r * COLUMNS + c] += Math.hypot(rest[i * 3], rest[i * 3 + 2]);
		weight[r * COLUMNS + c]++;
	}
	// Fills the empty parts and evens out the rest
	for (let round = 0; round < 6; round++) {
		const [from, share] = [radius.slice(), weight.slice()];
		for (let r = 0; r < ROWS; r++) {
			for (let c = 0; c < COLUMNS; c++) {
				let sum = 0;
				let all = 1e-9;
				for (let y = Math.max(0, r - 1); y <= Math.min(ROWS - 1, r + 1); y++) {
					for (let x = Math.max(0, c - 1); x <= Math.min(COLUMNS - 1, c + 1); x++) {
						const w = Math.min(1, share[y * COLUMNS + x]);
						if (w) sum += (from[y * COLUMNS + x] / share[y * COLUMNS + x]) * w;
						all += w;
					}
				}
				radius[r * COLUMNS + c] = sum / all;
				weight[r * COLUMNS + c] = all > 0.01 ? 1 : 0;
			}
		}
	}
	const nodes = COLUMNS * ROWS;
	const hanging = new Float64Array(nodes * 3);
	const pleated = new Float64Array(nodes * 3);
	for (let r = 0; r < ROWS; r++) {
		for (let c = 0; c < COLUMNS; c++) {
			const n = r * COLUMNS + c;
			const angle = (start + (c / (COLUMNS - 1)) * span) * Math.PI * 2;
			hanging.set([Math.sin(angle) * radius[n], (r / (ROWS - 1)) * length, Math.cos(angle) * radius[n]], n * 3);
			// More fabric than needed towards the hem, that's what lays itself in folds
			const down = r / (ROWS - 1);
			const wave = Math.sin(c * 0.95 + Math.sin(c * 0.37) * 1.3 + down * 0.9) * (0.75 + 0.25 * Math.sin(c * 0.53 + 2));
			const out = radius[n] + wave * PLEAT * smoothstep(down, 0.12, 0.8);
			pleated.set([Math.sin(angle) * out, down * length, Math.cos(angle) * out], n * 3);
		}
	}

	// Middle line of the cloth when both folds are bent this far, folded its lower thirds lie on top of each other
	const arc = Math.PI * RADIUS;
	const panel = (length - arc * 2) / 3;
	const line = Array.from({ length: LINE + 1 }, () => [0, 0, 0]);
	const middleOf = [0, 0];
	function bendLine(first: number, second: number) {
		const part = length / LINE;
		middleOf.fill(0);
		for (let r = 0, y = 0, z = 0; r <= LINE; r++) {
			const bend = (from: number) => Math.min(1, Math.max(0, (r * part - from) / arc)) * Math.PI;
			const angle = bend(panel) * first - bend(panel * 2 + arc) * second;
			line[r][0] = y;
			line[r][1] = z;
			line[r][2] = angle;
			middleOf[0] += y / (LINE + 1);
			middleOf[1] += z / (LINE + 1);
			y -= Math.cos(angle) * part;
			z -= Math.sin(angle) * part;
		}
	}
	const place = (x: number, down: number, z: number, target: THREE.Vector3) => {
		const [y, depth, angle] = line[Math.round(Math.min(1, Math.max(0, down / length)) * LINE)];
		return target.set(x, y - Math.sin(angle) * z - middleOf[0], depth + Math.cos(angle) * z - middleOf[1]);
	};
	const folded = new Float64Array(nodes * 3);
	bendLine(1, 1);
	for (let n = 0; n < nodes; n++) {
		const { x, y, z } = place(pleated[n * 3], pleated[n * 3 + 1], pleated[n * 3 + 2] * FLAT, new THREE.Vector3());
		folded.set([x, y, z], n * 3);
	}

	const apart = (at: Float64Array, a: number, b: number) =>
		Math.hypot(at[a * 3] - at[b * 3], at[a * 3 + 1] - at[b * 3 + 1], at[a * 3 + 2] - at[b * 3 + 2]);
	// Two nodes and how much they give, their distance when folded and how much it grows until they hang
	const pairs: number[] = [];
	const measures: number[] = [];
	const link = (r: number, c: number, down: number, right: number, give: number) => {
		if (r + down >= ROWS || c + right >= COLUMNS || c + right < 0) return;
		const a = r * COLUMNS + c;
		const b = (r + down) * COLUMNS + c + right;
		const short = apart(folded, a, b);
		pairs.push(a * 3, b * 3);
		measures.push(short, apart(pleated, a, b) - short, give);
	};
	for (let r = 0; r < ROWS; r++) {
		for (let c = 0; c < COLUMNS; c++) {
			link(r, c, 1, 0, 1);
			link(r, c, 0, 1, 1);
			link(r, c, 1, 1, 0.35);
			link(r, c, 1, -1, 0.35);
			link(r, c, 2, 0, 0.05);
			link(r, c, 0, 2, 0.12);
		}
	}

	const ends = Uint32Array.from(pairs);
	const lengths = Float64Array.from(measures);

	// ── The movement ────────────────────────────────────────────────────────

	const now = new Float64Array(nodes * 3);
	const before = new Float64Array(nodes * 3);
	const held = Math.ceil(STIFF * ROWS) + 1;
	const from = new Float64Array(nodes * 3);
	const to = new Float64Array(nodes * 3);
	const at = new THREE.Vector3();
	const inverse = new THREE.Matrix4();
	const gusts = new Float64Array(nodes);
	const depthAt = (time: number) => lerp(FLAT, 1, smoothstep(time, 1.05, 2));
	// 0 while it unfolds, 1 when it hangs
	const freeAt = (time: number) => smoothstep(time, 1.5, 2.6);

	// Where the cloth would be if it was stiff
	function pose(time: number, matrix: THREE.Matrix4) {
		const open = Math.max(0, time - 0.45) / 1.4;
		// The upper fold opens first, the lower part follows
		bendLine(drop(open / 0.7), drop((open - 0.25) / 0.75));
		const depth = depthAt(time);
		for (let i = 0; i < to.length; i += 3) {
			const shape = i < held * COLUMNS * 3 ? hanging : pleated;
			place(shape[i], shape[i + 1], shape[i + 2] * depth, at).applyMatrix4(matrix);
			to[i] = at.x;
			to[i + 1] = at.y;
			to[i + 2] = at.z;
		}
	}

	// This and everything below runs in every frame, so it only uses plain numbers
	function blow(time: number) {
		for (let n = 0; n < nodes; n++) gusts[n] = Math.sin(now[n * 3] * 0.011 + time * 2.1) * Math.sin(now[n * 3 + 2] * 0.008 - time * 1.7);
	}

	// Moves two nodes towards the distance they should have, the ones at the shoulders are fixed
	function pullTogether(a: number, b: number, target: number, give: number, onlyShorter: boolean) {
		const fixed = held * COLUMNS * 3;
		const wa = a < fixed ? 0 : 1;
		const wb = b < fixed ? 0 : 1;
		if (!wa && !wb) return;
		const x = now[b] - now[a];
		const y = now[b + 1] - now[a + 1];
		const z = now[b + 2] - now[a + 2];
		const is = Math.sqrt(x * x + y * y + z * z) || 1;
		if (onlyShorter && is < target) return;
		const move = ((is - target) / is / (wa + wb)) * give;
		if (wa) {
			now[a] += x * move;
			now[a + 1] += y * move;
			now[a + 2] += z * move;
		}
		if (wb) {
			now[b] -= x * move;
			now[b + 1] -= y * move;
			now[b + 2] -= z * move;
		}
	}

	function step(time: number, part: number) {
		const free = freeAt(time);
		const pull = GRAVITY * STEP * STEP * free;
		const keep = Math.exp(-lerp(12, 2.2, free) * STEP);
		for (let r = 0; r < ROWS; r++) {
			// Without speed it doesn't bounce like rubber
			const rate = lerp(GUIDED, lerp(FIRM, LOOSE, r / (ROWS - 1)), free) * STEP;
			for (let i = r * COLUMNS * 3; i < (r + 1) * COLUMNS * 3; i++) {
				const goal = from[i] + (to[i] - from[i]) * part;
				if (r < held) {
					now[i] = before[i] = goal;
					continue;
				}
				const gust = gusts[(i / 3) | 0];
				const axis = i % 3;
				// Seen from above, so down is towards the viewer
				const push = axis === 0 ? gust * 0.05 : axis === 1 ? gust * 0.12 - 0.06 : 1;
				const value = now[i];
				const next = value + (value - before[i]) * keep + push * pull;
				const move = (goal - next) * rate;
				now[i] = next + move;
				before[i] = value + move;
			}
		}

		const open = smoothstep(time, 0.45, 1.8);
		const firm = lerp(0.1, 1, free);
		for (let round = 0; round < 2; round++) {
			for (let l = 0, m = 0; l < ends.length; l += 2, m += 3) {
				pullTogether(ends[l], ends[l + 1], lengths[m] + lengths[m + 1] * open, lengths[m + 2] * firm, false);
			}
		}
		// Fabric doesn't stretch: nothing gets further from the shoulders than its length
		for (let r = held; r < ROWS && free; r++) {
			const far = ((r - held + 1) / (ROWS - 1)) * length * 1.01;
			for (let c = 0; c < COLUMNS; c++) pullTogether(((held - 1) * COLUMNS + c) * 3, (r * COLUMNS + c) * 3, far, 1, true);
		}
	}

	// ── The surface ─────────────────────────────────────────────────────────

	const wide = (COLUMNS - 1) * FINE + 1;
	const high = (ROWS - 1) * FINE + 1;
	const local = new Float64Array(nodes * 3);
	const half = new Float64Array(wide * ROWS * 3);
	const net = new Float64Array(wide * high * 3);
	const smooth = new Float64Array(nodes * 3);
	const even = new Float64Array(wide * high * 3);
	const sides = new Float64Array(wide * high * 3);
	const ups = new Float64Array(wide * high * 3);
	const shades = new Float32Array(wide * high);

	// Each point of a finer line is a mix of four points of the coarse one, like a spline
	function spline(size: number) {
		const count = (size - 1) * FINE + 1;
		const from = new Uint32Array(count * 4);
		const share = new Float64Array(count * 4);
		for (let i = 0; i < count; i++) {
			const k = Math.min(size - 2, Math.floor(i / FINE));
			const t = i / FINE - k;
			const w = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
			// Continues straight over the edges
			if (!k) {
				w[1] += w[0] * 2;
				w[2] -= w[0];
				w[0] = 0;
			}
			if (k === size - 2) {
				w[2] += w[3] * 2;
				w[1] -= w[3];
				w[3] = 0;
			}
			from.set([Math.max(0, k - 1), k, k + 1, Math.min(size - 1, k + 2)], i * 4);
			share.set(w, i * 4);
		}
		return { count, from, share };
	}
	const splines = { across: spline(COLUMNS), down: spline(ROWS) };

	// Rounds the coarse net along one direction after the other
	function refine(source: Float64Array, target: Float64Array) {
		const { across, down } = splines;
		for (let r = 0, out = 0; r < ROWS; r++) {
			const base = r * COLUMNS;
			for (let i = 0; i < across.count; i++) mixFour(source, half, across, i, base, 1, out++);
		}
		for (let i = 0, out = 0; i < down.count; i++) {
			for (let c = 0; c < wide; c++) mixFour(half, target, down, i, c, wide, out++);
		}
	}

	function mixFour(source: Float64Array, target: Float64Array, { from, share }: ReturnType<typeof spline>, i: number, base: number, along: number, out: number) {
		const n = i * 4;
		const a = (base + from[n] * along) * 3;
		const b = (base + from[n + 1] * along) * 3;
		const c = (base + from[n + 2] * along) * 3;
		const d = (base + from[n + 3] * along) * 3;
		const wa = share[n];
		const wb = share[n + 1];
		const wc = share[n + 2];
		const wd = share[n + 3];
		const o = out * 3;
		target[o] = source[a] * wa + source[b] * wb + source[c] * wc + source[d] * wd;
		target[o + 1] = source[a + 1] * wa + source[b + 1] * wb + source[c + 1] * wc + source[d + 1] * wd;
		target[o + 2] = source[a + 2] * wa + source[b + 2] * wb + source[c + 2] * wc + source[d + 2] * wd;
	}

	// Sleeves and animals stick out so far that they would tip over in every fold, they follow the calm surface
	function calm() {
		smooth.set(local);
		for (let round = 0; round < 10; round++) {
			for (let r = 0; r < ROWS; r++) {
				for (let axis = 0; axis < 3; axis++) {
					let left = smooth[r * COLUMNS * 3 + axis];
					for (let c = 1; c < COLUMNS - 1; c++) {
						const n = (r * COLUMNS + c) * 3 + axis;
						const value = smooth[n];
						smooth[n] = (left + value * 2 + smooth[n + 3]) / 4;
						left = value;
					}
				}
			}
		}
		refine(smooth, even);
	}

	function surface() {
		calm();
		refine(local, net);
		for (let r = 0; r < high; r++) {
			for (let c = 0; c < wide; c++) {
				const n = (r * wide + c) * 3;
				const l = n - (c ? 3 : 0);
				const m = n + (c < wide - 1 ? 3 : 0);
				const u = n - (r ? wide * 3 : 0);
				const d = n + (r < high - 1 ? wide * 3 : 0);
				let x = even[m] - even[l];
				let y = even[m + 1] - even[l + 1];
				let z = even[m + 2] - even[l + 2];
				const vx = even[d] - even[u];
				const vy = even[d + 1] - even[u + 1];
				const vz = even[d + 2] - even[u + 2];
				let nx = vy * z - vz * y;
				let ny = vz * x - vx * z;
				let nz = vx * y - vy * x;
				let size = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
				nx /= size;
				ny /= size;
				nz /= size;
				size = Math.sqrt(x * x + y * y + z * z) || 1;
				x /= size;
				y /= size;
				z /= size;
				sides[n] = x;
				sides[n + 1] = y;
				sides[n + 2] = z;
				ups[n] = nx;
				ups[n + 1] = ny;
				ups[n + 2] = nz;
				// Less light gets into the valleys between the folds
				const reach = Math.round(FINE * 1.7);
				let deep = 0;
				if (c >= reach && c < wide - reach) {
					const p = n - reach * 3;
					const q = n + reach * 3;
					deep = (net[p] + net[q] - 2 * net[n]) * nx + (net[p + 1] + net[q + 1] - 2 * net[n + 1]) * ny + (net[p + 2] + net[q + 2] - 2 * net[n + 2]) * nz;
				}
				shades[n / 3] = 1 - Math.min(0.5, Math.max(-0.12, deep * 0.022));
			}
		}
	}

	// Where each point sits on the net and how far it sticks out of it
	local.set(hanging);
	surface();
	const cell = new Uint32Array(points);
	const inX = new Float32Array(points);
	const inY = new Float32Array(points);
	const off = new Float32Array(points * 3);
	const stiff = new Float32Array(points);
	const flatShade = new Float32Array(points);
	const mix = (source: Float64Array | Float32Array, i: number, stride: number, axis: number) => {
		const n = cell[i] * stride + axis;
		const top = source[n] + (source[n + stride] - source[n]) * inX[i];
		const low = n + wide * stride;
		return top + (source[low] + (source[low + stride] - source[low]) * inX[i] - top) * inY[i];
	};
	for (let i = 0; i < points; i++) {
		const x = column(i) * (wide - 1);
		const y = (rest[i * 3 + 1] / length) * (high - 1);
		const c = Math.min(wide - 2, Math.floor(x));
		const r = Math.min(high - 2, Math.floor(y));
		cell[i] = r * wide + c;
		inX[i] = x - c;
		inY[i] = y - r;
		const d = [0, 1, 2].map((axis) => rest[i * 3 + axis] - mix(net, i, 3, axis));
		const s = [0, 1, 2].map((axis) => mix(sides, i, 3, axis));
		const n = [0, 1, 2].map((axis) => mix(ups, i, 3, axis));
		const b = [n[1] * s[2] - n[2] * s[1], n[2] * s[0] - n[0] * s[2], n[0] * s[1] - n[1] * s[0]];
		off.set([s, n, b].map((axis) => axis[0] * d[0] + axis[1] * d[1] + axis[2] * d[2]), i * 3);
		stiff[i] = 1 - smoothstep(rest[i * 3 + 1] / length, STIFF, STIFF + 0.1);
		flatShade[i] = mix(shades, i, 1, 0);
	}

	const moved = new Float32Array(rest.length);
	const normals = new Float32Array(rest.length);
	const lights = new Float32Array(points);
	const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
	const normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
	const shade = new THREE.BufferAttribute(new Float32Array(count), 1);
	geometry.setAttribute('position', position);
	geometry.setAttribute('normal', normal);
	geometry.setAttribute('shade', shade);
	for (const attribute of [position, normal, shade]) attribute.setUsage(THREE.DynamicDrawUsage);
	const [places, facing, lit] = [position, normal, shade].map(({ array }) => array as Float32Array);

	function draw(time: number, matrix: THREE.Matrix4) {
		inverse.copy(matrix).invert();
		for (let i = 0; i < now.length; i += 3) {
			at.set(now[i], now[i + 1], now[i + 2]).applyMatrix4(inverse);
			local[i] = at.x;
			// The net was measured from the top down
			local[i + 1] = -at.y;
			local[i + 2] = at.z;
		}
		surface();
		// The pose is still the one of this moment
		const [depth, top, shift] = [depthAt(time), -middleOf[0], -middleOf[1]];
		// Pressed flat in the box
		const puff = lerp(0.35, 1, smoothstep(time, 1, 2));
		for (let i = 0; i < points; i++) {
			const o = i * 3;
			const p = cell[i] * 3;
			const q = p + wide * 3;
			const low = inY[i];
			const right = inX[i];
			const w0 = (1 - right) * (1 - low);
			const w1 = right * (1 - low);
			const w2 = (1 - right) * low;
			const w3 = right * low;
			const sx = sides[p] * w0 + sides[p + 3] * w1 + sides[q] * w2 + sides[q + 3] * w3;
			const sy = sides[p + 1] * w0 + sides[p + 4] * w1 + sides[q + 1] * w2 + sides[q + 4] * w3;
			const sz = sides[p + 2] * w0 + sides[p + 5] * w1 + sides[q + 2] * w2 + sides[q + 5] * w3;
			const nx = ups[p] * w0 + ups[p + 3] * w1 + ups[q] * w2 + ups[q + 3] * w3;
			const ny = ups[p + 1] * w0 + ups[p + 4] * w1 + ups[q + 1] * w2 + ups[q + 4] * w3;
			const nz = ups[p + 2] * w0 + ups[p + 5] * w1 + ups[q + 2] * w2 + ups[q + 5] * w3;
			const s = off[o] * puff;
			const n = off[o + 1] * puff;
			const b = off[o + 2] * puff;
			const x = net[p] * w0 + net[p + 3] * w1 + net[q] * w2 + net[q + 3] * w3 + sx * s + nx * n + (ny * sz - nz * sy) * b;
			const y = -(net[p + 1] * w0 + net[p + 4] * w1 + net[q + 1] * w2 + net[q + 4] * w3 + sy * s + ny * n + (nz * sx - nx * sz) * b);
			const z = net[p + 2] * w0 + net[p + 5] * w1 + net[q + 2] * w2 + net[q + 5] * w3 + sz * s + nz * n + (nx * sy - ny * sx) * b;
			const k = stiff[i];
			moved[o] = x + (rest[o] - x) * k;
			moved[o + 1] = y + (top - rest[o + 1] - y) * k;
			moved[o + 2] = z + (rest[o + 2] * depth + shift - z) * k;
			const light = shades[p / 3] * w0 + shades[p / 3 + 1] * w1 + shades[q / 3] * w2 + shades[q / 3 + 1] * w3;
			lights[i] = lerp(Math.min(1.1, light / flatShade[i]), 1, k);
		}

		normals.fill(0);
		for (let i = 0; i < triangles.length; i += 3) {
			const a = triangles[i] * 3;
			const b = triangles[i + 1] * 3;
			const c = triangles[i + 2] * 3;
			const ux = moved[b] - moved[a];
			const uy = moved[b + 1] - moved[a + 1];
			const uz = moved[b + 2] - moved[a + 2];
			const vx = moved[c] - moved[a];
			const vy = moved[c + 1] - moved[a + 1];
			const vz = moved[c + 2] - moved[a + 2];
			const nx = uy * vz - uz * vy;
			const ny = uz * vx - ux * vz;
			const nz = ux * vy - uy * vx;
			normals[a] += nx;
			normals[a + 1] += ny;
			normals[a + 2] += nz;
			normals[b] += nx;
			normals[b + 1] += ny;
			normals[b + 2] += nz;
			normals[c] += nx;
			normals[c + 1] += ny;
			normals[c + 2] += nz;
		}
		for (let i = 0; i < count; i++) {
			const n = point[i] * 3;
			const o = i * 3;
			const x = normals[n];
			const y = normals[n + 1];
			const z = normals[n + 2];
			const size = Math.sqrt(x * x + y * y + z * z) || 1;
			places[o] = moved[n];
			places[o + 1] = moved[n + 1];
			places[o + 2] = moved[n + 2];
			facing[o] = x / size;
			facing[o + 1] = y / size;
			facing[o + 2] = z / size;
			lit[i] = lights[point[i]];
		}
		position.needsUpdate = normal.needsUpdate = shade.needsUpdate = true;
	}

	function lay(matrix: THREE.Matrix4) {
		pose(0, matrix);
		now.set(to);
		before.set(to);
	}

	let clock = -1;
	// Its shape when it was called back, as seen from the object
	let kept: Float64Array | undefined;
	/** Its shape at this time if it was stiff, to be kept. */
	const shape = (time: number) => {
		pose(time, inverse.identity());
		now.set(to);
		draw(time, new THREE.Matrix4());
		return { position: position.clone(), normal: normal.clone(), shade: shade.clone() };
	};
	/** On the way back it is folded the same way, and has left the shape it had until then when back is 1. */
	const unfold = (time: number, matrix: THREE.Matrix4, back?: number) => {
		if (back !== undefined && time) {
			kept ??= local.slice();
			pose(time, matrix);
			for (let i = 0; i < now.length; i += 3) {
				at.set(kept[i], -kept[i + 1], kept[i + 2]).applyMatrix4(matrix);
				now[i] = lerp(at.x, to[i], back);
				now[i + 1] = lerp(at.y, to[i + 1], back);
				now[i + 2] = lerp(at.z, to[i + 2], back);
			}
			before.set(now);
			clock = time;
			return draw(time, matrix);
		}
		kept = undefined;
		if (!time) {
			if (!clock) return;
			clock = 0;
			lay(matrix);
			return draw(0, matrix);
		}
		// It could have been moved since it was folded
		if (!clock) lay(matrix);
		const steps = Math.floor((time - clock) / STEP);
		if (!steps) return;
		from.set(to);
		pose(time, matrix);
		const taken = Math.min(steps, Math.round(CATCH_UP / STEP));
		blow(time);
		for (let i = 1; i <= taken; i++) step(time - (taken - i) * STEP, i / taken);
		clock += steps * STEP;
		draw(time, matrix);
	};
	return { unfold, shape };
}
