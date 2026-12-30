import type * as CompilerDOM from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { mock, test } from 'node:test';
import { createTemplateCodegenContext, flattenCodes } from '../lib/codegen/template/context.js';
import type { TemplateCodegenOptions, TemplateOptions } from '../lib/codegen/template/index.js';
import { createTemplateReuse } from '../lib/codegen/template/reuse.js';
import { getTexts, type PlacedCode, type TsPiece } from '../lib/codegen/tsCode.js';
import type { VueSource } from '../lib/ir/vueSource.js';
import { createContentMapper } from '../lib/mapper/contentMapper.js';
import { renderCode } from '../lib/result/renderedCode.js';
import { ElementScopeReader } from '../lib/template/elementScope.js';
import { getElementTagOffsets } from '../lib/template/elementTag.js';
import { createNodeMatcher } from '../lib/template/sameNodes.js';
import { AskedNames, isSameData, trackOptions } from '../lib/template/tracked.js';
import { createSource, repositoryRoot } from './utils.ts';

// The code of an element of a template, and its scope analysis, are used again in the next version of the file where all that
// they were made from is the same. These are the ways in which it can be not the same; edits at random are a script outside of the repository.

function openProject() {
	const mapper = createContentMapper({ name: 'test' });
	mapper.openProject({
		projectHandle: 'project',
		configFileName: path.join(repositoryRoot, 'test-workspace/tsc/tsconfig.json'),
		compilerOptions: {},
	});
	return (content: string) => mapper.transform({ projectHandle: 'project', fileName: '/element.vue', content });
}

for (const names of [new Set(['a']), new Map([['a', 1]])]) {
	test(`notes every way to read a ${names.constructor.name} of names`, () => {
		const asked = new AskedNames();
		const { list } = trackOptions({ list: names as ReadonlySet<string> }, asked);
		const members = Reflect.ownKeys(Object.getPrototypeOf(list)).filter(key => key !== 'constructor');
		assert.ok(members.includes('has') && members.includes('size') && members.includes(Symbol.iterator));
		for (const member of members) {
			const [, askedNames] = asked.collect(() => {
				const value: unknown = list[member as keyof typeof list];
				if (typeof value === 'function') {
					value.call(list, member === 'forEach' ? () => {} : 'b');
				}
			});
			assert.strictEqual(askedNames.length, 1, String(member));
		}
	});
}

// what the code of an element is made from is compared by this alone, whatever kinds of data are added to it
test('takes two values as the same data only where all of them is the same', () => {
	class Other {}
	const values: (() => unknown)[] = [
		() => undefined,
		() => null,
		() => 'a',
		() => ({}),
		() => ({ a: undefined }),
		() => ({ b: undefined }),
		() => ({ a: { b: 1 } }),
		() => ({ a: { b: 1, c: 1 } }),
		() => [],
		() => [undefined],
		() => [{ a: 1 }],
		() => new Set(),
		() => new Set(['a', 'b']),
		() => new Set(['b', 'a']),
		() => new Map(),
		() => new Map([['a', [1]], ['b', [2]]]),
		() => new Map([['b', [2]], ['a', [1]]]),
		() => new Map([['a', [1]], ['b', [3]]]),
	];
	for (const [i, a] of values.entries()) {
		for (const [j, b] of values.entries()) {
			assert.strictEqual(isSameData(a(), b(), () => undefined), i === j, `${i} and ${j}`);
		}
	}
	const other = new Other();
	assert.ok(isSameData({ other }, { other }) && !isSameData({ other }, { other: new Other() }));
	// what has a place is asked for, also of something that is the same object: what has it may have moved
	const placed = { start: 1 };
	assert.ok(
		!isSameData([placed], [placed], () => false)
			&& isSameData({ a: placed }, { a: { start: 2 } }, (_, b) => 'start' in b || undefined),
	);
});

// what an element could read of the template besides its own nodes, whose text and facts are compared
test('gives an element nothing of the template to read but its own text', () => {
	const source = createSource('/element.vue', '<template><b /><p>a</p><i /></template>');
	const template = source.ir.template!;
	const [, node] = template.ast!.children;
	const { text } = createTemplateCodegenContext('ts', source.analysis.getTemplateScope(), template, undefined, node);
	assert.strictEqual(text.content.slice(5, 13), '<p>a</p>');
	assert.throws(() => text.content.slice(4, 13), RangeError);
	assert.throws(() => text.content.slice(5, 14), RangeError);
	assert.throws(() => text.content.slice(5), RangeError);

	void ((options: TemplateCodegenOptions) => {
		// @ts-expect-error
		void options.template.ast;
		// @ts-expect-error
		getElementTagOffsets(node as CompilerDOM.ElementNode, options.template);
		// @ts-expect-error
		void options.scope.scopeParts.size;
		// @ts-expect-error
		void [...options.facts.singleRootNodes];
	});
});

