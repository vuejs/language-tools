import type { RawVueCompilerOptions } from '../types.js';

/** The options that a file comment does not set, as they are applied before the comments of a file are read. */
const entryOptions = new Set<string | undefined>(
	['target', 'format', 'typesRoot', 'plugins'] satisfies (keyof RawVueCompilerOptions)[],
);

const syntaxRE = /^\s*@(?<key>.+?)\s+(?<value>.+?)\s*$/m;

/** The options that the comments of a file name, with the values that they have as JSON. */
export function parseVueCompilerOptions(comments: string[]): Record<string, unknown> | undefined {
	const entries = comments
		.map(text => {
			try {
				const match = text.match(syntaxRE);
				if (match) {
					const { key, value } = match.groups ?? {};
					if (entryOptions.has(key)) {
						return;
					}
					return [key, JSON.parse(value!)] as const;
				}
			}
			catch {}
		})
		.filter(item => !!item);

	if (entries.length) {
		return Object.fromEntries(entries);
	}
}
