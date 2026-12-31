import { getScopedClassStyles } from '../../style/scopedClassReferences.js';
import type { IRStyle } from '../../types.js';
import { names } from '../names.js';
import { Boundary, synthesizedIgnore, type TsCode } from '../tsCode.js';
import { endOfLine, generateTypedVar, newLine } from '../writers/index.js';
import { generateClassProperty, generateEscapedClassName, isEscaped } from './common.js';
import type { StyleCodegenOptions } from './index.js';
import { generateStyleScopedClassReference } from './scopedClassReferences.js';

export function* generateStyleScopedClasses(
	{ vueCompilerOptions, styles, scriptLang }: StyleCodegenOptions,
): Generator<TsCode> {
	const scopedStyles = getScopedClassStyles(styles, vueCompilerOptions);
	if (!scopedStyles.length) {
		return;
	}

	const visited = new Set<string>();
	const deferredGenerates: Generator<TsCode>[] = [];
	yield* generateTypedVar('let', names.StyleScopedClasses, scriptLang, function*() {
		yield `{${newLine}`;
		for (const style of scopedStyles) {
			for (const className of style.classNames) {
				const { name, offset } = className;
				if (!visited.has(name)) {
					visited.add(name);
					yield* generateClassProperty(style, className, 'boolean');
				}
				else if (isEscaped(className)) {
					deferredGenerates.push(generateEscapedReference(style, className));
				}
				else {
					deferredGenerates.push(generateStyleScopedClassReference(style, name, offset + 1));
				}
			}
		}
		yield `}`;
	});
	// JSDoc refs don't count as usage (TS6133)
	yield `void ${names.StyleScopedClasses}${endOfLine}`;

	for (const generate of deferredGenerates) {
		yield* generate;
	}
}

/** Without completion, which would write a name without its escapes. */
function* generateEscapedReference(style: IRStyle, className: IRStyle['classNames'][number]): Generator<TsCode> {
	yield `/** @type {typeof ${names.StyleScopedClasses}[`;
	const ignore = yield* Boundary.start(style, className.offset, className.offset, synthesizedIgnore);
	yield generateEscapedClassName(style, className);
	yield ignore.end();
	yield `]} */${endOfLine}`;
}
