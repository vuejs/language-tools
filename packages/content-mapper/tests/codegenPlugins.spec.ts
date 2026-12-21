import type { ElementNode } from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { useServiceScript } from '../lib/codegen/index.js';
import {
	type CodegenPlugin,
	loadCodegenPlugins,
	PluginSlice,
	type VueCodegenFile,
	type VueCodegenFilePlugin,
	type VueCodegenPlugin,
	type VueCodegenSlice,
	type VueCodegenWriter,
} from '../lib/codegen/plugin.js';
import { scriptFeatures } from '../lib/mappings/features.js';
import { resolveCodeOffsets } from '../lib/mappings/resolveCodeOffsets.js';
import { getDefaultCompilerOptions } from '../lib/options/compilerOptions.js';
import { SpanMapKind } from '../lib/protocol.js';
import { codeToString, type IRScript, type IRScriptSetup } from '../lib/types.js';
import { loadTypeScript } from '../lib/typescript/loadTypeScript.js';
import { createSnapshot, createSource, generate } from './utils.ts';

/** The plugin of `codegen`, loaded as the `codegen` export of an entry `name`. */
function plugin(codegen: VueCodegenPlugin, name = 'test-plugin'): CodegenPlugin {
	const { plugins: [loaded] } = loadCodegenPlugins(
		{ plugins: [{ name, config: {}, module: { codegen } }] } as never,
		process.cwd(),
	);
	return loaded!;
}

/** A plugin that rewrites the `<script setup>` of the file. */
function rewriteSetup(
	rewrite: (writer: VueCodegenWriter, block: IRScriptSetup, file: VueCodegenFile) => void,
	name?: string,
): CodegenPlugin {
	return plugin(file => ({ rewrite: ({ scriptSetup }) => rewrite(scriptSetup!, file.ir.scriptSetup!, file) }), name);
}

function generateWith(content: string, ...plugins: CodegenPlugin[]) {
	const result = generate('/Comp.vue', content, undefined, plugins);
	for (const { virtualStart, virtualEnd, originalStart, originalEnd, kind } of result.mappings) {
		if (kind === SpanMapKind.Verbatim) {
			assert.strictEqual(result.text.slice(virtualStart, virtualEnd), content.slice(originalStart, originalEnd));
		}
	}
	return result;
}

function rangeOf(block: IRScript | IRScriptSetup, text: string) {
	const start = block.content.indexOf(text);
	assert.ok(start >= 0);
	return { start, end: start + text.length };
}

/** The outermost node of the AST of `block` whose text, from its start without trivia, is `text`. */
function nodeAt(block: IRScript | IRScriptSetup, text: string) {
	const { start, end } = rangeOf(block, text);
	const find = (node: ts.Node): ts.Node | undefined =>
		node.getStart(block.ast) === start && node.end === end ? node : node.forEachChild(find);
	const node = block.ast.forEachChild(find);
	assert.notStrictEqual(node, undefined);
	return node!;
}

test('applies the rewrites of plugins, mapping the source ranges that they keep', () => {
	const content = `<script setup lang="ts">\nconst a = useFoo();\n</script>\n`;
	const { text, mappings } = generateWith(
		content,
		rewriteSetup((writer, block) => {
			const call = rangeOf(block, 'useFoo()');
			writer.insertBefore(call.start, 'wrap(');
			writer.insertAfter(call.end, ')');
			writer.insertAfter(call.end, ' as X');
		}),
	);
	assert.ok(text.includes('const a = wrap(useFoo()) as X;'));
	const copied = text.indexOf('useFoo()');
	assert.strictEqual(
		mappings.some(({ virtualStart, originalStart }) =>
			virtualStart === copied && originalStart === content.indexOf('useFoo()')
		),
		true,
	);
	const inserted = text.indexOf(' as X');
	assert.strictEqual(
		mappings.some(({ virtualStart, virtualEnd }) => virtualStart <= inserted && inserted < virtualEnd),
		false,
	);
});

