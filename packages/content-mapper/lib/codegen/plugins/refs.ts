import { computed } from 'alien-signals';
import { getScriptLang } from '../../ir/scriptAnalysis.js';
import { completionFeatures, navigationFeatures, placeFeatures } from '../../mappings/features.js';
import { getAssetKeys } from '../../names.js';
import type { ScriptSetupRanges } from '../../script/scriptSetupRanges.js';
import type { IRScriptSetup, TypeScript } from '../../types.js';
import { hasSyntaxError } from '../../typescript/nodes.js';
import { names } from '../names.js';
import type { VueCodegenFile, VueCodegenFilePlugin, VueCodegenWriter } from '../plugin.js';
import { Boundary, mappedRange, synthesizedIgnore, type TsCode } from '../tsCode.js';
import { asType, isTsLang, newLine } from '../writers/index.js';
import { generatePropertyKey } from '../writers/stringLiteral.js';

/**
 * The types of the template refs: their type at the end of the template, which the component exposes as `$refs`, and
 * the types of `useTemplateRef()`.
 */
export function createRefsPlugin(file: VueCodegenFile): VueCodegenFilePlugin<TsCode> {
	const { ts, ir, analysis, template, name } = file;
	const TemplateRefs = name('TemplateRefs');
	const getTemplateRefs = computed(() => {
		const { templateRefs } = analysis.getTemplateScope();
		const { inferTemplateDollarRefs, inferComponentDollarRefs } = analysis.getResolvedOptions();
		if (
			ir.template
			&& templateRefs.size
			&& (inferTemplateDollarRefs || inferComponentDollarRefs || analysis.getSetupRefs().size)
		) {
			return templateRefs;
		}
	});
	const hasTemplateRefs = () => !!getTemplateRefs();
	// A component that exposes a ref to itself would be circular, too. It still is where the tag is its `name`, or where it
	// has none: the ref has a type there, which the components that do not expose it read.
	const isOwnUntyped = (tag: string) => {
		const componentName = analysis.getComponentName();
		return analysis.getResolvedOptions().inferComponentDollarRefs
			|| componentName !== undefined && !getAssetKeys(tag).includes(componentName);
	};
	return {
		// the refs are read at the end of the template, which a ref in a slot is out of the scope of
		templateReads: () => ({
			instances: new Map([...getTemplateRefs()?.values() ?? []].flat().map(({ node }) => [node, { hoisted: true }])),
		}),
		templateTypes: () => {
			const templateRefs = getTemplateRefs();
			if (!templateRefs) {
				return [];
			}
			return [{
				name: TemplateRefs,
				code: [...(function*(): Generator<TsCode> {
					yield `{}`;
					for (const [name, refs] of templateRefs) {
						yield `${newLine}& `;
						if (refs.length >= 2) {
							yield `(`;
						}
						for (let i = 0; i < refs.length; i++) {
							const { node, offset, inVFor } = refs[i]!;
							const instance = template.instanceType(node, isOwnUntyped(node.tag) ? `any` : undefined);
							let typeExp = instance ? `${instance} | null` : template.elementType(node.tag);
							if (inVFor) {
								typeExp = instance ? `(${typeExp})[]` : `${typeExp}[]`;
							}
							if (i) {
								yield ` | `;
							}
							yield `{ `;
							const ignore = yield* Boundary.start(ir.template!, 0, 0, synthesizedIgnore);
							yield* generatePropertyKey(name, ir.template!, offset, { features: navigationFeatures });
							yield ignore.end();
							yield `: ${typeExp} }`;
						}
						if (refs.length >= 2) {
							yield `)`;
						}
					}
				})()],
			}];
		},
		templateDollars: () =>
			analysis.getTemplateScope().dollarVars.has('$refs')
				? [[`{ $refs: ${hasTemplateRefs() ? `typeof ${TemplateRefs}` : `{}`} }`]]
				: [],
		componentOptions: () => {
			const { target, inferComponentDollarRefs } = analysis.getResolvedOptions();
			const scriptLang = getScriptLang(ir);
			return target >= 3.5 && inferComponentDollarRefs && hasTemplateRefs()
				? [`__typeRefs: ${asType(`typeof ${TemplateRefs}`, scriptLang)}`]
				: [];
		},
		exposedInstanceTypes: () =>
			analysis.getResolvedOptions().inferComponentDollarRefs && hasTemplateRefs()
				? [`{ $refs: typeof ${TemplateRefs}; }`]
				: [],
		rewrite({ scriptSetup }) {
			const scriptSetupRanges = analysis.getScriptSetupRanges();
			if (scriptSetup && scriptSetupRanges) {
				rewriteUseTemplateRef(
					ts,
					ir.scriptSetup!,
					scriptSetup,
					scriptSetupRanges,
					getScriptLang(ir),
					analysis.getResolvedOptions().lib,
					TemplateRefs,
				);
			}
		},
	};
}

/**
 * Casts each `useTemplateRef()` call of `<script setup>` to a ref of the type of its template ref, a property of the
 * type `templateRefs`.
 */
function rewriteUseTemplateRef(
	ts: TypeScript,
	block: IRScriptSetup,
	writer: VueCodegenWriter,
	scriptSetupRanges: ScriptSetupRanges,
	scriptLang: string,
	lib: string,
	templateRefs: string,
) {
	for (const { callExp, arg } of scriptSetupRanges.useTemplateRef) {
		if (hasSyntaxError(ts, callExp.node)) {
			// the cast could close the call, and would have the syntax error of a type
			continue;
		}
		// the argument is copied as a reference into the cast, and is `any` at the call
		const name = arg && writer.cut(arg.node, {
			data: { features: navigationFeatures | completionFeatures },
			// at the place of the argument (`placeFeatures`)
			placeholder: mappedRange(asType('any', scriptLang), block, arg.start, arg.end, { features: placeFeatures }),
		});
		const refType = name
			? [`(typeof ${names.handle}.${templateRefs})[`, name, `]`]
			: [`unknown`];
		const shallowRef = `Readonly<import('${lib}').ShallowRef<`;
		if (isTsLang(scriptLang)) {
			writer.insertBefore(callExp.start, `(`);
			writer.insertAfter(callExp.end, [` as ${shallowRef}`, ...refType, ` | null>>)`]);
		}
		else {
			writer.insertBefore(callExp.start, [`/** @type {${shallowRef}`, ...refType, ` | null>>} */ (`]);
			writer.insertAfter(callExp.end, `)`);
		}
	}
}
