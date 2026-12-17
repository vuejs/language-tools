import { navigationFeatures } from '../../mappings/features.js';
import { names } from '../names.js';
import type { VueCodegenFile, VueCodegenFilePlugin } from '../plugin.js';
import { addDefineWithTypeTransforms } from '../script/scriptSetup.js';
import type { TsCode } from '../tsCode.js';
import { endOfLine, generateSfcBlockSection, identifierRE, newLine } from '../writers/index.js';

/**
 * The props that `defineProps` declares: its type argument, or else its runtime argument, what it returns, which the
 * template reads, and the defaults of `withDefaults` or, from Vue 3.5, of a destructure. The parameter of the
 * `default` of a `defineModel` reads them too.
 */
export function createPropsPlugin({ ir, analysis, name }: VueCodegenFile): VueCodegenFilePlugin<TsCode> {
	const Props = name('Props');
	const props = name('props');
	const defaults = name('defaults');
	const getRanges = () => analysis.getScriptSetupRanges();
	const getDefaults = (): 'withDefaults' | 'destructure' | undefined => {
		const defineProps = getRanges()?.defineProps;
		const withDefaults = getRanges()?.withDefaults;
		if (defineProps?.typeArg && withDefaults?.arg) {
			return 'withDefaults';
		}
		// Vue applies the defaults of a destructure from 3.5, unless `withDefaults` is used
		if (analysis.getResolvedOptions().target >= 3.5 && !withDefaults && defineProps?.destructuredDefaults?.length) {
			return 'destructure';
		}
	};
	return {
		rewrite({ scriptSetup }) {
			const ranges = getRanges();
			if (!scriptSetup || !ranges) {
				return;
			}
			if (ranges.defineProps) {
				const { name, statement, callExp, typeArg } = ranges.defineProps;
				const _callExp = ranges.withDefaults?.callExp ?? callExp;
				addDefineWithTypeTransforms(scriptSetup, statement, _callExp, typeArg, name, props, Props);
				// the props const, which a destructure does not name
				const propsName = name && identifierRE.test(name) ? name : props;
				// the parameter of a `default` is inferred from the props, not annotated: `props => ...` has no place for a
				// type, and the type of a model checks the default against `(props: Data) => T`; the props are read in a
				// function, as `defineModel` may come before `defineProps`
				for (const { defaultValue, defaultMethod } of ranges.defineModel) {
					if (defaultValue) {
						// the leading parenthesis keeps the helper name off the mapped start of `props => ...`
						scriptSetup.insertBefore(defaultValue.start, `(${names.asDefaultFactory}(`);
						scriptSetup.insertAfter(defaultValue.end, `, () => ${propsName}))`);
					}
					else if (defaultMethod) {
						scriptSetup.insertBefore(defaultMethod.start, `default: ${names.asDefaultFactory}(`);
						scriptSetup.replace(defaultMethod.name.start, defaultMethod.name.end, `function`);
						scriptSetup.insertAfter(defaultMethod.end, `, () => ${propsName})`);
					}
				}
			}
		},
		setupBody: () => {
			const scriptSetup = ir.scriptSetup!;
			const defineProps = getRanges()?.defineProps;
			const withDefaults = getRanges()?.withDefaults;
			switch (getDefaults()) {
				case 'withDefaults':
					return [[
						`const ${defaults} = `,
						...generateSfcBlockSection(
							scriptSetup,
							withDefaults!.arg!.start,
							withDefaults!.arg!.end,
							{ features: navigationFeatures },
							true,
						),
						endOfLine,
						`void ${defaults}${endOfLine}`,
					]];
				case 'destructure':
					return [[
						`const ${defaults} = {${newLine}`,
						// a destructure default is the value, which the `default` option of a prop gives through a factory
						...defineProps!.destructuredDefaults!.map(({ key, value }) =>
							`${key}: () => (${scriptSetup.content.slice(value.start, value.end)}),${newLine}`
						),
						`}${endOfLine}`,
						`void ${defaults}${endOfLine}`,
					]];
			}
			return [];
		},
		props: () => {
			const defineProps = getRanges()?.defineProps;
			if (!defineProps) {
				return [];
			}
			const { name, typeArg, arg } = defineProps;
			return [{
				type: typeArg ? Props : undefined,
				local: `typeof ${name && identifierRE.test(name) ? name : props}`,
				runtime: arg && [
					...generateSfcBlockSection(ir.scriptSetup!, arg.start, arg.end, { features: navigationFeatures }, true),
				],
				defaults: getDefaults() && `typeof ${defaults}`,
			}];
		},
	};
}
