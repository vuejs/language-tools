import type { TextChange } from '../types.js';

/** What turned `oldText` into `newText`, as far as the texts tell: all between their common start and their common end. */
export function getTextChange(oldText: string, newText: string): TextChange {
	const length = Math.min(oldText.length, newText.length);
	let start = 0;
	while (start < length && oldText.charCodeAt(start) === newText.charCodeAt(start)) {
		start++;
	}
	let end = oldText.length;
	let newEnd = newText.length;
	while (end > start && newEnd > start && oldText.charCodeAt(end - 1) === newText.charCodeAt(newEnd - 1)) {
		end--;
		newEnd--;
	}
	return { start, end, newText: newText.slice(start, newEnd) };
}
