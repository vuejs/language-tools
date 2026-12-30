import { getScriptLang } from '../../ir/scriptAnalysis.js';
import { navigationFeatures, scriptBlockFeatures } from '../../mappings/features.js';
import { SpanMapFeature } from '../../protocol.js';
import { getDefineModelPropName, type ScriptSetupRanges } from '../../script/scriptSetupRanges.js';
import type { IRScriptSetup, TextRange, TypeScript } from '../../types.js';
import { hasSyntaxError } from '../../typescript/nodes.js';
import { names } from '../names.js';
import type { VueCodegenFile, VueCodegenFilePlugin } from '../plugin.js';
import { Boundary, synthesizedIgnore, type TsCode } from '../tsCode.js';
import { generateCamelized } from '../writers/camelized.js';
import { asType, endOfLine, generateTypedVar, isTsLang, newLine } from '../writers/index.js';
import { getCopyText } from '../writers/scriptCode.js';
import { toStringLiteral } from '../writers/stringLiteral.js';

type DefineModel = ScriptSetupRanges['defineModel'][number];

/** The props and the emits of the models that `defineModel` declares, and the defaults of their props. */
export function createModelPlugin(file: VueCodegenFile): VueCodegenFilePlugin<TsCode> {
	const { ts, ir, analysis, name } = file;
	const defaultModels = name('defaultModels');
	const typedModels = name('typedModels');
	const ModelProps = name('ModelProps');
	const ModelEmit = name('ModelEmit');
	const modelEmit = name('modelEmit');
	const getDefineModels = () => analysis.getScriptSetupRanges()?.defineModel ?? [];
	return {
		rewrite({ scriptSetup }) {
			for (const { name } of scriptSetup ? getDefineModels() : []) {
				if (name) {
					// a rename of the name is one of the prop: TypeScript starts at the first place that has the feature
					scriptSetup!.insertAfter(
						name.start,
						scriptSetup!.cut(name.node, {
							data: { features: scriptBlockFeatures & ~SpanMapFeature.Rename },
							placeholder: '',
						}),
					);
				}
			}
		},
		setupBody: () => {
			const defineModels = getDefineModels();
			return defineModels.length ? [[...generateModels(ir.scriptSetup!, defineModels)]] : [];
		},
		props: () => {
			const defineModels = getDefineModels();
			if (!defineModels.length) {
				return [];
			}
			return [{
				type: `typeof ${ModelProps}`,
				defaults: defineModels.some(model => model.defaultValue || model.defaultMethod)
					? `typeof ${defaultModels}`
					: undefined,
			}];
		},
		emits: () => {
			if (!getDefineModels().length) {
				return [];
			}
			return [{ type: `typeof ${ModelEmit}`, emit: `typeof ${modelEmit}` }];
		},
	};

	function* generateModels(scriptSetup: IRScriptSetup, defineModels: DefineModel[]): Generator<TsCode> {
		const scriptLang = getScriptLang(ir);
		const unknown = asType(`any`, scriptLang);
		const defaultCodes: string[] = [];
		const typedCodes: string[] = [];
		const propCodes: Generator<TsCode>[] = [];
		const emitCodes: Generator<TsCode>[] = [];

		for (const defineModel of defineModels) {
			const propName = getDefineModelPropName(defineModel);
			const propKey = toStringLiteral(propName);

			let modelType: string;
			if (defineModel.type) {
				// Infer from defineModel<T>
				modelType = getCopyText(ts, scriptSetup, defineModel.type.node, `any`);
			}
			else if (defineModel.runtimeType && defineModel.localName) {
				// Infer from actual prop declaration code
				modelType = `typeof ${getRangeText(scriptSetup, defineModel.localName)}['value']`;
			}
			else if (defineModel.runtimeType) {
				// Infer from a prop with the `type` option: no `get` that returns another type
				const typeOption = getRangeText(scriptSetup, defineModel.runtimeType);
				typedCodes.push(`${propKey}: { ${typeOption}, required: true },${newLine}`);
				modelType = `typeof ${typedModels}[${propKey}]`;
			}
			else if (defineModel.defaultValue && propName) {
				// Infer from defineModel({ default: T })
				modelType = `typeof ${defaultModels}[${propKey}]`;
			}
			else {
				modelType = `any`;
			}

			if (defineModel.defaultValue) {
				defaultCodes.push(
					`${propKey}: ${getCopyText(ts, scriptSetup, defineModel.defaultValue.node, unknown)},${newLine}`,
				);
			}
			else if (defineModel.defaultMethod) {
				// `default() {}` keeps its form, a method named after the prop
				const { node, name, end } = defineModel.defaultMethod;
				const value = hasSyntaxError(ts, node) ? `: ${unknown}` : scriptSetup.content.slice(name.end, end);
				defaultCodes.push(`${propKey}${value},${newLine}`);
			}

			propCodes.push(generateModelProp(ts, scriptLang, scriptSetup, defineModel, propName, modelType));
			emitCodes.push(generateModelEmit(ts, scriptSetup, defineModel, propName, modelType));
		}

		if (defaultCodes.length) {
			yield `const ${defaultModels} = {${newLine}`;
			yield* defaultCodes;
			yield `}${endOfLine}`;
			yield `void ${defaultModels}${endOfLine}`;
		}
		if (typedCodes.length) {
			const { lib } = analysis.getResolvedOptions();
			yield `const ${typedModels} = (${asType(`typeof import('${lib}')`, scriptLang)}).defineProps({${newLine}`;
			yield* typedCodes;
			yield `})${endOfLine}`;
		}

		yield* generateTypedVar('let', ModelProps, scriptLang, function*() {
			yield `{${newLine}`;
			for (const codes of propCodes) {
				yield* codes;
			}
			yield `}`;
		});

		yield* generateTypedVar('let', ModelEmit, scriptLang, function*() {
			yield `{${newLine}`;
			for (const codes of emitCodes) {
				yield* codes;
			}
			yield `}`;
		});

		// avoid `defineModel<...>()` to prevent JS AST issues
		yield* generateTypedVar('let', modelEmit, scriptLang, function*() {
			yield `${names.ShortEmits}<typeof ${ModelEmit}>`;
		});
	}
}

