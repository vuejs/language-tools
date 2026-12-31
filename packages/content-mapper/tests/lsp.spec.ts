import assert from 'node:assert/strict';
import * as path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { LspDocument, type LspServer, startLspServer } from './lsp.ts';
import { repositoryRoot } from './utils.ts';

const workspace = path.join(repositoryRoot, 'test-workspace/content-mapper-lsp');
const shorthand = new LspDocument(path.join(workspace, 'Shorthand.vue'));
const constShorthand = new LspDocument(path.join(workspace, 'ConstShorthand.vue'));
const cssModule = new LspDocument(path.join(workspace, 'CssModule.vue'));
const cssModuleSrc = new LspDocument(path.join(workspace, 'CssModuleSrc.vue'));
const runtimeProps = new LspDocument(path.join(workspace, 'RuntimeProps.vue'));
const typeProps = new LspDocument(path.join(workspace, 'TypeProps.vue'));
const propsParent = new LspDocument(path.join(workspace, 'PropsParent.vue'));
const kebabProps = new LspDocument(path.join(workspace, 'KebabProps.vue'));
const kebabPropsParent = new LspDocument(path.join(workspace, 'KebabPropsParent.vue'));
const model = new LspDocument(path.join(workspace, 'Model.vue'));
const modelParent = new LspDocument(path.join(workspace, 'ModelParent.vue'));
const tagHighlights = new LspDocument(path.join(workspace, 'TagHighlights.vue'));
const semanticTokens = new LspDocument(path.join(workspace, 'SemanticTokens.vue'));
const inlayHintsMacros = new LspDocument(path.join(workspace, 'InlayHintsMacros.vue'));
const inlayHintsOptions = new LspDocument(path.join(workspace, 'InlayHintsOptions.vue'));
const semanticTokensModel = new LspDocument(path.join(workspace, 'SemanticTokensModel.vue'));
const semanticTokensJs = new LspDocument(path.join(workspace, 'SemanticTokensJs.vue'));
const inlayHints = new LspDocument(path.join(workspace, 'InlayHints.vue'));
const signatureHelp = new LspDocument(path.join(workspace, 'SignatureHelp.vue'));
const eventProps = new LspDocument(path.join(workspace, 'EventProps.vue'));
const eventPropsParent = new LspDocument(path.join(workspace, 'EventPropsParent.vue'));
const modelKebab = new LspDocument(path.join(workspace, 'ModelKebab.vue'));
const modelKebabParent = new LspDocument(path.join(workspace, 'ModelKebabParent.vue'));
const localDirective = new LspDocument(path.join(workspace, 'LocalDirective.vue'));
const optionsDirective = new LspDocument(path.join(workspace, 'OptionsDirective.vue'));
const optionsDirectiveKeys = new LspDocument(path.join(workspace, 'OptionsDirectiveKeys.vue'));
const typeEmits = new LspDocument(path.join(workspace, 'TypeEmits.vue'));
const emitsParent = new LspDocument(path.join(workspace, 'EmitsParent.vue'));
const emitsForms = new LspDocument(path.join(workspace, 'EmitsForms.vue'));
const styleClassNames = new LspDocument(path.join(workspace, 'StyleClassNames.vue'));
const unscopedClassNames = new LspDocument(path.join(workspace, 'UnscopedClassNames.vue'));
const templateType = new LspDocument(path.join(workspace, 'TemplateType.vue'));
const unnamedProps = new LspDocument(path.join(workspace, 'UnnamedProps.vue'));
const escapedIdentifiers = new LspDocument(path.join(workspace, 'EscapedIdentifiers.vue'));
const emptySetup = new LspDocument(path.join(workspace, 'EmptySetup.vue'));
const emptyScript = new LspDocument(path.join(workspace, 'EmptyScript.vue'));
const emptySetupTemplate = new LspDocument(path.join(workspace, 'EmptySetupTemplate.vue'));
const emptySetupBesideScript = new LspDocument(path.join(workspace, 'EmptySetupBesideScript.vue'));
const templateNarrowing = new LspDocument(path.join(workspace, 'TemplateNarrowing.vue'));
const folding = new LspDocument(path.join(workspace, 'Folding.vue'));
const expose = new LspDocument(path.join(workspace, 'Expose.vue'));
const generic = new LspDocument(path.join(workspace, 'Generic.vue'));
const optionsRequiredProp = new LspDocument(path.join(workspace, 'OptionsRequiredProp.vue'));
const dynamicArgument = new LspDocument(path.join(workspace, 'DynamicArgument.vue'));
const vForSource = new LspDocument(path.join(workspace, 'VForSource.vue'));
const blankExpression = new LspDocument(path.join(workspace, 'BlankExpression.vue'));
const blankInterpolation = new LspDocument(path.join(workspace, 'BlankInterpolation.vue'));
const blankCompletion = new LspDocument(path.join(workspace, 'BlankCompletion.vue'));
const emptyHandler = new LspDocument(path.join(workspace, 'EmptyHandler.vue'));
const eventPath = new LspDocument(path.join(workspace, 'EventPath.vue'));
const unfinishedExpression = new LspDocument(path.join(workspace, 'UnfinishedExpression.vue'));
const unfinishedExpressionSpill = new LspDocument(path.join(workspace, 'UnfinishedExpressionSpill.vue'));
const unfinishedConditional = new LspDocument(path.join(workspace, 'UnfinishedConditional.vue'));
const unfinishedExport = new LspDocument(path.join(workspace, 'UnfinishedExport.vue'));
const macroTypeLiteral = new LspDocument(path.join(workspace, 'MacroTypeLiteral.vue'));
const macroTypeLocal = new LspDocument(path.join(workspace, 'MacroTypeLocal.vue'));
const macroTypeImported = new LspDocument(path.join(workspace, 'MacroTypeImported.vue'));
const macroTypesParent = new LspDocument(path.join(workspace, 'MacroTypesParent.vue'));
const macroTemplateRef = new LspDocument(path.join(workspace, 'MacroTemplateRef.vue'));
const unnamedMacros = new LspDocument(path.join(workspace, 'UnnamedMacros.vue'));
const destructuredMacro = new LspDocument(path.join(workspace, 'DestructuredMacro.vue'));
const macroTypes = new LspDocument(path.join(workspace, 'macroTypes.ts'));
const documents = [
	templateNarrowing,
	shorthand,
	constShorthand,
	cssModule,
	styleClassNames,
	unscopedClassNames,
	templateType,
	cssModuleSrc,
	runtimeProps,
	typeProps,
	propsParent,
	kebabProps,
	kebabPropsParent,
	model,
	modelParent,
	tagHighlights,
	semanticTokens,
	inlayHintsMacros,
	inlayHintsOptions,
	semanticTokensModel,
	semanticTokensJs,
	inlayHints,
	signatureHelp,
	eventProps,
	eventPropsParent,
	modelKebab,
	modelKebabParent,
	localDirective,
	optionsDirective,
	optionsDirectiveKeys,
	typeEmits,
	emitsParent,
	emitsForms,
	unnamedProps,
	escapedIdentifiers,
	emptySetup,
	emptyScript,
	emptySetupTemplate,
	emptySetupBesideScript,
	folding,
	expose,
	generic,
	dynamicArgument,
	vForSource,
	blankExpression,
	blankInterpolation,
	blankCompletion,
	emptyHandler,
	eventPath,
	unfinishedExpression,
	unfinishedExpressionSpill,
	unfinishedConditional,
	unfinishedExport,
	macroTypeLiteral,
	macroTypeLocal,
	macroTypeImported,
	macroTypesParent,
	macroTemplateRef,
	unnamedMacros,
	destructuredMacro,
	macroTypes,
];

