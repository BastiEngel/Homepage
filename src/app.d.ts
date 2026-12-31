// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		interface PageState {
			/** The open box in the archive. */
			box?: number;
			/** It was closed without going back. */
			closed?: boolean;
		}
		// interface Platform {}
	}
}

export {};
