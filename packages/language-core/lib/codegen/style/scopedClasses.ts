import type { Code } from '../../types';
import { unescapeCssName } from '../../utils/cssNames';
import { names } from '../names';
import type { TemplateCodegenContext } from '../template/context';
import { generateStyleScopedClassReference } from '../template/styleScopedClasses';
import { endOfLine, generateTypeAlias, isTsLang, typeAliasRef } from '../utils';
import type { StyleCodegenOptions } from '.';
import { generateClassProperty, generateEscapedClassName, generateStyleImports } from './common';

export function* generateStyleScopedClasses(
	{ vueCompilerOptions, styles, scriptLang }: StyleCodegenOptions,
	ctx: TemplateCodegenContext,
): Generator<Code> {
	const { resolveStyleClassNames, resolveStyleImports } = vueCompilerOptions;
	if (!resolveStyleClassNames) {
		return;
	}
	const scopedStyles = styles.filter(style => resolveStyleClassNames === true || style.scoped);
	if (!scopedStyles.length) {
		return;
	}
	ctx.generatedTypes.add(names.StyleScopedClasses);

	const visited = new Set<string>();
	const deferredGenerates: Generator<Code>[] = [];
	yield* generateTypeAlias(names.StyleScopedClasses, scriptLang, function*() {
		yield `{}`;
		for (const style of scopedStyles) {
			if (resolveStyleImports) {
				yield* generateStyleImports(style);
			}
			for (const className of style.classNames) {
				const name = unescapeCssName(className.text);
				if (!visited.has(name)) {
					visited.add(name);
					yield* generateClassProperty(style.name, className.text, className.offset, 'boolean');
				}
				else if (className.text.includes('\\')) {
					deferredGenerates.push(generateEscapedReference(scriptLang, style.name, className.text, className.offset));
				}
				else {
					deferredGenerates.push(
						generateStyleScopedClassReference(ctx, style, scriptLang, className.text.slice(1), className.offset + 1),
					);
				}
			}
		}
	});
	if (isTsLang(scriptLang)) {
		// avoid TS6196: JSDoc refs don't count as usage; JS @typedefs skip the check
		yield `void ({} as ${names.StyleScopedClasses})${endOfLine}`;
	}

	for (const generate of deferredGenerates) {
		yield* generate;
	}
}

function* generateEscapedReference(
	scriptLang: string,
	source: string,
	classNameWithDot: string,
	offset: number,
): Generator<Code> {
	yield `/** @type {${typeAliasRef(names.StyleScopedClasses, scriptLang)}[`;
	yield* generateEscapedClassName(source, classNameWithDot, offset);
	yield `]} */${endOfLine}`;
}