// TypeScript reports what an expression being typed misses at the code after it, which maps to the end of the
// expression: not to the start of the file, nor to the name of the attribute.
test('an expression that does not parse reports where it ends', async () => {
	const report: { items: { range: any; code: number }[] } = await server.request('textDocument/diagnostic', {
		textDocument: { uri: unfinishedExpression.uri },
	});
	assert.deepStrictEqual(
		report.items.map(diagnostic => `${unfinishedExpression.describe(diagnostic.range)}: ${diagnostic.code}`).sort(),
		[
			'10:14 bar: 2349',
			'10:18 : 1005',
			'11:11 item: 6133',
			'11:23 : 1003',
			'12:16 bar: 2349',
			'12:20 : 1005',
			'5:12 : 1003',
			'6:11 bar: 2349',
			'6:16 : 1005',
			'7:9 : 1005',
			'8:12 : 1002',
			'9:16 : 1003',
		],
	);
});

// In parentheses, `cond ? :` is the start of the parameters of an arrow function to TypeScript. The template has none.
test('a conditional without its first value is an expression', async () => {
	const report: { items: { range: any; code: number }[] } = await server.request('textDocument/diagnostic', {
		textDocument: { uri: unfinishedConditional.uri },
	});
	assert.deepStrictEqual(
		report.items.map(diagnostic => `${unfinishedConditional.describe(diagnostic.range)}: ${diagnostic.code}`),
		[
			'6:14 :: 1003',
			'7:14 : 1003',
			'8:17 :: 1003',
			'9:19 : 1003',
			'10:19 :: 1003',
			'11:26 :: 1003',
			'12:19 :: 1003',
			'13:13 : 1003',
			'13:26 : 1003',
		],
	);
	const labels = (await completionItems(unfinishedConditional, unfinishedConditional.at('{{ cond ? ', 0, 10)))
		.map(item => item.label);
	assert.ok(labels.includes('cond') && labels.includes('other'));
	assert.deepStrictEqual(labels.filter(label => label.startsWith('__VLS_')), []);
});

test('an expression that does not parse leaves the code after it whole', async () => {
	const report: { items: { range: any; code: number }[] } = await server.request('textDocument/diagnostic', {
		textDocument: { uri: unfinishedExpressionSpill.uri },
	});
	assert.deepStrictEqual(
		report.items.map(diagnostic => `${unfinishedExpressionSpill.describe(diagnostic.range)}: ${diagnostic.code}`)
			.sort(),
		[
			'11:13 : 1005',
			'13:19 : 1003',
			'15:20 : 1003',
			'17:13 : 1005',
			'17:5 title: 2322',
			'19:14 : 1005',
			'19:5 title: 2322',
			'21:13 : 1005',
			'21:5 title: 2322',
			'23:10 [: 2872',
			'23:11 : 1005',
			'25:9 : 1136',
			'27:12 foo: 2349',
			'27:16 : 1005',
			'29:17 : 1005',
			'29:9 opts: 2322',
			'31:16 : 1136',
			'31:9 opts: 2741',
			'33:16 : 1003',
			'35:16 : 1002',
			'37:14 : 1136',
			'39:18 : 1161',
			'39:9 opts: 2741',
			'41:16 : 1002',
			'43:15 : 1161',
			'43:5 title: 2322',
			'45:15 : 1003',
			'47:15 : 1003',
			'49:9 opts: 2322',
			'7:17 : 1005',
			'7:5 title: 2322',
			'9:17 : 1005',
		],
	);
});

let server: LspServer;

before(async () => {
	server = await startLspServer(workspace, {}, path.join(repositoryRoot, 'test-workspace'), {
		'js/ts': { inlayHints: { parameterNames: { enabled: 'all' } } },
	});
	for (const doc of documents) {
		doc.open(server);
	}
});

after(() => server?.close());

/** Locations in workspace documents; those in another document than `doc` are prefixed with its name. */
function describe(doc: LspDocument, uri: string, range: any) {
	const target = documents.find(document => document.is(uri));
	if (!target) {
		return [];
	}
	return [target === doc ? doc.describe(range) : `${path.basename(target.fileName, '.vue')}:${target.describe(range)}`];
}

async function references(doc: LspDocument, position: ReturnType<LspDocument['at']>) {
	const locations: { uri: string; range: any }[] = await server.request('textDocument/references', {
		textDocument: { uri: doc.uri },
		position,
		context: { includeDeclaration: true },
	}) ?? [];
	return locations.flatMap(location => describe(doc, location.uri, location.range)).sort();
}

async function definition(doc: LspDocument, position: ReturnType<LspDocument['at']>) {
	const locations: any[] = await server.request('textDocument/definition', { textDocument: { uri: doc.uri }, position })
		?? [];
	return locations
		.flatMap(location =>
			describe(doc, location.uri ?? location.targetUri, location.range ?? location.targetSelectionRange)
		)
		.sort();
}

async function highlights(doc: LspDocument, position: ReturnType<LspDocument['at']>) {
	const result: { range: any }[] = await server.request('textDocument/documentHighlight', {
		textDocument: { uri: doc.uri },
		position,
	}) ?? [];
	return result.map(highlight => doc.describe(highlight.range)).sort();
}

/** `line:character text type` of each semantic token of `doc`. */
async function tokens(doc: LspDocument) {
	const { tokenTypes, tokenModifiers } = server.capabilities.semanticTokensProvider.legend;
	const { data }: { data: number[] } = await server.request('textDocument/semanticTokens/full', {
		textDocument: { uri: doc.uri },
	});
	const result: string[] = [];
	let line = 0;
	let character = 0;
	for (let i = 0; i < data.length; i += 5) {
		line += data[i]!;
		character = data[i] ? data[i + 1]! : character + data[i + 1]!;
		const modifiers = tokenModifiers.filter((_: string, bit: number) => data[i + 4]! & (1 << bit));
		result.push(
			doc.describe({ start: { line, character }, end: { line, character: character + data[i + 2]! } })
				+ ` ${[tokenTypes[data[i + 3]!], ...modifiers].join('.')}`,
		);
	}
	return result;
}

/**
 * The lines of `doc` that have inlay hints, with these where an editor shows them. Each is there once: TypeScript sends a
 * hint again for each mapped piece of the code that its call touches (microsoft/TypeScript#64050).
 */
async function hintedLines(doc: LspDocument) {
	const lines = doc.text.split('\n');
	const hints: { position: { line: number; character: number }; label: string | { value: string }[] }[] = await server
		.request('textDocument/inlayHint', {
			textDocument: { uri: doc.uri },
			range: { start: { line: 0, character: 0 }, end: { line: lines.length, character: 0 } },
		});
	const places = new Map<string, [line: number, character: number, label: string]>();
	for (const { position: { line, character }, label } of hints) {
		const text = typeof label === 'string' ? label : label.map(({ value }) => value).join('');
		places.set(`${line}:${character} ${text}`, [line, character, text]);
	}
	const hinted = new Set<number>();
	for (const [line, character, label] of [...places.values()].sort((a, b) => b[1] - a[1])) {
		lines[line] = `${lines[line]!.slice(0, character)}‹${label}›${lines[line]!.slice(character)}`;
		hinted.add(line);
	}
	return lines.filter((_, line) => hinted.has(line)).map(line => line.trim());
}

async function rename(doc: LspDocument, position: ReturnType<LspDocument['at']>) {
	const result: { changes?: Record<string, { range: any; newText: string }[]> } | null = await server.request(
		'textDocument/rename',
		{ textDocument: { uri: doc.uri }, position, newName: 'NEW' },
	);
	return Object.entries(result?.changes ?? {})
		.flatMap(([uri, edits]) =>
			edits.flatMap(edit => describe(doc, uri, edit.range).map(text => `${text} -> ${edit.newText}`))
		)
		.sort();
}

async function hover(doc: LspDocument, position: ReturnType<LspDocument['at']>) {
	const result: any = await server.request('textDocument/hover', { textDocument: { uri: doc.uri }, position });
	return /\(property\).*/.exec(JSON.stringify(result?.contents ?? '').replaceAll('\\n', '\n'))?.[0];
}

