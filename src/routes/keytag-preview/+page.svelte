<script lang="ts">
	import { onMount } from 'svelte';
	import * as THREE from 'three';
	import { createKeytag, studioLight, KEYTAG_COLORS } from '$lib/keytags/keytag';

	const NAMES: Record<string, string> = {
		'kick-and-vote': 'Kick & Vote',
		binvisible: 'Binvisible',
		myzelfusion: 'MyceliumFusion',
		peebee: 'PeeBee',
		pivot: 'Pivot',
		archive: 'Archive',
		about: 'About Me'
	};
	const SPACING = 24;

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
			scene.environment = studioLight(renderer);
			const camera = new THREE.PerspectiveCamera(20, 1, 1, 2000);

			const ids = Object.keys(KEYTAG_COLORS);
			const single = new URLSearchParams(location.search).get('id');
			const shown = single ? [single] : ids;
			const tags = shown.map((id, i) => {
				const keytag = createKeytag({ id, name: NAMES[id], color: KEYTAG_COLORS[id] });
				keytag.group.position.set((i - (shown.length - 1) / 2) * SPACING, 31, 0);
				scene.add(keytag.group);
				return keytag;
			});

			const pointer = { x: 0, y: 0 };
			const move = (e: PointerEvent) => {
				pointer.x = (e.clientX / innerWidth) * 2 - 1;
				pointer.y = (e.clientY / innerHeight) * 2 - 1;
			};
			const resize = () => {
				renderer.setSize(innerWidth, innerHeight, false);
				camera.aspect = innerWidth / innerHeight;
				const width = shown.length * SPACING + 10;
				const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
				camera.position.z = Math.max(74 / 2 / half, width / 2 / half / camera.aspect);
				camera.updateProjectionMatrix();
			};
			const draw = (now: number) => {
				frame = requestAnimationFrame(draw);
				tags.forEach(({ group, tag }, i) => {
					group.rotation.z = Math.sin(now / 900 + i * 1.3) * 0.05;
					tag.rotation.y = Math.sin(now / 1500 + i * 0.9) * 0.35 + pointer.x * 0.7;
					tag.rotation.x = pointer.y * 0.25;
				});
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
				scene.environment?.dispose();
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
