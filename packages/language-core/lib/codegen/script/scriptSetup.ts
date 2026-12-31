import { camelize } from '@vue/shared';
import type * as ts from 'typescript';
import type { AmbientStatement, ScriptSetupRanges } from '../../parsers/scriptSetupRanges';
import type { Code, IRScriptSetup, TextRange } from '../../types';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import {
	asType,
	endOfLine,
	generateCodeAfter,
	generateSfcBlockSection,
	generateSfcBlockSectionEnd,
	generateTypeAlias,
	generateTypedVar,
	identifierRE,
	isTsLang,
	newLine,
	typeAliasRef,
} from '../utils';
import { Boundary } from '../utils/boundary';
import { generateCamelized } from '../utils/camelized';
import {
	generateEventDeclarations,
	generateEventLinks,
	generateWithEventStrings,
	getEventKey,
	getEventString,
} from '../utils/eventNames';
import { toStringLiteral } from '../utils/stringLiteral';
import { type CodeTransform, generateCodeWithTransforms, insert, replace } from '../utils/transform';
import {
	generateComponent,
	getGeneric,
	getPublicPropTypes,
	getScriptComponentType,
	getScriptMembersType,
	getVuePropsType,
	hasScriptMembers,
	hasSlotsType,
	isVaporComponent,
} from './component';
import type { ScriptCodegenContext } from './context';
import type { ScriptCodegenOptions } from './index';

export function* generateScriptSetupImports(
	options: ScriptCodegenOptions,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
): Generator<Code> {
	yield* generateSfcBlockSectionEnd(
		scriptSetup,
		0,
		Math.max(scriptSetupRanges.importSectionEndOffset, scriptSetupRanges.leadingCommentEndOffset),
		codeFeatures.all,
	);
	// Vue accepts these anywhere at the top level of the block, and TypeScript at module scope only.
	for (const { start, end } of getMovedStatements(options, scriptSetup, scriptSetupRanges)) {
		yield* generateSfcBlockSection(scriptSetup, start, end, codeFeatures.all);
		yield newLine;
	}
}

/** The statements behind the import section that are generated with the imports, at module scope. */
function getMovedStatements(
	options: ScriptCodegenOptions,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
) {
	return [
		...scriptSetupRanges.importsAfterSection,
		...getAmbientStatements(options, scriptSetup, scriptSetupRanges)
			.filter(({ node }) => !isAmbientInPlace(options.typescript, node)),
	];
}

/** The statements with `declare` in setup code that is generated in a function, where TypeScript does not accept them. */
function getAmbientStatements(
	options: ScriptCodegenOptions,
	scriptSetup: IRScriptSetup,
	{ ambientStatements }: ScriptSetupRanges,
) {
	const isInFunction = !!options.script || !!getGeneric(options, scriptSetup);
	return isInFunction && isTsLang(options.scriptLang) ? ambientStatements : [];
}

/**
 * Whether a statement with `declare` is generated in its place, without `declare`: a variable, a function or a type, as
 * its type may use the type parameters of the component and the types of the setup code. The others have no such form,
 * and an exported type is for the files that import it.
 */
function isAmbientInPlace(ts: typeof import('typescript'), node: ts.Node) {
	return ts.isVariableStatement(node)
		|| ts.isFunctionDeclaration(node)
		|| (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node))
			&& !node.modifiers?.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword);
}

function* generateAmbientTransforms(
	ts: typeof import('typescript'),
	scriptSetup: IRScriptSetup,
	ambientStatements: AmbientStatement[],
): Generator<CodeTransform> {
	const { statements } = scriptSetup.ast;
	for (const { node, end, modifiers } of ambientStatements) {
		if (!isAmbientInPlace(ts, node)) {
			continue;
		}
		yield replace(modifiers.start, modifiers.end, function*() {});
		if (ts.isVariableStatement(node)) {
			for (const { initializer, end } of node.declarationList.declarations) {
				if (!initializer) {
					yield insert(end, function*() {
						// apart from the type: `|=` is one token
						yield ` `;
						yield* generateCodeAfter(ts, scriptSetup, end, `= {} as any`);
					});
				}
			}
		}
		else if (ts.isFunctionDeclaration(node) && node.name) {
			const name = ts.idText(node.name);
			const next = statements[statements.indexOf(node) + 1];
			// the overloads of a function stand together, in front of its implementation
			if (!next || !ts.isFunctionDeclaration(next) || !next.name || ts.idText(next.name) !== name) {
				const separator = scriptSetup.content[end - 1] === `;` ? newLine : endOfLine;
				yield insert(
					end,
					() => generateCodeAfter(ts, scriptSetup, end, `${separator}function ${name}(..._: any): any {}`),
				);
			}
		}
	}
}

