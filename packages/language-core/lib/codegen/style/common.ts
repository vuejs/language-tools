import type { Code, IRStyle } from '../../types';
import { unescapeCssName } from '../../utils/cssNames';
import { codeFeatures } from '../codeFeatures';
import { endOfLine, newLine } from '../utils';
import { Boundary, generateNameOf } from '../utils/boundary';
import { generateStringLiteral } from '../utils/stringLiteral';

export function* generateClassProperty(
	source: string,
	classNameWithDot: string,
	offset: number,
	propertyType: string,
): Generator<Code> {
	yield `${newLine} & { `;
	yield* generateClassName(source, classNameWithDot, offset);
	yield `: ${propertyType}`;
	yield ` }`;
}

/** Refers to the class in `type`, which has the classes of the style as its properties. */
export function* generateClassReference(
	type: string,
	source: string,
	classNameWithDot: string,
	offset: number,
): Generator<Code> {
	yield `/** @type {${type}[`;
	yield* generateClassName(source, classNameWithDot, offset);
	yield `]} */${endOfLine}`;
}

function* generateClassName(source: string, classNameWithDot: string, offset: number): Generator<Code> {
	if (classNameWithDot.includes('\\')) {
		yield* generateEscapedClassName(source, classNameWithDot, offset);
	}
	else {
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
	}
}

/** The name of a class that the style writes with escapes: a new name would be written there without them. */
function* generateEscapedClassName(source: string, classNameWithDot: string, offset: number): Generator<Code> {
	const end = offset + classNameWithDot.length;
	const boundary = yield* Boundary.start(source, offset, end, codeFeatures.escapedClassName);
	yield `"`;
	yield* generateNameOf(
		JSON.stringify(unescapeCssName(classNameWithDot.slice(1))).slice(1, -1),
		source,
		offset + 1,
		end,
		codeFeatures.escapedClassName,
	);
	yield `"`;
	yield boundary.end();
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
