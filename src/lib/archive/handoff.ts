// The video of an opened box continues on the project page where it was, which is a separate page load
const KEY = 'archive-video';
const MAX_WIDTH = 1920;

interface Handoff {
	id: string;
	time: number;
	/** What was visible last, shown until the video is loaded. */
	frame: string;
}

export function handOver(id: string, video: HTMLVideoElement) {
	const canvas = document.createElement('canvas');
	canvas.width = Math.min(MAX_WIDTH, video.videoWidth, innerWidth * devicePixelRatio);
	canvas.height = (canvas.width / video.videoWidth) * video.videoHeight;
	canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
	const handoff: Handoff = { id, time: video.currentTime, frame: canvas.toDataURL('image/jpeg', 0.85) };
	try {
		sessionStorage.setItem(KEY, JSON.stringify(handoff));
	} catch {
		// Without storage the video just starts from the beginning
	}
}

export function takeOver(id: string): Handoff | undefined {
	try {
		const handoff = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
		if (handoff?.id === id) return handoff;
	} catch {
		// Blocked storage
	}
}

export function clearHandoff() {
	try {
		sessionStorage.removeItem(KEY);
	} catch {
		// Blocked storage
	}
}

/** Directly after the video in the HTML this already runs before the first paint. */
export const takeOverScript = (id: string) =>
	`<script>try{const h=JSON.parse(sessionStorage.getItem('${KEY}'));if(h&&h.id==='${id}'){const v=document.currentScript.previousElementSibling;v.poster=h.frame;v.currentTime=h.time}}catch{}</` +
	'script>';

/** Some browsers forget a time that was set before the video is loaded. */
export function continueAt(video: HTMLVideoElement, time: number) {
	const seek = () => {
		if (video.currentTime < time) video.currentTime = time;
	};
	if (video.readyState > 0) seek();
	else video.addEventListener('loadedmetadata', seek, { once: true });
}