export function* generateGeneric(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
	generic: NonNullable<IRScriptSetup['generic']>,
	body: Iterable<Code>,
): Generator<Code> {
	// a function declaration, whose type refers to its signature: TypeScript checks the types of an arrow function
	// before it gives it a type, and those of the props may lead back to the component
	yield `(() => {${newLine}`;
	yield `function ${names.genericComponent}`;
	if (typeof generic === 'object') {
		const boundary = yield* Boundary.start(
			'main',
			generic.offset,
			generic.offset + generic.text.length,
			codeFeatures.verification,
		);
		// An unfinished list is reported on the tokens after it: they all map to the end of the attribute.
		const endOfAttr: Code = ['', 'main', generic.offset + generic.text.length, boundary.features];
		yield `<`;
		yield [generic.text, 'main', generic.offset, codeFeatures.all];
		// a line comment or an unterminated string in the attribute ends here
		yield newLine;
		yield endOfAttr;
		if (!endsWithComma(options.typescript, generic.text)) {
			yield `,`;
			yield endOfAttr;
		}
		yield `>`;
		yield boundary.end();
		yield `(`;
		yield endOfAttr;
	}
	else {
		yield `(`;
	}
	yield newLine
		+ `	${names.props}: NonNullable<Awaited<typeof ${names.setup}>>['props'],${newLine}`
		// each slot optional, as Vue passes them: Vue's `Component` takes a function whose context parameter accepts its
		// `Slots`; the slots as declared are in the context that the call returns
		+ `	${names.ctx}?: ${
			ctx.localTypes.PrettifyLocal(
				`Pick<NonNullable<Awaited<typeof ${names.setup}>>, 'attrs' | 'emit'>`
					+ ` & { slots: Partial<NonNullable<Awaited<typeof ${names.setup}>>['slots']> }`,
			)
		},${newLine}`
		+ `	${names.exposed}?: NonNullable<Awaited<typeof ${names.setup}>>['expose'],${newLine}`
		+ `	${names.setup} = (async () => {${newLine}`;

	yield* body;

	const propTypes = getPublicPropTypes(options, scriptSetup, scriptSetupRanges);
	const emitTypes: string[] = [];
	const { vueCompilerOptions, scriptLang } = options;

	if (scriptSetupRanges.defineProps?.arg) {
		if (!scriptSetupRanges.defineProps.argNames) {
			yield `const ${names.propsOption} = `;
			yield* generateSfcBlockSection(
				scriptSetup,
				scriptSetupRanges.defineProps.arg.start,
				scriptSetupRanges.defineProps.arg.end,
				codeFeatures.navigation,
			);
			yield endOfLine;
		}
		propTypes.push(
			`import('${vueCompilerOptions.lib}').${
				vueCompilerOptions.target >= 3.3 ? `ExtractPublicPropTypes` : `ExtractPropTypes`
			}<typeof ${names.propsOption}>`,
		);
	}
	const hasScriptEmits = !!getScriptComponentType(options, 'emits');
	if (scriptSetupRanges.defineEmits || scriptSetupRanges.defineModel.length || hasScriptEmits) {
		propTypes.push(typeAliasRef(names.EmitProps, scriptLang));
	}
	if (options.templateAndStyleTypes.has(names.InheritedAttrs)) {
		const inheritedAttrs = typeAliasRef(names.InheritedAttrs, scriptLang);
		propTypes.push(
			propTypes.length
				? ctx.localTypes.OmitAttrs(inheritedAttrs, propTypes.join(` | `))
				: inheritedAttrs,
		);
	}
	if (scriptSetupRanges.defineEmits) {
		emitTypes.push(`typeof ${scriptSetupRanges.defineEmits.name ?? names.emit}`);
	}
	if (scriptSetupRanges.defineModel.length) {
		emitTypes.push(`typeof ${names.modelEmit}`);
	}
	if (hasScriptEmits) {
		emitTypes.push(typeAliasRef(names.ScriptEmit, scriptLang));
	}

	// a type alias, not a type literal in the assertion: with the literal, a setup binding whose type depends on the
	// component itself makes the component's type circular (TS 5.9 when the component is checked first, tsgo always)
	yield `type ${names.SetupResult} = {${newLine}`;
	yield `	props: `;
	yield getVuePropsType(options);
	if (propTypes.length) {
		yield ` & ${ctx.localTypes.PrettifyLocal(propTypes.join(` & `))}`;
	}
	yield ` & (typeof globalThis extends { __VLS_PROPS_FALLBACK: infer P } ? P : {})${endOfLine}`;
	yield `	expose: (exposed: `;
	yield scriptSetupRanges.defineExpose
		? `import('${vueCompilerOptions.lib}').ShallowUnwrapRef<typeof ${names.exposed}>`
		: `{}`;
	if (
		options.vueCompilerOptions.inferComponentDollarRefs
		&& options.templateAndStyleTypes.has(names.TemplateRefs)
	) {
		yield ` & { $refs: ${typeAliasRef(names.TemplateRefs, scriptLang)}; }`;
	}
	if (
		options.vueCompilerOptions.inferComponentDollarEl
		&& options.templateAndStyleTypes.has(names.RootEl)
	) {
		yield ` & { $el: ${typeAliasRef(names.RootEl, scriptLang)}; }`;
	}
	yield `) => void${endOfLine}`;
	yield `	attrs: any${endOfLine}`;
	yield `	slots: ${hasSlotsType(options) ? typeAliasRef(names.Slots, scriptLang) : `{}`}${endOfLine}`;
	yield `	emit: ${emitTypes.length ? emitTypes.join(` & `) : `{}`}${endOfLine}`;
	yield `}${endOfLine}`;
	yield `return {} as ${names.SetupResult}${endOfLine}`;
	yield `})(),${newLine}`; // __VLS_setup = (async () => {
	// mapped, not the bare alias: TypeScript infers no type parameter through a local alias without type arguments,
	// so `ReturnType` of the component would fall back to the parameter defaults, fail to match and give `any` (#6461)
	yield `) {${newLine}`;
	yield `return {} as import('${vueCompilerOptions.lib}').VNode & { __ctx?: ${
		ctx.localTypes.PrettifyLocal(`NonNullable<Awaited<typeof ${names.setup}>>`)
	} }${endOfLine}`;
	yield `}${newLine}`;
	yield `return ${names.genericComponent}${endOfLine}`;
	yield `})()${endOfLine}`;
}

