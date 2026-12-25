import { error } from '@sveltejs/kit';
import { projects } from '$lib/content';

export function entries() {
	return projects.map((p) => ({ id: p.id }));
}

export function load({ params }: { params: { id: string } }) {
	const project = projects.find((p) => p.id === params.id);
	if (!project) error(404, 'Project not found');
	return { project };
}
