<script lang="ts">
	import { onMount } from 'svelte';
	import * as THREE from 'three';
	import { createKeytag, studioLight, KEYTAG_COLORS } from '$lib/keytags/keytag';
	import { about, archive, projects } from '$lib/content';
	import { base } from '$app/paths';

	const shownProjects = [...projects, archive, about];
	const SPACING = 28;

	let canvas: HTMLCanvasElement;

	onMount(() => {
		let frame = 0;
		let stopped = false;
		let cleanup = () => {};

		document.fonts.load('700 40px Satoshi').then(() => {
			if (stopped) return;
			const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
			renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
			const scene = new THREE.Scene();
			const light = studioLight(renderer);
			scene.environment = light.plastic;
			const camera = new THREE.PerspectiveCamera(20, 1, 1, 2000);

			const single = new URLSearchParams(location.search).get('id');
			const shown = shownProjects
				.map(({ id, name, emoji }, key) => ({ id, name, key, icon: emoji && base + emoji }))
				.filter(({ id }) => !single || id === single);
			const tags = shown.map(({ id, name, key, icon }, i) => {
				const keytag = createKeytag({ name, icon, key, color: KEYTAG_COLORS[id], light });
				keytag.group.position.set((i - (shown.length - 1) / 2) * SPACING, 32, 0);
				scene.add(keytag.group);
				return keytag;
			});

			// The pointer hits the tags it passes
			const raycaster = new THREE.Raycaster();
			const move = (e: PointerEvent) => {
				raycaster.setFromCamera(
					new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2),
					camera
				);
				const at = raycaster.ray.at(camera.position.z / -raycaster.ray.direction.z, new THREE.Vector3());
				for (const { group, push } of tags) {
					const side = at.x - group.position.x;
					if (Math.abs(side) > 10 || at.y > 24 || at.y < -30) continue;
					push(e.movementX * 1.1, e.movementX * 0.012 + side * Math.abs(e.movementY) * 0.002);
				}
			};
			const resize = () => {
				renderer.setSize(innerWidth, innerHeight, false);
				camera.aspect = innerWidth / innerHeight;
				const width = shown.length * SPACING + 10;
				const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
				camera.position.z = Math.max(74 / 2 / half, width / 2 / half / camera.aspect);
				camera.updateProjectionMatrix();
			};
			let last = performance.now();
			const draw = (now: number) => {
				frame = requestAnimationFrame(draw);
				for (const tag of tags) tag.update((now - last) / 1000);
				last = now;
				renderer.render(scene, camera);
			};
			addEventListener('pointermove', move);
			addEventListener('resize', resize);
			resize();
			frame = requestAnimationFrame(draw);
			cleanup = () => {
				removeEventListener('pointermove', move);
				removeEventListener('resize', resize);
				tags.forEach((tag) => tag.dispose());
				light.dispose();
				renderer.dispose();
			};
		});

		return () => {
			stopped = true;
			cancelAnimationFrame(frame);
			cleanup();
		};
	});
</script>

<svelte:head><meta name="robots" content="noindex" /></svelte:head>

<canvas bind:this={canvas}></canvas>

<style>
	canvas {
		position: fixed;
		inset: 0;
		width: 100%;
		height: 100%;
	}
</style>
