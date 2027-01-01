import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Box, Project } from '$lib/types';
import { BEHIND, BOX } from './eurobox';
import { ENTER, FOV, STEP, createFilledBox, type BoxSources, type Orbit, type Reading } from './filled-box';
import { phase } from './flight';
import { PROFILE, createLightPath, type LightPath } from './light-path';
import { createLightRoom, type LightRoom } from './light-room';
import { hurry, nextFrame } from './soon';
import { STILL, TILE, createStill, stillName } from './stills';

// The boxes of the archive on a stair of light that comes down towards the viewer
export interface ArchiveBox {
	project: Project | Box;
	number: number;
	sources: BoxSources;
}

// From one box down to the next
const DOWN = 1.98;
const FORWARD = 2.35;
// How far the boxes are beside the middle, on narrow screens they are all in it
const ASIDE = 1.5;
// The path carries a box along its front and one of its sides, and comes there from behind it
const EDGE = { x: 1.08, front: 0.7, back: -0.96 };
// Every third box has a frame of light behind it
const FRAME = { every: 3, height: 2.6 };
// Stands next to the box before it instead of below, the two belong together
const BESIDE = 'skinned';
// Only what is close enough to be seen is drawn
const NEAR = 4;
// Which boxes get their real contents when nobody scrolls for so many milliseconds
const FILLED = { touch: 1.1, else: 1.3 };
// The things in the boxes around are built before, only their pictures need much memory
const BUILT = 3;
const REST = 350;
// Further away the graphics card forgets the pictures again
const KEPT = { touch: 1.6, else: 4 };
// The longest side of a picture, phones close pages that need too much memory
const LARGEST = { touch: 1280, else: 2048 };
const SHARPNESS = { touch: 1.5, else: 2 };
// Slow graphics cards get fewer pixels after so many frames that took longer than this
const SLOW = { frames: 30, time: 1 / 27, ratios: [1.5, 1.15] };
// So fast the coat comes back to be looked at, compared to how it left
const RETURN = 1.8;
// So much faster goes what is left of the opening when the page is called before
const HASTE = 4;
// The coat goes on for a moment when it is let go
const SWING = 3;
const LAMPS = 3;
const AROUND = -0.42;
const TIP = 0.3;
const HOVER = 0.09;
// How round the way of the camera is, in boxes, and how fast it follows the scrolling
const ROUND = 0.75;
const FOLLOW = 9;
// Everything else goes down so far while a box is open
const SINK = 16;
const CLEARER = 9;
// The tube of light beside an open box, it comes from behind the viewer
const TUBE = { x: 1.42, y: BOX.height + 0.05, half: 1.25, way: 13 };

const DAY = { room: '#8e979d', sky: 0.85, sun: 1.1, rim: 0.5, env: 0.42, glow: 0.5, light: '#ffffff', off: '#8b9298', air: 0.035, metal: 0.45, lines: '#ffffff', haze: 0.018, tube: 2.4, plastic: 1.25, milk: 0.17 };
const NIGHT = { room: '#050608', sky: 0.1, sun: 0.22, rim: 0.7, env: 0.09, glow: 4.5, light: '#f3f7ff', off: '#24282d', air: 0.11, metal: 0.42, lines: '#cfd8ee', haze: 0.05, tube: 5, plastic: 0.62, milk: 0.2 };

const { lerp } = THREE.MathUtils;
const clamp = (value: number, from = 0, to = 1) => Math.min(to, Math.max(from, value));