export function* generateSetupFunction(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
	body: Iterable<Code>,
	output?: Iterable<Code>,
): Generator<Code> {
	const { typescript: ts } = options;
	const transforms: CodeTransform[] = [];

	for (const { start, end } of getMovedStatements(options, scriptSetup, scriptSetupRanges)) {
		transforms.push(replace(start, end, function*() {}));
	}
	transforms.push(
		...generateAmbientTransforms(ts, scriptSetup, getAmbientStatements(options, scriptSetup, scriptSetupRanges)),
	);
	if (scriptSetupRanges.defineProps) {
		const { name, statement, callExp, typeArg, arg, argNames } = scriptSetupRanges.defineProps;
		if (arg && argNames) {
			yield* generatePropsOption(options, scriptSetup, argNames);
			transforms.push(replace(arg.start, arg.end, function*() {
				yield names.propsOption;
			}));
		}
		const _callExp = scriptSetupRanges.withDefaults?.callExp ?? callExp;
		transforms.push(
			...generateDefineWithTypeTransforms(
				ts,
				scriptSetup,
				statement,
				_callExp,
				typeArg,
				name,
				names.props,
				names.Props,
			),
		);
		// a destructure has no name of the props, which are then generated as `names.props`
		const propsName = name && identifierRE.test(name) ? name : names.props;
		for (const { defaultValue, defaultMethod } of scriptSetupRanges.defineModel) {
			// infer the parameter from the props instead of annotating it, so that
			// `props => ...` and typed models (checked against `(props: Data) => T`) work
			// the props are read in a function: `defineModel` may come before `defineProps`
			if (defaultValue) {
				transforms.push(
					// the leading parenthesis keeps the helper name off the mapped start of `props => ...`
					insert(defaultValue.start, function*() {
						yield `(${names.asDefaultFactory}(`;
					}),
					insert(defaultValue.end, function*() {
						yield* generateCodeAfter(ts, scriptSetup, defaultValue.end, `, () => ${propsName}))`);
					}),
				);
			}
			else if (defaultMethod) {
				// default(props) {} -> default: __VLS_asDefaultFactory(function(props) {}, props)
				transforms.push(
					insert(defaultMethod.start, function*() {
						// mapped, as TypeScript reports a default of a wrong type at the name
						yield* generateSfcBlockSection(
							scriptSetup,
							defaultMethod.name.start,
							defaultMethod.name.end,
							codeFeatures.all,
						);
						yield `: ${names.asDefaultFactory}(`;
					}),
					replace(defaultMethod.name.start, defaultMethod.name.end, function*() {
						yield `function`;
					}),
					insert(defaultMethod.end, function*() {
						yield `, () => ${propsName})`;
					}),
				);
			}
		}
	}
	if (scriptSetupRanges.defineEmits) {
		const { name, statement, callExp, typeArg, declaredNames } = scriptSetupRanges.defineEmits;
		yield* generateTypedVar('let', names.events, options.scriptLang, function*() {
			yield* generateEventDeclarations(declaredNames, scriptSetup);
			if (typeArg) {
				yield ` & ${names.EventKeys}<${names.Emit}>`;
			}
		});
		yield `void ${names.events}${endOfLine}`;
		transforms.push(
			...generateDefineWithTypeTransforms(ts, scriptSetup, statement, callExp, typeArg, name, names.emit, names.Emit),
		);
	}
	if (scriptSetupRanges.defineSlots) {
		const { name, statement, callExp, typeArg } = scriptSetupRanges.defineSlots;
		transforms.push(
			...generateDefineWithTypeTransforms(ts, scriptSetup, statement, callExp, typeArg, name, names.slots, names.Slots),
		);
		if (!name) {
			transforms.push(insert(statement.end, function*() {
				yield `${newLine}void ${names.slots}${endOfLine}`;
			}));
		}
	}
	if (scriptSetupRanges.defineExpose) {
		const { callExp, arg, typeArg } = scriptSetupRanges.defineExpose;
		if (typeArg) {
			transforms.push(
				insert(callExp.start, function*() {
					yield `let ${names.exposed}!: `;
					yield* generateSfcBlockSection(scriptSetup, typeArg.start, typeArg.end, codeFeatures.all);
					yield* generateCodeAfter(ts, scriptSetup, typeArg.end, endOfLine);
				}),
				replace(typeArg.start, typeArg.end, function*() {
					yield `typeof ${names.exposed}`;
				}),
			);
		}
		else if (arg) {
			transforms.push(
				insert(callExp.start, function*() {
					yield `const ${names.exposed} = `;
					yield* generateSfcBlockSection(scriptSetup, arg.start, arg.end, codeFeatures.all);
					yield* generateCodeAfter(ts, scriptSetup, arg.end, endOfLine);
				}),
				replace(arg.start, arg.end, function*() {
					yield names.exposed;
				}),
			);
		}
		else {
			transforms.push(
				insert(callExp.start, function*() {
					yield `const ${names.exposed} = {}${endOfLine}`;
				}),
			);
		}
	}
	if (options.vueCompilerOptions.inferTemplateDollarAttrs) {
		for (const { callExp } of scriptSetupRanges.useAttrs) {
			const type = `typeof ${names.dollars}.$attrs`;
			transforms.push(
				insert(callExp.start, function*() {
					yield isTsLang(options.scriptLang) ? `(` : `/** @type {${type}} */ (`;
				}),
				insert(callExp.end, function*() {
					yield isTsLang(options.scriptLang) ? ` as ${type})` : `)`;
				}),
			);
		}
	}
	for (const { callExp, exp, arg } of scriptSetupRanges.useCssModule) {
		const type = options.templateAndStyleTypes.has(names.StyleModules)
			? typeAliasRef(names.StyleModules, options.scriptLang)
			: `{}`;
		if (arg) {
			transforms.push(
				insert(callExp.start, function*() {
					if (isTsLang(options.scriptLang)) {
						yield `(`;
					}
					else {
						yield `/** @type {Omit<${type}, '$style'>[`;
						yield* generateSfcBlockSection(scriptSetup, arg.start, arg.end, codeFeatures.withoutSemantic);
						yield `]} */ (`;
					}
				}),
				insert(callExp.end, function*() {
					if (isTsLang(options.scriptLang)) {
						yield ` as Omit<${type}, '$style'>[`;
						yield* generateSfcBlockSection(scriptSetup, arg.start, arg.end, codeFeatures.withoutSemantic);
						yield `])`;
					}
					else {
						yield `)`;
					}
				}),
				replace(arg.start, arg.end, function*() {
					yield asType('any', options.scriptLang);
				}),
			);
		}
		else {
			transforms.push(
				insert(callExp.start, function*() {
					yield isTsLang(options.scriptLang) ? `(` : `/** @type {${type}['$style']} */ (`;
				}),
				insert(callExp.end, function*() {
					if (isTsLang(options.scriptLang)) {
						yield ` as ${type}[`;
						const boundary = yield* Boundary.start(scriptSetup.name, exp.start, exp.end, codeFeatures.verification);
						yield `'$style'`;
						yield boundary.end();
						yield `])`;
					}
					else {
						yield `)`;
					}
				}),
			);
		}
	}
	if (options.vueCompilerOptions.inferTemplateDollarSlots) {
		for (const { callExp } of scriptSetupRanges.useSlots) {
			const type = `typeof ${names.dollars}.$slots`;
			transforms.push(
				insert(callExp.start, function*() {
					yield isTsLang(options.scriptLang) ? `(` : `/** @type {${type}} */ (`;
				}),
				insert(callExp.end, function*() {
					yield isTsLang(options.scriptLang) ? ` as ${type})` : `)`;
				}),
			);
		}
	}
	for (const { callExp, arg } of scriptSetupRanges.useTemplateRef) {
		transforms.push(
			insert(callExp.start, function*() {
				if (isTsLang(options.scriptLang)) {
					yield `(`;
					return;
				}
				yield `/** @type {Readonly<import('${options.vueCompilerOptions.lib}').ShallowRef<`;
				if (arg) {
					yield typeAliasRef(names.TemplateRefs, options.scriptLang);
					yield `[`;
					yield* generateSfcBlockSection(scriptSetup, arg.start, arg.end, codeFeatures.withoutSemantic);
					yield `]`;
				}
				else {
					yield `unknown`;
				}
				yield ` | null>>} */ (`;
			}),
			insert(callExp.end, function*() {
				if (isTsLang(options.scriptLang)) {
					yield ` as Readonly<import('${options.vueCompilerOptions.lib}').ShallowRef<`;
					if (arg) {
						yield typeAliasRef(names.TemplateRefs, options.scriptLang);
						yield `[`;
						yield* generateSfcBlockSection(scriptSetup, arg.start, arg.end, codeFeatures.withoutSemantic);
						yield `]`;
					}
					else {
						yield `unknown`;
					}
					yield ` | null>>)`;
				}
				else {
					yield `)`;
				}
			}),
		);
		if (arg) {
			transforms.push(
				replace(arg.start, arg.end, function*() {
					yield asType('any', options.scriptLang);
				}),
			);
		}
	}

	const contentStart = Math.max(scriptSetupRanges.importSectionEndOffset, scriptSetupRanges.leadingCommentEndOffset);
	const { declaredNames = [], emittedNames = [] } = scriptSetupRanges.defineEmits ?? {};
	const getText = ({ start, end }: TextRange) => scriptSetup.content.slice(start, end);
	const declared = new Set(declaredNames.map(getText));
	yield* generateWithEventStrings(
		generateCodeWithTransforms(
			contentStart,
			scriptSetup.content.length,
			transforms,
			(start, end) => generateSfcBlockSection(scriptSetup, start, end, codeFeatures.all),
			(start, end) => generateSfcBlockSectionEnd(scriptSetup, start, end, codeFeatures.all, contentStart),
		),
		scriptSetup.name,
		[
			...declaredNames.filter(name => name.isString).map(name => getEventString(name, true)),
			...emittedNames.map(name => getEventString(name, declared.has(getText(name)))),
		],
	);
	yield* generateEventLinks(
		emittedNames.map(name => getEventKey(getText(name), scriptSetup.name, name.start)).filter(key => !!key),
		names.events,
	);
	yield* generateModels(options, scriptSetup, scriptSetupRanges);
	yield* generateScriptOptions(options, scriptSetup);
	yield* generatePropDefaults(options, ctx, scriptSetup, scriptSetupRanges);
	yield* generateChildrenProp(options, ctx, scriptSetup, scriptSetupRanges);
	yield* body;

	if (output) {
		if (hasScriptMembers(options)) {
			yield `const ${names.base} = `;
			yield* generateComponent(options, ctx, scriptSetup, scriptSetupRanges);
			yield endOfLine;
			// an alias: TypeScript checks a type literal in the assertion before the assertion has a type
			yield* generateTypeAlias(names.SetupComponent, options.scriptLang, function*() {
				yield ctx.localTypes.WithMembers(
					`typeof ${names.base}`,
					getScriptMembersType(options, ctx, scriptSetup, scriptSetupRanges),
				);
			});
			yield* output;
			yield asType(typeAliasRef(names.SetupComponent, options.scriptLang), options.scriptLang);
			yield endOfLine;
		}
		// a Vapor component takes its slots type as an option
		else if (hasSlotsType(options) && !isVaporComponent(options)) {
			yield `const ${names.base} = `;
			yield* generateComponent(options, ctx, scriptSetup, scriptSetupRanges);
			yield endOfLine;
			yield* output;
			yield asType(
				ctx.localTypes.WithSlots(`typeof ${names.base}`, typeAliasRef(names.Slots, options.scriptLang)),
				options.scriptLang,
			);
			yield endOfLine;
		}
		else {
			yield* output;
			yield* generateComponent(options, ctx, scriptSetup, scriptSetupRanges);
			yield endOfLine;
		}
	}
}

