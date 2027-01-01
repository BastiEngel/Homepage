import * as THREE from 'three';
import { dev } from '$app/environment';
import { base } from '$app/paths';
import type { Project } from '$lib/types';
import { keytagColor } from './colors';
import { collide } from './collide';
import { STEP } from './swing';
import { createKeytag, createKeyring, studioLight, KEY_LAYER, REACH, TAG_SIZE } from './keytag';

// The camera is far away, so the tags look flat
const FAR = 4000;
// How far a tag is lifted towards the viewer in radians
const LIFT = 0.65;
// The camera distance for a lifted tag in blocks, closer makes its lower end come out more
const LIFT_VIEW = 170;

/**
 * Draws one keytag per project on a transparent canvas. One unit is one pixel, x and y start at its top left.
 * With `collisions` neighbours bump into and lean on each other, for that they have to hang from left to right.
 */
export async function createStage(canvas: HTMLCanvasElement, projects: Project[], collisions = false) {
	// Text on a canvas doesn't wait for its font
	await document.fonts.load('700 40px Satoshi');

	const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer.autoClear = false;
	// Reading the shader log blocks the page until everything is compiled
	renderer.debug.checkShaderErrors = dev;
	const light = studioLight(renderer);
	const darkMode = matchMedia('(prefers-color-scheme: dark)');
	const updateDark = () => (light.dark.value = Number(darkMode.matches));
	darkMode.addEventListener('change', updateDark);
	updateDark();
	const camera = new THREE.PerspectiveCamera();
	const background = new THREE.Scene();
	// Hides the back of a ring behind whatever it hangs on
	const maskMaterial = new THREE.MeshBasicMaterial({ colorWrite: false });
	const maskShape = new THREE.PlaneGeometry(1, 1);
	let keyring: ReturnType<typeof createKeyring> | undefined;

	const tags = projects.map(({ id, name, emoji }, key) => {
		const keytag = createKeytag({
			name,
			key,
			together: collisions,
			light,
			icon: emoji && base + emoji,
			iconUpright: id === 'about',
			color: keytagColor(id)
		});
		const mask = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(maskShape, maskMaterial);
		mask.renderOrder = -1;
		const scene = new THREE.Scene();
		scene.environment = light.plastic;
		scene.add(mask, keytag.group);
		return { ...keytag, scene, mask, x: 0, y: 0, fan: 0, cell: 1, lift: 0, held: 0 };
	});

	// Compiles in the background instead of in the first frame
	await Promise.all(tags.map(({ scene }) => renderer.compileAsync(scene, camera)));

	let distance = TAG_SIZE.width;

	function move(seconds: number) {
		if (!collisions) return tags.forEach((tag) => tag.update(seconds));
		const time = Math.min(seconds, 0.1);
		const steps = Math.ceil(time / STEP - 0.2);
		for (let i = 0; i < steps; i++) {
			for (const tag of tags) tag.update(time / steps);
			collide(tags, distance, time / steps);
		}
	}

	const size = { width: 1, height: 1 };

	// Looks straight at the point x, y. Whatever lies in the plane of the page stays in place at any distance
	function look(x: number, y: number, depth: number) {
		const near = Math.max(depth - 1000, 100);
		const scale = near / depth;
		camera.position.set(x, -y, depth);
		camera.projectionMatrix.makePerspective(
			-x * scale,
			(size.width - x) * scale,
			y * scale,
			(y - size.height) * scale,
			near,
			depth + 1000
		);
		camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
	}

	const axis = new THREE.Vector3();
	const tilt = new THREE.Quaternion();

	// Swings the front tag up around the line, there it stays at its angle. The others fall back between their neighbours
	function lift(seconds: number, front: number) {
		tags.forEach((tag, i) => {
			const target = i === front ? 1 : 0;
			if (target && !tag.lift) tag.held = tag.swing.angle();
			tag.lift += (target - tag.lift) * (1 - Math.exp(-seconds * (target ? 9 : 5)));
			if (!target && tag.lift < 0.005) tag.lift = 0;
			tag.swing.keepAt(tag.held, tag.lift);
			const angle = tag.fan + tag.pose.tag;
			axis.set(Math.cos(angle), Math.sin(angle), 0);
			tilt.setFromAxisAngle(axis, -LIFT * tag.lift);
			tag.group.rotation.set(0, 0, tag.fan);
			tag.group.quaternion.premultiply(tilt);
		});
	}

	function render({ scene, x, y, cell, lift }: (typeof tags)[number]) {
		if (lift) look(x, y, 1 / THREE.MathUtils.lerp(1 / FAR, 1 / (LIFT_VIEW * cell), lift));
		else look(size.width / 2, size.height / 2, FAR);
		renderer.clearDepth();
		renderer.render(scene, camera);
	}

	return {
		resize(width: number, height: number) {
			renderer.setSize(width, height, false);
			Object.assign(size, { width, height });
		},
		/** Hangs a tag at a point, `fan` is its resting angle in radians and `cell` the size of one block. */
		place(index: number, x: number, y: number, fan: number, cell: number) {
			const tag = tags[index];
			Object.assign(tag, { x, y, fan, cell });
			tag.group.position.set(x, -y, 0);
			tag.group.rotation.z = fan;
			tag.group.scale.setScalar(cell);
		},
		/** The place of a tag on the page moves, its speed changed by that many px per second. */
		jolt(index: number, vx: number, vy: number) {
			const { swing, cell } = tags[index];
			swing.jolt(vx / cell, -vy / cell);
		},
		/** The distance between neighbours in blocks. */
		space(blocks: number) {
			distance = blocks;
		},
		/** Lets placed tags fall against each other before they are seen. */
		settle() {
			for (let i = 0; i < 60; i++) move(0.1);
		},
		/** The tag hangs on a straight line that is part of the page below. */
		maskLine(index: number, x: number, y: number, turn: number, length: number, width: number) {
			const { mask } = tags[index];
			mask.position.set(x, -y, 0);
			mask.rotation.z = turn;
			mask.scale.set(length, width, 1);
		},
		/** All tags hang on one big ring. */
		addKeyring(x: number, y: number, cell: number) {
			keyring = createKeyring(light);
			for (const mesh of [keyring.mesh, ...tags.map((tag) => tag.mask)]) {
				mesh.geometry = keyring.mesh.geometry;
				mesh.position.set(x, -y, 0);
				mesh.scale.setScalar(cell);
				// Leans forward, otherwise its top mirrors only the white ceiling light
				mesh.rotation.x = 0.35;
			}
			background.add(keyring.mesh);
		},
		/** CSS transform that puts a TAG_SIZE element with its origin at the top left over the tag. */
		cover(index: number, left = 0, top = 0) {
			const { x, y, fan, cell, pose } = tags[index];
			const ring = fan + pose.ring;
			const holeX = left + x + Math.sin(ring) * REACH * cell;
			const holeY = top + y + Math.cos(ring) * REACH * cell;
			return `translate(${holeX.toFixed(1)}px, ${holeY.toFixed(1)}px) rotate(${(-fan - pose.tag).toFixed(4)}rad) translate(-50%, ${-TAG_SIZE.hole * cell}px)`;
		},
		push(index: number, speed: number, turn: number) {
			tags[index].push(speed, turn);
		},
		/** The tag at index `front` is drawn above the others, with `collisions` it also swings up towards the viewer. */
		draw(seconds: number, front = -1) {
			move(seconds);
			if (collisions) lift(seconds, front);
			renderer.clear();
			look(size.width / 2, size.height / 2, FAR);
			renderer.render(background, camera);
			if (collisions) {
				// A key next to its tag must not cover the name of the neighbour
				camera.layers.set(KEY_LAYER);
				for (const tag of tags) render(tag);
				camera.layers.set(0);
			}
			// One after the other, so neighbours overlap but never cut into each other
			const order = tags.map((_, i) => i).sort((a, b) => tags[a].lift - tags[b].lift || Number(a === front) - Number(b === front));
			for (const i of order) render(tags[i]);
		},
		dispose() {
			darkMode.removeEventListener('change', updateDark);
			for (const tag of tags) tag.dispose();
			keyring?.dispose();
			maskShape.dispose();
			maskMaterial.dispose();
			light.dispose();
			renderer.dispose();
			renderer.forceContextLoss();
		}
	};
}

export type Stage = Awaited<ReturnType<typeof createStage>>;

/** Drags a tag along with the pointer and turns it on the side it touches. */
export function pushWithPointer(stage: Stage, index: number, e: PointerEvent, cell: number) {
	const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
	const side = (e.clientX - box.left) / box.width - 0.5;
	const way = Math.hypot(e.movementX, e.movementY);
	stage.push(index, (e.movementX / cell) * 6, (e.movementX / cell) * 0.12 + side * (way / cell) * 0.25);
}