function* generateModelProp(
	ts: TypeScript,
	scriptLang: string,
	scriptSetup: IRScriptSetup,
	defineModel: DefineModel,
	propName: string,
	modelType: string,
): Generator<TsCode> {
	// In JS the alias body lives inside a JSDoc comment; user comments could
	// contain `*/` and terminate it early, so they are dropped.
	if (defineModel.comments && isTsLang(scriptLang)) {
		yield scriptSetup.content.slice(defineModel.comments.start, defineModel.comments.end);
		yield newLine;
	}

	if (defineModel.name) {
		const literal = getRangeText(scriptSetup, defineModel.name);
		// a template literal is a key of a type only in brackets
		const isTemplate = literal.startsWith('`');
		const ignore = yield* Boundary.start(scriptSetup, 0, 0, synthesizedIgnore);
		yield isTemplate ? `[` : ``;
		yield* generateCamelized(literal, scriptSetup, defineModel.name.start, { features: navigationFeatures });
		yield isTemplate ? `]` : ``;
		yield ignore.end();
	}
	else {
		yield propName;
	}

	yield defineModel.required ? `: ` : `?: `;
	yield modelType;
	yield endOfLine;

	if (defineModel.modifierType) {
		const modifierName = `${propName === 'modelValue' ? 'model' : propName}Modifiers`;
		const modifierType = getCopyText(ts, scriptSetup, defineModel.modifierType.node, `any`);
		// `emit` applies `trim` and `number`, which the component does not have to declare
		yield `${toStringLiteral(modifierName)}?: Partial<Record<(${modifierType}) | 'trim' | 'number', true>>${endOfLine}`;
	}
}

function* generateModelEmit(
	ts: TypeScript,
	scriptSetup: IRScriptSetup,
	defineModel: DefineModel,
	propName: string,
	modelType: string,
): Generator<TsCode> {
	if (defineModel.name) {
		// The name declares the update event too, for a definition only: its references and its rename are those of the
		// prop, and those of the listeners are not the prop's.
		const ignore = yield* Boundary.start(scriptSetup, 0, 0, synthesizedIgnore);
		const name = yield* Boundary.start(scriptSetup, defineModel.name.start, defineModel.name.end, {
			features: SpanMapFeature.Definition,
		});
		yield toStringLiteral(`update:${propName}`);
		yield name.end();
		yield ignore.end();
	}
	else {
		yield toStringLiteral(`update:${propName}`);
	}
	yield `: [value: `;
	const { emitType } = defineModel;
	const type = emitType ? getCopyText(ts, scriptSetup, emitType.node, `any`) : modelType;
	if (!defineModel.required && !defineModel.defaultValue && !defineModel.defaultMethod) {
		yield `${emitType?.needsParentheses ? `(${type})` : type} | undefined`;
	}
	else {
		yield type;
	}
	yield `]${endOfLine}`;
}

function getRangeText(scriptSetup: IRScriptSetup, range: TextRange) {
	return scriptSetup.content.slice(range.start, range.end);
}
