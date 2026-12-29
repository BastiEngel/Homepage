import * as THREE from 'three';
import type { Project } from '$lib/types';
import { drawLabel, LABEL_HEIGHT, LABEL_WIDTH } from './label';

export interface WarehouseProject {
	project: Project;
	photo: string;
	stamp?: string;
}

// Project cartons, repeated in this order.
const SIZES = [
	{ width: 2.35, height: 1.5, depth: 1.6, turn: -0.07, z: 0 },
	{ width: 1.85, height: 1.95, depth: 1.45, turn: 0.16, z: -0.35 },
	{ width: 2.75, height: 1.35, depth: 1.75, turn: -0.12, z: 0.1 },
	{ width: 2.0, height: 1.8, depth: 1.8, turn: 0.09, z: -0.2 },
	{ width: 2.5, height: 1.7, depth: 1.4, turn: -0.17, z: 0 }
];
const GAP = 0.85;
const THICKNESS = 0.03;
const FOV = 35;
// How far the camera looks along the row instead of straight at it in radians, less on narrow screens
const SIDEWAYS = 0.55;

const DAY = { sky: 1.9, sun: 0.9, lamp: 120 };
const NIGHT = { sky: 0.7, sun: 0.35, lamp: 130 };

// Print of a carton and the room around it by day and night, repeated in this order
const COLORS = [
	{ print: '#e8431c', day: '#f4b6c2', night: '#3b1023' },
	{ print: '#2546d8', day: '#f3c04a', night: '#3a2503' },
	{ print: '#0d8557', day: '#c9b8f0', night: '#1f1440' },
	{ print: '#f7b500', day: '#94c3ee', night: '#0a2140' },
	{ print: '#ef5b98', day: '#9fdabd', night: '#06301f' }
];

// Share of the front that is printed, above and below the bare cardboard shows
const PRINTED = 0.78;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (t: number) => t * t * (3 - 2 * t);
const phase = (time: number, from: number, to: number) => ease(clamp((time - from) / (to - from)));

// Same numbers on every visit, so the stacks always look alike
function seeded(seed: number) {
	return () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
}

interface Spring {
	value: number;
	speed: number;
}

function step(spring: Spring, target: number, stiffness: number, damping: number, dt: number) {
	spring.speed += ((target - spring.value) * stiffness - spring.speed * damping) * dt;
	spring.value += spring.speed * dt;
	return Math.abs(spring.speed) > 0.0005 || Math.abs(target - spring.value) > 0.0005;
}

interface Carton {
	group: THREE.Group;
	size: (typeof SIZES)[number];
	label: THREE.Group;
	flaps: { pivot: THREE.Group; axis: 'x' | 'z'; sign: number; long: boolean }[];
	redraw: () => void;
	tilt: Spring;
	pitch: Spring;
	swing: Spring;
	lift: Spring;
}