export function createStairs(canvas: HTMLCanvasElement, entries: ArchiveBox[], { onLost, onFilled, onRead }: { onLost: () => void; onFilled?: () => void; onRead?: (sheet?: Reading) => void }) {
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
	// Asking for errors waits for the graphics card
	renderer.debug.checkShaderErrors = false;
	// Tablets have as little memory as phones, but even more pixels
	const size = matchMedia('(pointer: coarse)').matches ? 'touch' : 'else';
	renderer.setPixelRatio(Math.min(devicePixelRatio, SHARPNESS[size]));
	renderer.transmissionResolutionScale = BEHIND;
	renderer.shadowMap.enabled = true;
	// Phones and tablets only draw the shadows in every other frame
	renderer.shadowMap.autoUpdate = size === 'else';
	let shadows = false;

	const scene = new THREE.Scene();
	const room = new THREE.Color();
	scene.background = room;
	const fog = new THREE.Fog(room, 8, 20);
	scene.fog = fog;
	const generator = new THREE.PMREMGenerator(renderer);
	const environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
	scene.environment = environment;
	generator.dispose();
	const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 90);

	const sky = new THREE.HemisphereLight('#ffffff', '#9a9da0');
	const sun = new THREE.DirectionalLight('#ffffff');
	sun.castShadow = true;
	sun.shadow.mapSize.set(1024, 1024);
	sun.shadow.radius = 8;
	sun.shadow.normalBias = 0.03;
	Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
	// Draws the edges against the dark room
	const rim = new THREE.DirectionalLight('#ffffff');
	scene.add(sky, sun, sun.target, rim, rim.target);
	// Always the same number of lamps, they move to the boxes in sight
	const lamps = Array.from({ length: LAMPS }, () => new THREE.PointLight('#fff1dd', 0, 6, 1.6));
	scene.add(...lamps);

	const tube = createLightPath([-1, 1].map((end) => new THREE.Vector3(TUBE.x, TUBE.y, end * TUBE.half)), environment, true);
	tube.light(TUBE.half * 2 + 0.2);
	// Two lamps shine along it
	const shining = [-0.6, 0.6].map((z) => new THREE.Vector3(TUBE.x, TUBE.y + 0.4, z));
	tube.group.visible = false;
	scene.add(tube.group);

	const boxes = entries.map(({ project, number, sources }) => {
		const box = createFilledBox(project, number, sources);
		const hit = new THREE.Mesh(new THREE.BoxGeometry(BOX.width, BOX.height, BOX.depth), new THREE.MeshBasicMaterial());
		hit.position.y = BOX.height / 2;
		hit.visible = false;
		const tower = new THREE.Group().add(box.group, ...box.below, hit);
		box.below.forEach((neighbour, i) => (neighbour.position.y = -(i + 1) * STEP));
		scene.add(tower);
		const stills = [box.group, ...box.below].flatMap((group, i) => {
			const still = createStill(stillName(project.id, i ? i - 1 : undefined));
			if (still) group.add(still.mesh);
			return still ?? [];
		});
		const filling = undefined as Promise<void> | undefined;
		return { ...box, project, tower, hit, stills, filling, at: new THREE.Vector3(), lit: 0, built: false, full: false, stay: sources.stay, lift: 0 };
	});
	// All boxes share it, it reflects more of the room than everything else
	const plastic = boxes[0].lid.material as THREE.MeshPhysicalMaterial;
	plastic.envMap = environment;
	type Entry = (typeof boxes)[number];

	// ── Way ───────────────────────────────────────────────────────────────

	let path: LightPath | undefined;
	let tubes: LightRoom | undefined;
	let narrow: boolean | undefined;
	// The canvas goes on below the part that is always visible
	let shownHeight = 1;
	let barAbove = 0;
	let look = DAY;

	function build(isNarrow: boolean) {
		if (isNarrow === narrow) return;
		narrow = isNarrow;
		const points: THREE.Vector3[] = [];
		const to = (x: number, y: number, z: number) => points.push(new THREE.Vector3(x, y, z));
		const corners: number[] = [];
		let [y, z] = [0, 0];
		// The side on which the path arrives at the next box
		let side = -1;
		// The path runs below all boxes of a project
		const carried = ({ below }: Entry) => below.length * STEP + PROFILE / 2;
		const beside = (i: number) => !narrow && boxes[i]?.project.id === BESIDE;
		boxes.forEach((box, i) => {
			const x = narrow ? 0 : (i % 2 ? -1 : 1) * ASIDE;
			box.at.set(x, y, z);
			box.tower.position.copy(box.at);
			const ground = y - carried(box);
			const [near, far] = [x + side * EDGE.x, x - side * EDGE.x];
			// Comes from above, out of sight
			if (!i) to(near, y + 14, z + EDGE.back);
			to(near, ground, z + EDGE.back);
			// On narrow screens it would be in front of the box above
			if (!narrow && i % FRAME.every === FRAME.every - 1) {
				to(near, y + FRAME.height, z + EDGE.back);
				to(far, y + FRAME.height, z + EDGE.back);
			}
			to(far, ground, z + EDGE.back);
			if (beside(i)) {
				// The front edge of the box before goes on here
				points.splice(-2);
				to(near, ground, z + EDGE.front);
				corners.push(points.length);
				to(far, ground, z + EDGE.front);
			} else {
				to(far, ground, z + EDGE.front);
				corners.push(points.length);
			}
			if (beside(i + 1)) {
				side = -side;
				return;
			}
			if (i === boxes.length - 1) {
				to(near, ground, z + EDGE.front);
				return;
			}
			const next = { y: ground + PROFILE / 2 - DOWN, z: z + FORWARD };
			// Straight to where it has to be at the next box
			const entry = narrow ? near : -x - side * EDGE.x;
			if (beside(i)) to(far, next.y - carried(boxes[i + 1]), z + EDGE.front);
			else to(entry, ground, z + EDGE.front);
			to(entry, next.y - carried(boxes[i + 1]), z + EDGE.front);
			y = next.y;
			z = next.z;
			if (!narrow) side = -side;
		});
		if (path) {
			scene.remove(path.group);
			path.dispose();
		}
		path = createLightPath(points, environment);
		path.setLook(look);
		boxes.forEach((box, i) => (box.lit = path!.lengths[corners[i] - 1]));
		scene.add(path.group);
		if (tubes) {
			scene.remove(tubes.group);
			tubes.dispose();
		}
		tubes = createLightRoom(
			boxes.filter(({ at }, i) => !i || at.y !== boxes[i - 1].at.y).map(({ at }) => at),
			taken()
		);
		tubes.setLook(look);
		scene.add(tubes.group);
	}

	// Where the boxes and the path around them are
	function taken() {
		return boxes.map(({ at, below }) => {
			const height = (below.length + 1) * STEP;
			const middle = new THREE.Vector3(at.x, at.y + STEP - height / 2, at.z);
			return new THREE.Box3().setFromCenterAndSize(middle, new THREE.Vector3(BOX.width, height, BOX.depth));
		});
	}

	// ── Movement ──────────────────────────────────────────────────────────

	let place = 0;
	let placeTarget = 0;
	let speed = 0;
	let around = 0;
	let aroundTarget = 0;
	let distance = 9;
	let hovered = -1;
	let frame = 0;
	let last = 0;
	let runs = 0;
	let closed: (() => void) | undefined;
	let opening: { index: number; time: number; closing: boolean; clock: number; scan: boolean; enter?: number; done?: (video?: HTMLVideoElement) => void; entered?: (video?: HTMLVideoElement) => void } | undefined;

	// How far the coat is turned by hand
	const spin = { angle: 0, speed: 0, held: false };

	let slow = 0;
	const ratios = SLOW.ratios.filter((ratio) => ratio < renderer.getPixelRatio());

	const point = new THREE.Vector3();
	const orbit: Orbit = { around: 0, down: 0, distance: 0, target: new THREE.Vector3() };

	// Stays a bit longer at each box than between them
	function between(value: number) {
		const index = clamp(Math.floor(value), 0, boxes.length - 1);
		const next = Math.min(index + 1, boxes.length - 1);
		const t = value - index;
		return { index, next, t: lerp(t, t * t * (3 - 2 * t), 0.7) };
	}

	// Goes on in the same direction before the first box and after the last
	function along(index: number, axis: 'x' | 'y' | 'z') {
		const end = clamp(index, 0, boxes.length - 1);
		const value = boxes[end].at[axis];
		return index === end ? value : 2 * value - boxes[clamp(2 * end - index, 0, boxes.length - 1)].at[axis];
	}

	// The camera takes a round way, it passes by the corners of the stair
	function glide(value: number) {
		const middle = Math.round(value);
		let sum = 0;
		point.set(0, 0, 0);
		for (let i = middle - 3; i <= middle + 3; i++) {
			const weight = Math.exp(-(((i - value) / ROUND) ** 2) / 2);
			sum += weight;
			point.x += along(i, 'x') * weight;
			point.y += along(i, 'y') * weight;
			point.z += along(i, 'z') * weight;
		}
		point.divideScalar(sum);
	}

	function view() {
		glide(place);
		// The boxes swing from side to side in the picture, but not all the way
		point.x *= 0.45;
		point.y += BOX.height / 2 - (narrow ? 0.35 : 0.3);
		orbit.around = AROUND * (narrow ? 0.7 : 1) + around;
		orbit.down = TIP;
		orbit.distance = distance;
		orbit.target.copy(point);
	}

	let isRead = false;

	function render(now: number) {
		frame = 0;
		if (isRead) onRead?.();
		isRead = false;
		const passed = last ? (now - last) / 1000 : 0.016;
		const dt = Math.min(0.05, passed);
		// Loading takes its time as well
		if (!filling) slow = Math.max(0, slow + (passed > SLOW.time ? 1 : -1));
		// An open box would falter
		if (slow > SLOW.frames && ratios.length && !opening) {
			renderer.setPixelRatio(ratios.shift()!);
			slow = 0;
		}
		last = now;
		// A spring without bouncing, it also starts softly
		const gap = place - placeTarget;
		const push = (speed + FOLLOW * gap) * dt;
		const fade = Math.exp(-FOLLOW * dt);
		place = placeTarget + (gap + push) * fade;
		speed = (speed - FOLLOW * push) * fade;
		around += (aroundTarget - around) * (1 - Math.exp(-4 * dt));
		let moving = Math.abs(placeTarget - place) > 0.0005 || Math.abs(aroundTarget - around) > 0.001;

		if (opening) {
			const box = boxes[opening.index];
			const hold = opening.scan ? box.hold() : undefined;
			if (!spin.held) opening.clock += dt;
			if (!spin.held) spin.angle += spin.speed * dt;
			spin.speed *= Math.exp(-SWING * dt);
			box.turnTo(spin.angle);
			if (opening.closing) opening.time = box.rewind(opening.time, dt);
			else if (opening.enter !== undefined) {
				if (opening.time < box.arrival()) opening.time += dt * HASTE;
				else box.enter((opening.enter += dt));
			} else if (hold === undefined) opening.time += dt;
			else opening.time = opening.time > hold ? Math.max(hold, opening.time - dt * RETURN) : Math.min(hold, opening.time + dt);
			moving = true;
			if (opening.time <= 0) {
				boxes[opening.index].move(0, camera);
				if (camera.view) camera.view.offsetY = -barAbove;
				camera.updateProjectionMatrix();
				reveal(boxes[opening.index], false);
				opening = undefined;
				closed?.();
				closed = undefined;
				fillNext();
			}
		}
		const time = opening?.time ?? 0;
		view();
		let rise = 0;
		if (opening) {
			// The view goes on behind the flight, so that both are the same when the box is closed
			orbit.target.sub(boxes[opening.index].at);
		}
		if (opening) {
			const { placeCamera, at } = boxes[opening.index];
			rise = placeCamera(camera, orbit, time, canvas.clientWidth, shownHeight, barAbove);
			camera.position.add(at);
			point.lerp(at, rise);
		} else {
			const flat = Math.cos(orbit.down) * distance;
			camera.rotation.set(-orbit.down, orbit.around, 0, 'YXZ');
			camera.position.set(Math.sin(orbit.around) * flat, Math.sin(orbit.down) * distance, Math.cos(orbit.around) * flat).add(point);
		}

		// The light arrives at a box together with the viewer and runs ahead of the camera to the next one
		const { index, next, t } = between(place);
		const length = lerp(boxes[index].lit, boxes[next].lit, t) + EDGE.x * 2;
		path!.light(length);
		const sink = SINK * rise;
		// The archive stays in sight in the distance below an open box
		fog.near = distance + 4 + rise * CLEARER;
		fog.far = distance + 20 + rise * CLEARER;
		path!.setFog(fog.near, fog.far);
		tube.setFog(fog.near, fog.far);
		tubes!.setFog(fog.near, fog.far);
		path!.group.position.y = tubes!.group.position.y = -sink;

		sun.target.position.copy(point);
		sun.position.set(-4, 8, 3).add(point);
		rim.target.position.copy(point);
		rim.position.set(3, 3, -5).add(point);

		const closest = boxes.map((_, i) => i).sort((a, b) => Math.abs(a - place) - Math.abs(b - place));
		if (opening) closest.sort((a, b) => Number(b === opening!.index) - Number(a === opening!.index));
		const early = phase(time, 0, 0.9);
		const shine = phase(time, 1, 2.4);
		const near = phase(time, 0.6, 2.1);
		tube.group.visible = near > 0;
		if (opening) {
			tube.group.position.copy(boxes[opening.index].at).z += (1 - near) * TUBE.way;
		}
		lamps.forEach((lamp, i) => {
			lamp.intensity = 0;
			if (opening && i && shine > 0) {
				lamp.position.copy(shining[i - 1]).add(tube.group.position);
				lamp.intensity = look.tube * shine;
				return;
			}
			const box = boxes[closest[i]];
			if (!box) return;
			lamp.position.copy(box.lamp).add(box.at);
			// Fades in with the light, and out before the lamp is needed at another box
			const reach = clamp(1.6 - Math.abs(closest[i] - place) * 1.05);
			const lit = reach * clamp((length - box.lit) / 1.2 + 0.4) * (1 + box.lift * 0.5);
			// An open box is always lit, the others go out for the tube
			lamp.intensity = look.glow * (opening ? (i ? lit * (1 - early) : lerp(lit, 0.7, early)) : lit);
		});
		boxes.forEach((box, i) => {
			const own = opening?.index === i;
			box.tower.visible = own || Math.abs(i - place) < NEAR;
			box.tower.position.y = box.at.y - (own ? 0 : sink);
			for (const neighbour of box.below) neighbour.visible = !own || rise < 0.3;
			const lift = i === hovered && !opening ? 1 : 0;
			box.lift += (lift - box.lift) * (1 - Math.exp(-11 * dt));
			if (Math.abs(lift - box.lift) > 0.005) moving = true;
			if (own) lamps[0].intensity *= box.move(time, camera, opening?.closing, opening?.clock);
			else box.lid.position.set(0, 0, 0);
			// It opens a crack
			if (own || box.lift) box.lid.position.y += box.lift * HOVER;
			const lamp = lamps[closest.indexOf(i)];
			for (const still of box.stills) still.light(lamp && !own ? Math.min(1, lamp.intensity / look.glow) : 0);
		});

		shadows = !shadows || !moving;
		if (shadows) renderer.shadowMap.needsUpdate = true;
		renderer.render(scene, camera);
		if (opening && !opening.closing && !opening.scan) {
			const { arrival, film, pause, reading } = boxes[opening.index];
			if (opening.enter !== undefined) {
				if (opening.enter > ENTER + 0.1) {
					opening.entered?.(film());
					last = 0;
					return;
				}
			} else if (opening.time > arrival() + 0.15) {
				if (boxes[opening.index].stay) pause();
				opening.done?.(film());
				opening.done = undefined;
				last = 0;
				isRead = true;
				onRead?.(reading());
				return;
			}
		}
		if (moving) wake();
		else last = speed = 0;
	}

	function wake() {
		if (!frame && path) frame = requestAnimationFrame(render);
	}

	for (const { printed } of boxes) printed.then(wake, () => {});

	// ── Contents ──────────────────────────────────────────────────────────

	let disposed = false;
	let filling = false;

	function textures(group: THREE.Object3D) {
		const found = new Set<THREE.Texture>();
		group.traverse((child) => {
			// The boxes share the image with the stills, it always stays
			if (!(child instanceof THREE.Mesh) || child.name === 'still') return;
			for (const material of [child.material].flat())
				for (const value of Object.values(material))
					if (value instanceof THREE.Texture && !value.isRenderTargetTexture && !(value instanceof THREE.VideoTexture) && value.image) found.add(value);
		});
		return found;
	}

	// What is seen through the plastic is drawn into a texture first and needs its own shaders
	const behind = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });

	// Browsers decode an image when it's drawn for the first time, but its file beside the page
	const largest = LARGEST[size];
	const sources = new Map<THREE.Texture, { file: string; flip: boolean; size: { resizeWidth?: number; resizeHeight?: number } }>();
	async function decode(texture: THREE.Texture) {
		const { image } = texture;
		let source = texture.userData.released ? sources.get(texture) : undefined;
		if (image instanceof HTMLImageElement) {
			const share = Math.min(1, largest / Math.max(image.naturalWidth, image.naturalHeight));
			const [resizeWidth, resizeHeight] = [image.naturalWidth, image.naturalHeight].map((size) => Math.round(size * share));
			source = { file: image.src, flip: texture.flipY, size: share < 1 ? { resizeWidth, resizeHeight } : {} };
		}
		if (!source) return;
		const file = await (await fetch(source.file)).blob();
		texture.image = await createImageBitmap(file, {
			imageOrientation: source.flip ? 'flipY' : 'none',
			premultiplyAlpha: 'none',
			colorSpaceConversion: 'none',
			...source.size
		});
		sources.set(texture, source);
		texture.flipY = false;
		texture.userData.released = false;
		texture.needsUpdate = true;
	}

	// The way back, everything is loaded again when the box comes closer
	function release(box: Entry) {
		const used = new Set(boxes.filter((other) => other !== box && other.full).flatMap((other) => [...textures(other.tower)]));
		for (const texture of textures(box.tower)) {
			if (used.has(texture)) continue;
			texture.dispose();
			if (!sources.has(texture)) continue;
			(texture.image as ImageBitmap).close();
			texture.userData.released = true;
		}
		box.full = false;
	}

	/** Either the real contents or their picture. */
	function reveal(box: Entry, real: boolean) {
		const isReal = real || (box.full && !box.stills.length);
		if (isReal) box.show();
		else box.hide();
		for (const { mesh } of box.stills) mesh.visible = !isReal;
	}

	const fill = (box: Entry) => (box.filling ??= prepare(box).finally(() => (box.filling = undefined)));

	async function prepare(box: Entry) {
		if (box.full) return;
		await box.load(canvas.clientWidth, shownHeight);
		box.built = true;
		if (disposed) return;
		// Its materials are prepared while the page still answers
		renderer.setRenderTarget(behind);
		const compiled = renderer.compileAsync(box.tower, camera, scene);
		renderer.setRenderTarget(null);
		await compiled;
		if (disposed) return;
		await renderer.compileAsync(box.tower, camera, scene);
		// One texture per frame, all at once they would stop the scrolling when the box comes into sight
		for (const texture of textures(box.tower)) {
			await decode(texture).catch(() => {});
			await nextFrame();
			if (disposed) return;
			renderer.initTexture(texture);
		}
		box.full = true;
		warm(box);
		reveal(box, false);
		wake();
	}

	// Graphics cards finish their work only when something is really drawn, the lid would falter then. So everything
	// is drawn once into a single pixel, and the right picture over it before anybody sees it
	function warm(box: Entry) {
		if (!path) return;
		const before: [THREE.Object3D, boolean, boolean][] = [];
		for (const group of [box.tower, tube.group])
			group.traverse((child) => {
				before.push([child, child.visible, child.frustumCulled]);
				child.visible = true;
				child.frustumCulled = false;
			});
		renderer.shadowMap.needsUpdate = true;
		renderer.setScissor(0, 0, 1, 1);
		renderer.setScissorTest(true);
		renderer.render(scene, camera);
		renderer.setScissorTest(false);
		for (const [child, visible, culled] of before) {
			child.visible = visible;
			child.frustumCulled = culled;
		}
		cancelAnimationFrame(frame);
		render(performance.now());
	}

	// One after the other, the closest first
	let scrolled = 0;
	async function fillNext() {
		if (filling || disposed || opening) return;
		filling = true;
		for (;;) {
			const rest = boxes
				.map((box, i) => ({ box, far: Math.abs(i - placeTarget) - (i > placeTarget ? 0.2 : 0) }))
				.filter(({ box, far }) => (!box.full && far <= FILLED[size]) || (!box.built && far <= BUILT))
				.sort((a, b) => a.far - b.far);
			// The flight out of a box would falter
			if (!rest.length || disposed || opening) break;
			const left = scrolled + REST - performance.now();
			if (left > 0) {
				await new Promise((done) => setTimeout(done, left));
				continue;
			}
			const { box: next, far } = rest[0];
			if (far <= FILLED[size]) await fill(next).catch(() => (next.built = next.full = true));
			else await next.load(canvas.clientWidth, shownHeight).then(() => (next.built = true), () => (next.built = true));
			boxes.forEach((box, i) => box.full && i !== opening?.index && Math.abs(i - placeTarget) > KEPT[size] && release(box));
			// Leaves time for scrolling
			await new Promise((done) => setTimeout(done, 60));
		}
		filling = false;
	}

	// ── Pointer ───────────────────────────────────────────────────────────

	const raycaster = new THREE.Raycaster();
	const pointer = new THREE.Vector2();

	function pick(x: number, y: number) {
		// First the open box has to be closed
		if (opening) return -1;
		const rect = canvas.getBoundingClientRect();
		pointer.set(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2);
		raycaster.setFromCamera(pointer, camera);
		const near = boxes.filter(({ tower }) => tower.visible).map(({ hit }) => hit);
		const first = raycaster.intersectObjects(near)[0]?.object;
		return boxes.findIndex(({ hit }) => hit === first);
	}

	const lost = (event: Event) => {
		event.preventDefault();
		if (!disposed) onLost();
	};
	canvas.addEventListener('webglcontextlost', lost);

	return {
		pick,
		/** x from -1 to 1, the view turns a bit with the pointer. */
		turn(x: number) {
			aroundTarget = x * 0.12;
			wake();
		},
		hover(index: number) {
			if (index === hovered) return;
			hovered = index;
			boxes[index]?.loadVideo();
			wake();
		},
		/** From 0 at the first box to 1 at the last. */
		scrollTo(progress: number, jump = false) {
			placeTarget = progress * (boxes.length - 1);
			scrolled = performance.now();
			if (jump) {
				place = placeTarget;
				speed = 0;
			}
			fillNext();
			wake();
		},
		/** The view fits into this height, what is `above` and below it lies behind the bars of a phone. */
		resize(width: number, height: number, full = height, above = 0) {
			if (!width || !height) return;
			shownHeight = height;
			barAbove = above;
			camera.aspect = width / height;
			camera.setViewOffset(width, height, 0, -above, width, full);
			build(camera.aspect < 1);
			const wide = 2 * Math.tan((FOV * Math.PI) / 360) * camera.aspect;
			distance = Math.max(11, (narrow ? 3.1 : 6) / wide + 1);
			renderer.setSize(width, full, false);
			wake();
		},
		setDark(dark: boolean) {
			look = dark ? NIGHT : DAY;
			room.set(look.room);
			fog.color.copy(room);
			sky.intensity = look.sky;
			sun.intensity = look.sun;
			rim.intensity = look.rim;
			scene.environmentIntensity = look.env;
			path?.setLook(look);
			tube.setLook(look);
			plastic.envMapIntensity = look.plastic;
			plastic.emissiveIntensity = look.milk;
			tubes?.setLook(look);
			const background = getComputedStyle(document.body).getPropertyValue('--cfg-background').trim();
			for (const { page } of boxes) page.color.set(background);
			wake();
			Promise.all(boxes.flatMap(({ stills }) => stills.map((still) => still.setDark(dark))))
				.catch(() => {})
				.then(() => {
					if (disposed) return;
					boxes.forEach((box, i) => i !== opening?.index && reveal(box, false));
					wake();
					onFilled?.();
				});
		},
		/** Opens a box, returns the video if it's playing on its floor. */
		async open(index: number) {
			const box = boxes[index];
			// The lid is already up a bit while the contents are built
			hovered = index;
			wake();
			const run = ++runs;
			hurry(true);
			await fill(box).finally(() => hurry(false));
			// Another box is still on its way back
			if (opening) await new Promise<void>((done) => (closed = done));
			// Closed again before it was loaded
			if (run !== runs) return;
			hovered = -1;
			reveal(box, true);
			Object.assign(spin, { angle: 0, speed: 0, held: false });
			return new Promise<HTMLVideoElement | undefined>((done) => {
				opening = { index, time: 0, clock: 0, closing: false, scan: false, done };
				box.play();
				wake();
			});
		},
		/** From above the open box into the picture, as the other projects do it right away. Returns the video if it's playing there. */
		enter() {
			return new Promise<HTMLVideoElement | undefined>((entered) => {
				if (!opening || opening.closing) return entered(undefined);
				Object.assign(opening, { enter: 0, scan: false, entered });
				boxes[opening.index].play();
				wake();
			});
		},
		/** Turns the coat by this angle while it is held. */
		drag(angle: number, seconds: number) {
			spin.held = true;
			spin.angle += angle;
			spin.speed = lerp(spin.speed, angle / Math.max(0.004, seconds), 0.4);
			wake();
		},
		drop() {
			spin.held = false;
		},
		/** The coat of the open box comes back and keeps turning until it is sent away again. */
		scan(on: boolean) {
			if (!opening || opening.closing) return;
			opening.scan = on;
			wake();
		},
		/** Everything flies back, or is back at once. */
		close(jump = false) {
			runs++;
			hovered = -1;
			wake();
			if (!opening) return;
			const box = boxes[opening.index];
			box.stop();
			opening.done?.();
			opening.done = undefined;
			opening.time = Math.min(opening.time, box.arrival());
			opening.closing = true;
			opening.scan = false;
			spin.held = false;
			opening.entered?.();
			opening.enter = undefined;
			box.enter(0);
			if (jump) opening.time = 0;
			wake();
		},
		/** Draws only the contents of a box, for the pictures in stills.ts. Returns how bright they are, brighter than white is possible. */
		async take(index: number, below: number | undefined, lit: boolean) {
			const box = boxes[index];
			await fill(box);
			place = placeTarget = index;
			speed = 0;
			render(performance.now());
			const target = new THREE.WebGLRenderTarget(TILE.width, TILE.height, { type: THREE.FloatType, samples: 4 });
			const eye = new THREE.PerspectiveCamera((2 * Math.atan(STILL.height / 2 / STILL.distance) * 180) / Math.PI, STILL.width / STILL.height, 1, 40);
			const group = below === undefined ? box.group : box.below[below];
			eye.rotation.set(-STILL.down, STILL.around, 0, 'YXZ');
			group.getWorldPosition(eye.position).y += BOX.height / 2;
			eye.translateZ(STILL.distance);
			reveal(box, true);
			const hidden = scene.children.filter((child) => child !== box.tower && !(child as THREE.Light).isLight && child.visible);
			for (const child of [box.group, ...box.below]) {
				if (child !== group) hidden.push(child);
				child.traverse((part) => {
					const { material } = part as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
					if (material === plastic || part.name === 'label') hidden.push(part);
				});
			}
			for (const part of hidden) part.visible = false;
			if (!lit) for (const lamp of lamps) lamp.intensity = 0;
			scene.background = scene.fog = null;
			renderer.setRenderTarget(target);
			renderer.setClearColor(0, 0);
			renderer.render(scene, eye);
			const pixels = new Float32Array(TILE.width * TILE.height * 4);
			renderer.readRenderTargetPixels(target, 0, 0, TILE.width, TILE.height, pixels);
			renderer.setRenderTarget(null);
			target.dispose();
			for (const part of hidden) part.visible = true;
			scene.background = room;
			scene.fog = fog;
			reveal(box, false);
			return pixels;
		},
		dispose() {
			disposed = true;
			onRead?.();
			canvas.removeEventListener('webglcontextlost', lost);
			for (const box of boxes) box.stop();
			cancelAnimationFrame(frame);
			frame = -1;
			path?.dispose();
			tubes?.dispose();
			tube.dispose();
			behind.dispose();
			renderer.dispose();
			renderer.forceContextLoss();
		}
	};
}
