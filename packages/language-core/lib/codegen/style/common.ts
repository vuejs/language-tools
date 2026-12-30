import type { Code, IRStyle } from '../../types';
import { codeFeatures } from '../codeFeatures';
import { newLine } from '../utils';
import { Boundary } from '../utils/boundary';
import { generateStringLiteral } from '../utils/stringLiteral';

export function* generateClassProperty(
	source: string,
	classNameWithDot: string,
	offset: number,
	propertyType: string,
): Generator<Code> {
	yield `${newLine} & { `;
	const boundary = yield* Boundary.start(
		source,
		offset,
		offset + classNameWithDot.length,
		codeFeatures.navigation,
	);
	yield `'`;
	yield [classNameWithDot.slice(1), source, offset + 1, boundary.features];
	yield `'`;
	yield boundary.end();
	yield `: ${propertyType}`;
	yield ` }`;
}

export function* generateStyleImports(style: IRStyle): Generator<Code> {
	if (typeof style.src === 'object') {
		yield `${newLine} & typeof import(`;
		const boundary = yield* Boundary.start(
			'main',
			style.src.offset,
			style.src.offset + style.src.text.length,
			codeFeatures.navigationAndVerification,
		);
		yield* generateStringLiteral([[style.src.text, 'main', style.src.offset, boundary.features]]);
		yield boundary.end();
		yield `).default`;
	}
	for (const { text, offset } of style.imports) {
		yield `${newLine} & typeof import(`;
		yield* generateStringLiteral([[text, style.name, offset, codeFeatures.navigationAndVerification]]);
		yield `).default`;
	}
}