// An `import` (rather than `declare const`) keeps the macros resolvable in JS
// virtual files, where type-only declarations are syntax errors. Imports hoist,
// so this can be emitted after all user content: leading directives stay ahead
// of any statement, and the import-section/content junction stays intact.
export function* generateMacros(options: ScriptCodegenOptions): Generator<Code> {
	if (options.vueCompilerOptions.target >= 3.3) {
		const { typescript: ts, scriptSetupRanges } = options;
		if (!options.scriptSetup || !scriptSetupRanges) {
			return;
		}

		const usedMacros: { canonical: string; alias: string }[] = [];
		const add = (canonical: string, exp: TextRange | undefined) => {
			if (exp) {
				usedMacros.push({ canonical, alias: ts.idText(exp.node as ts.Identifier) });
			}
		};
		add('defineProps', scriptSetupRanges.defineProps?.exp);
		add('defineEmits', scriptSetupRanges.defineEmits?.exp);
		add('defineSlots', scriptSetupRanges.defineSlots?.exp);
		add('defineExpose', scriptSetupRanges.defineExpose?.exp);
		add('withDefaults', scriptSetupRanges.withDefaults?.exp);
		if (scriptSetupRanges.defineModel.length) {
			usedMacros.push({ canonical: 'defineModel', alias: 'defineModel' });
		}
		add('defineOptions', scriptSetupRanges.defineOptions?.exp);

		const toImport = usedMacros.filter(({ alias }) => !options.setupBindings.has(alias));

		if (toImport.length) {
			yield `${newLine}const { `;
			for (const { canonical, alias } of toImport) {
				yield alias === canonical ? `${canonical}, ` : `${canonical}: ${alias}, `;
			}
			yield `} = `;
			yield asType(`typeof import('${options.vueCompilerOptions.lib}')`, options.scriptLang);
			yield endOfLine;
		}
	}
}