test('rejects an edit of a plugin that is not valid for its block', () => {
	const content = `<script setup lang="ts">\nconst a = useFoo();\n</script>\n`;
	const edits: ((writer: VueCodegenWriter, block: IRScriptSetup, file: VueCodegenFile) => void)[] = [
		(writer, block) => writer.insertBefore(block.content.length + 1, 'x'),
		(writer, block) => writer.replace(0, block.content.length + 1, ''),
		writer => writer.replace(1, 1, ''),
		writer => writer.insertBefore(0, [{ text: 'x' }] as never),
		(writer, block) => writer.insertBefore(0, { source: block, start: 0, end: 1, data: {} } as never),
		(writer, block) => writer.cut(nodeAt(block, 'useFoo'), {} as never),
		(writer, block) => writer.cut(nodeAt(block, 'useFoo'), { data: { features: 0.5 } }),
		(writer, block) => writer.cut(nodeAt(block, 'useFoo'), { data: { features: 0 } }).render(),
		writer => writer.cut({ start: 0, end: 1 } as never, { data: { features: 0 } }),
		(writer, block) => writer.cut(block.ast, { data: { features: 0 } }),
		(writer, block, { ts }) =>
			writer.cut(ts.createSourceFile('/a.ts', block.content, 99).statements[0]!, { data: { features: 0 } }),
		writer => writer.insertBefore(0, { render() {} } as never),
	];
	for (const edit of edits) {
		assert.throws(
			() => generateWith(content, rewriteSetup(edit)),
			(error: Error) => error.message.includes(`'test-plugin'`),
		);
	}
	// the initializer that the parser gives for the missing expression, which has no char
	const missing = (writer: VueCodegenWriter, block: IRScriptSetup) => {
		const [statement] = block.ast.statements as readonly ts.Node[] as readonly ts.VariableStatement[];
		writer.cut(statement!.declarationList.declarations[0]!.initializer!, { data: { features: 0 } });
	};
	assert.throws(
		() => generateWith(`<script setup lang="ts">\nconst a = ;\n</script>\n`, rewriteSetup(missing)),
		(error: Error) => error.message.includes(`'test-plugin'`),
	);
});

test('gives no block and no writer for an empty script that Vue drops, and the code of the other script', () => {
	for (
		const [content, expected] of [
			[`<script lang="ts">\nuseFoo();\n</script>\n<script setup lang="ts">\n</script>\n`, 'script'],
			[`<script lang="ts">\n</script>\n<script setup lang="ts">\nuseFoo();\n</script>\n`, 'scriptSetup'],
			// the only script of a file is read when it is empty, too
			[`<script setup lang="ts">\n</script>\n`, 'scriptSetup'],
		] as const
	) {
		const { text } = generateWith(
			content,
			plugin(({ ir }) => ({
				rewrite(writers) {
					for (const key of ['script', 'scriptSetup'] as const) {
						assert.strictEqual(!!ir[key], key === expected);
						assert.strictEqual(!!writers[key], key === expected);
						writers[key]?.insertBefore(0, 'inserted;');
					}
				},
			})),
		);
		assert.strictEqual(text.split('inserted;').length, 2);
	}
});

test('exports what the plugins set, and rejects exports that are not valid', () => {
	const content = `<script setup lang="ts">\n/** Doc. */\nconst a = 1;\n</script>\n`;
	const { text } = generateWith(
		content,
		plugin(({ ir }) => ({
			exports: () => ({
				names: ['Foo'],
				docComment: { block: ir.scriptSetup!, ...rangeOf(ir.scriptSetup!, '/** Doc. */') },
			}),
		})),
	);
	assert.ok(text.includes('/** Doc. */\nconst Foo = '));
	const invalid: ((file: VueCodegenFile) => unknown)[] = [
		() => 1,
		() => ({ exports: 1 }),
		() => ({ generate: () => ({}) }),
		() => ({ exports: () => 1 }),
		() => ({ exports: () => ({ names: ['not a name'] }) }),
		() => ({ exports: () => ({ names: 'Foo' }) }),
		() => ({ exports: () => ({ default: 'no' }) }),
		() => ({ declarations: () => 'declare const x: 1' }),
		() => ({ componentOptions: () => [{ text: 'x' }] }),
		() => ({ fallthroughLink: () => [['x']] }),
		() => ({ generic: () => [['T']] }),
		() => ({ props: () => [['{ a?: 1 }']] }),
		() => ({ props: () => [{ defaults: 'D' }] }),
		() => ({ props: () => [{ type: ['{ a?: 1 }'], local: 'L' }] }),
		() => ({ props: () => [{ runtime: '{}', local: ['L'] }] }),
		() => ({ emits: () => [['{ a: [] }']] }),
		() => ({ emits: () => [{}] }),
		() => ({ emits: () => [{ type: ['{ a: [] }'], emit: 'E' }] }),
		() => ({ emits: () => [{ emit: ['E'] }] }),
		({ ir }) => ({
			exports: () => ({ docComment: { block: ir.scriptSetup!, ...rangeOf(ir.scriptSetup!, 'const a') } }),
		}),
		({ ir }) => ({ exports: () => ({ docComment: { block: ir.scriptSetup!, start: 0, end: 1000 } }) }),
	];
	for (const codegen of invalid) {
		assert.throws(
			() => generateWith(content, plugin(codegen as never)),
			(error: Error) => error.message.includes(`'test-plugin'`),
		);
	}
});

