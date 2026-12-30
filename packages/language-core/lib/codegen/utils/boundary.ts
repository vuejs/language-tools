import type { Code, VueCodeInformation } from '../../types';

export class Boundary {
	private constructor(
		private source: string,
		private endOffset: number,
		public features: VueCodeInformation,
	) {}

	static *start(source: string, start: number, end: number, features: VueCodeInformation): Generator<Code, Boundary> {
		features = { ...features, __combineToken: Symbol() };
		yield [``, source, start, features];
		return new Boundary(source, end, features);
	}

	end(): Code {
		return [``, this.source, this.endOffset, this.features];
	}
}

/**
 * The name `code`, which the source writes as other text between `start` and `end`: a request at any place of the text
 * is one at the name, and the name is the whole text.
 */
export function* generateNameOf(
	code: string,
	source: string,
	start: number,
	end: number,
	features: VueCodeInformation,
): Generator<Code> {
	const boundary = yield* Boundary.start(source, start, end, features);
	const inner = { ...features, __combineToken: Symbol() };
	for (let offset = start + 1; offset < end; offset++) {
		yield [``, source, offset, inner];
	}
	yield code;
	yield boundary.end();
}