function* generateDefineWithTypeTransforms(
	ts: typeof import('typescript'),
	scriptSetup: IRScriptSetup,
	statement: TextRange,
	callExp: TextRange,
	typeArg: TextRange | undefined,
	name: string | undefined,
	defaultName: string,
	typeName: string,
): Generator<CodeTransform> {
	if (typeArg) {
		yield insert(statement.start, function*() {
			yield `type ${typeName} = `;
			yield* generateSfcBlockSection(scriptSetup, typeArg.start, typeArg.end, codeFeatures.all);
			yield* generateCodeAfter(ts, scriptSetup, typeArg.end, endOfLine);
		});
		yield replace(typeArg.start, typeArg.end, function*() {
			yield typeName;
		});
	}
	if (!name) {
		if (statement.start === callExp.start && statement.end === callExp.end) {
			yield insert(callExp.start, function*() {
				yield `const ${defaultName} = `;
			});
		}
		else if (typeArg) {
			yield replace(statement.start, typeArg.start, function*() {
				yield `const ${defaultName} = `;
				yield* generateSfcBlockSection(scriptSetup, callExp.start, typeArg.start, codeFeatures.all);
			});
			yield replace(typeArg.end, callExp.end, function*() {
				yield* generateSfcBlockSection(scriptSetup, typeArg.end, callExp.end, codeFeatures.all);
				yield* generateCodeAfter(ts, scriptSetup, callExp.end, endOfLine);
				yield* generateSfcBlockSection(scriptSetup, statement.start, callExp.start, codeFeatures.all);
				yield defaultName;
			});
		}
		else {
			yield replace(statement.start, callExp.start, function*() {
				yield `const ${defaultName} = `;
			});
			yield insert(callExp.end, function*() {
				yield* generateCodeAfter(ts, scriptSetup, callExp.end, endOfLine);
				yield* generateSfcBlockSection(scriptSetup, statement.start, callExp.start, codeFeatures.all);
				yield defaultName;
			});
		}
	}
	else if (!identifierRE.test(name)) {
		yield replace(statement.start, callExp.start, function*() {
			yield `const ${defaultName} = `;
		});
		yield insert(statement.end, function*() {
			yield* generateCodeAfter(ts, scriptSetup, statement.end, endOfLine);
			yield* generateSfcBlockSection(scriptSetup, statement.start, callExp.start, codeFeatures.all);
			yield defaultName;
		});
	}
}