test('inserts the pieces of a plugin, mapped to their ranges', () => {
	const content = `<script setup lang="ts">\nconst a = useFoo();\n</script>\n`;
	const { text, mappings } = generateWith(
		content,
		rewriteSetup((writer, block) => {
			const call = rangeOf(block, 'useFoo');
			writer.insertBefore(call.start, [
				'wrap(',
				{ source: block, ...call, data: { features: scriptFeatures } },
				') || ',
			]);
		}),
	);
	assert.ok(text.includes('const a = wrap(useFoo) || useFoo();'));
	const copied = text.indexOf('wrap(') + 'wrap('.length;
	assert.ok(hasMapping(mappings, {
		virtualStart: copied,
		virtualEnd: copied + 'useFoo'.length,
		originalStart: content.indexOf('useFoo'),
		kind: SpanMapKind.Verbatim,
	}));
});

test('moves the code that a plugin cuts to where it inserts the cut, with the edits in it', () => {
	const content = `<script setup lang="ts">\nconst a = useFoo();\nconst b = 1;\n</script>\n`;
	const { text, mappings } = generateWith(
		content,
		rewriteSetup((writer, block) => {
			const call = rangeOf(block, 'useFoo');
			writer.insertBefore(call.start, 'wrap.');
			const cut = writer.cut(nodeAt(block, 'const a = useFoo();'), { data: { features: scriptFeatures } });
			writer.insertAfter(block.content.length, ['/* moved */ ', cut]);
			const b = rangeOf(block, 'b');
			writer.replace(b.start, b.end, '');
		}),
	);
	assert.ok(text.includes('/* moved */ const a = wrap.useFoo();'));
	assert.ok(!text.includes('const b'));
	assert.ok(text.indexOf(' = 1;') < text.indexOf('/* moved */'));
	const moved = text.indexOf('/* moved */ ') + '/* moved */ '.length;
	assert.ok(hasMapping(mappings, {
		virtualStart: moved,
		originalStart: content.indexOf('const a'),
		kind: SpanMapKind.Verbatim,
	}));
});

test('throws for a node that a plugin cuts and places nowhere, as replace removes code', () => {
	const content = `<script setup lang="ts">\nconst a = 1;\n</script>\n`;
	assert.throws(
		() =>
			generateWith(
				content,
				rewriteSetup((writer, block) => {
					writer.cut(nodeAt(block, 'a'), { data: { features: scriptFeatures } });
				}),
			),
		(error: Error) =>
			error.message.includes(`The codegen plugin 'test-plugin' cut a node that the generated code places nowhere`),
	);
});

/** A plugin that moves the type argument of `defineProp<T>('foo')` into the props, with the edits of `edit` in it. */
function moveTypeArgument(edit?: (writer: VueCodegenWriter, block: IRScriptSetup) => void, onRewrite?: () => void) {
	return plugin(({ ir }) => {
		let type: VueCodegenSlice | undefined;
		return {
			rewrite({ scriptSetup }) {
				onRewrite?.();
				const block = ir.scriptSetup!;
				edit?.(scriptSetup!, block);
				type = scriptSetup!.cut(nodeAt(block, 'string'), { data: { features: scriptFeatures }, placeholder: 'any' });
			},
			props: () => [{ type: ['{ foo: ', type!, ' }'] }],
		};
	});
}

test('moves the code that a plugin cuts into a slot, with the edits in it', () => {
	const content = `<script setup lang="ts">\nconst foo = defineProp<string>('foo');\n</script>\n`;
	const { text, mappings } = generateWith(
		content,
		moveTypeArgument((writer, block) => writer.insertBefore(rangeOf(block, 'string').start, 'Lowercase<'), undefined),
		rewriteSetup((writer, block) => writer.insertAfter(rangeOf(block, 'string').end, '>')),
	);
	assert.ok(text.includes(`const foo = defineProp<any>('foo');`));
	assert.ok(text.includes('{ foo: Lowercase<string> }'));
	assert.ok(hasMapping(mappings, {
		virtualStart: text.indexOf('string>'),
		originalStart: content.indexOf('string'),
		kind: SpanMapKind.Verbatim,
	}));
	for (
		const slot of [
			() => ({ props: () => [{ type: new PluginSlice('test-plugin', { features: 0 }) }] }),
			() => ({ props: () => [{ type: { render() {} } }] as never }),
		]
	) {
		assert.throws(() => generateWith(content, plugin(slot)), (error: Error) => error.message.includes(`'test-plugin'`));
	}
});