test('makes the code of an element anew when a list that nothing here knows of has another answer', () => {
	const source = createSource('/element.vue', '<template><p /></template>');
	const template = source.ir.template!;
	const { blockScopes, scopeParts } = source.analysis.getTemplateScope();
	const scope = { blockScopes, scopeParts };
	const reuse = createTemplateReuse(createNodeMatcher());
	const generate = (unheardOf: ReadonlySet<string>) => {
		const untracked = { template, scope, facts: {}, unheardOf } as unknown as TemplateOptions & {
			unheardOf: ReadonlySet<string>;
		};
		const elements = reuse.start(untracked)!;
		const asked = new AskedNames();
		const options = trackOptions(untracked, asked);
		let generated = 0;
		const ctx = createTemplateCodegenContext('ts', scope, template, {
			*generate() {
				generated++;
				yield options.unheardOf.has('a') ? 'there' : 'not there';
			},
			asked,
			rendering: {
				render: (codes, sourceText) => renderCode(codes, sourceText, true),
				sourceText: template.content,
				elements,
			},
		});
		const codes = flattenCodes([ctx.generateElement(template.ast!, false)]) as (TsPiece | PlacedCode)[];
		elements.end();
		return [generated, codes.flatMap(code => [...getTexts(code)]).join('')];
	};
	assert.deepStrictEqual(generate(new Set()), [1, 'not there']);
	assert.deepStrictEqual(generate(new Set(['b'])), [0, 'not there']);
	assert.deepStrictEqual(generate(new Set(['b', 'a'])), [1, 'there']);
	assert.deepStrictEqual(generate(new Set(['a'])), [0, 'there']);
	assert.deepStrictEqual(generate(new Set()), [1, 'not there']);
});

/** Counts the elements whose code is made while `run` runs, and those that the scope analysis reads then. */
function countElements(run: () => void) {
	const collect = mock.method(AskedNames.prototype, 'collect');
	const read = mock.method(ElementScopeReader.prototype, 'read');
	try {
		run();
		// the scope analysis, which goes over all elements first, has names of its own; the template and the styles are read
		const [first] = collect.mock.calls;
		return {
			generated: collect.mock.calls.filter(call => call.this !== first!.this).length,
			read: read.mock.callCount() - 2,
		};
	}
	finally {
		collect.mock.restore();
		read.mock.restore();
	}
}

test('makes no element anew for a name of the script that none asks for', () => {
	const transform = openProject();
	const contentOf = (script: string) =>
		`<script setup lang="ts">\nimport Foo from './foo.vue';\nconst a = 1;\nlet b = a;\n${script}\n</script>
<template>
	<p v-if="a" :class="{ a }" v-foo="b" ref="r">{{ a }}{{ $attrs.b }}</p>
	<Foo v-else v-model="b" @foo="b = a"><template #default="{ c }"><slot :c="c" name="d" />{{ b }}</template></Foo>
	<component :is="b" v-for="e in b" :key="e" @foo="() => e">{{ e }}</component>
</template>
<style scoped>.a { color: v-bind(a) }</style>\n`;
	const { generated, read } = countElements(() => transform(contentOf('')));
	assert.ok(generated > 5 && read === generated + 1);
	// an option that has names of the script in another form than a list of names shows here: all elements ask for it
	for (
		const script of [
			'const x = 1;',
			'let x = ref();',
			'function x() {}',
			'import x from "x";',
			'import X from "./x.vue";',
			'const vX = {};',
		]
	) {
		// the style is read each time
		assert.deepStrictEqual(countElements(() => transform(contentOf(script))), { generated: 0, read: 1 }, script);
	}
});

