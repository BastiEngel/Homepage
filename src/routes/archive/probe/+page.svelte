<script lang="ts">
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import Nav from '$lib/components/Nav.svelte';
	import { handOver } from '$lib/archive/handoff';
	import { boxes, largest, projects } from '$lib/content';
	import { yearValue } from '$lib/archive/label';
	import type { createProbe } from '$lib/archive/probe';

	let canvas: HTMLCanvasElement;
	let probe: Awaited<ReturnType<typeof createProbe>> | undefined;
	let over = $state(false);
	let id = '';
	let opening = false;
	let hasPage = true;
	let opened = false;
	let number = 0;
	let count = 0;

	function onPointer(event: PointerEvent) {
		const { clientWidth, clientHeight } = canvas;
		over = probe?.point((event.clientX / clientWidth) * 2 - 1, (event.clientY / clientHeight) * 2 - 1) ?? false;
	}

	async function open(event: MouseEvent) {
		if (!probe) return;
		if (opened) {
			opening = opened = false;
			return probe.close();
		}
		if (opening) return;
		onPointer(event as PointerEvent);
		if (!over) return;
		opening = true;
		over = false;
		if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
			const video = await probe.open();
			if (video) handOver(id, video);
		}
		if (hasPage) location.assign(`${base}/projects/${id}`);
		else opened = true;
	}

	// Left and right lead to the box before and after this one
	function onKey({ key }: KeyboardEvent) {
		const next = number + (key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0);
		if (next !== number && next > 0 && next <= count) location.search = `?n=${next}`;
	}

	// The browser's back button can bring this page back as it was left
	function onPageShow(event: PageTransitionEvent) {
		if (!event.persisted) return;
		opening = false;
		probe?.close();
	}

	onMount(() => {
		let destroyed = false;
		const oldestFirst = [...projects, ...boxes].sort((a, b) => yearValue(a) - yearValue(b));
		count = oldestFirst.length;
		number = Number(new URLSearchParams(location.search).get('n')) || count;
		const project = oldestFirst[number - 1];
		id = project.id;
		const page = projects.find(({ id }) => id === project.id);
		hasPage = !!page;
		const isVideo = page?.coverType === 'video';
		const poster = isVideo ? page?.tile : (page?.cover ?? project.tile);
		const sources = {
			poster: poster && largest(poster),
			video: isVideo ? base + page?.cover : undefined,
			stay: !hasPage
		};
		const darkMode = matchMedia('(prefers-color-scheme: dark)');
		const updateColors = () => probe?.setDark(darkMode.matches);
		darkMode.addEventListener('change', updateColors);
		const observer = new ResizeObserver(() => probe?.resize(canvas.clientWidth, canvas.clientHeight));
		import('$lib/archive/probe')
			.then(({ createProbe }) => (destroyed ? undefined : createProbe(canvas, project, number, sources)))
			.then((created) => {
				if (destroyed || !created) return created?.dispose();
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

<svelte:window onpageshow={onPageShow} onkeydown={onKey} />

<Nav />

<canvas
	bind:this={canvas}
	class="block h-svh w-full"
	class:cursor-pointer={over}
	onpointermove={onPointer}
	onpointerdown={onPointer}
	onclick={open}
	onpointerleave={() => probe?.leave()}
></canvas>