/**
 * `defineProps(['foo'])` as `{ foo: {} as PropType<any> }`, which has the same types. TypeScript gives the props that it makes from the
 * names of an array no declaration, so that no name would lead to another: not the array to its uses, nor to the tags of the component.
 */
function* generatePropsOption(
	{ scriptLang, vueCompilerOptions }: ScriptCodegenOptions,
	scriptSetup: IRScriptSetup,
	argNames: TextRange[],
): Generator<Code> {
	yield `const ${names.propsOption} = {${newLine}`;
	for (const { start, end } of argNames) {
		const quote = scriptSetup.content[start]!;
		const name = scriptSetup.content.slice(start + 1, end - 1);
		const isIdentifier = identifierRE.test(name);
		if (!isIdentifier) {
			yield quote;
		}
		yield [name, scriptSetup.name, start + 1, codeFeatures.navigation];
		if (!isIdentifier) {
			yield quote;
		}
		yield `: ${asType(`import('${vueCompilerOptions.lib}').PropType<any>`, scriptLang)},${newLine}`;
	}
	yield `}${endOfLine}`;
}

function* generatePropDefaults(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
): Generator<Code> {
	const { defineProps, withDefaults, defineModel } = scriptSetupRanges;
	const defaults: string[] = [];
	if (defineProps?.typeArg && withDefaults?.arg) {
		yield `const ${names.defaults} = `;
		yield* generateSfcBlockSection(
			scriptSetup,
			withDefaults.arg.start,
			withDefaults.arg.end,
			codeFeatures.navigation,
		);
		yield endOfLine;
		yield `void ${names.defaults}${endOfLine}`;
		defaults.push(`typeof ${names.defaults}`);
	}
	// Vue applies the defaults of a destructure from 3.5, unless `withDefaults` is used
	else if (
		options.vueCompilerOptions.target >= 3.5
		&& !withDefaults
		&& defineProps?.destructuredDefaults?.length
	) {
		yield `const ${names.defaults} = {${newLine}`;
		for (const { key, value } of defineProps.destructuredDefaults) {
			// a destructure default is the value, which the `default` option of a prop gives through a factory
			yield `${key}: () => (${getRangeText(scriptSetup, value)}),${newLine}`;
		}
		yield `}${endOfLine}`;
		yield `void ${names.defaults}${endOfLine}`;
		defaults.push(`typeof ${names.defaults}`);
	}
	if (defineModel.some(model => model.defaultValue || model.defaultMethod)) {
		defaults.push(`typeof ${names.defaultModels}`);
	}
	if (defaults.length) {
		const props: string[] = [];
		if (defineProps) {
			props.push(
				defineProps.typeArg
					? names.Props
					: `typeof ${defineProps.name && identifierRE.test(defineProps.name) ? defineProps.name : names.props}`,
			);
		}
		if (defineModel.length) {
			props.push(typeAliasRef(names.ModelProps, options.scriptLang));
		}
		ctx.propDefaults = { props, defaults };
	}
	const scriptComponent = getScriptComponentType(options, 'props');
	if (scriptComponent && !hasScriptMembers(options)) {
		ctx.propDefaults = {
			props: [typeAliasRef(names.ScriptProps, options.scriptLang)],
			defaults: [`${names.OptionsDefaults}<${scriptComponent}>`],
		};
	}
}

