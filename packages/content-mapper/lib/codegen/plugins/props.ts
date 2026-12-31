import { getScriptLang } from '../../ir/scriptAnalysis.js';
import { navigationFeatures } from '../../mappings/features.js';
import { SpanMapFeature } from '../../protocol.js';
import type { TextRange } from '../../types.js';
import { names } from '../names.js';
import type { VueCodegenFile, VueCodegenFilePlugin, VueCodegenPiece } from '../plugin.js';
import { getHelperValue } from '../script/localHelpers.js';
import {
	addMacroTransforms,
	generateMacroCall,
	getImportSectionEnd,
	isGenericSetup,
	isRepeated,
	type MacroCall,
	type MacroNames,
} from '../script/scriptSetup.js';
import type { TsCode } from '../tsCode.js';
import { asType, endOfLine, identifierRE, newLine } from '../writers/index.js';
import { generateCodeAfter, generateCopy, getCopyText } from '../writers/scriptCode.js';

/**
 * The props that `defineProps` declares: its type argument, or else its runtime argument, what it returns, which the
 * template reads, and the defaults of `withDefaults` or, from Vue 3.5, of a destructure. The parameter of the
 * `default` of a `defineModel` reads them too.
 */
export function createPropsPlugin({ ts, ir, analysis, name }: VueCodegenFile): VueCodegenFilePlugin<TsCode> {
	const Props = name('Props');
	const propsType = name('propsType');
	const props = name('props');
	const namedProps = name('namedProps');
	const defaults = name('defaults');
	const DefaultsProps = name('DefaultsProps');
	const getRanges = () => analysis.getScriptSetupRanges();
	const unknown = () => asType(`any`, getScriptLang(ir));
	/** The call that gives the props, by the name that the user's code gives them: a destructure gives none. */
	const getCall = (): MacroCall | undefined => {
		const ranges = getRanges();
		const { defineProps, withDefaults } = ranges ?? {};
		return defineProps && {
			statement: defineProps.statement,
			callExp: withDefaults?.callExp ?? defineProps.callExp,
			typeArg: defineProps.typeArg,
			arg: withDefaults?.arg ?? defineProps.arg,
			argName: defineProps.argNames && !withDefaults ? namedProps : undefined,
			name: defineProps.name && identifierRE.test(defineProps.name) ? defineProps.name : undefined,
		};
	};
	/**
	 * Whether the alias of the type argument is of a type that has it as a member. The code of a generic component is in
	 * a function, whose names a declaration file does not have: TypeScript writes out what such an alias is, with the
	 * props of the components that the type argument names. The type of a member it writes as it is annotated, where the
	 * member is one of the type of a variable (`propsType`). At module scope the name of the alias is written.
	 * Read before the `generic` of the codegen plugins is: a component that only they make generic has the plain alias.
	 */
	const isBoxed = () =>
		!!ir.scriptSetup && isGenericSetup(ir.scriptSetup, [], getScriptLang(ir), analysis.getResolvedOptions());
	const getMacroNames = (): MacroNames => ({ type: Props, boxed: isBoxed(), value: props });
	/** Whether the user's code reads the props of the scope of the generated code: in the `default` of a model. */
	const readsScopeProps = () => {
		const call = getCall();
		return !!call && isRepeated(ts, call)
			&& !!getRanges()?.defineModel.some(({ defaultValue, defaultMethod }) => defaultValue ?? defaultMethod);
	};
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
	/**
	 * `defineProps(['foo'])` as `{ foo: {} as PropType<any> }`, which has the same types. TypeScript gives the props that it makes from
	 * the names of an array no declaration, so that no name would lead to another: not the array to its uses, nor to the tags of the
	 * component.
	 */
	function* generateNamedProps(argNames: TextRange[]): Generator<VueCodegenPiece> {
		const source = ir.scriptSetup!;
		const type = asType(`import('${analysis.getResolvedOptions().lib}').PropType<any>`, getScriptLang(ir));
		yield `const ${namedProps} = {${newLine}`;
		for (const { start, end } of argNames) {
			const quote = identifierRE.test(source.content.slice(start + 1, end - 1)) ? `` : source.content[start]!;
			yield quote;
			yield { source, start: start + 1, end: end - 1, data: { features: navigationFeatures } };
			yield `${quote}: ${type},${newLine}`;
		}
		yield `}${endOfLine}`;
	}
	return {
		rewrite({ scriptSetup }) {
			const ranges = getRanges();
			if (!scriptSetup || !ranges) {
				return;
			}
			const call = getCall();
			if (call) {
				if (call.arg && call.argName) {
					// not behind a comment, which documents the statement of the user
					scriptSetup.insertAfter(getImportSectionEnd(ranges), [...generateNamedProps(ranges.defineProps!.argNames!)]);
					scriptSetup.replace(call.arg.start, call.arg.end, call.argName);
				}
				addMacroTransforms(ts, ir.scriptSetup!, scriptSetup, call, getMacroNames());
				const getProps = readsScopeProps()
					? asType(`typeof ${names.handle}.${DefaultsProps}`, getScriptLang(ir))
					: call.name ?? props;
				// the parameter of a `default` is inferred from the props, not annotated: `props => ...` has no place for a
				// type, and the type of a model checks the default against `(props: Data) => T`; the props are read in a
				// function, as `defineModel` may come before `defineProps`
				const asDefaultFactory = getHelperValue(names.asDefaultFactory, getScriptLang(ir));
				for (const { defaultValue, defaultMethod } of ranges.defineModel) {
					if (defaultValue) {
						// the leading parenthesis keeps the helper name off the mapped start of `props => ...`; those of the argument
						// keep the hint for it off the code of the user (`placeFeatures`)
						scriptSetup.insertBefore(defaultValue.start, `(${asDefaultFactory}((`);
						scriptSetup.insertAfter(
							defaultValue.end,
							generateCodeAfter(ts, ir.scriptSetup!, defaultValue.node, `), () => ${getProps}))`),
						);
					}
					else if (defaultMethod) {
						const { start, end } = defaultMethod.name;
						// the name of the method is that of the property, with its token
						const features = navigationFeatures | SpanMapFeature.SemanticTokens;
						scriptSetup.insertBefore(defaultMethod.start, [
							{ source: ir.scriptSetup!, start, end, data: { features } },
							`: ${asDefaultFactory}((`,
						]);
						scriptSetup.replace(start, end, `function`);
						scriptSetup.insertAfter(defaultMethod.end, `), () => ${getProps})`);
					}
				}
			}
		},
		scopeTypes: () => readsScopeProps() ? [{ name: DefaultsProps, code: [`typeof ${props}`] }] : [],
		setupBody: () => {
			const scriptSetup = ir.scriptSetup!;
			const call = getCall();
			const value = call ? [[...generateMacroCall(ts, scriptSetup, call, getMacroNames())]] : [];
			if (call?.typeArg && isBoxed()) {
				value.push([`let ${propsType}!: ${Props}${endOfLine}`]);
			}
			const defineProps = getRanges()?.defineProps;
			const withDefaults = getRanges()?.withDefaults;
			switch (getDefaults()) {
				case 'withDefaults':
					return [...value, [
						`const ${defaults} = `,
						...generateCopy(ts, scriptSetup, withDefaults!.arg!.node, { features: navigationFeatures }, unknown()),
						endOfLine,
						`void ${defaults}${endOfLine}`,
					]];
				case 'destructure':
					return [...value, [
						`const ${defaults} = {${newLine}`,
						// a destructure default is the value, which the `default` option of a prop gives through a factory
						...defineProps!.destructuredDefaults!.map(({ key, value }) =>
							`${key}: () => (${getCopyText(ts, scriptSetup, value.node, unknown())}),${newLine}`
						),
						`}${endOfLine}`,
						`void ${defaults}${endOfLine}`,
					]];
			}
			return value;
		},
		props: () => {
			const defineProps = getRanges()?.defineProps;
			if (!defineProps) {
				return [];
			}
			const { typeArg, arg } = defineProps;
			return [{
				type: typeArg && (isBoxed() ? `(typeof ${propsType})['type']` : Props),
				local: `typeof ${getCall()!.name ?? props}`,
				runtime: getCall()!.argName ?? (arg && [
					// `null` for an option of which nothing is known: an optional prop of any type
					...generateCopy(ts, ir.scriptSetup!, arg.node, { features: navigationFeatures }, `null`),
				]),
				defaults: getDefaults() && `typeof ${defaults}`,
			}];
		},
	};
}