test('places the code of each slot of a plugin once, so that a slice in it renders, and throws for a slot that the shape has no place for', () => {
	const setup = `const a = 1; [/* moved */];\n`;
	const contents = [
		`<script setup lang="ts">\n${setup}</script>\n<template><div>{{ $attrs }}</div></template>\n`,
		`<script setup lang="ts" generic="U">\n${setup}</script>\n<template><div>{{ $attrs }}</div></template>\n`,
		`<script lang="ts">\nexport default {};\n</script>\n<script setup lang="ts">\n${setup}</script>\n`
		+ `<template><div>{{ $attrs }}</div></template>\n`,
	];
	const slots: ((file: VueCodegenFile, moved: () => VueCodegenSlice) => VueCodegenFilePlugin)[] = [
		(_, moved) => ({ templateContext: () => [['{ a: 1 }', moved()]] }),
		(_, moved) => ({ templateBody: () => [moved()] }),
		(file, moved) => {
			const name = file.name('Moved');
			return { templateTypes: () => [{ name, code: ['{}', moved()] }] };
		},
		(_, moved) => ({ templateDollars: () => [['{}', moved()]] }),
		({ ir }, moved) => ({ elementEnd: () => new Map([[ir.template!.ast!.children[0] as never, [moved()]]]) }),
		(_, moved) => ({ props: () => [{ type: ['{ a?: 1 }', moved()] }] }),
		(_, moved) => ({ props: () => [{ runtime: ['{}', moved()] }] }),
		(_, moved) => ({ setupBody: () => [moved()] }),
		(_, moved) => ({ emits: () => [{ type: ['{ a: [] }', moved()] }] }),
		(_, moved) => ({ expose: () => [['{ a: 1 }', moved()]] }),
		(_, moved) => ({ elements: () => [['{ div: HTMLDivElement }', moved()]] }),
		(_, moved) => ({ declarations: () => [moved()] }),
	];
	// the slots of the component that the other shape of the component has no place for
	const shapes = new Map<(typeof slots)[number], number[]>([
		[(_, moved) => ({ componentOptions: () => [['__typeMoved: {}', moved()]] }), [0, 2]],
		[(_, moved) => ({ exposedInstanceTypes: () => [['{}', moved()]] }), [1]],
	]);
	slots.push(...shapes.keys());
	const vueCompilerOptions = { ...getDefaultCompilerOptions(), inferTemplateDollarAttrs: true };
	for (const [index, content] of contents.entries()) {
		for (const slot of slots) {
			const moving = plugin(file => {
				let moved: VueCodegenSlice | undefined;
				return {
					rewrite({ scriptSetup }) {
						moved = scriptSetup!.cut(nodeAt(file.ir.scriptSetup!, '[/* moved */]'), {
							data: { features: scriptFeatures },
						});
					},
					...slot(file, () => moved!),
				};
			});
			const placed = shapes.get(slot)?.includes(index) ?? true;
			const run = () => generate('/Comp.vue', content, vueCompilerOptions, [moving]);
			if (placed) {
				assert.strictEqual(run().text.split('/* moved */').length, 2, `${slot}\n${content}`);
			}
			else {
				assert.throws(run, (error: Error) => error.message.includes(`'test-plugin'`), `${slot}\n${content}`);
			}
		}
	}
});

test('moves the code that a later plugin cuts around a cut of a plugin before it, with the placeholder in it', () => {
	const content = `<script setup lang="ts">\nconst foo = defineProp<string>('foo');\nconst b = 1;\n</script>\n`;
	const { text } = generateWith(
		content,
		moveTypeArgument(),
		rewriteSetup((writer, block) => {
			const statement = writer.cut(nodeAt(block, `const foo = defineProp<string>('foo');`), {
				data: { features: scriptFeatures },
			});
			writer.insertAfter(block.content.length, ['/* moved */ ', statement]);
		}),
	);
	assert.ok(text.includes(`/* moved */ const foo = defineProp<any>('foo');`));
	assert.ok(text.indexOf('const b = 1;') < text.indexOf('/* moved */'));
	assert.ok(text.includes('{ foo: string }'));
});

test('places the slices of a slot of a plugin in each rewrite of its snapshot', () => {
	const script = `<script setup lang="ts">\nconst foo = defineProp<string>('foo');\n</script>\n`;
	const source = createSource('/Comp.vue', script + `<template>{{ 1 }}</template>\n`);
	let rewrites = 0;
	const getServiceScript = useServiceScript(loadTypeScript(), source, [moveTypeArgument(undefined, () => rewrites++)]);
	const render = () => codeToString(resolveCodeOffsets(source.ir, getServiceScript().codes));
	assert.ok(render().includes('{ foo: string }'));
	source.update(createSnapshot(script + `<template>{{ 2 }}</template>\n`));
	const text = render();
	assert.ok(text.includes('{ foo: string }'));
	assert.ok(text.includes('2'));
	assert.strictEqual(rewrites, 1);
});

