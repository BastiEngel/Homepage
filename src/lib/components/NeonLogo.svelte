<!-- The logo bent from a white neon tube. It arrives as a face, winks and turns into the logo. Hovering turns it back -->
{#snippet tubes()}
	<circle cx="18.48" cy="18.48" r="17.98" />
	<path d="M14.02 18.49h1.8" />
	<g transform="translate(38.13 -10.09) rotate(90)">
		<path class="open" d="M24.04,9.71h.14c2.42,0,4.39,1.97,4.39,4.39v4.25h-8.92v-4.25c0-2.42,1.97-4.39,4.39-4.39Z" />
		<path class="closed" d="M19.65,18.35h8.92" />
	</g>
	<path d="M24.04,18.63h.14c2.42,0,4.39,1.97,4.39,4.39v4.25h-8.92v-4.25c0-2.42,1.97-4.39,4.39-4.39Z" transform="translate(47.05 -1.17) rotate(90)" />
	<path d="M15.87,9.57c-4.64,0-8.45,4.02-8.45,8.91s3.82,8.91,8.45,8.91" />
{/snippet}

<div aria-hidden="true">
	<svg viewBox="-1 -1 38.97 38.97">
		<g class="halo">{@render tubes()}</g>
		<g class="glass">{@render tubes()}</g>
		<g class="gas">{@render tubes()}</g>
	</svg>
</div>

<style>
	div {
		/* White light is only visible on a white page by the color around it */
		--halo: #7f9be0;
		--glass: #b4c3e6;
		border-radius: 50%;
	}

	svg {
		display: block;
		overflow: visible;
		fill: none;
		stroke-linecap: round;
		stroke-linejoin: round;
		transition: transform 0.4s ease;
		animation: arrive 1.9s ease;
	}

	.halo {
		stroke: var(--halo);
		stroke-width: 3.4;
		opacity: 0.6;
		filter: blur(2.5px);
	}

	.glass {
		stroke: var(--glass);
		stroke-width: 1.8;
		filter: blur(0.15px);
	}

	.gas {
		stroke: #fff;
		stroke-width: 1.3;
	}

	.open {
		animation: hello-blink 0.5s 0.7s;
	}

	.closed {
		opacity: 0;
		animation: hello-wink 0.5s 0.7s;
	}

	div:hover svg {
		transform: rotate(-90deg);
	}

	/* Winks once it has turned. The greeting stays in the list, otherwise it would play again when the mouse leaves */
	div:hover .open {
		animation: hello-blink 0.5s 0.7s, blink 0.5s 0.4s;
	}

	div:hover .closed {
		animation: hello-wink 0.5s 0.7s, wink 0.5s 0.4s;
	}

	/* Without an end it turns to wherever the logo belongs, also under the mouse */
	@keyframes arrive {
		0%, 75% { transform: rotate(-90deg); }
	}

	@keyframes hello-wink {
		0%, 100% { opacity: 0; }
		30%, 70% { opacity: 1; }
	}

	@keyframes hello-blink {
		0%, 100% { opacity: 1; }
		30%, 70% { opacity: 0; }
	}

	@keyframes wink {
		0%, 100% { opacity: 0; }
		30%, 70% { opacity: 1; }
	}

	@keyframes blink {
		0%, 100% { opacity: 1; }
		30%, 70% { opacity: 0; }
	}

	@media (prefers-reduced-motion: reduce) {
		svg,
		.open,
		.closed {
			animation: none;
		}
	}

	@media (prefers-color-scheme: dark) {
		div {
			--halo: #cfdcff;
			--glass: #dfe8ff;
		}
	}
</style>
