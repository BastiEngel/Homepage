<script lang="ts">
	import type { Project } from '$lib/types';
	import type { Stage } from '$lib/keytags/stage';

	interface Props {
		items: { project: Project; href: string }[];
		onready: () => void;
		onselect: () => void;
	}

	let { items, onready, onselect }: Props = $props();

	// Size of one block in px
	const CELL = 3.7;
	const SPREAD = 74;
	// The keys pull their tags to alternating sides, this evens out the gaps
	const LEAN = 2.4;
	// The keyring hangs below the origin of the dropdown
	const RING_Y = 24;
	const RING_INNER = 11 * CELL;
	const AREA = { left: -300, top: -40, width: 600, height: 430 };

	let canvas: HTMLCanvasElement | undefined = $state();
	// The browser loses all pictures when it restarts its graphics, for example after standby. A new canvas starts over
	let restarts = $state(0);
	let links: HTMLAnchorElement[] = $state([]);
	let ready = $state(false);
	// Without WebGL the projects are a plain list
	let fallback = $state(false);
	let stage: Stage | undefined;
	let pointer: typeof import('$lib/keytags/stage').pushWithPointer | undefined;
	let hovered = -1;

	/** `turn` is how far the whole bundle has swung since the last call, the tags lag behind. */
	export function update(seconds: number, turn: number) {
		if (!stage) return;
		items.forEach((_, i) => {
			if (i !== hovered) stage!.push(i, -turn * 1.2, turn * 0.03);
		});
		stage.draw(seconds, hovered);
		links.forEach((link, i) => {
			if (link) link.style.transform = stage!.cover(i, AREA.left, AREA.top);
		});
	}

	$effect(() => {
		const element = canvas;
		if (!element) return;
		let stopped = false;
		const restart = () => restarts++;
		element.addEventListener('webglcontextrestored', restart);

		async function start(element: HTMLCanvasElement) {
			const { createStage, pushWithPointer } = await import('$lib/keytags/stage');
			if (stopped) return;
			const created = await createStage(
				element,
				items.map((item) => item.project)
			);
			if (stopped) return created.dispose();
			stage = created;
			pointer = pushWithPointer;
			stage.resize(AREA.width, AREA.height);
			const x = -AREA.left;
			const y = RING_Y - AREA.top;
			stage.addKeyring(x, y, CELL);
			items.forEach((_, i) => {
				const degrees = SPREAD * (i / (items.length - 1) - 0.5) + (i % 2 ? -LEAN : LEAN);
				const fan = (degrees * Math.PI) / 180;
				stage!.place(i, x + Math.sin(fan) * RING_INNER, y + Math.cos(fan) * RING_INNER, fan, CELL);
			});
			stage.draw(0);
			if (!ready) onready();
			ready = true;
		}

		start(element).catch((error) => {
			console.warn('3D keytags are not available', error);
			fallback = true;
		});

		return () => {
			stopped = true;
			element.removeEventListener('webglcontextrestored', restart);
			stage?.dispose();
			stage = undefined;
		};
	});

	function handlePointerMove(e: PointerEvent, index: number) {
		hovered = index;
		if (stage) pointer?.(stage, index, e, CELL);
	}
</script>

{#if fallback}
	<div class="list">
		{#each items as { project, href }}
			<a {href} data-sveltekit-reload onclick={onselect}>{project.name}</a>
		{/each}
	</div>
{:else}
	{#key restarts}
		<canvas
			bind:this={canvas}
			style="left: {AREA.left}px; top: {AREA.top}px; width: {AREA.width}px; height: {AREA.height}px;"
			aria-hidden="true"
		></canvas>
	{/key}
	{#if ready}
		{#each items as { project, href }, i}
			<a
				bind:this={links[i]}
				{href}
				class="tag"
				style="width: {19 * CELL}px; height: {51 * CELL}px; border-radius: {9.5 * CELL}px;"
				aria-label={project.name}
				data-sveltekit-reload
				draggable="false"
				onclick={onselect}
				onpointermove={(e) => handlePointerMove(e, i)}
				onpointerleave={() => (hovered = -1)}
			></a>
		{/each}
	{/if}
{/if}

<style>
	canvas {
		position: absolute;
		max-width: none;
		pointer-events: none;
	}

	.tag {
		position: absolute;
		left: 0;
		top: 0;
		transform-origin: 0 0;
	}

	.tag:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: 4px;
	}

	.list {
		position: absolute;
		top: 16px;
		left: -80px;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 16px;
		border-radius: 12px;
		background-color: var(--color-bg);
	}

	.list a {
		color: var(--color-text);
		text-decoration: none;
	}
</style>
