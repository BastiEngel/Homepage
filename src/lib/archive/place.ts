/** Where the box is remembered that was in the middle when the archive was left. */
export const PLACE_KEY = 'archive-place';

/** The archive opens at the newest box again. */
export function startOver() {
	try {
		sessionStorage.removeItem(PLACE_KEY);
	} catch {
		// Without storage it always does
	}
}