test('leaves the placeholder of a cut where its chars are cut from, and maps them with its features', () => {
	const content = `<script setup lang="ts">\nconst a = useFoo('a');\n</script>\n`;
	const { text, mappings } = generateWith(
		content,
		rewriteSetup((writer, block) => {
			const call = rangeOf(block, `useFoo('a')`);
			const cut = writer.cut(nodeAt(block, `'a'`), { data: { features: 0 }, placeholder: 'any' });
			writer.insertAfter(call.end, [' as Foo[', cut, ']']);
		}),
	);
	assert.ok(text.includes(`const a = useFoo(any) as Foo['a'];`));
	assert.ok(hasMapping(mappings, {
		virtualStart: text.indexOf(`'a'`),
		originalStart: content.indexOf(`'a'`),
		features: 0,
	}));
});

test('maps a range of a plugin without text as a copy', () => {
	const content = `<script setup lang="ts">\nconst a = useFoo();\n</script>\n`;
	const { text, mappings } = generateWith(
		content,
		plugin(({ ir }) => ({
			declarations() {
				const block = ir.scriptSetup!;
				const call = rangeOf(block, 'useFoo');
				return [[
					'declare const x: typeof ',
					{ source: block, ...call, data: { features: scriptFeatures } },
					';',
				]];
			},
		})),
	);
	assert.ok(text.includes('declare const x: typeof useFoo;'));
	const copied = text.indexOf('declare const x: typeof ') + 'declare const x: typeof '.length;
	assert.ok(hasMapping(mappings, {
		virtualStart: copied,
		virtualEnd: copied + 'useFoo'.length,
		originalStart: content.indexOf('useFoo'),
		kind: SpanMapKind.Verbatim,
	}));
});

test('rejects a range of a plugin out of its block', () => {
	const content = `<script setup lang="ts">\nconst a = useFoo();\n</script>\n`;
	assert.throws(() =>
		generateWith(
			content,
			plugin(({ ir }) => ({
				declarations() {
					const block = ir.scriptSetup!;
					return [
						{ source: block, start: 0, end: block.content.length + 1, data: { features: scriptFeatures }, text: 'Y' },
					];
				},
			})),
		), TypeError);
});

test('maps a range of a plugin with its own text as a whole to the range', () => {
	const content = `<script setup lang="ts">\nconst a = useFoo();\n</script>\n`;
	const { text, mappings } = generateWith(
		content,
		plugin(({ ir }) => ({
			declarations() {
				const block = ir.scriptSetup!;
				const call = rangeOf(block, 'useFoo');
				return [[`declare const x: `, {
					source: block,
					...call,
					data: { features: scriptFeatures },
					text: 'number[]',
				}, `;`]];
			},
		})),
	);
	const generated = text.indexOf('declare const x: number[];') + 'declare const x: '.length;
	assert.ok(hasMapping(mappings, {
		virtualStart: generated,
		virtualEnd: generated + 'number[]'.length,
		originalStart: content.indexOf('useFoo'),
		originalEnd: content.indexOf('useFoo') + 'useFoo'.length,
		kind: SpanMapKind.Atom,
	}));
});

const defineProps = `<script setup lang="ts">\nconst props = defineProps<{ a: string }>();\n</script>\n`;

test('keeps an insert of a plugin after the start of a type argument that Vue moves at the call', () => {
	const { text } = generateWith(
		defineProps,
		rewriteSetup((writer, block) => {
			const { start } = rangeOf(block, '{ a: string }');
			writer.insertAfter(start, '/* a */');
			writer.insertAfter(start, '/* b */');
		}),
	);
	assert.ok(
		text.includes('type __VLS_Props = { a: string };\nconst props = defineProps</* a *//* b */__VLS_Props>();'),
	);
});

test('moves an insert of a plugin before the start of a type argument with it', () => {
	const { text } = generateWith(
		defineProps,
		rewriteSetup((writer, block) => {
			const { start, end } = rangeOf(block, '{ a: string }');
			writer.insertBefore(start, 'Wrap<');
			writer.insertAfter(end, '>');
		}),
	);
	assert.ok(text.includes('type __VLS_Props = Wrap<{ a: string }>;\nconst props = defineProps<__VLS_Props>();'));
});

