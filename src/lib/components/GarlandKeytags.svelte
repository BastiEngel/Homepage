<script lang="ts">
	import type { Project, GarlandPoint } from '$lib/types';
	import { base } from '$app/paths';
	import { lineWidth, phoneScale } from '$lib/utils/garlandPath';
	import { addTicker, removeTicker, FULL_RATE } from '$lib/utils/sharedTicker';
	import type { Stage } from '$lib/keytags/stage';
	import { createSlide, type Rail } from '$lib/keytags/slide';
	import GarlandTag from './GarlandTag.svelte';

	interface Props {
		sections: Project[];
		points: GarlandPoint[];
		viewportWidth?: number;
		rail?: Rail;
		/** The keys slide in along the line as soon as it is `laid` */
		intro?: boolean;
		laid?: boolean;
	}

	let { sections, points, viewportWidth = 1440, rail, intro = false, laid = true }: Props = $props();

	let canvas: HTMLCanvasElement | undefined = $state();
	// The browser loses all pictures when it restarts its graphics, for example after standby. A new canvas starts over
	let restarts = $state(0);
	let buttons: HTMLButtonElement[] = $state([]);
	let ready = $state(false);
	// Without WebGL the photographed keytags hang on the line
	let fallback = $state(false);
	let hovered = -1;
	// svelte-ignore state_referenced_locally
	let sliding = $state(intro);
	let slide: ReturnType<typeof createSlide> | undefined;
	// They still swing from the slide, settling would stop them at once
	let arrived = false;

	// Between neighbours halfway down in blocks, more than their width of 19 fans them out
	const DISTANCE = 20.2;

	// Size of one block in px
	let cell = $derived.by(() => {
		const phone = phoneScale(viewportWidth);
		return 7.1 * (phone ? 0.36 * phone : Math.max(0.4, Math.min(0.9, (viewportWidth / 1440) * 0.9)));
	});
	let line = $derived(lineWidth(viewportWidth));

	// The part of the page the keytags can reach, so the canvas stays small
	let area = $derived.by(() => {
		const reach = 67 * cell;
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
		// On their way in they come from the upper edge of the window
		if (sliding) return { left: 0, top: 0, width: viewportWidth, height: bottom };
		return { left, top, width: right - left, height: bottom - top };
	});

	// On phones they hang closer, so the outer ones keep some space to the edges of the window
	let distanceThatFits = $derived.by(() => {
		if (points.length < 2) return DISTANCE;
		const heads = (points[points.length - 1].x - points[0].x) / (points.length - 1) / cell;
		const feet = ((viewportWidth * 0.88) / cell - 19) / (points.length - 1);
		return heads + (feet - heads) * 0.75;
	});

	let stage: Stage | undefined = $state.raw();
	let pointer: typeof import('$lib/keytags/stage').pushWithPointer | undefined;

	$effect(() => {
		if (!stage || !points.length) return;
		stage.resize(area.width, area.height);
		stage.space(Math.min(DISTANCE, distanceThatFits));
		if (sliding) {
			// A new path in the meantime starts them again only if they are not on their way yet
			if (rail && !slide?.started()) slide = createSlide(rail, points.slice(0, sections.length), cell, 80 * cell);
			slideOn(0);
			return;
		}
		points.slice(0, sections.length).forEach((point, i) => hang(i, point.x, point.y, ((point.angle ?? 0) * Math.PI) / 180));
		if (!arrived) stage.settle();
		arrived = false;
		draw(0);
	});

	function hang(i: number, pageX: number, pageY: number, angle: number) {
		const x = pageX - area.left;
		const y = pageY - area.top;
		// The ring lies on the upper edge of the line. All tags hang straight down, they fan out by leaning on each other
		stage!.place(i, x, y - line / 2, 0, cell);
		stage!.maskLine(i, x, y, -angle, 20 * cell, line - 0.5);
	}

	function slideOn(seconds: number) {
		slide?.update(seconds, (i, { x, y, angle }, vx, vy) => {
			hang(i, x, y, angle);
			stage!.jolt(i, vx, vy);
		});
		if (!slide?.done()) return;
		arrived = true;
		sliding = false;
	}

	function draw(seconds: number) {
		stage?.draw(seconds, hovered);
		buttons.forEach((button, i) => {
			if (!button || !stage) return;
			button.style.transform = stage.cover(i, area.left, area.top);
			// The tag in front also gets the pointer where it overlaps its neighbours
			button.style.zIndex = i === hovered ? '10' : '';
		});
	}

	$effect(() => {
		const element = canvas;
		if (!element) return;
		let stopped = false;
		let visible = true;
		const restart = () => restarts++;
		element.addEventListener('webglcontextrestored', restart);
		const observer = new IntersectionObserver((entries) => (visible = entries[entries.length - 1].isIntersecting));
		observer.observe(element);

		const onTick = (_: number, dt: number) => {
			// Keys that are scrolled out of the window don't need to swing
			if (!visible) return;
			if (sliding && laid) slideOn(dt / 1000);
			draw(dt / 1000);
		};

		async function start(element: HTMLCanvasElement) {
			const { createStage, pushWithPointer } = await import('$lib/keytags/stage');
			if (stopped) return;
			const created = await createStage(element, sections, true);
			if (stopped) return created.dispose();
			stage = created;
			pointer = pushWithPointer;
			addTicker(onTick, FULL_RATE);
			ready = true;
		}

		start(element).catch((error) => {
			console.warn('3D keytags are not available', error);
			fallback = true;
		});

		return () => {
			stopped = true;
			element.removeEventListener('webglcontextrestored', restart);
			observer.disconnect();
			removeTicker(onTick);
			stage?.dispose();
			stage = undefined;
		};
	});

	function scrollToProject(id: string) {
		document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
	}

	function handlePointerMove(e: PointerEvent, index: number) {
		hovered = index;
		if (stage) pointer?.(stage, index, e, cell);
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
	{#key restarts}
		<canvas
			bind:this={canvas}
			class:ready
			style="left: {area.left || 0}px; top: {area.top || 0}px; width: {area.width || 0}px; height: {area.height || 0}px;"
			aria-hidden="true"
		></canvas>
	{/key}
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
