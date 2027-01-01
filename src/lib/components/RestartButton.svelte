<script lang="ts">
	// Plays the video next to it from the beginning
	function restart({ currentTarget }: MouseEvent & { currentTarget: HTMLElement }) {
		const video = currentTarget.parentElement?.querySelector('video');
		if (!video) return;
		video.currentTime = 0;
		video.play().catch(() => {});
	}
</script>

<button type="button" aria-label="restart video" title="restart video" onclick={restart}>
	<svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
		<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h5M4.6 9a8 8 0 1 1-.6 4" />
	</svg>
</button>

<style>
	button {
		position: absolute;
		right: clamp(0.75rem, 2vw, 1.5rem);
		bottom: clamp(0.75rem, 2vw, 1.5rem);
		z-index: 1;
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		border: 1px solid rgb(255 255 255 / 0.35);
		border-radius: 9999px;
		background: rgb(0 0 0 / 0.3);
		backdrop-filter: blur(14px) saturate(1.6);
		-webkit-backdrop-filter: blur(14px) saturate(1.6);
		color: white;
		cursor: pointer;
		transition: opacity 0.2s;
	}

	button:hover {
		opacity: 0.7;
	}

	svg {
		width: 1.125rem;
		height: 1.125rem;
	}
</style>