/** The positions of the additional edits of the `ref` completion at `position`, which imports it. */
async function completionItems(doc: LspDocument, position: ReturnType<LspDocument['at']>): Promise<any[]> {
	const completion: any = await server.request('textDocument/completion', { textDocument: { uri: doc.uri }, position });
	return Array.isArray(completion) ? completion : completion?.items ?? [];
}

async function refImportEdits(doc: LspDocument, position: ReturnType<LspDocument['at']>) {
	const item = (await completionItems(doc, position)).find(item => item.label === 'ref');
	if (!item) {
		return [];
	}
	const resolved: { additionalTextEdits?: { range: any; newText: string }[] } = await server.request(
		'completionItem/resolve',
		item,
	);
	return (resolved.additionalTextEdits ?? []).map(({ range }) => `${range.start.line}:${range.start.character}`);
}

test('same-name v-bind shorthand links the template and the script variable', async () => {
	const variable = shorthand.at('const fooBar', 0, 6);
	const kebab = shorthand.at(':foo-bar', 0, 1);

	assert.deepStrictEqual(await references(shorthand, variable), [
		'1:8 foo-bar',
		'2:8 fooBar',
		'4:15 fooBar',
		'8:6 fooBar',
	]);
	assert.ok((await references(shorthand, kebab)).includes('8:6 fooBar'));
	assert.ok((await definition(shorthand, kebab)).includes('8:6 fooBar'));
	assert.ok((await definition(shorthand, shorthand.at(':fooBar', 0, 1))).includes('8:6 fooBar'));
});

test('object shorthand in interpolations links the template and the script variable', async () => {
	const variable = shorthand.at('const foo ', 0, 6);

	assert.deepStrictEqual(await references(shorthand, variable), ['3:6 foo', '9:6 foo']);
	assert.deepStrictEqual(await highlights(shorthand, variable), ['3:6 foo', '9:6 foo']);
	assert.ok((await definition(shorthand, shorthand.at('{ foo }', 0, 2))).includes('9:6 foo'));
});

test('tag names highlight like any other reference to the component or element', async () => {
	const component = ['1:7 TypeProps', '7:15 TypeProps', '7:3 TypeProps', '9:2 TypeProps'];
	assert.deepStrictEqual(await highlights(tagHighlights, tagHighlights.at('import TypeProps', 0, 7)), component);
	assert.deepStrictEqual(await highlights(tagHighlights, tagHighlights.at('<TypeProps />', 0, 1)), component);
	assert.deepStrictEqual(await highlights(tagHighlights, tagHighlights.at('</TypeProps>', 0, 2)), component);
	assert.deepStrictEqual(await highlights(tagHighlights, tagHighlights.at('<div>', 0, 1)), [
		'10:2 div',
		'10:21 div',
		'6:2 div',
		'8:3 div',
	]);
	assert.deepStrictEqual(await highlights(tagHighlights, tagHighlights.at('const msg', 0, 6)), [
		'10:14 msg',
		'2:6 msg',
	]);
});

test('semantic tokens come from script and interpolation identifiers only, not template names', async () => {
	// Native tag names, attribute and prop names, directive modifiers, slot names and the `:is`
	// shorthand get none, though TypeScript would type their generated code as properties, methods or classes.
	assert.deepStrictEqual(await tokens(semanticTokens), [
		'2:6 vFocus variable.declaration.readonly',
		'2:17 mounted method.declaration',
		'3:6 msg variable.declaration.readonly',
		'4:6 is class.declaration',
		'8:21 msg variable.readonly',
		'8:53 msg variable.readonly',
		'11:22 msg variable.readonly',
		'12:24 item variable.declaration.readonly',
		'12:35 item variable.readonly',
	]);
});

test('semantic tokens name the default method of a model', async () => {
	assert.ok((await tokens(semanticTokensModel)).includes('3:1 default method.declaration'));
});

// `count` is written in the template, which reads it from a variable of its own.
test('semantic tokens of a template beside a script in JavaScript are those of the variables that it reads', async () => {
	assert.deepStrictEqual((await tokens(semanticTokensJs)).filter(token => token.startsWith('7:')), [
		'7:12 box variable.readonly',
		'7:16 size property',
		'7:30 count variable.readonly',
		'7:42 rows variable.readonly',
		'7:47 map method.defaultLibrary',
		'7:51 row parameter.declaration',
		'7:58 row parameter',
		'7:69 rows variable.readonly',
	]);
});

test('inlay hints name the parameters of the calls that the user writes, not those of the generated code', async () => {
	assert.deepStrictEqual(await hintedLines(inlayHints), [
		'const count = ref(‹value:›1);',
		'<p :title="String(‹value:›move(‹by:›size))" @click="move(‹by:›1)">{{ move(‹by:›count) }}</p>',
		"<p>{{ move(‹by:›box.size, ‹unit:›'px') }} {{ move(‹by:›total) }}</p>",
		'<SlotsChild :fooBar="String(‹value:›size)" />',
		'<slot :name="String(‹value:›size)" />',
	]);
	assert.deepStrictEqual(await hintedLines(inlayHintsMacros), [
		"const text = defineModel<string>(‹options:›{ default: () => '' });",
		"const el = useTemplateRef(‹key:›'el');",
	]);
	assert.deepStrictEqual(await hintedLines(inlayHintsOptions), [
		'export default defineComponent(‹options:›{ props: { size: Number } });',
	]);
});

test('signature help is that of the call that the user writes around a name', async () => {
	const labels = async (search: string, delta: number) => {
		const result = await server.request('textDocument/signatureHelp', {
			textDocument: { uri: signatureHelp.uri },
			position: signatureHelp.at(search, 0, delta),
		});
		return (result?.signatures ?? []).map(({ label }: { label: string }) => label);
	};
	const move = ['(by: number, unit?: string): number'];
	assert.deepStrictEqual(await labels('move(size)', 5), move);
	assert.deepStrictEqual(await labels('move(size)', 7), move);
	assert.deepStrictEqual(await labels('move(size)', 9), move);
	assert.deepStrictEqual(await labels('{{ size }}', 5), []);
	assert.deepStrictEqual(await labels('<SlotsChild', 3), []);
	assert.deepStrictEqual(await labels(':fooBar', 3), []);
	assert.deepStrictEqual(await labels('<p>', 1), []);
});

test('rename expands object shorthands of const bindings in interpolations', async () => {
	const binding = constShorthand.at('function format', 0, 9);
	assert.deepStrictEqual(await rename(constShorthand, binding), ['1:6 format -> format: NEW', '5:9 format -> NEW']);
	assert.deepStrictEqual(await definition(constShorthand, constShorthand.at('{ format }', 0, 2)), ['5:9 format']);
});

test('renaming a default import does not insert text at the top of the imported SFC', async () => {
	const position = tagHighlights.at('import TypeProps', 0, 7);
	// the synthetic `export default` of TypeProps.vue maps to its top, and references reach it
	assert.ok((await references(tagHighlights, position)).includes('TypeProps:0:0 '));
	assert.deepStrictEqual(await rename(tagHighlights, position), [
		'1:7 TypeProps -> NEW',
		'7:15 TypeProps -> NEW',
		'7:3 TypeProps -> NEW',
		'9:2 TypeProps -> NEW',
	]);
});

test('CSS module classes rename from either side', async () => {
	const expected = ['1:21 foo -> NEW', '5:1 foo -> NEW'];
	assert.deepStrictEqual(await rename(cssModule, cssModule.at('$style.foo', 0, 7)), expected);
	assert.deepStrictEqual(await rename(cssModule, cssModule.at('.foo', 0, 1)), expected);
	assert.deepStrictEqual(await definition(cssModule, cssModule.at('$style.foo', 0, 7)), ['5:1 foo']);
});

