<script lang="ts">
	import { onMount } from 'svelte';
	import Nav from '$lib/components/Nav.svelte';
	import { largest, projects } from '$lib/content';
	import { yearValue } from '$lib/archive/label';
	import type { createProbe } from '$lib/archive/probe';

	let canvas: HTMLCanvasElement;
	let probe: Awaited<ReturnType<typeof createProbe>> | undefined;
	let over = $state(false);

	function onPointer(event: PointerEvent) {
		const { clientWidth, clientHeight } = canvas;
		over = probe?.point((event.clientX / clientWidth) * 2 - 1, (event.clientY / clientHeight) * 2 - 1) ?? false;
	}

	onMount(() => {
		let destroyed = false;
		const oldestFirst = [...projects].sort((a, b) => yearValue(a) - yearValue(b));
		const number = Number(new URLSearchParams(location.search).get('n')) || oldestFirst.length;
		const project = oldestFirst[number - 1];
		const darkMode = matchMedia('(prefers-color-scheme: dark)');
		const updateColors = () => probe?.setDark(darkMode.matches);
		darkMode.addEventListener('change', updateColors);
		const observer = new ResizeObserver(() => probe?.resize(canvas.clientWidth, canvas.clientHeight));
		import('$lib/archive/probe')
			.then(({ createProbe }) => createProbe(canvas, project, number, largest(project.tile)))
			.then((created) => {
				if (destroyed) return created.dispose();
				probe = created;
				updateColors();
				observer.observe(canvas);
			});
		return () => {
			destroyed = true;
			observer.disconnect();
			darkMode.removeEventListener('change', updateColors);
			probe?.dispose();
		};
	});
</script>

<svelte:head><meta name="robots" content="noindex" /></svelte:head>

<Nav />

<canvas
	bind:this={canvas}
	class="block h-svh w-full"
	class:cursor-pointer={over}
	onpointermove={onPointer}
	onpointerdown={onPointer}
	onpointerleave={() => probe?.leave()}
></canvas>
