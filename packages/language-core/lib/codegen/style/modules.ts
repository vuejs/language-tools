import type { Code, IRStyle } from '../../types';
import { unescapeCssName } from '../../utils/cssNames';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import type { TemplateCodegenContext } from '../template/context';
import { endOfLine, generateTypeAlias, identifierRE, newLine, typeAliasRef } from '../utils';
import { Boundary } from '../utils/boundary';
import { generateStringLiteral } from '../utils/stringLiteral';
import type { StyleCodegenOptions } from '.';
import { generateClassProperty, generateClassReference, generateStyleImports } from './common';

export function* generateStyleModules(
	{ vueCompilerOptions, styles, scriptLang }: StyleCodegenOptions,
	ctx: TemplateCodegenContext,
): Generator<Code> {
	const styleModules = styles.filter(style => style.module);
	if (!styleModules.length) {
		return;
	}
	ctx.generatedTypes.add(names.StyleModules);

	const deferredGenerates: Generator<Code>[] = [];
	yield* generateTypeAlias(names.StyleModules, scriptLang, function*() {
		yield `{${newLine}`;
		for (const style of styleModules) {
			if (style.module === true) {
				yield `$style`;
			}
			else {
				const { text, offset } = style.module!;
				if (!text) {
					yield [
						`$style`,
						'main',
						offset,
						codeFeatures.verification,
					];
				}
				else if (identifierRE.test(text)) {
					yield [
						text,
						'main',
						offset,
						codeFeatures.navigationAndVerification,
					];
				}
				else {
					const boundary = yield* Boundary.start(
						'main',
						offset,
						offset + text.length,
						codeFeatures.navigationAndVerification,
					);
					yield* generateStringLiteral([[text, 'main', offset, boundary.features]]);
					yield boundary.end();
				}
			}
			yield `: `;
			if (!vueCompilerOptions.strictCssModules) {
				yield `Record<string, string> & `;
			}
			yield `${names.PrettifyGlobal}<{}`;
			if (vueCompilerOptions.resolveStyleImports) {
				yield* generateStyleImports(style);
			}
			const visited = new Set<string>();
			for (const className of style.classNames) {
				yield* generateClassProperty(
					style.name,
					className.text,
					className.offset,
					'string',
				);
				const name = unescapeCssName(className.text);
				if (visited.has(name)) {
					// each selector declares a property of its own: this one finds all, so that a rename from any changes all
					deferredGenerates.push(
						generateClassReference(
							`${typeAliasRef(names.StyleModules, scriptLang)}[${JSON.stringify(getModuleName(style.module!))}]`,
							style.name,
							className.text,
							className.offset,
						),
					);
				}
				visited.add(name);
			}
			yield `>${endOfLine}`;
		}
		yield `}`;
	});

	for (const generate of deferredGenerates) {
		yield* generate;
	}
}

function getModuleName(module: NonNullable<IRStyle['module']>) {
	return module !== true && module.text || '$style';
}