for (
	const [_, use, offset, rule, [template, style]] of [
		['scoped', 'class="scoped-name', 7, '.scoped-name', ['1:13 scoped-name', '5:1 scoped-name']],
		['CSS module', `$style['module-name`, 8, '.module-name', ['1:42 module-name', '9:1 module-name']],
	] as const
) {
	test(`${_} class names that are not identifiers link the template and the style block`, async () => {
		const fromTemplate = styleClassNames.at(use, 0, offset);
		const fromStyle = styleClassNames.at(rule, 0, 1);
		const renamed = [`${template} -> NEW`, `${style} -> NEW`];
		assert.deepStrictEqual(await rename(styleClassNames, fromTemplate), renamed);
		assert.deepStrictEqual(await rename(styleClassNames, fromStyle), renamed);
		assert.deepStrictEqual(await references(styleClassNames, fromStyle), [template, style]);
		assert.deepStrictEqual(await definition(styleClassNames, fromTemplate), [style]);
	});
}

// #3688
test('with `resolveStyleClassNames: true`, a class of a style that is not scoped links the template and the style block', async () => {
	const fromTemplate = unscopedClassNames.at('class="plain-name', 0, 7);
	assert.deepStrictEqual(await definition(unscopedClassNames, fromTemplate), ['4:1 plain-name']);
});

test('<style module src> imports the src, which types $style', async () => {
	const definitionFiles = async (position: ReturnType<LspDocument['at']>) => {
		const locations: any[] = await server.request('textDocument/definition', {
			textDocument: { uri: cssModuleSrc.uri },
			position,
		}) ?? [];
		return locations.map(location => {
			const uri: string = location.uri ?? location.targetUri;
			const { start } = location.range ?? location.targetSelectionRange;
			return `${decodeURIComponent(uri).split('/').pop()} ${start.line}:${start.character}`;
		});
	};
	assert.deepStrictEqual(await definitionFiles(cssModuleSrc.at('./CssModuleSrc.module.css', 0, 2)), [
		'CssModuleSrc.module.d.css.ts 0:0',
	]);
	assert.deepStrictEqual(await definitionFiles(cssModuleSrc.at('$style.a', 0, 7)), [
		'CssModuleSrc.module.d.css.ts 1:1',
	]);
});

test('runtime props link the declaration and the parent usages like type-based props', async () => {
	assert.deepStrictEqual(await references(typeProps, typeProps.at('aaaBbb')), [
		'1:14 aaaBbb',
		'PropsParent:3:13 aaa-bbb',
		'PropsParent:4:13 aaaBbb',
	]);
	assert.deepStrictEqual(await references(runtimeProps, runtimeProps.at('aaaBbb')), [
		'1:14 aaaBbb',
		'PropsParent:1:16 aaa-bbb',
		'PropsParent:2:16 aaaBbb',
	]);
	assert.deepStrictEqual(await references(propsParent, propsParent.at(':aaaBbb', 0, 1)), [
		'1:16 aaa-bbb',
		'2:16 aaaBbb',
		'RuntimeProps:1:14 aaaBbb',
	]);
	assert.deepStrictEqual(await definition(propsParent, propsParent.at(':aaa-bbb', 0, 1)), ['RuntimeProps:1:14 aaaBbb']);
	assert.deepStrictEqual(await definition(propsParent, propsParent.at(':aaaBbb', 0, 1)), ['RuntimeProps:1:14 aaaBbb']);
	// The kebab-case usage is an atom (renaming it would need a case conversion), so it is left out.
	assert.deepStrictEqual(await rename(typeProps, typeProps.at('aaaBbb')), [
		'1:14 aaaBbb -> NEW',
		'PropsParent:4:13 aaaBbb -> NEW',
	]);
	assert.deepStrictEqual(await rename(runtimeProps, runtimeProps.at('aaaBbb')), [
		'1:14 aaaBbb -> NEW',
		'PropsParent:2:16 aaaBbb -> NEW',
	]);
});

test('a prop declared in kebab-case links the declaration and the parent usages in either form', async () => {
	const usages = ['1:14 ccc-ddd', '2:14 cccDdd', '3:13 ccc-ddd'];
	assert.deepStrictEqual(await references(kebabProps, kebabProps.at("'ccc-ddd'", 0, 1)), [
		'1:15 ccc-ddd',
		...usages.map(usage => `KebabPropsParent:${usage}`),
	]);
	// The camelized key of the usage is a property of its own for TypeScript, which leads to itself too.
	for (
		const [usage, self] of [[':ccc-ddd', '1:14 ccc-ddd'], [':cccDdd', '2:14 cccDdd'], [' ccc-ddd=', '3:13 ccc-ddd']]
	) {
		const position = kebabPropsParent.at(usage!, 0, 1);
		assert.deepStrictEqual(await definition(kebabPropsParent, position), [self, "KebabProps:1:14 'ccc-ddd'"]);
		assert.match(await hover(kebabPropsParent, position) ?? '', /^\(property\) .*: string/);
	}
	for (const usage of [':aaa-bbb', ':aaaBbb']) {
		const position = propsParent.at(usage, 0, 1);
		assert.match(await hover(propsParent, position) ?? '', /^\(property\) .*aaaBbb.*: string/);
	}
	// A rename edits the text it starts from, not the other form: a kebab-case usage is left out, as that of a camelCase
	// prop is.
	assert.deepStrictEqual(await rename(kebabProps, kebabProps.at("'ccc-ddd'", 0, 1)), ['1:15 ccc-ddd -> NEW']);
	for (const usage of [':ccc-ddd', ' ccc-ddd=']) {
		assert.deepStrictEqual(await rename(kebabPropsParent, kebabPropsParent.at(usage, 0, 1)), []);
	}
	assert.deepStrictEqual(await rename(kebabPropsParent, kebabPropsParent.at(':cccDdd', 0, 1)), [
		'2:14 cccDdd -> NEW',
	]);
	assert.deepStrictEqual(await rename(propsParent, propsParent.at(':aaa-bbb', 0, 1)), []);
});

test('event props link the declaration and the parent listeners', async () => {
	const usages = ['1:14 onFooBar', 'EventPropsParent:1:14 foo-bar', 'EventPropsParent:2:14 fooBar'];
	assert.deepStrictEqual(await references(eventProps, eventProps.at('onFooBar')), usages);
	assert.deepStrictEqual(await references(eventPropsParent, eventPropsParent.at('@foo-bar', 0, 1)), [
		'1:14 foo-bar',
		'2:14 fooBar',
		'EventProps:1:14 onFooBar',
	]);
	assert.deepStrictEqual(await definition(eventPropsParent, eventPropsParent.at('@fooBar', 0, 1)), [
		'EventProps:1:14 onFooBar',
	]);
});

test('type-based defineEmits link the declaration and the parent listeners', async () => {
	assert.deepStrictEqual(await references(typeEmits, typeEmits.at('fooBar')), [
		'1:14 fooBar',
		'EmitsParent:1:13 foo-bar',
		'EmitsParent:2:13 fooBar',
	]);
	assert.deepStrictEqual(await references(emitsParent, emitsParent.at('@foo-bar', 0, 1)), [
		'1:13 foo-bar',
		'2:13 fooBar',
		'TypeEmits:1:14 fooBar',
	]);
	assert.deepStrictEqual(await definition(emitsParent, emitsParent.at('@foo-bar', 0, 1)), [
		'TypeEmits:1:14 fooBar',
	]);
	assert.deepStrictEqual(await definition(emitsParent, emitsParent.at('@fooBar', 0, 1)), [
		'TypeEmits:1:14 fooBar',
	]);
	// a name that the template writes in kebab case is left, as that of a prop is
	assert.deepStrictEqual(await rename(typeEmits, typeEmits.at('fooBar')), [
		'1:14 fooBar -> NEW',
		'EmitsParent:2:13 fooBar -> NEW',
	]);
});

