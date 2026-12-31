<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';

	let { id, name }: { id: string; name: string } = $props();

	let canvasEl: HTMLCanvasElement;
	let state = $state<'loading' | 'ready' | 'failed'>('loading');

	onMount(() => {
		let destroyed = false;
		let dispose: (() => void) | undefined;
		import('$lib/archive/scan')
			.then(({ createScan }) => (destroyed ? undefined : createScan(canvasEl, id)))
			.then((created) => {
				if (destroyed) return created?.();
				dispose = created;
				state = 'ready';
			})
			.catch(() => (state = 'failed'));
		return () => {
			destroyed = true;
			dispose?.();
		};
	});
</script>

<div class="scan" transition:fade={{ duration: 250 }}>
	<canvas bind:this={canvasEl} class:ready={state === 'ready'} aria-label="3D scan of {name}, drag to turn it"></canvas>
	{#if state !== 'ready'}
		<p>{state === 'failed' ? 'The 3D scan could not be loaded.' : 'loading 3d scan …'}</p>
	{/if}
</div>

<style>
	.scan {
		position: fixed;
		inset: 0;
		z-index: 30;
		background: color-mix(in srgb, var(--color-bg) 78%, transparent);
		backdrop-filter: blur(24px);
	}

	canvas {
		display: block;
		width: 100%;
		height: 100%;
		opacity: 0;
		cursor: grab;
		transition: opacity 0.4s;
	}

	canvas.ready {
		opacity: 1;
	}

	canvas:active {
		cursor: grabbing;
	}

	p {
		position: absolute;
		inset: 50% 0 auto;
		text-align: center;
	}
</style>
