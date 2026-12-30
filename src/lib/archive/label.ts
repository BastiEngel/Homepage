import type { Box, Project } from '$lib/types';

export function yearText(project: Project | Box): string {
	return project.subtitle?.match(/20\d{2}(\/\d{2})?/)?.[0] ?? '';
}

// "2024/25" spans into the next year, so it sorts after plain "2024".
export function yearValue(project: Project | Box): number {
	const [year, next] = yearText(project).split('/');
	return Number(year) + (next ? 0.5 : 0);
}