test('listeners link the events that a component declares by properties, and no others', async () => {
	const usage = (tag: string) => emitsForms.at(`<${tag} @foo-bar`, 0, tag.length + 4);
	assert.deepStrictEqual(await definition(emitsForms, usage('Kebab')), ["12:2 'foo-bar'"]);
	assert.deepStrictEqual(await definition(emitsForms, emitsForms.at('@update:', 0, 1)), ["13:2 'update:fooBar'"]);
	// the names of an array are equal strings, not properties
	for (const [tag, line] of [['Names', 3], ['OtherNames', 4]] as const) {
		assert.deepStrictEqual(await definition(emitsForms, usage(tag)), []);
		assert.deepStrictEqual(await references(emitsForms, usage(tag)), [`${line}:${tag.length + 4} foo-bar`]);
	}
});

test('defineModel names link to the parent v-model arguments', async () => {
	const usages = ['1:16 fooBar', '2:16 foo-bar', 'Model:1:36 fooBar'];
	assert.deepStrictEqual(await references(modelParent, modelParent.at(':fooBar', 0, 1)), usages);
	assert.deepStrictEqual(await references(model, model.at("'fooBar'", 0, 1)), [
		'1:36 fooBar',
		'ModelParent:1:16 fooBar',
		'ModelParent:2:16 foo-bar',
	]);
	assert.deepStrictEqual(await definition(modelParent, modelParent.at(':fooBar', 0, 1)), ["Model:1:35 'fooBar'"]);
	assert.deepStrictEqual(await definition(modelParent, modelParent.at(':foo-bar', 0, 1)), ["Model:1:35 'fooBar'"]);
	assert.deepStrictEqual(await rename(modelParent, modelParent.at(':fooBar', 0, 1)), [
		'1:16 fooBar -> NEW',
		'Model:1:36 fooBar -> NEW',
	]);
	// The default model prop is synthesized as `modelValue` with no source token to map back to.
	assert.deepStrictEqual(await definition(modelParent, modelParent.at('v-model=', 0, 2)), []);
	// the name declares the update event too, for a definition only: the references of the name above stay the prop's
	for (const listener of ['@update:foo-bar', '@update:fooBar']) {
		assert.deepStrictEqual(await definition(modelParent, modelParent.at(listener, 0, 1)), ["Model:1:35 'fooBar'"]);
	}
});

test('kebab-case defineModel names link to the parent v-model arguments', async () => {
	const usages = ['1:21 foo-bar', '2:21 fooBar', "ModelKebab:1:35 'foo-bar'"];
	assert.deepStrictEqual(await references(modelKebabParent, modelKebabParent.at(':fooBar', 0, 1)), usages);
	assert.deepStrictEqual(await references(modelKebab, modelKebab.at("'foo-bar'", 0, 1)), [
		"1:35 'foo-bar'",
		'ModelKebabParent:1:21 foo-bar',
		'ModelKebabParent:2:21 fooBar',
	]);
	assert.deepStrictEqual(await definition(modelKebabParent, modelKebabParent.at(':foo-bar', 0, 1)), [
		"ModelKebab:1:35 'foo-bar'",
	]);
	assert.deepStrictEqual(await definition(modelKebabParent, modelKebabParent.at(':fooBar', 0, 1)), [
		"ModelKebab:1:35 'foo-bar'",
	]);
});

test('local directives link the setup binding and the template usages', async () => {
	const usages = ['1:6 v-my-dir', '5:6 vMyDir'];
	assert.deepStrictEqual(await references(localDirective, localDirective.at('vMyDir')), usages);
	assert.deepStrictEqual(await references(localDirective, localDirective.at('v-my-dir')), usages);
	assert.deepStrictEqual(await definition(localDirective, localDirective.at('v-my-dir')), ['5:6 vMyDir']);
});

test('directives of the directives option link their keys and the template usages', async () => {
	assert.deepStrictEqual(await references(optionsDirective, optionsDirective.at('v-my-dir')), [
		'1:6 v-my-dir',
		'7:15 myDir',
	]);
	assert.deepStrictEqual(await references(optionsDirective, optionsDirective.at('{ myDir', 0, 2)), [
		'1:6 v-my-dir',
		'5:6 myDir',
		'7:15 myDir',
	]);
	assert.deepStrictEqual(await references(optionsDirective, optionsDirective.at('Focus:')), [
		'1:15 v-focus',
		'7:22 Focus',
	]);
	assert.deepStrictEqual(await definition(optionsDirective, optionsDirective.at('v-my-dir')), ['7:15 myDir']);
	assert.deepStrictEqual(await definition(optionsDirective, optionsDirective.at('v-focus')), ['7:22 Focus']);
});

test('directives of the directives option link their quoted keys and the template usages', async () => {
	assert.deepStrictEqual(await references(optionsDirectiveKeys, optionsDirectiveKeys.at('v-kebab-dir')), [
		'1:6 v-kebab-dir',
		'7:16 kebab-dir',
	]);
	assert.deepStrictEqual(await definition(optionsDirectiveKeys, optionsDirectiveKeys.at('v-kebab-dir')), [
		"7:15 'kebab-dir'",
	]);
});

test('directives that a spread of the directives option registers link their keys and the template usages', async () => {
	assert.deepStrictEqual(await definition(optionsDirectiveKeys, optionsDirectiveKeys.at('v-spread-dir')), [
		'5:17 spreadDir',
	]);
	assert.deepStrictEqual(await references(optionsDirectiveKeys, optionsDirectiveKeys.at('spreadDir:')), [
		'1:18 v-spread-dir',
		'5:17 spreadDir',
	]);
});

test('an escaped macro call does not redeclare an imported macro', async () => {
	const report = await server.request('textDocument/diagnostic', {
		textDocument: { uri: escapedIdentifiers.uri },
	});
	assert.deepStrictEqual(report.items, []);
});

test('completes names inside an escaped identifier', async () => {
	const items = await completionItems(escapedIdentifiers, escapedIdentifiers.at('co\\u006cor', 0, 2));
	assert.ok(items.some(item => item.label === 'color'));
});

test('an unnamed macro call at the start of its statement links like any call', async () => {
	const call = unnamedProps.at('defineProps');
	assert.deepStrictEqual(await references(unnamedProps, call), ['1:0 defineProps']);
	assert.deepStrictEqual(await highlights(unnamedProps, call), ['1:0 defineProps']);
});

test('completions in a wholly empty block import into the block', async () => {
	assert.deepStrictEqual(await refImportEdits(emptySetup, emptySetup.at('></script>', 0, 1)), ['0:24']);
	assert.deepStrictEqual(await refImportEdits(emptyScript, emptyScript.at('></script>', 0, 1)), ['0:18']);
});

test('completions in a wholly empty block of a component with a template import into the block', async () => {
	assert.deepStrictEqual(await refImportEdits(emptySetupTemplate, emptySetupTemplate.at('></script>', 0, 1)), ['0:24']);
});

test('an empty script setup beside a script, which Vue drops, completes as the script setup that it becomes', async () => {
	const position = emptySetupBesideScript.at('<script setup lang="ts">\n', 0, '<script setup lang="ts">\n'.length);
	assert.ok((await completionItems(emptySetupBesideScript, position)).some(item => item.label === 'message'));
	// among the code of the scripts, where `<script setup>` sees it
	assert.deepStrictEqual(await refImportEdits(emptySetupBesideScript, position), ['0:18']);
});

// an editor adds up the folds of its servers
test('the Vue language server folds the code of the script blocks, and TypeScript gives no fold', async () => {
	assert.deepStrictEqual(
		await server.request('textDocument/foldingRange', { textDocument: { uri: folding.uri } }),
		[],
	);
});

test('the selection grows and shrinks through the code of the script blocks', async () => {
	const ranges = async (text: string) => {
		const [selection] = await server.request('textDocument/selectionRange', {
			textDocument: { uri: folding.uri },
			positions: [folding.at(text)],
		}) ?? [];
		const result: string[] = [];
		for (let range = selection; range; range = range.parent) {
			const { start, end } = range.range;
			result.push(`${start.line}:${start.character}-${end.line}:${end.character}`);
		}
		return result;
	};
	// the name, the statement, the body, the method, the list of methods, the option, and the content of the options
	assert.deepStrictEqual(await ranges('a;'), [
		'4:10-4:11',
		'4:3-4:12',
		'3:19-5:3',
		'3:2-5:3',
		'2:10-6:2',
		'2:1-6:2',
		'1:15-7:1',
	]);
	assert.deepStrictEqual(await ranges('a) {\n\t\treturn'), [
		'12:5-12:6',
		'12:1-14:2',
		'11:24-15:1',
		'11:0-15:1',
	]);
});

