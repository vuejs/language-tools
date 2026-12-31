import { getScopedClassStyles } from '../../style/scopedClassReferences.js';
import { names } from '../names.js';
import type { TsCode } from '../tsCode.js';
import { endOfLine, generateTypedVar, newLine } from '../writers/index.js';
import { generateClassProperty } from './common.js';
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
				if (!visited.has(className.text)) {
					visited.add(className.text);
					yield* generateClassProperty(style, className.text, className.offset, 'boolean');
				}
				else {
					deferredGenerates.push(
						generateStyleScopedClassReference(style, className.text.slice(1), className.offset + 1),
					);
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
