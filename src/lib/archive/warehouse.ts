import * as THREE from 'three';
import type { Project } from '$lib/types';
import { drawLabel, LABEL_HEIGHT, LABEL_WIDTH } from './label';

export interface WarehouseProject {
	project: Project;
	photo: string;
	stamp?: string;
}

const SPACING = 3.1;
const WIDTH = 2.35;
const HEIGHT = 1.5;
const DEPTH = 1.6;
const THICKNESS = 0.03;
const FOV = 35;

const LABEL = { width: 1.55, height: (1.55 * LABEL_HEIGHT) / LABEL_WIDTH, x: -0.27, top: 1.37 };

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (t: number) => t * t * (3 - 2 * t);
const phase = (time: number, from: number, to: number) => ease(clamp((time - from) / (to - from)));

// Same numbers on every visit, so the shelves always look alike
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
	{ accent, onReady }: { accent: string; onReady: () => void }
) {
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;

	const scene = new THREE.Scene();
	scene.background = new THREE.Color('#ffffff');
	const fog = new THREE.Fog('#ffffff', 6, 15);
	scene.fog = fog;
	const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 40);

	const sky = new THREE.HemisphereLight('#ffffff', '#d9d3cc', 2.1);
	const sun = new THREE.DirectionalLight('#fff6ea', 2.2);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	sun.shadow.radius = 5;
	sun.shadow.bias = -0.0004;
	sun.shadow.normalBias = 0.02;
	Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 5, bottom: -4, near: 0.5, far: 20 });
	scene.add(sky, sun, sun.target);

	const manager = new THREE.LoadingManager(onReady);
	const textures = new THREE.TextureLoader(manager);

	// ── Materials ─────────────────────────────────────────────────────────

	const cardboard = new THREE.MeshStandardMaterial({ map: cardboardTexture('#c99f6d'), roughness: 0.95 });
	const inside = new THREE.MeshStandardMaterial({ map: cardboardTexture('#b88d5c'), roughness: 1 });
	const steel = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.55 });
	const board = new THREE.MeshStandardMaterial({ color: '#e4dfd8', roughness: 0.9 });
	const tape = new THREE.MeshStandardMaterial({
		color: '#dcb87d',
		roughness: 0.35,
		transparent: true,
		opacity: 0.8
	});

	function cardboardTexture(color: string) {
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

	// ── Shelves ───────────────────────────────────────────────────────────

	const BAYS_BEFORE = 3;
	const bays = items.length + 2 * BAYS_BEFORE;

	function addInstances(
		material: THREE.Material,
		boxes: { size: [number, number, number]; at: [number, number, number]; turn?: number; shade?: number }[]
	) {
		const instances = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, boxes.length);
		const matrix = new THREE.Matrix4();
		const up = new THREE.Vector3(0, 1, 0);
		boxes.forEach(({ size, at, turn = 0, shade }, i) => {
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

	function addRack(z: number, levels: number[], filled: number[], top: number, seed: number) {
		const random = seeded(seed);
		const bottom = -5;
		const posts: Parameters<typeof addInstances>[1] = [];
		const boards: typeof posts = [];
		const cartons: typeof posts = [];
		for (let bay = 0; bay <= bays; bay++) {
			const x = (bay - BAYS_BEFORE - 0.5) * SPACING;
			for (const side of [-0.92, 0.92]) {
				posts.push({ size: [0.11, top - bottom, 0.09], at: [x, (top + bottom) / 2, z + side] });
			}
			if (bay === bays) break;
			const middle = x + SPACING / 2;
			for (const y of levels) {
				for (const side of [-0.92, 0.92]) {
					posts.push({ size: [SPACING, 0.17, 0.06], at: [middle, y - 0.11, z + side] });
				}
				boards.push({ size: [SPACING, 0.04, 1.8], at: [middle, y - 0.02, z] });
			}
			for (const y of filled) {
				let left = x + 0.15;
				while (left < x + SPACING - 0.8) {
					const width = Math.min(0.65 + random() * 0.9, x + SPACING - 0.15 - left);
					const height = 0.55 + random() * 0.75;
					const depth = 0.9 + random() * 0.5;
					const shade = 0.82 + random() * 0.18;
					const at: [number, number, number] = [left + width / 2, y + height / 2, z + (random() - 0.5) * 0.2];
					cartons.push({ size: [width - 0.07, height, depth], at, turn: (random() - 0.5) * 0.12, shade });
					left += width;
				}
			}
		}
		addInstances(steel, posts);
		addInstances(board, boards);
		addInstances(cardboard, cartons);
	}

	addRack(0, [0, -2.1, -4.2], [-2.1, -4.2], 0.35, 11);
	addRack(-4.6, [3.8, 1.7, -0.4, -2.5, -4.6], [3.8, 1.7, -0.4, -2.5], 5.6, 23);

	// ── Cartons ───────────────────────────────────────────────────────────

	function createCarton({ project, photo, stamp }: WarehouseProject, index: number): Carton {
		const group = new THREE.Group();
		group.position.set(index * SPACING, 0, 0);
		scene.add(group);

		// Outside of each wall in the lighter colour, inside in the darker one.
		// Material order of a box: +x, -x, +y, -y, +z, -z
		const w = WIDTH;
		const h = HEIGHT;
		const d = DEPTH;
		const t = THICKNESS;
		const facing = (side: number) =>
			Array.from({ length: 6 }, (_, i) => (i === side ? cardboard : inside));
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
				pivot.add(mesh([w, t, length], facing(2), [0, 0, (-side * length) / 2]));
				pivot.add(mesh([w, 0.006, 0.12], tape, [0, t / 2 + 0.004, -side * (length - 0.06)]));
			} else {
				pivot.position.set((side * w) / 2, h + t / 2, 0);
				pivot.add(mesh([length, t, d - 2 * t - 0.01], facing(2), [(-side * length) / 2, 0, 0]));
			}
			group.add(pivot);
			flaps.push({ pivot, axis, sign: side, long });
		};
		addFlap('z', 1, false);
		addFlap('z', -1, false);
		addFlap('x', 1, true);
		addFlap('x', -1, true);

		// Paper label, held by a strip of tape at its upper edge
		const source = document.createElement('canvas');
		const paper = new THREE.CanvasTexture(source);
		paper.colorSpace = THREE.SRGBColorSpace;
		paper.anisotropy = renderer.capabilities.getMaxAnisotropy();
		const redraw = () => {
			drawLabel(source, project);
			paper.needsUpdate = true;
		};
		redraw();
		const label = new THREE.Group();
		label.position.set(LABEL.x, LABEL.top, d / 2 + 0.008);
		label.rotation.z = (index % 2 ? 1 : -1) * 0.012;
		const sheet = new THREE.Mesh(
			new THREE.PlaneGeometry(LABEL.width, LABEL.height, 1, 12),
			new THREE.MeshStandardMaterial({ map: paper, roughness: 0.9, side: THREE.DoubleSide })
		);
		sheet.geometry.translate(0, -LABEL.height / 2, 0);
		sheet.castShadow = sheet.receiveShadow = true;
		label.add(sheet);
		group.add(label);
		const strip = mesh([0.5, 0.11, 0.004], tape, [LABEL.x, LABEL.top, d / 2 + 0.014]);
		strip.rotation.z = -0.03;
		strip.castShadow = false;
		group.add(strip);

		if (stamp) {
			const ink = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.8, roughness: 1 });
			const icon = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), ink);
			icon.position.set(0.84, 0.36, d / 2 + 0.004);
			icon.receiveShadow = true;
			icon.visible = false;
			group.add(icon);
			manager.itemStart(stamp);
			stampTexture(stamp)
				.then((map) => {
					ink.map = map;
					icon.visible = true;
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
		return { group, label, flaps, redraw, tilt: spring(), pitch: spring(), swing: spring(), lift: spring() };
	}

	async function stampTexture(src: string) {
		const svg = await (await fetch(src)).text();
		const [, , width, height] = svg.match(/viewBox="([^"]+)"/)![1].split(/\s+/).map(Number);
		const scale = 480 / Math.max(width, height);
		// Firefox only draws an SVG that states its size
		const sized = svg.replace('<svg', `<svg width="${width * scale}" height="${height * scale}"`);
		const image = new Image();
		image.src = `data:image/svg+xml,${encodeURIComponent(sized)}`;
		await image.decode();
		const source = document.createElement('canvas');
		source.width = source.height = 512;
		source
			.getContext('2d')!
			.drawImage(image, 256 - (width * scale) / 2, 256 - (height * scale) / 2, width * scale, height * scale);
		const texture = new THREE.CanvasTexture(source);
		texture.colorSpace = THREE.SRGBColorSpace;
		texture.anisotropy = 4;
		return texture;
	}

	const cartons = items.map(createCarton);

	// ── Movement ──────────────────────────────────────────────────────────

	let distance = 6;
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

	function placeCamera() {
		eye.set(currentX, 1.75, distance);
		look.set(currentX, 0.72, 0);
		if (opening) {
			// Rise above the open carton, then dive to the bottom
			const x = opening.index * SPACING;
			const rise = phase(opening.time, 0.15, 1.15);
			const dive = phase(opening.time, 0.95, 1.9);
			nextEye.set(x, 4.3, 1.5);
			nextLook.set(x, 0.9, 0);
			eye.lerp(nextEye, rise);
			look.lerp(nextLook, rise);
			nextEye.set(x, 0.75, 0.02);
			nextLook.set(x, 0, 0);
			eye.lerp(nextEye, dive);
			look.lerp(nextLook, dive);
		}
		camera.position.copy(eye);
		camera.lookAt(look);
		sun.position.set(currentX - 3, 7, 6);
		sun.target.position.set(currentX, 0, 0);
	}

	function moveCarton(carton: Carton, index: number, dt: number) {
		const open = opening?.index === index ? opening.time : -1;
		const active = index === hovered && !opening;
		let moving = step(carton.tilt, 0, 160, 7, dt);
		moving = step(carton.pitch, 0, 160, 7, dt) || moving;
		moving = step(carton.swing, active ? 0.16 : 0, 70, 5, dt) || moving;
		moving = step(carton.lift, active ? 0.3 : 0, 90, 9, dt) || moving;

		// The carton tips over its bottom edges and never sinks into the shelf
		const { group, label } = carton;
		group.rotation.set(carton.pitch.value, 0, carton.tilt.value);
		group.position.y =
			(Math.abs(Math.sin(carton.tilt.value)) * WIDTH + Math.abs(Math.sin(carton.pitch.value)) * DEPTH) / 2;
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
			targetX = progress * (items.length - 1) * SPACING;
			wake();
		},
		resize(width: number, height: number) {
			if (!width || !height) return;
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			// Far enough away to see a whole carton on narrow screens
			const half = Math.tan((FOV / 2) * (Math.PI / 180));
			distance = Math.max(6, (WIDTH + 0.35) / (2 * half * camera.aspect) + DEPTH / 2);
			fog.near = distance + 0.5;
			fog.far = distance + 9.5;
			renderer.setSize(width, height, false);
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