test('TypeScript closes the JSX tags of the script blocks', async () => {
	const closeTag = async (code: string, lang = 'tsx') => {
		const offset = code.indexOf('|');
		const uri = pathToFileURL(path.join(workspace, 'JsxClosingTag.vue')).toString();
		const text = `<script setup lang="${lang}">\n${code.replace('|', '')}\n</script>\n`;
		server.notify('textDocument/didOpen', { textDocument: { uri, languageId: 'vue', version: 1, text } });
		const result = await server.request('textDocument/_vs_onAutoInsert', {
			_vs_textDocument: { uri },
			_vs_position: { line: 1, character: offset },
			_vs_ch: '>',
		});
		server.notify('textDocument/didClose', { textDocument: { uri } });
		return result?._vs_textEdit.newText;
	};
	assert.strictEqual(await closeTag('const a = <div>|;'), '$0</div>');
	assert.strictEqual(await closeTag('const a = <div>|;', 'jsx'), '$0</div>');
	assert.strictEqual(await closeTag('const a = <>|;'), '$0</>');
	assert.strictEqual(await closeTag('const a = <p a={1 > 0} b="a>b">|;'), '$0</p>');
	assert.strictEqual(await closeTag('const a = <p a={1 >| 0}></p>;'), undefined);
	assert.strictEqual(await closeTag('const a = <div>|</div>;'), undefined);
	assert.strictEqual(await closeTag('const a = <T,>|(b: T) => b;'), undefined);
	assert.strictEqual(await closeTag('const a = 1 < 2 >| 3;'), undefined);
	assert.strictEqual(await closeTag('const a = () =>| 1;'), undefined);
});

test('narrowed bindings retain script definitions and rename links', async () => {
	const variable = templateNarrowing.at('const maybe', 0, 6);
	const usage = templateNarrowing.at('maybe.toUpperCase');
	assert.deepStrictEqual(await definition(templateNarrowing, usage), ['3:6 maybe']);
	const style = templateNarrowing.at('v-bind(maybe)', 0, 7);
	assert.deepStrictEqual(await definition(templateNarrowing, style), ['3:6 maybe']);
	assert.deepStrictEqual(await references(templateNarrowing, variable), [
		'11:20 maybe',
		'3:6 maybe',
		'7:12 maybe',
		'7:22 maybe',
	]);
	const edits = ['11:20 maybe -> NEW', '3:6 maybe -> NEW', '7:12 maybe -> NEW', '7:22 maybe -> NEW'];
	assert.deepStrictEqual(await rename(templateNarrowing, variable), edits);
	assert.deepStrictEqual(await rename(templateNarrowing, usage), edits);
	assert.deepStrictEqual(await rename(templateNarrowing, style), edits);
});

// The template of a component with an `expose` option reads a copy of the options without it (#6434), which links
// the members to the block as the options of a component without the option do.
test('the members of a component with an expose option link the template and the script', async () => {
	for (const [usage, declaration] of [['1:7 shown', '13:11 shown'], ['1:19 hidden', '13:18 hidden']]) {
		const name = usage!.split(' ')[1]!;
		const inTemplate = expose.at(`{{ ${name}`, 0, 4);
		assert.deepStrictEqual(await references(expose, inTemplate), [declaration, usage]);
		assert.deepStrictEqual(await definition(expose, inTemplate), [declaration]);
		assert.deepStrictEqual(await rename(expose, inTemplate), [`${declaration} -> NEW: ${name}`, `${usage} -> NEW`]);
	}
	assert.deepStrictEqual(await references(expose, expose.at('{ count:', 0, 2)), ['1:32 count', '9:16 count']);
	assert.deepStrictEqual(await rename(expose, expose.at('{ count:', 0, 2)), ['1:32 count -> NEW', '9:16 count -> NEW']);
});

// The template of a component that only `<script>` declares reads the component that the block exports, and the
// options of that component read the slots of the template: neither is in the initializer of what the other reads, so
// that the type of a prop is the same whether TypeScript is asked for the template or for the export first. The document
// is opened here: the place in the template is the first of the file that TypeScript is asked for.
test('a required prop of the options is not optional where the template is asked before the export', async () => {
	optionsRequiredProp.open(server);
	const inTemplate = optionsRequiredProp.at('{{ msg', 0, 4);
	assert.match(await hover(optionsRequiredProp, inTemplate) ?? '', /^\(property\) msg: string\W*$/);
});

// The generated code writes the type parameters of a generic component three times; the attribute maps to those that
// the code of setup reads.
test('the type parameters of the `generic` attribute link the attribute and the code of setup', async () => {
	const declaration = generic.at('generic="T', 0, 9);
	const use = generic.at('first: T', 0, 7);
	const all = ['0:33 T', '0:55 T', '1:34 T', '2:13 T'];

	assert.deepStrictEqual(await references(generic, declaration), all);
	assert.deepStrictEqual(await references(generic, use), all);
	assert.deepStrictEqual(await definition(generic, use), ['0:33 T']);
	assert.deepStrictEqual(await rename(generic, use), all.map(location => `${location} -> NEW`));
	assert.deepStrictEqual(await rename(generic, declaration), all.map(location => `${location} -> NEW`));
	const hover: { contents: { value: string } } = await server.request('textDocument/hover', {
		textDocument: { uri: generic.uri },
		position: declaration,
	});
	assert.match(hover.contents.value, /^\(type parameter\) T extends string in /);
});

// The dynamic argument of `v-bind` is an expression like the one of `v-on` or of a directive, not the name of a prop.
test('the dynamic argument of v-bind completes as an expression', async () => {
	const completion: any = await server.request('textDocument/completion', {
		textDocument: { uri: dynamicArgument.uri },
		position: dynamicArgument.at('[mission.', 0, '[mission.'.length),
	});
	const labels = (Array.isArray(completion) ? completion : completion?.items ?? []).map((item: any) => item.label);
	assert.deepStrictEqual(labels, ['crew']);
});

// A `v-for` whose source is not written yet completes at the source, as an empty expression does, and its aliases are
// in scope; `in` without the space after it is still the word being typed.
test('the source of a v-for being written completes as an expression', async () => {
	const labelsAt = async (search: string) => {
		const completion: any = await server.request('textDocument/completion', {
			textDocument: { uri: vForSource.uri },
			position: vForSource.at(search, 0, search.length),
		});
		return (Array.isArray(completion) ? completion : completion?.items ?? []).map((item: any) => item.label);
	};
	for (const search of ['"item in ', '"(item, i) of ', '"{ length } in ']) {
		assert.ok((await labelsAt(search)).includes('mission'), search);
	}
	assert.ok(!(await labelsAt('"item in"')).includes('mission'));
});

// The export that is being typed has no expression to give to the setup of the component. The file has its code all the
// same, and the export is that of the component, so that the files that import it have it too.
test('a default export without an expression beside a setup completes, and reports only the expression', async () => {
	const report: { items: { range: any; code: number }[] } = await server.request('textDocument/diagnostic', {
		textDocument: { uri: unfinishedExport.uri },
	});
	assert.deepStrictEqual(
		report.items.map(diagnostic => `${unfinishedExport.describe(diagnostic.range)}: ${diagnostic.code}`),
		['3:0 : 1109'],
	);
	const completion = async (search: string, delta: number) =>
		(await completionItems(unfinishedExport, unfinishedExport.at(search, 0, delta))).map(item => item.label);
	assert.ok((await completion('export default ', 'export default '.length)).includes('options'));
	assert.ok((await completion('{{ ', '{{ '.length)).includes('count'));
});