test('makes only the elements anew that ask for the name of a new variable of the script', () => {
	const transform = openProject();
	const contentOf = (script: string) =>
		`<script setup lang="ts">\n${script}\n</script>\n<template><p>{{ a }}</p><div><i>{{ b }}</i><b :c="b" /></div></template>\n`;
	transform(contentOf(''));
	// the template, the element and the interpolation in it
	assert.deepStrictEqual(countElements(() => transform(contentOf('let a = 1;'))), { generated: 3, read: 3 });
	// all but the first element and the interpolation in it
	assert.deepStrictEqual(countElements(() => transform(contentOf('let a = 1;\nlet b = 1;'))), {
		generated: 5,
		read: 5,
	});
});

test('makes only the elements anew that ask what is around them for what changed', () => {
	const transform = openProject();
	const contentOf = (template: string) =>
		`<script setup lang="ts"></script>\n<template>${template}<p v-if="a">{{ a }}</p></template>\n`;
	const elementsOf = (template: string) => countElements(() => transform(contentOf(template)));
	elementsOf('<div v-if="a.b"><p>{{ b }}</p><i @click="c()" /></div>');
	// the template and the `v-if`, and the code of the handler, which has the condition in it
	assert.deepStrictEqual(
		elementsOf('<div v-if="a.c"><p>{{ b }}</p><i @click="c()" /></div>'),
		{ generated: 3, read: 2 },
	);
	// the template and the component, whose names are numbered: those after it have others, but the elements have none
	assert.deepStrictEqual(
		elementsOf('<Foo /><div v-if="a.c"><p>{{ b }}</p><i @click="c()" /></div>'),
		{ generated: 2, read: 2 },
	);
	// of a scope, too: the names of the block scope of the handler are what the template reads before it, which is none
	elementsOf('<div v-for="a in 9"><p>{{ b }}</p><i @click="c()" /></div>');
	assert.deepStrictEqual(
		elementsOf('<div v-for="d in 9"><p>{{ b }}</p><i @click="c()" /></div>'),
		{ generated: 3, read: 2 },
	);
	// all in the `v-for` but what reads nothing around it: the names of the block scope of the handler have its variable
	elementsOf('<div v-for="a in 9"><p>{{ b }}</p><i @click="c()" /></div>');
	assert.deepStrictEqual(
		elementsOf('<div v-for="a in 9"><p>{{ a }}</p><i @click="c()" /></div>'),
		{ generated: 5, read: 5 },
	);
});

/** The scope analysis with each node as its type and its place, and without what only the next version asks for. */
function describeScope(source: VueSource): unknown {
	const describe = (value: unknown): unknown => {
		if (typeof value !== 'object' || !value) {
			return value;
		}
		if ('type' in value && 'loc' in value) {
			return `${value.type as number} at ${(value.loc as CompilerDOM.SourceLocation).start.offset}`;
		}
		if ('statements' in value || 'content' in value) {
			return 'text' in value ? value.text : 'a block';
		}
		if (Array.isArray(value) || value instanceof Set) {
			return [...value].map(describe);
		}
		if (value instanceof Map) {
			return [...value].map(entry => entry.map(describe));
		}
		const { given: _, answers: _1, namesAround: _2, askedNames: _3, ...data } = value as Record<string, unknown>;
		return Object.entries(data).map(([key, value]) => [key, describe(value)]);
	};
	return describe(source.analysis.getTemplateScope());
}

function assertSameAsFresh(before: string, after: string) {
	const kept = openProject();
	kept(before);
	assert.deepStrictEqual(kept(after), openProject()(after));
	const source = createSource('/element.vue', before);
	source.analysis.getTemplateScope();
	source.update(after);
	assert.deepStrictEqual(describeScope(source), describeScope(createSource('/element.vue', after)));
}

for (
	const [name, before, after, template] of [
		['the variable that it reads is there', '', 'const a = 1;', '<p>{{ a }}</p>'],
		['the variable that it reads is there no longer', 'let a = 1;', '', '<p>{{ a }}</p>'],
		['the variable that it reads is a ref', 'let a = 1;', 'const a = useTemplateRef("a");', '<p>{{ a }}</p>'],
		['an import has the name of its component', '', 'import Foo from "./foo.vue";', '<p /><Foo />'],
		['a variable has the name of its directive', '', 'const vFoo = {};', '<p v-foo />'],
		['an import may be the component of the file', '', 'import Foo from "./element";', '<component :is="b" />'],
		['the component has the name of its tag', '', 'defineOptions({ name: "Foo" });', '<p /><Foo />'],
		['the slots are declared', '', 'defineSlots<{ a(): any }>();', '<p /><slot name="a" />'],
		['another element narrows the variable', 'let a = b;', 'let a = c;', '<p v-if="a.b" /><i>{{ a }}</i>'],
	] as const
) {
	test(`gives an element of a template the code and the scope of a fresh project once ${name}`, () => {
		const contentOf = (script: string) =>
			`<script setup lang="ts">\n${script}\n</script>\n<template><b>{{ d }}</b>${template}</template>\n`;
		assertSameAsFresh(contentOf(before), contentOf(after));
	});
}

