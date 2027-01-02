import type { TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

test('Inline handler leading', async () => {
	assert.strictEqual(
		await requestInlayHintsResult(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			let a = 0;
			</script>

			<template>
				<div @click="a = 1"></div>
			</template>
		`,
		),
		`
			<script setup lang="ts">
			let a = 0;
			</script>

			<template>
				<div @click="/* $event => */a = 1"></div>
			</template>
		`,
	);
});

test('Missing props', async () => {
	assert.strictEqual(
		await requestInlayHintsResult(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			declare const Foo: new () => {
				$props: {
					foo: string;
				};
			}
			</script>

			<template>
				<Foo></Foo>
			</template>
		`,
		),
		`
			<script setup lang="ts">
			declare const Foo: new () => {
				$props: {
					foo: string;
				};
			}
			</script>

			<template>
				<Foo/* foo */></Foo>
			</template>
		`,
	);
});

test('Missing props of a union are those that all members have that the tag can be of', async () => {
	const content = `
			<script setup lang="ts">
			type Three = { kind: 1; one: 1 } | { kind: 2; two: 1; both: 1 } | { kind: 3; three: 1; both: 1 };
			declare const Text: new () => { $props: { type: 'text' } | { type: 'link'; href: string } };
			declare const Kinds: new () => { $props: Three };
			declare const Maybe: new () => { $props: { kind: 1; size?: 1 } | { kind: 2; size: 1 } };
			declare const Generic: <T extends string>(props: { of: T } & ({ type: 'text' } | { type: 'link'; href: string })) => any;
			declare const either: 'text' | 'link';
			declare const oneOrTwo: 1 | 2;
			</script>

			<template>
				<Text/* type */ />
				<Text/* href */ type="link" />
				<Text type="link" href="" />
				<Text type="text" />
				<Text :type="either" />
				<Text type="none" />
				<component/* href */ :is="Text" type="link" />
				<Kinds/* kind */ />
				<Kinds/* three *//* both */ :kind="3" />
				<Kinds :kind="oneOrTwo" />
				<Maybe/* kind */ />
				<Maybe :kind="1" />
				<Maybe/* size */ :kind="2" />
				<Generic/* href */ of="a" type="link" />
				<Generic of="a" type="text" />
			</template>
		`;
	assert.strictEqual(
		await requestInlayHintsResult('tsconfigProject/fixture.vue', 'vue', content.replace(/\/\*.*?\*\//g, '')),
		content,
	);
});

test('Options wrapper', async () => {
	assert.strictEqual(
		await requestInlayHintsResult(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script>
			export default {};
			</script>
		`,
		),
		`
			<script>
			export default /* (await import('vue')).defineComponent( */{}/* ) */;
			</script>
		`,
	);
});

test('Destructured props', async () => {
	assert.strictEqual(
		await requestInlayHintsResult(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			import { watch } from 'vue';

			const { foo, bar, ...props } = defineProps<{
				foo: string;
				bar: string;
				baz: string;
			}>();

			type foo = foo[string] & typeof foo;

			interface foo extends (typeof foo) {
				foo: string;
				foo(foo: string): void;
				foo: (foo: string) => void;
			}

			const obj = {
				foo: foo,
				[foo]: '',
				foo,
				foo(foo) { },
				foo: function (foo) { },
				get bar() { return this.foo; },
				set bar(val) { this.foo = val; }
			};

			function func(foo) { }

			class cls {
				foo: string = foo;
				constructor(foo) { }
			}

			for (const char of foo) { }

			try { } catch (foo) { }

			watch(() => foo, (foo) => {
				console.log(foo, bar, props.baz);
			});
			</script>
		`,
		),
		`
			<script setup lang="ts">
			import { watch } from 'vue';

			const { foo, bar, ...props } = defineProps<{
				foo: string;
				bar: string;
				baz: string;
			}>();

			type foo = foo[string] & typeof /* props. */foo;

			interface foo extends (typeof /* props. */foo) {
				foo: string;
				foo(foo: string): void;
				foo: (foo: string) => void;
			}

			const obj = {
				foo: /* props. */foo,
				[/* props. */foo]: '',
				foo/* : props.foo */,
				foo(foo) { },
				foo: function (foo) { },
				get bar() { return this.foo; },
				set bar(val) { this.foo = val; }
			};

			function func(foo) { }

			class cls {
				foo: string = /* props. */foo;
				constructor(foo) { }
			}

			for (const char of /* props. */foo) { }

			try { } catch (foo) { }

			watch(() => /* props. */foo, (foo) => {
				console.log(foo, /* props. */bar, props.baz);
			});
			</script>
		`,
	);
});

test('Destructured props with escaped identifiers', async () => {
	assert.strictEqual(
		await requestInlayHintsResult(
			'tsconfigProject/fixture.vue',
			'vue',
			String.raw`
			<script setup lang="ts">
			const { f\u006fo } = definePr\u006fps<{ foo: string }>();
			console.log(f\u006fo, foo, { f\u006fo });
			</script>
		`,
		),
		String.raw`
			<script setup lang="ts">
			const { f\u006fo } = definePr\u006fps<{ foo: string }>();
			console.log(/* props. */f\u006fo, /* props. */foo, { f\u006fo/* : props.foo */ });
			</script>
		`,
	);
});

test('Destructured props var declaration shadowing', async () => {
	assert.strictEqual(
		await requestInlayHintsResult(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			const { foo, bar } = defineProps<{
				foo?: string;
				bar?: string;
			}>();
			let baz: string | undefined;

			function nestedBlock() {
				baz = foo;
				{
					var foo = "local";
				}
				baz = foo;
			}

			function forLoop() {
				baz = foo;
				for (var foo = "local"; false;) {}
			}

			function nestedFunction() {
				function nested() {
					{
						var foo = "local";
					}
					return foo;
				}
				baz = foo;
				nested();
			}

			console.log(bar);
			</script>
		`,
		),
		`
			<script setup lang="ts">
			const { foo, bar } = defineProps<{
				foo?: string;
				bar?: string;
			}>();
			let baz: string | undefined;

			function nestedBlock() {
				baz = foo;
				{
					var foo = "local";
				}
				baz = foo;
			}

			function forLoop() {
				baz = foo;
				for (var foo = "local"; false;) {}
			}

			function nestedFunction() {
				function nested() {
					{
						var foo = "local";
					}
					return foo;
				}
				baz = /* props. */foo;
				nested();
			}

			console.log(/* props. */bar);
			</script>
		`,
	);
});

test('#4720', async () => {
	assert.strictEqual(
		await requestInlayHintsResult(
			'fixture.vue',
			'vue',
			`
			<template>
				<div :foo.attr></div>
			</template>
		`,
		),
		`
			<template>
				<div :foo.attr/* ="foo" */></div>
			</template>
		`,
	);
});

test('#6510', async () => {
	assert.strictEqual(
		await requestInlayHintsResult(
			'fixture.vue',
			'vue',
			`
			<template>
				<input :data-slot :aria-label>
			</template>
		`,
		),
		`
			<template>
				<input :data-slot/* ="dataSlot" */ :aria-label/* ="ariaLabel" */>
			</template>
		`,
	);
});

test('#4855', async () => {
	assert.strictEqual(
		await requestInlayHintsResult(
			'fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			import { toString } from './utils';

			const { foo } = defineProps<{ foo: string }>();
			console.log(foo);
			</script>
		`,
		),
		`
			<script setup lang="ts">
			import { toString } from './utils';

			const { foo } = defineProps<{ foo: string }>();
			console.log(/* props. */foo);
			</script>
		`,
	);
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

async function requestInlayHintsResult(fileName: string, languageId: string, content: string) {
	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	const inlayHints = await server.vueserver.sendInlayHintRequest(document.uri, {
		start: document.positionAt(0),
		end: document.positionAt(content.length),
	});
	assert.notStrictEqual(inlayHints, undefined);
	assert.ok(inlayHints!.length > 0);

	let text = document.getText();
	for (const hint of inlayHints!.sort((a, b) => document.offsetAt(b.position) - document.offsetAt(a.position))) {
		const offset = document.offsetAt(hint.position);
		const label = Array.isArray(hint.label) ? hint.label.map(part => part.value).join('') : hint.label;
		text = text.slice(0, offset) + '/* ' + label + ' */' + text.slice(offset);
	}

	return text;
}

async function prepareDocument(fileName: string, languageId: string, content: string) {
	const server = await getLanguageServer();
	const uri = URI.file(`${testWorkspacePath}/${fileName}`);
	const document = await server.open(uri.toString(), languageId, content);
	if (openedDocuments.every(d => d.uri !== document.uri)) {
		openedDocuments.push(document);
	}
	return document;
}