// TypeScript lists what is in the scope of the user's code: of the generated code, what its one scope gives, which
// the default export reads in a statement of its own, and the value of `defineExpose`, whose type is that at the place
// of the call. What a macro without a name returns is not listed, nor the global that holds the helpers: the alias of
// its name at module scope has no value.
test('the script block completes few names of the generated code', async () => {
	for (
		const [doc, macro, names] of [
			[vForSource, 'defineProps', ['__VLS_handle']],
			[unnamedMacros, 'defineEmits', ['__VLS_handle']],
			[macroTemplateRef, 'defineSlots', ['__VLS_exposed', '__VLS_handle']],
			// its setup is a function, where the scope has the name that the function has outside
			[generic, 'defineProps', ['__VLS_handle']],
		] as const
	) {
		const labels = (await completionItems(doc, doc.at('</script>'))).map(item => item.label);
		assert.ok(labels.includes(macro));
		assert.deepStrictEqual(labels.filter(label => label.startsWith('__VLS_')).sort(), names);
	}
});

// Every file of the project gets the global ones, as the completions of a plain `.ts` file do.
test('a type completes few names of the generated code', async () => {
	const completion: any = await server.request('textDocument/completion', {
		textDocument: { uri: typeProps.uri },
		position: typeProps.at('string'),
	});
	const labels: string[] = (Array.isArray(completion) ? completion : completion?.items ?? []).map((item: any) =>
		item.label
	);
	assert.ok(labels.includes('Partial'));
	assert.deepStrictEqual(labels.filter(label => label.startsWith('__VLS_')).sort(), [
		// the one that published declaration files name
		'__VLS_PrettifyGlobal',
		// of the file itself: what `defineProps` is given
		'__VLS_Props',
		'__VLS_helpers',
	]);
});

// A type that an expression of the template writes is in the template function, which is in the scope of the generated
// code: of the generated code, it completes what the scope of the user's code has (the alias of the type argument of
// a macro, the alias of the export) and no type that the template function or that scope declares.
test('a type in the template completes no name that the template function declares', async () => {
	const completion: any = await server.request('textDocument/completion', {
		textDocument: { uri: templateType.uri },
		position: templateType.at('string)'),
	});
	const labels: string[] = (Array.isArray(completion) ? completion : completion?.items ?? []).map((item: any) =>
		item.label
	);
	assert.ok(labels.includes('Partial'));
	assert.deepStrictEqual(labels.filter(label => label.startsWith('__VLS_')).sort(), [
		'__VLS_PrettifyGlobal',
		'__VLS_Props',
		'__VLS_helpers',
	]);
});

// The unwritten source is the one error of the directive: its aliases are declared for the children.
test('a v-for without a source reports the source only', async () => {
	const report: { items: { range: any; code: number }[] } = await server.request('textDocument/diagnostic', {
		textDocument: { uri: vForSource.uri },
	});
	assert.deepStrictEqual(
		report.items.map(diagnostic => `${vForSource.describe(diagnostic.range)}: ${diagnostic.code}`).sort(),
		['5:20 : 1003', '6:25 : 1003', '7:26 : 1003'],
	);
});

// A name that an expression misses is reported where TypeScript expects it, after the blanks and comments that end the
// expression, not at the start of the file or on the name of the attribute.
test('a missing name after blanks reports at the end of the blanks', async () => {
	const report: { items: { range: any; code: number }[] } = await server.request('textDocument/diagnostic', {
		textDocument: { uri: blankExpression.uri },
	});
	assert.deepStrictEqual(
		report.items.map(diagnostic => `${blankExpression.describe(diagnostic.range)}: ${diagnostic.code}`).sort(),
		['5:13 : 1003', '6:12 : 1003', '7:15 : 1003', '8:26 : 1003'],
	);
});

// Vue renders an interpolation of blanks as nothing: it is no error, and it still completes like an access being typed.
test('a blank interpolation reports nothing', async () => {
	const report: { items: unknown[] } = await server.request('textDocument/diagnostic', {
		textDocument: { uri: blankInterpolation.uri },
	});
	assert.deepStrictEqual(report.items, []);
});

// A name being typed after blanks is the name the expression misses, wherever the cursor is in the blanks: the list is
// the one of the template scope, with the locals of a `v-for` or slot around it, and there is nothing to hover.
// (The scope lists the names the template references.)
test('the blanks before a missing name complete the names of the template scope', async () => {
	const own = ['SlotsChild', 'count', 'handle', 'item', 'slotProps'];
	const cases: [search: string, deltas: number[], names: string[]][] = [
		['{{ }}', [2, 3], ['SlotsChild', 'count', 'handle']],
		['{{   }}', [2, 3, 4, 5], ['SlotsChild', 'count', 'handle']],
		['{{\n\t}}', [2, 3, 4], ['SlotsChild', 'count', 'handle']],
		[':title=" "', [8, 9], ['SlotsChild', 'count', 'handle']],
		['v-if=" "', [6, 7], ['SlotsChild', 'count', 'handle']],
		['{{ count + }}', [10, 11], ['SlotsChild', 'count', 'handle']],
		['"item">{{ }}', [9, 10], ['SlotsChild', 'count', 'handle', 'item']],
		['{{ item + }}', [9, 10], ['SlotsChild', 'count', 'handle', 'item']],
		// the source of a `v-for` is read outside of the loop
		['item in   "', [10], ['SlotsChild', 'count', 'handle']],
		['slotProps">{{ }}', [13, 14], ['SlotsChild', 'count', 'handle', 'slotProps']],
	];
	const results: string[] = [];
	const expected: string[] = [];
	for (const [search, deltas, names] of cases) {
		for (const delta of deltas) {
			const position = blankCompletion.at(search, 0, delta);
			const completion: any = await server.request('textDocument/completion', {
				textDocument: { uri: blankCompletion.uri },
				position,
			});
			const labels: string[] = (Array.isArray(completion) ? completion : completion?.items ?? []).map((
				item: any,
			) => item.label);
			const hover: any = await server.request('textDocument/hover', {
				textDocument: { uri: blankCompletion.uri },
				position,
			});
			results.push(
				`${search}@${delta}: ${labels.filter(label => own.includes(label)).sort().join(',')}`
					+ ` ours=${labels.filter(label => label.startsWith('__VLS_')).length} hover=${!!hover}`,
			);
			expected.push(`${search}@${delta}: ${names.join(',')} ours=0 hover=false`);
		}
	}
	assert.deepStrictEqual(results, expected);
});

// Where an inline handler starts a statement, at the start of its code and after a statement that ends, the list is the
// one of the template scope and `$event`, as for an expression being typed; there is nothing to report or hover.
test('an inline handler completes the names of the template scope where a statement starts', async () => {
	const own = ['$event', 'SlotsChild', 'UnfinishedExpressionChild', 'count', 'handle', 'item'];
	const names = ['$event', 'SlotsChild', 'UnfinishedExpressionChild', 'count', 'handle'];
	const cases: [search: string, deltas: number[], names: string[]][] = [
		['@click=""', [8], names],
		['@click="   "', [8, 9, 11], names],
		['@click="handle(); "', [17, 18], names],
		['@click="/* c"', [8], names],
		['@click="// c"', [8], names],
		['v-on:click.stop=""', [17], names],
		['@update:opts=""', [14], names],
		['{{ item }}<button @click=""', [26], [...names, 'item']],
	];
	const results: string[] = [];
	const expected: string[] = [];
	for (const [search, deltas, names] of cases) {
		for (const delta of deltas) {
			const position = emptyHandler.at(search, 0, delta);
			const completion: any = await server.request('textDocument/completion', {
				textDocument: { uri: emptyHandler.uri },
				position,
			});
			const labels: string[] = (Array.isArray(completion) ? completion : completion?.items ?? []).map((
				item: any,
			) => item.label);
			const hover: any = await server.request('textDocument/hover', {
				textDocument: { uri: emptyHandler.uri },
				position,
			});
			results.push(
				`${search}@${delta}: ${labels.filter(label => own.includes(label)).sort().join(',')}`
					+ ` ours=${labels.filter(label => label.startsWith('__VLS_')).length} hover=${!!hover}`,
			);
			expected.push(`${search}@${delta}: ${names.join(',')} ours=0 hover=false`);
		}
	}
	assert.deepStrictEqual(results, expected);
	const report: { items: unknown[] } = await server.request('textDocument/diagnostic', {
		textDocument: { uri: emptyHandler.uri },
	});
	assert.deepStrictEqual(report.items.map((diagnostic: any) => emptyHandler.describe(diagnostic.range)), [
		'16:27 h',
	]);
});