export function createWarehouse(
	canvas: HTMLCanvasElement,
	items: WarehouseProject[],
	{ onReady }: { onReady: () => void }
) {
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;

	const scene = new THREE.Scene();
	const background = new THREE.Color(COLORS[0].day);
	scene.background = background;
	const fog = new THREE.Fog(COLORS[0].day, 6, 15);
	scene.fog = fog;
	const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 40);

	const sky = new THREE.HemisphereLight('#ffffff', '#b0aaa4', DAY.sky);
	const sun = new THREE.DirectionalLight('#ffffff', DAY.sun);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	sun.shadow.radius = 5;
	sun.shadow.bias = -0.0004;
	sun.shadow.normalBias = 0.02;
	Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -6, near: 0.5, far: 36 });
	// Shines on the project in front, the others stay in the half-light
	const lamp = new THREE.SpotLight('#fff0dc', DAY.lamp, 0, 0.36, 0.85);
	lamp.castShadow = true;
	lamp.shadow.mapSize.set(1024, 1024);
	lamp.shadow.radius = 4;
	lamp.shadow.bias = -0.0004;
	lamp.shadow.normalBias = 0.02;
	Object.assign(lamp.shadow.camera, { near: 2, far: 16 });
	scene.add(sky, sun, sun.target, lamp, lamp.target);

	const manager = new THREE.LoadingManager(onReady);
	const textures = new THREE.TextureLoader(manager);

	// ── Materials ─────────────────────────────────────────────────────────

	// Everything but the project cartons takes on the color of the room
	const scenery = new THREE.MeshStandardMaterial({ roughness: 1 });
	const cardboard = new THREE.MeshStandardMaterial({ map: cardboardTexture('#d3a973'), roughness: 0.95 });
	const inside = new THREE.MeshStandardMaterial({ map: cardboardTexture('#b88d5c'), roughness: 1 });
	const tape = new THREE.MeshStandardMaterial({
		color: '#dcb87d',
		roughness: 0.35,
		transparent: true,
		opacity: 0.8
	});

	function cardboardTexture(color: string, print?: string) {
		const size = 512;
		const source = document.createElement('canvas');
		source.width = source.height = size;
		const ctx = source.getContext('2d')!;
		const random = seeded(7);
		ctx.fillStyle = color;
		ctx.fillRect(0, 0, size, size);
		for (let x = 0; x < size; x += 8) {
			ctx.fillStyle = `rgba(70, 40, 10, ${0.02 + random() * 0.03})`;
			ctx.fillRect(x, 0, 3, size);
		}
		for (let i = 0; i < 2600; i++) {
			ctx.fillStyle = random() > 0.5 ? 'rgba(255, 240, 215, 0.13)' : 'rgba(80, 45, 15, 0.12)';
			ctx.fillRect(random() * size, random() * size, 1 + random() * 7, 1);
		}
		if (print) {
			// Ink on cardboard, a bit worn along its edges
			const top = (size * (1 - PRINTED)) / 2;
			ctx.fillStyle = print;
			ctx.globalAlpha = 0.95;
			for (let x = 0; x < size; x += 4) {
				const worn = random() * 1.5;
				ctx.fillRect(x, top + worn, 4, size - 2 * top - worn - random() * 1.5);
			}
			ctx.globalAlpha = 1;
		}
		const texture = new THREE.CanvasTexture(source);
		texture.colorSpace = THREE.SRGBColorSpace;
		texture.anisotropy = 4;
		return texture;
	}

	function mesh(
		size: [number, number, number],
		material: THREE.Material | THREE.Material[],
		position: [number, number, number]
	) {
		const result = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
		result.position.set(...position);
		result.castShadow = result.receiveShadow = true;
		return result;
	}

	// ── Floor and stacks ──────────────────────────────────────────────────

	// Where each project carton stands, with the same gap between all of them
	const sizes = items.map((_, i) => SIZES[i % SIZES.length]);
	const positions = sizes.map(() => 0);
	for (let i = 1; i < sizes.length; i++) {
		positions[i] = positions[i - 1] + (sizes[i - 1].width + sizes[i].width) / 2 + GAP;
	}

	// Runs into the background through the fog
	const ground = new THREE.MeshStandardMaterial({ roughness: 1 });
	const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), ground);
	floor.rotation.x = -Math.PI / 2;
	floor.receiveShadow = true;
	scene.add(floor);

	type Block = { size: [number, number, number]; at: [number, number, number]; turn: number; shade?: number };

	function addInstances(material: THREE.Material, blocks: Block[]) {
		const instances = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, blocks.length);
		const matrix = new THREE.Matrix4();
		const up = new THREE.Vector3(0, 1, 0);
		blocks.forEach(({ size, at, turn, shade }, i) => {
			matrix.compose(
				new THREE.Vector3(...at),
				new THREE.Quaternion().setFromAxisAngle(up, turn),
				new THREE.Vector3(...size)
			);
			instances.setMatrixAt(i, matrix);
			if (shade) instances.setColorAt(i, new THREE.Color(shade, shade, shade));
		});
		instances.castShadow = instances.receiveShadow = true;
		instances.frustumCulled = false;
		scene.add(instances);
	}

	function addStacks() {
		const random = seeded(31);
		const between = (from: number, to: number) => from + random() * (to - from);
		const blocks: Block[] = [];
		const end = (positions.at(-1) ?? 0) + 18;

		for (const [z, highest] of [[-2.7, 2], [-4.9, 3], [-7.3, 4], [-10, 4], [-13, 5]]) {
			let x = -18 + random();
			while (x < end) {
				let width = between(0.7, 2.1);
				let depth = between(0.7, 1.5);
				let turn = between(-0.45, 0.45);
				const space = width * Math.cos(turn) + depth * Math.abs(Math.sin(turn));
				let centerX = x + space / 2;
				let centerZ = z + between(-0.35, 0.35);
				let y = 0;
				const count = 1 + Math.floor(random() * highest);
				for (let i = 0; i < count; i++) {
					const height = between(0.45, 1.25);
					const at: Block['at'] = [centerX, y + height / 2, centerZ];
					blocks.push({ size: [width, height, depth], at, turn, shade: between(0.8, 1) });
					y += height;
					// The next one is put down carelessly, but still stands safely
					centerX += between(-0.12, 0.12) * width;
					centerZ += between(-0.1, 0.1) * depth;
					width = Math.max(0.55, width * between(0.65, 1.08));
					depth = Math.max(0.55, depth * between(0.7, 1.05));
					turn += between(-0.4, 0.4);
				}
				x += space + (random() < 0.2 ? between(0.8, 1.8) : between(0.08, 0.4));
			}
		}
		addInstances(scenery, blocks);
	}

	addStacks();

	// ── Cartons ───────────────────────────────────────────────────────────

	function createCarton({ project, photo, stamp }: WarehouseProject, index: number): Carton {
		const group = new THREE.Group();
		const size = sizes[index];
		group.position.set(positions[index], 0, size.z);
		scene.add(group);

		// Outside of each wall in the lighter colour, inside in the darker one.
		// Material order of a box: +x, -x, +y, -y, +z, -z
		const { width: w, height: h, depth: d } = size;
		const t = THICKNESS;
		const printed = new THREE.MeshStandardMaterial({
			map: cardboardTexture('#d3a973', COLORS[index % COLORS.length].print),
			roughness: 0.85
		});
		const facing = (side: number, outside: THREE.Material = printed) =>
			Array.from({ length: 6 }, (_, i) => (i === side ? outside : inside));
		group.add(
			mesh([w, t, d], inside, [0, t / 2, 0]),
			mesh([w, h + t, t], facing(4), [0, (h + t) / 2, d / 2 - t / 2]),
			mesh([w, h + t, t], facing(5), [0, (h + t) / 2, -d / 2 + t / 2]),
			mesh([t, h, d - 2 * t], facing(0), [w / 2 - t / 2, h / 2, 0]),
			mesh([t, h, d - 2 * t], facing(1), [-w / 2 + t / 2, h / 2, 0])
		);

		// The photo at the bottom, which the camera flies into
		const picture = textures.load(photo, ({ image }) => {
			const ratio = image.width / image.height / ((w - 2 * t) / (d - 2 * t));
			if (ratio > 1) {
				picture.repeat.x = 1 / ratio;
				picture.offset.x = (1 - 1 / ratio) / 2;
			} else {
				picture.repeat.y = ratio;
				picture.offset.y = (1 - ratio) / 2;
			}
		});
		picture.colorSpace = THREE.SRGBColorSpace;
		const print = new THREE.Mesh(
			new THREE.PlaneGeometry(w - 2 * t, d - 2 * t),
			new THREE.MeshBasicMaterial({ map: picture, fog: false })
		);
		print.rotation.x = -Math.PI / 2;
		print.position.y = t + 0.01;
		group.add(print);

		// Flaps: the short ones lie below the long ones, which meet in the middle
		const flaps: Carton['flaps'] = [];
		const addFlap = (axis: 'x' | 'z', side: number, long: boolean) => {
			const pivot = new THREE.Group();
			const length = d / 2 - 0.004;
			if (axis === 'x') {
				pivot.position.set(0, h + 1.5 * t, (side * d) / 2);
				pivot.add(mesh([w, t, length], facing(2, cardboard), [0, 0, (-side * length) / 2]));
				pivot.add(mesh([w, 0.006, 0.12], tape, [0, t / 2 + 0.004, -side * (length - 0.06)]));
			} else {
				pivot.position.set((side * w) / 2, h + t / 2, 0);
				pivot.add(mesh([length, t, d - 2 * t - 0.01], facing(2, cardboard), [(-side * length) / 2, 0, 0]));
			}
			group.add(pivot);
			flaps.push({ pivot, axis, sign: side, long });
		};
		addFlap('z', 1, false);
		addFlap('z', -1, false);
		addFlap('x', 1, true);
		addFlap('x', -1, true);

		// Paper label in the middle of the print, held by a strip of tape that comes down from the lid
		const source = document.createElement('canvas');
		const paper = new THREE.CanvasTexture(source);
		paper.colorSpace = THREE.SRGBColorSpace;
		paper.anisotropy = renderer.capabilities.getMaxAnisotropy();
		let icon: HTMLImageElement | undefined;
		const redraw = () => {
			// The oldest project is number one, so the numbers stay when new ones are added
			drawLabel(source, project, items.length - index, icon);
			paper.needsUpdate = true;
		};
		redraw();
		const label = new THREE.Group();
		const ratio = LABEL_WIDTH / LABEL_HEIGHT;
		const labelWidth = Math.min(w * 0.8, h * PRINTED * 0.86 * ratio);
		const labelHeight = labelWidth / ratio;
		const labelTop = (h + labelHeight) / 2;
		label.position.set(0, labelTop, d / 2 + 0.008);
		const sheet = new THREE.Mesh(
			new THREE.PlaneGeometry(labelWidth, labelHeight, 1, 12),
			new THREE.MeshStandardMaterial({ map: paper, roughness: 0.9, side: THREE.DoubleSide })
		);
		sheet.geometry.translate(0, -labelHeight / 2, 0);
		sheet.castShadow = sheet.receiveShadow = true;
		label.add(sheet);
		group.add(label);
		const stripHeight = h - labelTop + 0.08;
		const strip = mesh([0.2, stripHeight, 0.004], tape, [0, h - stripHeight / 2, d / 2 + 0.014]);
		strip.castShadow = false;
		group.add(strip);

		if (stamp) {
			manager.itemStart(stamp);
			loadIcon(stamp)
				.then((image) => {
					icon = image;
					redraw();
				})
				.catch(() => {})
				.finally(() => manager.itemEnd(stamp));
		}

		const hit = new THREE.Mesh(new THREE.BoxGeometry(w, h + 0.1, d), new THREE.MeshBasicMaterial());
		hit.position.y = h / 2;
		hit.visible = false;
		hit.userData.index = index;
		group.add(hit);

		const spring = () => ({ value: 0, speed: 0 });
		return { group, size, label, flaps, redraw, tilt: spring(), pitch: spring(), swing: spring(), lift: spring() };
	}

	async function loadIcon(src: string) {
		const svg = await (await fetch(src)).text();
		// Firefox only draws an SVG that states its size
		const image = new Image();
		image.src = `data:image/svg+xml,${encodeURIComponent(svg.replace('<svg', '<svg width="400" height="400"'))}`;
		await image.decode();
		return image;
	}

	const cartons = items.map(createCarton);

	// ── Movement ──────────────────────────────────────────────────────────

	let distance = 6;
	let sideways = SIDEWAYS;
	let rooms = COLORS.map(({ day }) => new THREE.Color(day));
	let targetX = 0;
	let currentX = 0;
	let hovered = -1;
	let opening: { index: number; time: number; done: () => void } | undefined;
	let frame = 0;
	let last = 0;

	const eye = new THREE.Vector3();
	const look = new THREE.Vector3();
	const nextEye = new THREE.Vector3();
	const nextLook = new THREE.Vector3();

	// The room changes its color halfway between two cartons
	function paintRoom() {
		let index = positions.findLastIndex((x) => x <= currentX);
		index = Math.max(0, index);
		const from = positions[index] ?? 0;
		const way = positions[index + 1] ? (currentX - from) / (positions[index + 1] - from) : 0;
		const next = rooms[(index + 1) % rooms.length];
		background.copy(rooms[index % rooms.length]).lerp(next, phase(way, 0.2, 0.8));
		fog.color.copy(background);
		scenery.color.copy(background);
		ground.color.copy(background);
	}

	function placeCamera() {
		eye.set(currentX - Math.sin(sideways) * distance, 1.9, Math.cos(sideways) * distance);
		look.set(currentX + sideways * 0.9, camera.aspect < 1 ? 1.2 : 0.95, 0);
		if (opening) {
			// Rise above the open carton, then dive to the bottom
			const x = positions[opening.index];
			const { height, z } = sizes[opening.index];
			const rise = phase(opening.time, 0.15, 1.15);
			const dive = phase(opening.time, 0.95, 1.9);
			nextEye.set(x, height + 2.8, z + 1.5);
			nextLook.set(x, height - 0.6, z);
			eye.lerp(nextEye, rise);
			look.lerp(nextLook, rise);
			nextEye.set(x, 0.75, z + 0.02);
			nextLook.set(x, 0, z);
			eye.lerp(nextEye, dive);
			look.lerp(nextLook, dive);
		}
		camera.position.copy(eye);
		camera.lookAt(look);
		sun.position.set(currentX - 5, 12, 9);
		sun.target.position.set(currentX, 0, 0);
		lamp.position.set(currentX - 2.2, 6.5, 5);
		lamp.target.position.set(currentX, 0.8, 0);
	}

	function moveCarton(carton: Carton, index: number, dt: number) {
		const open = opening?.index === index ? opening.time : -1;
		const active = index === hovered && !opening;
		let moving = step(carton.tilt, 0, 160, 7, dt);
		moving = step(carton.pitch, 0, 160, 7, dt) || moving;
		moving = step(carton.swing, active ? 0.16 : 0, 70, 5, dt) || moving;
		moving = step(carton.lift, active ? 0.3 : 0, 90, 9, dt) || moving;

		// The carton tips over its bottom edges and never sinks into the floor
		const { group, size, label } = carton;
		group.rotation.set(carton.pitch.value, size.turn, carton.tilt.value);
		group.position.y =
			(Math.abs(Math.sin(carton.tilt.value)) * size.width +
				Math.abs(Math.sin(carton.pitch.value)) * size.depth) /
			2;
		label.rotation.x = -Math.max(0, carton.swing.value);

		for (const { pivot, axis, sign, long } of carton.flaps) {
			const lift = Math.max(0, long ? carton.lift.value : carton.lift.value * 0.3);
			const angle = lift + (open < 0 ? 0 : phase(open, long ? 0 : 0.25, long ? 0.65 : 0.9) * (3.9 - lift));
			pivot.rotation[axis] = (axis === 'x' ? 1 : -1) * sign * angle;
		}
		return moving;
	}

	function render(now: number) {
		frame = 0;
		const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
		last = now;

		let moving = Math.abs(targetX - currentX) > 0.001;
		currentX += (targetX - currentX) * (1 - Math.exp(-9 * dt));
		if (opening) {
			opening.time += dt;
			moving = true;
		}
		// Small steps keep the springs stable when frames are slow
		for (let i = 0; i < 3; i++) {
			cartons.forEach((carton, index) => (moving = moveCarton(carton, index, dt / 3) || moving));
		}
		paintRoom();
		placeCamera();
		renderer.render(scene, camera);

		if (opening && opening.time > 1.9) {
			opening.done();
			return;
		}
		// Nothing is drawn while nothing moves
		if (moving) wake();
		else last = 0;
	}

	function wake() {
		if (!frame) frame = requestAnimationFrame(render);
	}

	// ── Pointer ───────────────────────────────────────────────────────────

	const raycaster = new THREE.Raycaster();
	const point = new THREE.Vector2();

	function pick(x: number, y: number): number {
		const rect = canvas.getBoundingClientRect();
		point.set(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2);
		raycaster.setFromCamera(point, camera);
		const hits = cartons.map(({ group }) => group.children.at(-1)!);
		return raycaster.intersectObjects(hits)[0]?.object.userData.index ?? -1;
	}

	function nudge(index: number, x: number, y: number) {
		const carton = cartons[index];
		if (!carton || opening) return;
		carton.tilt.speed -= Math.max(-1, Math.min(1, x)) * 0.75;
		carton.pitch.speed -= 0.35 * Math.max(-1, Math.min(1, y));
		carton.swing.speed += 0.9;
		wake();
	}

	function hover(index: number) {
		if (index === hovered) return false;
		hovered = index;
		wake();
		return true;
	}

	return {
		pick,
		nudge,
		hover,
		scrollTo(progress: number) {
			const place = progress * (positions.length - 1);
			const index = Math.floor(place);
			const from = positions[index] ?? 0;
			targetX = from + ((positions[index + 1] ?? from) - from) * (place - index);
			wake();
		},
		resize(width: number, height: number) {
			if (!width || !height) return;
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			sideways = SIDEWAYS * Math.min(1, 0.45 + camera.aspect * 0.4);
			// Far enough away to see a whole carton on narrow screens
			const half = Math.tan((FOV / 2) * (Math.PI / 180));
			const widest = Math.max(...sizes.map(({ width }) => width));
			distance = Math.max(6, (widest + 0.35) / (2 * half * camera.aspect) + 0.9);
			fog.near = distance + 0.5;
			fog.far = distance + 15;
			renderer.setSize(width, height, false);
			wake();
		},
		setDark(dark: boolean) {
			const { sky: ambient, sun: day, lamp: spot } = dark ? NIGHT : DAY;
			rooms = COLORS.map((color) => new THREE.Color(dark ? color.night : color.day));
			sky.intensity = ambient;
			sun.intensity = day;
			lamp.intensity = spot;
			wake();
		},
		redraw() {
			for (const carton of cartons) carton.redraw();
			wake();
		},
		open(index: number) {
			hovered = -1;
			return new Promise<void>((done) => {
				opening = { index, time: 0, done };
				wake();
			});
		},
		close() {
			opening = undefined;
			wake();
		},
		wake,
		dispose() {
			cancelAnimationFrame(frame);
			frame = -1;
			scene.traverse((object) => {
				if (!(object instanceof THREE.Mesh)) return;
				object.geometry.dispose();
				for (const material of [object.material].flat()) {
					material.map?.dispose();
					material.dispose();
				}
			});
			renderer.dispose();
		}
	};
}