// names, as a declaration file, which does not have the helpers, prints the types that they stand for
function* generateScriptOptions(options: ScriptCodegenOptions, scriptSetup: IRScriptSetup): Generator<Code> {
	const { scriptLang } = options;
	const withProps = getScriptComponentType(options, 'props');
	if (withProps) {
		yield* generateTypeAlias(names.ScriptProps, scriptLang, function*() {
			yield `${names.OptionsProps}<${withProps}, ${getVuePropsType(options)}>`;
		});
	}
	const withEmits = getScriptComponentType(options, 'emits');
	// read by the result of setup of a generic component, by the members of one whose options are not all seen, and to
	// take the listeners off the inherited attributes
	if (
		withEmits
		&& (getGeneric(options, scriptSetup) || hasScriptMembers(options)
			|| options.templateAndStyleTypes.has(names.InheritedAttrs))
	) {
		yield* generateTypeAlias(names.ScriptEmit, scriptLang, function*() {
			yield `${names.OptionsEmit}<${withEmits}>`;
		});
		yield* generateTypeAlias(names.EmitProps, scriptLang, function*() {
			yield `${names.EmitsToProps}<${names.NormalizeEmits}<${typeAliasRef(names.ScriptEmit, scriptLang)}>>`;
		});
	}
}

// a name, as a declaration file prints the type at each place that reads the props, and the slots that the template
// gives by their structure
function* generateChildrenProp(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
): Generator<Code> {
	const childrenProp = typeAliasRef(names.ChildrenProp, options.scriptLang);
	if (getPublicPropTypes(options, scriptSetup, scriptSetupRanges).includes(childrenProp)) {
		yield* generateTypeAlias(names.ChildrenProp, options.scriptLang, function*() {
			yield ctx.localTypes.PropsChildren(typeAliasRef(names.Slots, options.scriptLang));
		});
	}
}

function* generateModels(
	options: ScriptCodegenOptions,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
): Generator<Code> {
	if (!scriptSetupRanges.defineModel.length) {
		return;
	}

	const defaultCodes: string[] = [];
	const typedCodes: string[] = [];
	const propCodes: Generator<Code>[] = [];
	const emitCodes: Generator<Code>[] = [];

	for (const defineModel of scriptSetupRanges.defineModel) {
		const propName = defineModel.name ? camelize(defineModel.name.text) : 'modelValue';
		const propKey = toStringLiteral(propName);

		let modelType: string;
		if (defineModel.type) {
			// Infer from defineModel<T>
			modelType = getRangeText(scriptSetup, defineModel.type);
		}
		else if (defineModel.runtimeType && defineModel.localName) {
			// Infer from actual prop declaration code
			modelType = `typeof ${getRangeText(scriptSetup, defineModel.localName)}['value']`;
		}
		else if (defineModel.runtimeType) {
			// Infer from a prop with the `type` option: no `get` that returns another type
			const typeOption = getRangeText(scriptSetup, defineModel.runtimeType);
			typedCodes.push(`${propKey}: { ${typeOption}, required: true },${newLine}`);
			modelType = `typeof ${names.typedModels}[${propKey}]`;
		}
		else if (defineModel.defaultValue && propName) {
			// Infer from defineModel({ default: T })
			modelType = `typeof ${names.defaultModels}[${propKey}]`;
		}
		else {
			modelType = `any`;
		}

		if (defineModel.defaultValue) {
			const defaultText = getRangeText(scriptSetup, defineModel.defaultValue);
			const { defineProps } = scriptSetupRanges;
			defaultCodes.push(
				`${propKey}: ${
					defineProps
						? `${names.asDefaultFactory}(${defaultText}, () => ${
							defineProps.name && identifierRE.test(defineProps.name) ? defineProps.name : names.props
						})`
						: defaultText
				},${newLine}`,
			);
		}
		else if (defineModel.defaultMethod) {
			// WithDefaults only needs the key. Copying the method would lose contextual typing for its parameters.
			defaultCodes.push(`${propKey}: {},${newLine}`);
		}

		propCodes.push(generateModelProp(options, scriptSetup, defineModel, propName, modelType));
		const emitType = defineModel.emitType ? getRangeText(scriptSetup, defineModel.emitType) : modelType;
		emitCodes.push(generateModelEmit(defineModel, propName, emitType));
	}

	if (defaultCodes.length) {
		yield `const ${names.defaultModels} = {${newLine}`;
		yield* defaultCodes;
		yield `}${endOfLine}`;
		yield `void ${names.defaultModels}${endOfLine}`;
	}
	if (typedCodes.length) {
		// `defineModel` itself gives `string` for `type: Date`
		yield `const ${names.typedModels} = (${
			asType(`typeof import('${options.vueCompilerOptions.lib}')`, options.scriptLang)
		}).defineProps({${newLine}`;
		yield* typedCodes;
		yield `})${endOfLine}`;
	}

	yield* generateTypeAlias(names.ModelProps, options.scriptLang, function*() {
		yield `{${newLine}`;
		for (const codes of propCodes) {
			yield* codes;
		}
		yield `}`;
	});

	yield* generateTypeAlias(names.ModelEmit, options.scriptLang, function*() {
		yield `{${newLine}`;
		for (const codes of emitCodes) {
			yield* codes;
		}
		yield `}`;
	});

	// avoid `defineModel<...>()` to prevent JS AST issues
	yield* generateTypedVar('let', names.modelEmit, options.scriptLang, function*() {
		yield `${names.ShortEmits}<${typeAliasRef(names.ModelEmit, options.scriptLang)}>`;
	});
}

