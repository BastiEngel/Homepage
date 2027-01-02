<!-- The logo bent from a neon tube: a wide glow, the colored glass and the bright gas in the middle -->
{#snippet tubes()}
	<circle cx="18.48" cy="18.48" r="17.98" />
	<path d="M14.02 18.49h1.8" />
	<path d="M24.04,9.71h.14c2.42,0,4.39,1.97,4.39,4.39v4.25h-8.92v-4.25c0-2.42,1.97-4.39,4.39-4.39Z" transform="translate(38.13 -10.09) rotate(90)" />
	<path d="M24.04,18.63h.14c2.42,0,4.39,1.97,4.39,4.39v4.25h-8.92v-4.25c0-2.42,1.97-4.39,4.39-4.39Z" transform="translate(47.05 -1.17) rotate(90)" />
	<path d="M15.87,9.57c-4.64,0-8.45,4.02-8.45,8.91s3.82,8.91,8.45,8.91" />
{/snippet}

<svg viewBox="-1 -1 38.97 38.97" aria-hidden="true">
	<g class="halo">{@render tubes()}</g>
	<g class="glow">{@render tubes()}</g>
	<g class="glass">{@render tubes()}</g>
	<g class="gas">{@render tubes()}</g>
</svg>

<style>
	svg {
		--neon: #726bff;
		overflow: visible;
		fill: none;
		stroke: var(--neon);
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.halo {
		stroke-width: 5;
		opacity: 0.55;
		filter: blur(4px);
	}

	.glow {
		stroke-width: 2.6;
		opacity: 0.9;
		filter: blur(1px);
	}

	.glass {
		stroke-width: 1.7;
	}

	.gas {
		stroke: #fff;
		stroke-width: 0.75;
		filter: blur(0.12px);
	}
</style>
