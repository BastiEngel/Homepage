<script lang="ts">
	import { onMount } from 'svelte';
	import type { Project, GarlandPoint } from '$lib/types';
	import { base } from '$app/paths';
	import { lineWidth, phoneScale } from '$lib/utils/garlandPath';
	import { addTicker, removeTicker } from '$lib/utils/sharedTicker';
	import GarlandTag from './GarlandTag.svelte';

	interface Props {
		sections: Project[];
		points: GarlandPoint[];
		viewportWidth?: number;
	}

	let { sections, points, viewportWidth = 1440 }: Props = $props();

	let canvas: HTMLCanvasElement | undefined = $state();
	let buttons: HTMLButtonElement[] = $state([]);
	let ready = $state(false);
	// Without WebGL the photographed keytags hang on the line
	let fallback = $state(false);
	let hovered = -1;

	// Size of one block in px
	let cell = $derived.by(() => {
		const phone = phoneScale(viewportWidth);
		return 5.9 * (phone ? 0.48 * phone : Math.max(0.4, Math.min(0.9, (viewportWidth / 1440) * 0.9)));
	});
	let line = $derived(lineWidth(viewportWidth));

	// The part of the page the keytags can reach, so the canvas stays small
	let area = $derived.by(() => {
		const reach = 58 * cell;
		const spare = 30 * cell;
		const ends = points.map(({ x, y, fanAngle = 0 }) => {
			const fan = (fanAngle * Math.PI) / 180;
			return { x: x - Math.sin(fan) * reach, y: y + Math.cos(fan) * reach };
		});
		const xs = [...points, ...ends].map((p) => p.x);
		const left = Math.max(0, Math.floor(Math.min(...xs) - spare));
		const right = Math.min(viewportWidth, Math.ceil(Math.max(...xs) + spare));
		const top = Math.max(0, Math.floor(Math.min(...points.map((p) => p.y)) - line * 2));
		const bottom = Math.ceil(Math.max(...ends.map((p) => p.y)) + 14 * cell);
		return { left, top, width: right - left, height: bottom - top };
	});

	let layout: (() => void) | undefined = $state();
	let push: ((index: number, speed: number, turn: number) => void) | undefined;

	$effect(() => {
		if (points.length) layout?.();
	});

	onMount(() => {
		let stopped = false;
		let cleanup = () => {};

		async function start() {
			const [THREE, { createKeytag, studioLight, KEYTAG_COLORS, REACH, TAG_SIZE }] = await Promise.all([
				import('three'),
				import('$lib/keytags/keytag'),
				document.fonts.load('700 40px Satoshi')
			]);
			if (stopped || !canvas) return;

			const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
			renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
			renderer.autoClear = false;
			const light = studioLight(renderer);
			const camera = new THREE.PerspectiveCamera();
			const maskShape = new THREE.PlaneGeometry(1, 1);
			const maskMaterial = new THREE.MeshBasicMaterial({ colorWrite: false });

			const tags = sections.map(({ id, name, emoji }, key) => {
				const keytag = createKeytag({
					name,
					key,
					light,
					icon: emoji && base + emoji,
					iconUpright: id === 'about',
					color: KEYTAG_COLORS[id] ?? '#726bff'
				});
				// The line is part of the page below. Its invisible copy hides the back of the ring.
				const mask = new THREE.Mesh(maskShape, maskMaterial);
				mask.renderOrder = -1;
				const scene = new THREE.Scene();
				scene.environment = light.plastic;
				scene.add(mask, keytag.group);
				return { ...keytag, scene, mask, x: 0, y: 0, fan: 0 };
			});

			layout = () => {
				const { width, height, left, top } = area;
				renderer.setSize(width, height, false);
				// One unit is one pixel
				const distance = 4000;
				camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / 2 / distance));
				camera.aspect = width / height;
				camera.near = distance - 1000;
				camera.far = distance + 1000;
				camera.position.set(width / 2, -height / 2, distance);
				camera.updateProjectionMatrix();
				tags.forEach((tag, i) => {
					const point = points[i];
					if (!point) return;
					tag.fan = -THREE.MathUtils.degToRad(point.fanAngle ?? 0);
					// The ring lies on the upper edge of the line
					tag.x = point.x - left - (Math.sin(tag.fan) * line) / 2;
					tag.y = point.y - top - (Math.cos(tag.fan) * line) / 2;
					tag.group.position.set(tag.x, -tag.y, 0);
					tag.group.rotation.z = tag.fan;
					tag.group.scale.setScalar(cell);
					tag.mask.position.set(point.x - left, top - point.y, 0);
					tag.mask.rotation.z = -THREE.MathUtils.degToRad(point.angle ?? 0);
					tag.mask.scale.set(20 * cell, line - 0.5, 1);
				});
				draw(0);
			};

			function draw(seconds: number) {
				renderer.clear();
				tags.forEach((tag, i) => {
					tag.update(seconds);
					const ring = tag.fan + tag.pose.ring;
					const x = area.left + tag.x + Math.sin(ring) * REACH * cell;
					const y = area.top + tag.y + Math.cos(ring) * REACH * cell;
					const button = buttons[i];
					if (button) {
						button.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(-tag.fan - tag.pose.tag).toFixed(4)}rad) translate(-50%, ${-TAG_SIZE.hole * cell}px)`;
					}
				});
				// One after the other, so neighbours overlap but never cut into each other
				const order = tags.map((_, i) => i).sort((a, b) => Number(a === hovered) - Number(b === hovered));
				for (const i of order) {
					renderer.clearDepth();
					renderer.render(tags[i].scene, camera);
				}
			}

			const onTick = (_: number, dt: number) => {
				// Keys that are scrolled out of the window don't need to swing
				if (window.scrollY > area.top + area.height) return;
				draw(dt / 1000);
			};
			push = (index, speed, turn) => tags[index].push(speed, turn);
			addTicker(onTick);
			ready = true;

			cleanup = () => {
				removeTicker(onTick);
				tags.forEach((tag) => tag.dispose());
				maskShape.dispose();
				maskMaterial.dispose();
				light.dispose();
				renderer.dispose();
			};
		}

		start().catch((error) => {
			console.warn('3D keytags are not available', error);
			fallback = true;
		});

		return () => {
			stopped = true;
			cleanup();
		};
	});

	function scrollToProject(id: string) {
		document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
	}

	// The pointer drags the tag along and turns it on the side it touches
	function handlePointerMove(e: PointerEvent, index: number) {
		hovered = index;
		const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const side = (e.clientX - box.left) / box.width - 0.5;
		const way = Math.hypot(e.movementX, e.movementY);
		push?.(index, (e.movementX / cell) * 6, (e.movementX / cell) * 0.12 + side * (way / cell) * 0.25);
	}
</script>

{#if fallback}
	{#each sections as project, i}
		{#if points[i]}
			<GarlandTag
				{project}
				point={points[i]}
				index={i}
				{viewportWidth}
				reverseGradient={i >= sections.length - 3}
			/>
		{/if}
	{/each}
{:else}
	<canvas
		bind:this={canvas}
		class:ready
		style="left: {area.left || 0}px; top: {area.top || 0}px; width: {area.width || 0}px; height: {area.height || 0}px;"
		aria-hidden="true"
	></canvas>
	{#if ready}
		{#each sections as project, i}
			<button
				bind:this={buttons[i]}
				style="width: {19 * cell}px; height: {51 * cell}px; border-radius: {9.5 * cell}px;"
				aria-label={project.name}
				onclick={() => scrollToProject(project.id)}
				onpointermove={(e) => handlePointerMove(e, i)}
				onpointerleave={() => (hovered = -1)}
			></button>
		{/each}
	{/if}
{/if}

<style>
	canvas {
		position: absolute;
		z-index: 8;
		pointer-events: none;
		opacity: 0;
		transition: opacity 0.4s;
	}

	canvas.ready {
		opacity: 1;
	}

	button {
		position: absolute;
		left: 0;
		top: 0;
		z-index: 9;
		padding: 0;
		border: none;
		background: none;
		transform-origin: 0 0;
		cursor: pointer;
	}

	button:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: 4px;
	}
</style>
