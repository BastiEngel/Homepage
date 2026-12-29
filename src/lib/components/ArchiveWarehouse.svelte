<script lang="ts">
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import { largest } from '$lib/content';
	import type { createWarehouse } from '$lib/archive/warehouse';
	import type { Project } from '$lib/types';

	interface Props {
		projects: Project[];
	}

	let { projects }: Props = $props();

	const SCROLL_PER_CARTON = 700;

	let spacerEl: HTMLDivElement;
	let stageEl: HTMLDivElement;
	let canvasEl: HTMLCanvasElement;
	let warehouse: ReturnType<typeof createWarehouse> | undefined;
	let ready = $state(false);
	let failed = $state(false);
	let pointing = $state(false);
	let opening = false;

	const href = (index: number) => `${base}/projects/${projects[index].id}`;

	function updateScroll() {
		const distance = spacerEl.offsetHeight - stageEl.offsetHeight;
		const scrolled = -spacerEl.getBoundingClientRect().top;
		warehouse?.scrollTo(distance > 0 ? Math.min(1, Math.max(0, scrolled / distance)) : 0);
	}

	async function open(index: number) {
		if (opening) return;
		if (warehouse && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
			opening = true;
			await warehouse.open(index);
		}
		// A full page load like all other project links, the project pages rely on it
		location.assign(href(index));
	}

	function onLinkClick(event: MouseEvent, index: number) {
		if (event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		open(index);
	}

	function onPointerMove(event: PointerEvent) {
		if (event.pointerType === 'touch' || !warehouse) return;
		const index = warehouse.pick(event.clientX, event.clientY);
		pointing = index >= 0;
		if (warehouse.hover(index) && pointing) {
			warehouse.nudge(index, event.movementX / 8, event.movementY / 8);
		}
	}

	// Touch has no hover, so the carton wobbles when it's touched
	function onPointerDown(event: PointerEvent) {
		if (event.pointerType !== 'touch' || !warehouse) return;
		const middle = canvasEl.clientWidth / 2;
		warehouse.nudge(warehouse.pick(event.clientX, event.clientY), event.clientX < middle ? 1 : -1, 0);
	}

	function onPointerLeave() {
		pointing = false;
		warehouse?.hover(-1);
	}

	function onClick(event: MouseEvent) {
		const index = warehouse?.pick(event.clientX, event.clientY) ?? -1;
		if (index >= 0) open(index);
	}

	function onFocus(event: FocusEvent, index: number) {
		if (!(event.target as HTMLElement).matches(':focus-visible')) return;
		const top = spacerEl.offsetTop + index * SCROLL_PER_CARTON;
		window.scrollTo({ top, behavior: 'instant' });
		warehouse?.hover(index);
		warehouse?.nudge(index, 1, 0);
	}

	// The browser's back button can bring this page back as it was left
	function onPageShow(event: PageTransitionEvent) {
		if (!event.persisted) return;
		opening = false;
		warehouse?.close();
	}

	onMount(() => {
		let destroyed = false;
		// SvelteKit's own scroll-to-top can land a tick after this component mounts
		window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

		const redraw = () => warehouse?.redraw();
		const darkMode = matchMedia('(prefers-color-scheme: dark)');
		const updateColors = () =>
			warehouse?.setBackground(getComputedStyle(document.body).backgroundColor, darkMode.matches);
		darkMode.addEventListener('change', updateColors);
		const observer = new ResizeObserver(() => {
			warehouse?.resize(stageEl.clientWidth, stageEl.clientHeight);
			updateScroll();
		});

		import('$lib/archive/warehouse')
			.then(({ createWarehouse }) => {
				if (destroyed) return;
				warehouse = createWarehouse(
					canvasEl,
					projects.map((project) => ({
						project,
						photo: largest(project.tile),
						stamp: project.emoji && base + project.emoji
					})),
					{
						onReady: () => {
							ready = true;
							warehouse?.wake();
						}
					}
				);
				updateColors();
				observer.observe(stageEl);
				document.fonts.addEventListener('loadingdone', redraw);
				// Text on a canvas doesn't load its fonts by itself
				Promise.all([
					document.fonts.load("600 20px 'Caveat'"),
					document.fonts.load("400 17px 'Satoshi'")
				]).then(redraw, () => {});
			})
			.catch(() => (failed = true));

		return () => {
			destroyed = true;
			observer.disconnect();
			darkMode.removeEventListener('change', updateColors);
			document.fonts.removeEventListener('loadingdone', redraw);
			warehouse?.dispose();
		};
	});
</script>

<svelte:window onscroll={updateScroll} onpageshow={onPageShow} />

<div bind:this={spacerEl} style="height: calc(100svh + {(projects.length - 1) * SCROLL_PER_CARTON}px)">
	<div bind:this={stageEl} class="stage" data-ready={ready || failed || undefined}>
		<canvas
			bind:this={canvasEl}
			class:ready
			class:pointing
			aria-hidden="true"
			onpointerdown={onPointerDown}
			onpointermove={onPointerMove}
			onpointerleave={onPointerLeave}
			onclick={onClick}
		></canvas>
		<!-- For keyboards and screen readers, and visible if 3D isn't available -->
		<ul class={failed ? 'fallback' : 'sr-only'}>
			{#each projects as project, i}
				<li>
					<a
						href={href(i)}
						onclick={(event) => onLinkClick(event, i)}
						onfocus={(event) => onFocus(event, i)}
						onblur={() => warehouse?.hover(-1)}
					>
						{project.name}
					</a>
				</li>
			{/each}
		</ul>
	</div>
</div>

<style>
	.stage {
		position: sticky;
		top: 0;
		height: 100svh;
		overflow: hidden;
		view-transition-name: archive-hero;
	}

	canvas {
		display: block;
		width: 100%;
		height: 100%;
		opacity: 0;
		transition: opacity 0.4s;
	}

	canvas.ready {
		opacity: 1;
	}

	canvas.pointing {
		cursor: pointer;
	}

	.fallback {
		position: absolute;
		inset: 8rem 1.5rem auto;
		font-size: 1.5rem;
		line-height: 2;
	}
</style>