function* generateModelProp(
	options: ScriptCodegenOptions,
	scriptSetup: IRScriptSetup,
	defineModel: ScriptSetupRanges['defineModel'][number],
	propName: string,
	modelType: string,
): Generator<Code> {
	// In JS the alias body lives inside a JSDoc comment; user comments could
	// contain `*/` and terminate it early, so they are dropped.
	if (defineModel.comments && isTsLang(options.scriptLang)) {
		yield scriptSetup.content.slice(defineModel.comments.start, defineModel.comments.end);
		yield newLine;
	}

	if (defineModel.name) {
		const literal = getRangeText(scriptSetup, defineModel.name);
		// a template literal is a key of a type only in brackets
		const isTemplate = literal.startsWith('`');
		yield isTemplate ? `[` : ``;
		yield* generateCamelized(literal, scriptSetup.name, defineModel.name.start, codeFeatures.navigation);
		yield isTemplate ? `]` : ``;
	}
	else {
		yield propName;
	}

	yield defineModel.required ? `: ` : `?: `;
	yield modelType;
	yield endOfLine;

	if (defineModel.modifierType) {
		const modifierName = `${propName === 'modelValue' ? 'model' : propName}Modifiers`;
		const modifierType = getRangeText(scriptSetup, defineModel.modifierType);
		// `emit` applies `trim` and `number`, which the component does not have to declare
		yield `${toStringLiteral(modifierName)}?: Partial<Record<(${modifierType}) | 'trim' | 'number', true>>${endOfLine}`;
	}
}

function* generateModelEmit(
	defineModel: ScriptSetupRanges['defineModel'][number],
	propName: string,
	emitType: string,
): Generator<Code> {
	yield `${toStringLiteral(`update:${propName}`)}: [value: `;
	if (!defineModel.required && !defineModel.defaultValue && !defineModel.defaultMethod) {
		yield `(${emitType}) | undefined`;
	}
	else {
		yield emitType;
	}
	yield `]${endOfLine}`;
}

function getRangeText(
	scriptSetup: IRScriptSetup,
	range: TextRange,
) {
	return scriptSetup.content.slice(range.start, range.end);
}

/**
 * Whether the last token of `list`, a type parameter list without its brackets, is a comma: a comma in a comment or
 * in a string or template literal is not one.
 */
function endsWithComma(ts: typeof import('typescript'), list: string) {
	// the numbers, as `vue-tsc` runs in the `tsc` of TypeScript, which does not have these enums
	const scanner = ts.createScanner(
		99 satisfies ts.ScriptTarget.Latest,
		true,
		0 satisfies ts.LanguageVariant.Standard,
		list,
	);
	// the brace depths at which the open template literals continue
	const templates: number[] = [];
	let depth = 0;
	let last = ts.SyntaxKind.Unknown;
	for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
		if (token === ts.SyntaxKind.CloseBraceToken && templates.at(-1) === depth) {
			token = scanner.reScanTemplateToken(false);
			if (token === ts.SyntaxKind.TemplateTail) {
				templates.pop();
			}
		}
		else if (token === ts.SyntaxKind.TemplateHead) {
			templates.push(depth);
		}
		else if (token === ts.SyntaxKind.OpenBraceToken) {
			depth++;
		}
		else if (token === ts.SyntaxKind.CloseBraceToken) {
			depth--;
		}
		last = token;
	}
	return last === ts.SyntaxKind.CommaToken;
}