test('applies a rewrite of a plugin inside a range that Vue moves to the moved code', () => {
	const { text } = generateWith(
		defineProps,
		rewriteSetup((writer, block) => {
			const { start, end } = rangeOf(block, 'string');
			writer.replace(start, end, '');
			writer.insertBefore(start, 'number');
		}),
	);
	assert.ok(text.includes('type __VLS_Props = { a: number };\nconst props = defineProps<__VLS_Props>();'));
});

test('unites nested removals of two plugins and keeps the inserts of both, in either plugin order', () => {
	const content = `<script setup lang="ts">\nconst a = useFoo();\n</script>\n`;
	const replace = (text: string, code: string, name: string) =>
		rewriteSetup((writer, block) => {
			const { start, end } = rangeOf(block, text);
			writer.replace(start, end, '');
			writer.insertBefore(start, code);
		}, name);
	const first = replace('useFoo()', 'first()', 'first');
	const second = replace('Foo', 'Second', 'second');
	assert.ok(generateWith(content, first, second).text.includes('const a = first()Second;'));
	assert.ok(generateWith(content, second, first).text.includes('const a = first()Second;'));
});

test('splits a removal of a plugin across the imports and the body of `<script setup>`', () => {
	const { text } = generateWith(
		`<script lang="ts">\nexport const s = 1;\n</script>\n<script setup lang="ts">\nimport { a } from 'a';\nconst b = a;\n</script>\n`,
		rewriteSetup((writer, block) => {
			const { start, end } = rangeOf(block, `'a';\nconst`);
			writer.replace(start, end, '');
			writer.insertBefore(start, `'b'; let`);
		}),
	);
	assert.ok(text.includes(`import { a } from 'b'; let\n`));
	assert.ok(text.indexOf(` b = a;\n`) > text.indexOf('setupScope(async () => {'));
});

test('maps a `<script setup>` whose code a plugin removes by one empty copy', () => {
	const content = `<script setup lang="ts">\nconst a = 1;\n</script>\n`;
	const { text, mappings } = generateWith(
		content,
		rewriteSetup((writer, block) => writer.replace(0, block.content.length, '')),
	);
	assert.ok(!text.includes('const a = 1;'));
	assert.strictEqual(
		mappings.filter(({ virtualStart, virtualEnd, originalStart, originalEnd, features }) =>
			virtualStart === virtualEnd && originalStart === originalEnd && originalStart === content.indexOf('\n')
			&& features === scriptFeatures
		).length,
		1,
	);
});

test('runs the codegen and each hook of the plugins once, in plugin order', () => {
	const calls: string[] = [];
	const traced = (name: string) =>
		plugin(() => {
			calls.push(`${name}.codegen`);
			return {
				rewrite: () => void calls.push(`${name}.rewrite`),
				declarations: () => (calls.push(`${name}.declarations`), []),
			};
		}, name);
	generateWith(`<script setup lang="ts">\nconst a = 1;\n</script>\n`, traced('first'), traced('second'));
	for (const hook of ['codegen', 'rewrite', 'declarations']) {
		assert.deepStrictEqual(calls.filter(call => call.endsWith(`.${hook}`)), [`first.${hook}`, `second.${hook}`]);
	}
});

test('propagates an exception of the codegen and of a hook', () => {
	const fail = (what: string) => () => {
		throw new Error(`${what} failed`);
	};
	const codegens: [string, VueCodegenPlugin][] = [
		['codegen', fail('codegen')],
		['rewrite', () => ({ rewrite: fail('rewrite') })],
		['declarations', () => ({ declarations: fail('declarations') })],
	];
	for (const [what, codegen] of codegens) {
		assert.throws(
			() => generateWith(`<script setup lang="ts">\nconst a = 1;\n</script>\n`, plugin(codegen)),
			(error: Error) => error.message.includes(`${what} failed`),
		);
	}
});

test('names the identifiers of the plugins apart from the generated code and each other', () => {
	const names: string[][] = [];
	const naming = (name: string) =>
		plugin(file => {
			names.push([file.name('Foo'), file.name('ctx'), file.name('Foo')]);
			return {};
		}, name);
	generateWith(`<script setup lang="ts">\nconst a = 1;\n</script>\n`, naming('first'), naming('second'));
	assert.deepStrictEqual(names, [
		['__VLS_Foo', '__VLS_ctx$1', '__VLS_Foo'],
		['__VLS_Foo$1', '__VLS_ctx$2', '__VLS_Foo$1'],
	]);
	const invalid: VueCodegenPlugin[] = [
		file => (file.name('a$b'), {}),
		file => ({ declarations: () => [file.name('Late')] }),
	];
	for (const codegen of invalid) {
		assert.throws(
			() => generateWith(`<script setup lang="ts">\nconst a = 1;\n</script>\n`, plugin(codegen)),
			(error: Error) => error.message.includes(`'test-plugin'`),
		);
	}
});