// Vue takes a path as the handler itself, which is given no `$event`: the path is an error. It is also how a statement
// starts while it is typed, which has the `$event`, so that the members complete, by a copy that reports nothing.
test('a path from $event completes the members of the event and reports $event once', async () => {
	const labels: Record<string, string[]> = {};
	for (
		const search of [
			'"$event.',
			'"$event.pre',
			'target?.',
			'HTMLAnchorElement).',
			'@change="$event.',
			'$event.al',
			`['']" @click="$event.`,
			'() => $event.',
			'"$event. ',
		]
	) {
		labels[search] = (await completionItems(eventPath, eventPath.at(search, 0, search.length)))
			.map(item => item.label)
			.filter(label => ['addEventListener', 'alpha', 'at', 'beta', 'href', 'preventDefault'].includes(label));
	}
	assert.deepStrictEqual(labels, {
		'"$event.': ['preventDefault'],
		'"$event.pre': ['preventDefault'],
		'target?.': ['addEventListener'],
		'HTMLAnchorElement).': ['addEventListener', 'href'],
		'@change="$event.': ['alpha', 'beta'],
		'$event.al': ['alpha', 'beta'],
		// the `$event` of the `v-for`
		[`['']" @click="$event.`]: ['at'],
		// a function is the handler whatever follows
		'() => $event.': [],
		// after a blank, which is where the name is missing too
		'"$event. ': ['preventDefault'],
	});
	const report: { items: { range: any; code: number }[] } = await server.request('textDocument/diagnostic', {
		textDocument: { uri: eventPath.uri },
	});
	assert.deepStrictEqual(
		report.items.map(diagnostic => `${eventPath.describe(diagnostic.range)}: ${diagnostic.code}`).sort(),
		[
			'10:13 $event: 2339',
			'10:49 : 1003',
			'11:17 $event: 2339',
			'11:24 : 1003',
			'12:17 $event: 2339',
			'13:42 : 1003',
			'14:18 $event: 2339',
			'14:25 : 1003',
			'15:12 $event: 2339',
			'15:20 : 1003',
			'7:12 $event: 2339',
			'7:19 : 1003',
			'8:12 $event: 2339',
			'9:12 $event: 2339',
			'9:27 : 1003',
		],
	);
});

/** What `request` gives from each of `starts`, each place with the name of its file. */
async function fromEach(
	starts: [LspDocument, ReturnType<LspDocument['at']>][],
	request: (doc: LspDocument, position: ReturnType<LspDocument['at']>) => Promise<string[]>,
) {
	const all: string[][] = [];
	for (const [doc, position] of starts) {
		const name = path.basename(doc.fileName, '.vue');
		all.push((await request(doc, position)).map(text => /^\d/.test(text) ? `${name}:${text}` : text).sort());
	}
	return all;
}

// The type argument of a macro is moved into an alias, which the call and the generated code read: a copy of it would
// give each member of the type a second declaration, whose references are not those of the first.
test('a member of the type of a macro has the same references and renames from its declaration, the template and a parent', async () => {
	const cases: [starts: [LspDocument, ReturnType<LspDocument['at']>][], places: string[]][] = [
		[
			[
				[macroTypeLiteral, macroTypeLiteral.at('literal?')],
				[macroTypeLiteral, macroTypeLiteral.at('props.literal', 0, 6)],
				[macroTypeLiteral, macroTypeLiteral.at('{{ literal', 0, 3)],
				[macroTypesParent, macroTypesParent.at('literal=')],
			],
			[
				'MacroTypeLiteral:1:28 literal',
				'MacroTypeLiteral:2:6 literal',
				'MacroTypeLiteral:5:13 literal',
				'MacroTypesParent:12:19 literal',
			],
		],
		[
			[
				[macroTypeLocal, macroTypeLocal.at('local?')],
				[macroTypeLocal, macroTypeLocal.at('local: renamed')],
				[macroTypeLocal, macroTypeLocal.at('{{ local', 0, 3)],
				[macroTypesParent, macroTypesParent.at('local=')],
			],
			[
				'MacroTypeLocal:11:13 local',
				'MacroTypeLocal:6:1 local',
				'MacroTypeLocal:8:8 local',
				'MacroTypesParent:13:17 local',
			],
		],
		[
			[
				[macroTypes, macroTypes.at('imported')],
				[macroTypeImported, macroTypeImported.at('{{ imported', 0, 3)],
				[macroTypesParent, macroTypesParent.at('imported=')],
			],
			['MacroTypeImported:5:13 imported', 'MacroTypesParent:14:20 imported', 'macroTypes.ts:1:1 imported'],
		],
	];
	for (const [starts, places] of cases) {
		assert.deepStrictEqual(await fromEach(starts, references), starts.map(() => places));
		assert.deepStrictEqual(await fromEach(starts, rename), starts.map(() => places.map(place => `${place} -> NEW`)));
	}
});

// The generated code calls a macro without a name again, in its scope: what the user's code reads of the props and what
// the template reads are the members of one of the calls.
test('a prop of a macro without a name has the same references from each place', async () => {
	const cases: [starts: [LspDocument, ReturnType<LspDocument['at']>][], places: string[]][] = [
		[
			[
				[unnamedMacros, unnamedMacros.at('size: 1')],
				[unnamedMacros, unnamedMacros.at('props.size', 0, 6)],
				[unnamedMacros, unnamedMacros.at('$props.size', 0, 7)],
			],
			['UnnamedMacros:1:49 size', 'UnnamedMacros:2:60 size', 'UnnamedMacros:7:63 size'],
		],
		[
			[
				[destructuredMacro, destructuredMacro.at('size: {')],
				[destructuredMacro, destructuredMacro.at('$props.size', 0, 7)],
			],
			['DestructuredMacro:1:31 size', 'DestructuredMacro:1:8 size', 'DestructuredMacro:4:27 size'],
		],
	];
	for (const [starts, places] of cases) {
		assert.deepStrictEqual(await fromEach(starts, references), starts.map(() => places));
	}
});

// The type of the ref is one that the generated code gives, whose own type must not depend on the type argument, nor on
// the exposed value: each would be `any` for itself (TS7022).
test('the type of a macro and the exposed value read a template ref', async () => {
	const hoverText = async (doc: LspDocument, position: ReturnType<LspDocument['at']>) =>
		JSON.stringify(
			(await server.request('textDocument/hover', { textDocument: { uri: doc.uri }, position }) as any)?.contents,
		);
	assert.match(await hoverText(macroTemplateRef, macroTemplateRef.at('root }')), /ShallowRef<HTMLDivElement \| null/);
	assert.match(await hoverText(macroTemplateRef, macroTemplateRef.at('root,')), /ShallowRef<HTMLDivElement \| null/);
	assert.match(await hoverText(macroTypesParent, macroTypesParent.at('.root', 0, 1)), /HTMLDivElement \| null/);
	assert.match(await hoverText(macroTypesParent, macroTypesParent.at('.later', 0, 1)), /later: number/);
	// one place, and not the shorthand property itself too
	assert.deepStrictEqual(await definition(macroTemplateRef, macroTemplateRef.at('root,')), ['2:6 root']);
});
