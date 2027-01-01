import { base } from '$app/paths';
import { boxed, largest, projects } from '$lib/content';
import type { Box, Project } from '$lib/types';
import { yearValue } from './label';
import type { ArchiveBox } from './stairs';

export interface Entry {
	project: Project | Box;
	/** A box without a project page only shows its content. */
	page?: Project;
}

/** Reversed instead of sorted downwards, so that the numbers of the boxes stay the same. */
export const newestFirst: Entry[] = [...boxed]
	.sort((a, b) => yearValue(a) - yearValue(b))
	.reverse()
	.map((project) => ({ project, page: projects.find((page) => page === project) }));

export function archiveBoxes(entries: Entry[]): ArchiveBox[] {
	return entries.map(({ project, page }, i) => {
		// The box of a project with its own things leads to the page as well, only later
		const goal = page ?? projects.find(({ id }) => 'page' in project && id === project.page);
		const isVideo = goal?.coverType === 'video';
		const poster = isVideo ? goal?.tile : (goal?.cover ?? project.tile);
		return {
			project,
			number: entries.length - i,
			sources: {
				poster: poster && largest(poster),
				video: isVideo ? base + goal?.cover : undefined,
				stay: !page
			}
		};
	});
}