test('declares a template type of a plugin at the end of the template, for setup and the export', () => {
	const content = `<script setup lang="ts">\nconst a = 1;\n</script>\n<template><div /></template>\n`;
	const types = (ref: (name: string) => string) =>
		plugin(file => {
			const Foo = file.name('Foo');
			const Bar = file.name('Bar');
			return {
				templateTypes: () => [{ name: Foo, code: '{ foo: 1 }' }, { name: Bar, code: '{ bar: 1 }' }],
				expose: () => [`{ foo: ${ref(Foo)} }`],
				setupBody: () => [`null! as ${ref(Bar)};`],
			};
		});
	const { text } = generateWith(content, types(name => `typeof ${name}`));
	// an alias in the last scope of the template, and a value of its type, which the code of a plugin reads by its type
	assert.ok(text.includes('type __VLS_Foo = { foo: 1 };\nvar __VLS_Foo!: __VLS_Foo;\n'));
	// out of the template each is the type of a value of its own, which a declaration file writes in place of the
	// template function (#6503), and no type of the scope that the template is in
	assert.ok(
		text.includes(`const __VLS_Foo = __VLS_template().__VLS_Foo;\nconst __VLS_Bar = __VLS_template().__VLS_Bar;\n`),
	);
	assert.ok(!/type __VLS_(?:Foo|Bar) = (?:typeof|ReturnType)/.test(text));
	// The generated code of a generic component is in the scope of the user's code until it has a scope of its own:
	// the types are aliases there, and what only setup reads adds no value to that scope.
	// So is a component that only a plugin makes generic.
	for (
		const generic of [
			generateWith(content.replace('lang="ts"', 'lang="ts" generic="T"'), types(name => name)).text,
			generateWith(content, types(name => name), plugin(() => ({ generic: () => ['T'] }), 'generic-plugin')).text,
		]
	) {
		assert.ok(generic.includes(`const __VLS_Foo = __VLS_template().__VLS_Foo;\ntype __VLS_Foo = typeof __VLS_Foo;`));
		assert.ok(generic.includes(`type __VLS_Bar = ReturnType<typeof __VLS_template>['__VLS_Bar'];`));
		assert.ok(!generic.includes(`const __VLS_Bar`));
	}
	assert.throws(
		() => generateWith(content, plugin(() => ({ templateTypes: () => [{ name: '__VLS_ctx', code: '{}' }] }))),
		(error: Error) => error.message.includes(`'test-plugin'`),
	);
});

