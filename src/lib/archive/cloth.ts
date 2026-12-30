import * as THREE from 'three';

// All in millimeters and seconds, the cloth hangs from the top of its geometry
const COLUMNS = 44;
const ROWS = 34;
// The drawn surface is this much finer than the one that is calculated
const FINE = 3;
const STEP = 1 / 240;
const GRAVITY = 6200;
// Of the folds, the layers between them need their space
const RADIUS = 30;
// How much of its depth is left when it lies flat
const FLAT = 0.2;
// So deep are the folds at the hem
const PLEAT = 15;
// The part of the length that keeps its shape like on a hanger, below it gets loose
const STIFF = 0.07;
// How fast it returns to its cut, per second
const CREEP = 1.6;

const { lerp, smoothstep } = THREE.MathUtils;
const mod = (value: number) => ((value % 1) + 1) % 1;

interface Link {
	a: number;
	b: number;
	/** Length when folded and when hanging. */
	folded: number;
	open: number;
	give: number;
	/** Runs around the body, not down. */
	wide: boolean;
}

/**
 * Turns a garment, that is open at the front, into cloth that is folded twice like a letter at 0 seconds.
 * The matrix places it, so the cloth follows its movement and swings behind.
 */
export function drape(geometry: THREE.BufferGeometry, size: number) {
	const position = geometry.getAttribute('position') as THREE.BufferAttribute;
	const { count } = position;
	const index = geometry.index!.array;
	geometry.computeBoundingBox();
	const { min, max } = geometry.boundingBox!;
	const length = (max.y - min.y) * size;
	const middle = ((min.x + max.x) / 2) * size;

	// The texture splits points at its seams, they still have to share their normal
	const shared = new Map<string, number>();
	const point = new Uint32Array(count);
	const rest: number[] = [];
	for (let i = 0; i < count; i++) {
		const at = [position.getX(i), position.getY(i), position.getZ(i)];
		const key = at.map((value) => Math.round(value * 10)).join();
		if (!shared.has(key)) {
			shared.set(key, shared.size);
			rest.push(at[0] * size - middle, (max.y - at[1]) * size, at[2] * size);
		}
		point[i] = shared.get(key)!;
	}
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

	// Middle line of the folded cloth, its lower thirds lie on top of each other
	const arc = Math.PI * RADIUS;
	const panel = (length - arc * 2) / 3;
	const line: number[][] = [];
	for (let r = 0, y = 0, z = 0; r <= 400; r++) {
		const at = (r / 400) * length;
		const bend = (from: number) => Math.min(1, Math.max(0, (at - from) / arc)) * Math.PI;
		const angle = bend(panel) - bend(panel * 2 + arc);
		line.push([y, z, angle]);
		y -= (Math.cos(angle) * length) / 400;
		z -= (Math.sin(angle) * length) / 400;
	}
	const middleY = line.reduce((sum, [y]) => sum + y, 0) / line.length;
	const middleZ = line.reduce((sum, [, z]) => sum + z, 0) / line.length;
	const fold = (x: number, down: number, z: number, target: Float64Array, at: number) => {
		const [y, depth, angle] = line[Math.round(Math.min(1, Math.max(0, down / length)) * 400)];
		target[at] = x;
		target[at + 1] = y - Math.sin(angle) * z * FLAT - middleY;
		target[at + 2] = depth + Math.cos(angle) * z * FLAT - middleZ;
	};
	const folded = new Float64Array(nodes * 3);
	for (let n = 0; n < nodes; n++) fold(hanging[n * 3], hanging[n * 3 + 1], hanging[n * 3 + 2], folded, n * 3);

	const apart = (at: Float64Array, a: number, b: number) =>
		Math.hypot(at[a * 3] - at[b * 3], at[a * 3 + 1] - at[b * 3 + 1], at[a * 3 + 2] - at[b * 3 + 2]);
	const links: Link[] = [];
	const link = (r: number, c: number, down: number, right: number, give: number) => {
		if (r + down >= ROWS || c + right >= COLUMNS || c + right < 0) return;
		const a = r * COLUMNS + c;
		const b = (r + down) * COLUMNS + c + right;
		links.push({ a, b, folded: apart(folded, a, b), open: apart(pleated, a, b), give, wide: !!right });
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
	// The cut of each row seen from its middle, to the side and to the front
	const cut = new Float64Array(nodes * 2);
	for (let r = 0; r < ROWS; r++) {
		let x = 0;
		let z = 0;
		for (let c = 0; c < COLUMNS; c++) {
			x += pleated[(r * COLUMNS + c) * 3] / COLUMNS;
			z += pleated[(r * COLUMNS + c) * 3 + 2] / COLUMNS;
		}
		for (let c = 0; c < COLUMNS; c++) {
			const n = r * COLUMNS + c;
			cut.set([pleated[n * 3] - x, pleated[n * 3 + 2] - z], n * 2);
		}
	}

	// ── The movement ────────────────────────────────────────────────────────

	const now = new Float64Array(nodes * 3);
	const before = new Float64Array(nodes * 3);
	const held = Math.ceil(STIFF * ROWS) + 1;
	const from = new Float64Array(held * COLUMNS * 3);
	const to = new Float64Array(held * COLUMNS * 3);
	const middles = new Float64Array(ROWS * 3);
	const side = new THREE.Vector3();
	const up = new THREE.Vector3();
	const front = new THREE.Vector3();
	const at = new THREE.Vector3();
	const inverse = new THREE.Matrix4();
	const depthAt = (time: number) => lerp(FLAT, 1, smoothstep(time, 0.35, 1.2));
	// From the middle of the package to the middle of the hanging cloth
	const topAt = (time: number) => lerp(-middleY, length / 2, smoothstep(time, 0.2, 1.3));
	const topZAt = (time: number) => -middleZ * (1 - smoothstep(time, 0.2, 1.3));

	function hold(time: number, matrix: THREE.Matrix4) {
		const [depth, top, z] = [depthAt(time), topAt(time), topZAt(time)];
		for (let i = 0; i < to.length; i += 3) {
			at.set(hanging[i], top - hanging[i + 1], hanging[i + 2] * depth + z).applyMatrix4(matrix);
			to[i] = at.x;
			to[i + 1] = at.y;
			to[i + 2] = at.z;
		}
		side.setFromMatrixColumn(matrix, 0);
	}

	function step(time: number, part: number) {
		// It is lifted out of the box first, then its lower end drops towards the viewer
		const turned = smoothstep(time, 0.25, 0.75);
		const pull = GRAVITY * STEP * STEP;
		const keep = Math.exp(-1.5 * STEP);
		for (let i = held * COLUMNS * 3; i < now.length; i += 3) {
			const gust = Math.sin(now[i] * 0.011 + time * 2.1) * Math.sin(now[i + 2] * 0.008 - time * 1.7);
			const push = [gust * 0.05, -(1 - turned) - 0.06 + gust * 0.14, turned];
			for (let axis = 0; axis < 3; axis++) {
				const value = now[i + axis];
				now[i + axis] += (value - before[i + axis]) * keep + push[axis] * pull;
				before[i + axis] = value;
			}
		}
		for (let i = 0; i < to.length; i++) now[i] = before[i] = from[i] + (to[i] - from[i]) * part;

		const open = smoothstep(time, 0.1, 1.1);
		const fixed = held * COLUMNS;
		// Loose to the sides until the layers have found their place
		const firm = lerp(0.12, 1, smoothstep(time, 1.2, 2.2));
		const pullTogether = (a: number, b: number, target: number, give: number, only = 0) => {
			const x = now[b * 3] - now[a * 3];
			const y = now[b * 3 + 1] - now[a * 3 + 1];
			const z = now[b * 3 + 2] - now[a * 3 + 2];
			const is = Math.sqrt(x * x + y * y + z * z) || 1;
			if (only * (is - target) < 0) return;
			const [wa, wb] = [a < fixed ? 0 : 1, b < fixed ? 0 : 1];
			if (!wa && !wb) return;
			const move = ((is - target) / is / (wa + wb)) * give;
			now[a * 3] += x * move * wa;
			now[a * 3 + 1] += y * move * wa;
			now[a * 3 + 2] += z * move * wa;
			now[b * 3] -= x * move * wb;
			now[b * 3 + 1] -= y * move * wb;
			now[b * 3 + 2] -= z * move * wb;
		};
		for (let round = 0; round < 2; round++) {
			for (const { a, b, folded, open: hangs, give, wide } of links) {
				pullTogether(a, b, folded + (hangs - folded) * open, wide ? give * firm : give);
			}
		}
		// Each row creeps back to its cut, so the layers don't slip through each other and the edges don't
		// roll in. Up and down it stays free, and without speed it doesn't bounce like rubber
		const depth = depthAt(time);
		for (let r = 0; r < ROWS; r++) {
			for (let axis = 0; axis < 3; axis++) {
				let sum = 0;
				for (let c = 0; c < COLUMNS; c++) sum += now[(r * COLUMNS + c) * 3 + axis];
				middles[r * 3 + axis] = sum / COLUMNS;
			}
		}
		const creep = lerp(CREEP * 12, CREEP, smoothstep(time, 1, 2.4)) * STEP;
		for (let r = held; r < ROWS; r++) {
			// The front looks away from the row at a right angle to its way up
			const above = (r - 1) * 3;
			const below = Math.min(ROWS - 1, r + 1) * 3;
			up.set(middles[above] - middles[below], middles[above + 1] - middles[below + 1], middles[above + 2] - middles[below + 2]);
			front.crossVectors(side, up).normalize();
			for (let c = 0; c < COLUMNS; c++) {
				const n = r * COLUMNS + c;
				const i = n * 3;
				const x = now[i] - middles[r * 3];
				const y = now[i + 1] - middles[r * 3 + 1];
				const z = now[i + 2] - middles[r * 3 + 2];
				const across = (cut[n * 2] - x * side.x - y * side.y - z * side.z) * creep;
				const along = (cut[n * 2 + 1] * depth - x * front.x - y * front.y - z * front.z) * creep;
				for (let axis = 0; axis < 3; axis++) {
					const move = side.getComponent(axis) * across + front.getComponent(axis) * along;
					now[i + axis] += move;
					before[i + axis] += move;
				}
			}
		}
		// Fabric doesn't stretch: nothing gets further from the shoulders than its length
		for (let r = held; r < ROWS; r++) {
			const far = ((r - held + 1) / (ROWS - 1)) * length * 1.01;
			for (let c = 0; c < COLUMNS; c++) pullTogether((held - 1) * COLUMNS + c, r * COLUMNS + c, far, 1, 1);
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

	// Rounds the coarse net like a spline, along one direction after the other
	function refine(source: Float64Array, target: Float64Array, lines: number, size: number, across: number, along: number, next: number) {
		for (let l = 0; l < lines; l++) {
			for (let i = 0; i < (size - 1) * FINE + 1; i++) {
				const k = Math.min(size - 2, Math.floor(i / FINE));
				const t = i / FINE - k;
				const w = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
				const base = l * across;
				const [a, b, c, d] = [Math.max(0, k - 1), k, k + 1, Math.min(size - 1, k + 2)].map((n) => (base + n * along) * 3);
				const out = (l * (across === 1 ? 1 : wide) + i * next) * 3;
				for (let axis = 0; axis < 3; axis++) {
					// Continues straight over the edges
					const first = k ? source[a + axis] : 2 * source[b + axis] - source[c + axis];
					const last = k < size - 2 ? source[d + axis] : 2 * source[c + axis] - source[b + axis];
					target[out + axis] = first * w[0] + source[b + axis] * w[1] + source[c + axis] * w[2] + last * w[3];
				}
			}
		}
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
		refine(smooth, half, ROWS, COLUMNS, COLUMNS, 1, 1);
		refine(half, even, wide, ROWS, 1, wide, wide);
	}

	function surface() {
		calm();
		refine(local, half, ROWS, COLUMNS, COLUMNS, 1, 1);
		refine(half, net, wide, ROWS, 1, wide, wide);
		for (let r = 0; r < high; r++) {
			for (let c = 0; c < wide; c++) {
				const n = (r * wide + c) * 3;
				const [l, m] = [n - (c ? 3 : 0), n + (c < wide - 1 ? 3 : 0)];
				const [u, d] = [n - (r ? wide * 3 : 0), n + (r < high - 1 ? wide * 3 : 0)];
				let [x, y, z] = [even[m] - even[l], even[m + 1] - even[l + 1], even[m + 2] - even[l + 2]];
				const [vx, vy, vz] = [even[d] - even[u], even[d + 1] - even[u + 1], even[d + 2] - even[u + 2]];
				let [nx, ny, nz] = [vy * z - vz * y, vz * x - vx * z, vx * y - vy * x];
				let size = Math.hypot(nx, ny, nz) || 1;
				[nx, ny, nz] = [nx / size, ny / size, nz / size];
				size = Math.hypot(x, y, z) || 1;
				[x, y, z] = [x / size, y / size, z / size];
				sides[n] = x;
				sides[n + 1] = y;
				sides[n + 2] = z;
				ups[n] = nx;
				ups[n + 1] = ny;
				ups[n + 2] = nz;
				// Less light gets into the valleys between the folds
				const reach = 5;
				let deep = 0;
				if (c >= reach && c < wide - reach) {
					const [p, q] = [n - reach * 3, n + reach * 3];
					for (let axis = 0; axis < 3; axis++) deep += (net[p + axis] + net[q + axis] - 2 * net[n + axis]) * ups[n + axis];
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
	const normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
	const shade = new THREE.BufferAttribute(new Float32Array(count), 1);
	geometry.setAttribute('normal', normal);
	geometry.setAttribute('shade', shade);
	for (const attribute of [position, normal, shade]) attribute.setUsage(THREE.DynamicDrawUsage);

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
		const [depth, top, shift] = [depthAt(time), topAt(time), topZAt(time)];
		// Pressed flat in the box
		const puff = lerp(0.35, 1, smoothstep(time, 0.2, 1.3));
		for (let i = 0; i < points; i++) {
			const o = i * 3;
			const [sx, sy, sz] = [mix(sides, i, 3, 0), mix(sides, i, 3, 1), mix(sides, i, 3, 2)];
			const [nx, ny, nz] = [mix(ups, i, 3, 0), mix(ups, i, 3, 1), mix(ups, i, 3, 2)];
			const [s, n, b] = [off[o] * puff, off[o + 1] * puff, off[o + 2] * puff];
			const x = mix(net, i, 3, 0) + sx * s + nx * n + (ny * sz - nz * sy) * b;
			const y = -(mix(net, i, 3, 1) + sy * s + ny * n + (nz * sx - nx * sz) * b);
			const z = mix(net, i, 3, 2) + sz * s + nz * n + (nx * sy - ny * sx) * b;
			const k = stiff[i];
			moved[o] = x + (rest[o] - x) * k;
			moved[o + 1] = y + (top - rest[o + 1] - y) * k;
			moved[o + 2] = z + (rest[o + 2] * depth + shift - z) * k;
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
			for (let corner = 0; corner < 3; corner++) {
				const n = triangles[i + corner] * 3;
				normals[n] += nx;
				normals[n + 1] += ny;
				normals[n + 2] += nz;
			}
		}
		for (let i = 0; i < count; i++) {
			const p = point[i];
			const n = p * 3;
			const size = Math.hypot(normals[n], normals[n + 1], normals[n + 2]) || 1;
			position.setXYZ(i, moved[n], moved[n + 1], moved[n + 2]);
			normal.setXYZ(i, normals[n] / size, normals[n + 1] / size, normals[n + 2] / size);
			shade.setX(i, lerp(Math.min(1.1, mix(shades, p, 1, 0) / flatShade[p]), 1, stiff[p]));
		}
		position.needsUpdate = normal.needsUpdate = shade.needsUpdate = true;
	}

	function lay(matrix: THREE.Matrix4) {
		for (let i = 0; i < now.length; i += 3) {
			at.set(folded[i], folded[i + 1], folded[i + 2]).applyMatrix4(matrix);
			now[i] = at.x;
			now[i + 1] = at.y;
			now[i + 2] = at.z;
		}
		before.set(now);
		hold(0, matrix);
	}

	let clock = -1;
	return (time: number, matrix: THREE.Matrix4) => {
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
		hold(time, matrix);
		// After a long break it catches up only a part
		const taken = Math.min(steps, 24);
		for (let i = 1; i <= taken; i++) step(time - (taken - i) * STEP, i / taken);
		clock += steps * STEP;
		draw(time, matrix);
	};
}