for (
	const [name, before, after] of [
		[
			'the condition around it is another',
			'<b v-if="a.b"><p><i @click="c()" /></p></b>',
			'<b v-if="a.c"><p><i @click="c()" /></p></b>',
		],
		['the names before it are more', '<p><i><Foo /></i></p>', '<Foo /><p><i><Foo /></i></p>'],
		[
			'the comment before it is farther from it',
			'<!-- @vue-ignore --><i :a="b" />',
			'<!-- @vue-ignore --> <i :a="b" />',
		],
		[
			'it moved',
			'<p><i v-for="(a, b) in 9" v-foo="a" :class="{ b }" :c @click="d(" /></p>',
			'{{ a }}<p><i v-for="(a, b) in 9" v-foo="a" :class="{ b }" :c @click="d(" /></p>',
		],
		['it moved and reads a slot', '<p>{{ $slots.a }}{{ $slots[b] }}</p>', '<br><p>{{ $slots.a }}{{ $slots[b] }}</p>'],
		[
			'a block scope around it declares the variable that it reads',
			'<p v-for="b in 9"><u><i>{{ c }}</i></u></p>',
			'<p v-for="c in 9"><u><i>{{ c }}</i></u></p>',
		],
		[
			'a block scope around the one around it declares the variable that it reads',
			'<p v-for="b in 9"><u v-for="a in 9"><i>{{ c }}</i></u></p>',
			'<p v-for="c in 9"><u v-for="a in 9"><i>{{ c }}</i></u></p>',
		],
		[
			'a block scope around it declares the variable no longer',
			'<Foo v-slot="{ c }"><u><i :c /></u></Foo>',
			'<Foo v-slot="{ b }"><u><i :c /></u></Foo>',
		],
		[
			'a block scope around it declares the variable somewhere else',
			'<p v-for="c in 9"><u><i>{{ c }}</i></u></p>',
			'<p v-for="(b, c) in 9"><u><i>{{ c }}</i></u></p>',
		],
		[
			'another element before it reads a variable around it',
			'<p v-for="b in 9"><i>{{ c }}</i><u><i @click="c()" /></u></p>',
			'<p v-for="b in 9"><i>{{ b }}</i><u><i @click="c()" /></u></p>',
		],
		[
			'it is in a component',
			'<div><p><template #a="{ b }">{{ b }}</template></p></div>',
			'<Foo><p><template #a="{ b }">{{ b }}</template></p></Foo>',
		],
		[
			'it is there twice',
			'<p v-for="b in 9"><i :c="b" /></p>',
			'<p v-for="b in 9"><i :c="b" /><i :c="b" /></p>',
		],
		[
			'it is there twice with a block scope',
			'<p v-for="b in 9">{{ b }}</p>',
			'<p v-for="b in 9">{{ b }}</p><p v-for="b in 9">{{ b }}</p>',
		],
		['it is before the one that was before it', '<i>{{ a }}</i><u>{{ c }}</u>', '<u>{{ c }}</u><i>{{ a }}</i>'],
	] as const
) {
	test(`gives an element of a template the code and the scope of a fresh project once ${name}`, () => {
		const contentOf = (template: string) =>
			`<script setup lang="ts">const a = { b: 1 };</script>\n<template><b>{{ d }}</b>${template}</template>\n<style scoped>.b {}</style>`;
		assertSameAsFresh(contentOf(before), contentOf(after));
	});
}

test('gives an element of a template the code and the scope of a fresh project once an option is another', () => {
	const content = '<template><p>{{ $attrs.a }}</p></template>\n';
	assertSameAsFresh(content, `<!-- @inferTemplateDollarAttrs true -->\n${content}`);
	assertSameAsFresh(`<!-- @inferTemplateDollarAttrs true -->\n${content}`, content);
});