test('declares a scope type of a plugin before the template, for the template and the code of the user', () => {
	const content = `<script setup lang="ts">\nconst a = 1;\n</script>\n<template><div /></template>\n`;
	const { text } = generateWith(
		content,
		plugin(file => {
			const Foo = file.name('Foo');
			return {
				scopeTypes: () => [{ name: Foo, code: '{ foo: 1 }' }],
				templateContext: () => [`typeof ${Foo}`],
			};
		}),
	);
	// a value in the scope of the generated code, which the template function is in and the code of the user is not
	const declared = text.indexOf('let __VLS_Foo!: { foo: 1 };\n');
	assert.ok(declared > text.indexOf('const __VLS_handle = (() => {'));
	assert.ok(declared < text.indexOf('const __VLS_template = () => {'));
	// what the scope gives has it, for the code of the user
	assert.match(text, /type __VLS_Result = \{[^\n]*\b__VLS_Foo: typeof __VLS_Foo\b/);
	assert.throws(
		() => generateWith(content, plugin(() => ({ scopeTypes: () => [{ name: '__VLS_ctx', code: '{}' }] }))),
		(error: Error) => error.message.includes(`'test-plugin'`),
	);
});

test('writes the code of a plugin after the props of an element of the template', () => {
	const content = `<template><div id="a" /></template>\n`;
	const { text } = generateWith(
		content,
		plugin(({ ir }) => ({
			elementEnd: () => new Map([[ir.template!.ast!.children[0] as never, ['/* div */']]]),
		})),
	);
	assert.ok(text.includes(`id: "a",\n});\n/* div */`));
	assert.throws(
		() => generateWith(content, plugin(() => ({ elementEnd: () => new Map([[{} as never, ['/* div */']]]) }))),
		(error: Error) => error.message.includes(`'test-plugin'`),
	);
});

test('declares in the template what a plugin reads of it, and nothing that none reads', () => {
	const content = `<template><div><Foo /></div></template>\n`;
	const getFoo = (file: VueCodegenFile) =>
		(file.ir.template!.ast!.children[0] as ElementNode).children[0] as ElementNode;
	const reading = (hoisted: boolean) =>
		plugin(file => {
			const Instance = file.name('Instance');
			return {
				templateReads: () => ({ instances: new Map([[getFoo(file), { hoisted }]]) }),
				templateTypes: () => [{ name: Instance, code: file.template.instanceType(getFoo(file))! }],
			};
		});
	assert.match(generateWith(content, reading(false)).text, /\ntype __VLS_Instance = typeof (__VLS_\d+);\n/);
	const hoisted = generateWith(content, reading(true)).text;
	const [, hoistedVar, instanceVar] = hoisted.match(/\nvar (__VLS_\d+) = (__VLS_\d+)!;\n/)!;
	assert.ok(hoisted.includes(`var ${instanceVar}!: Parameters<`));
	assert.ok(hoisted.includes(`type __VLS_Instance = typeof ${hoistedVar};`));
	assert.ok(!generateWith(content).text.includes(`['expose']`));
	for (
		const reads of [1, { instances: [] }, { instances: new Map([[{}, { hoisted: true }]]) }, { slotOutlets: 1 }, {
			fallthroughAttrs: 'all',
		}]
	) {
		assert.throws(
			() => generateWith(content, plugin(() => ({ templateReads: () => reads as never }))),
			(error: Error) => error.message.includes(`'test-plugin'`),
		);
	}
});

test('makes the component generic over the type parameters of a plugin, after those of its attribute', () => {
	const typeParameter = plugin(() => ({ generic: () => ['T extends string'] }));
	const props = `const props = defineProps<{ a: T }>();`;
	// on setup, on the alias of what setup returns for them, and on the component
	const alone = generateWith(`<script setup lang="ts">\n${props}\n</script>\n`, typeParameter).text;
	assert.ok(alone.includes('const __VLS_setup = async <T extends string,>() => {\n'));
	assert.ok(alone.includes('type __VLS_Setup<T extends string> = typeof __VLS_setup<T> extends '));
	assert.ok(alone.includes("(<T extends string,>(\n	__VLS_props: __VLS_Setup<T>['props'],\n"));
	const after = generateWith(`<script setup lang="ts" generic="const U">\n${props}\n</script>\n`, typeParameter).text;
	assert.ok(after.includes('const __VLS_setup = async <const U\n,T extends string,>() => {\n'));
	// a type alias takes no `const` type parameter
	assert.ok(after.includes('type __VLS_Setup<U, T extends string> = typeof __VLS_setup<U, T> extends '));
	assert.ok(after.includes("(<const U, T extends string,>(\n	__VLS_props: __VLS_Setup<U, T>['props'],\n"));
});

test('checks the slot outlets of the template against the slots that a plugin declares, as the slots of the component', () => {
	const content = `<script setup lang="ts">\nconst mySlots = {} as { a(props: { x: number }): any };\n</script>\n`
		+ `<template><slot name="a" :x="1" /></template>\n`;
	const declaring = (name?: string) =>
		plugin(() => ({ declaredSlots: () => 'mySlots', componentSlots: () => ['typeof mySlots'] }), name);
	const { text } = generateWith(content, declaring());
	assert.ok(/const { a: __VLS_\d+ } = mySlots;/.test(text));
	assert.ok(text.includes("slots: null! as import('vue').SlotsType<typeof mySlots>,"));
	assert.ok(!text.includes('__VLS_Slots'));
	assert.throws(
		() => generateWith(content, declaring('first'), declaring('second')),
		(error: Error) => error.message.includes(`The codegen plugins 'first' and 'second' both declared the slots.`),
	);
	assert.throws(
		() => generateWith(content, plugin(() => ({ declaredSlots: () => 1 as never }))),
		(error: Error) => error.message.includes(`'test-plugin'`),
	);
});

test('names the imports of the CSS modules apart from the identifiers of the plugins', () => {
	const names: string[] = [];
	const { text } = generate('/Comp.vue', `<style module src="./a.module.css"></style>\n`, undefined, [
		plugin(file => (names.push(file.name('style_0')), {})),
	]);
	assert.ok(text.includes(`import __VLS_style_0 from `));
	assert.deepStrictEqual(names, ['__VLS_style_0$1']);
});

/** Whether one of the mappings has all of these properties: what `toContainEqual(expect.objectContaining(...))` asserted. */
function hasMapping(mappings: readonly object[], expected: Record<string, unknown>) {
	return mappings.some(mapping =>
		Object.entries(expected).every(([key, value]) =>
			isDeepStrictEqual((mapping as Record<string, unknown>)[key], value)
		)
	);
}
