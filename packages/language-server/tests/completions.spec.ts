import type { TextDocument, TextEdit } from '@volar/language-server';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { afterEach, test } from 'node:test';
import type * as ts from 'typescript';
import { URI } from 'vscode-uri';
import { dedent } from '../../../tests/dedent.ts';
import { getLanguageServer, testWorkspacePath } from './server.ts';

test('Vue tags', async () => {
	assert.deepStrictEqual(
		(await requestCompletionListToVueServer('fixture.vue', 'vue', `<|`)).items.map(item => item.label),
		[
			'template',
			'script',
			'script setup',
			'style',
			'script lang="ts"',
			'script lang="js"',
			'script lang="tsx"',
			'script lang="jsx"',
			'script setup lang="ts"',
			'script setup lang="js"',
			'script setup lang="tsx"',
			'script setup lang="jsx"',
			'style lang="css"',
			'style lang="css" scoped',
			'style lang="css" module',
			'style lang="scss"',
			'style lang="scss" scoped',
			'style lang="scss" module',
			'style lang="less"',
			'style lang="less" scoped',
			'style lang="less" module',
			'style lang="stylus"',
			'style lang="stylus" scoped',
			'style lang="stylus" module',
			'style lang="postcss"',
			'style lang="postcss" scoped',
			'style lang="postcss" module',
			'style lang="sass"',
			'style lang="sass" scoped',
			'style lang="sass" module',
			'template lang="pug"',
		],
	);
});

test('#4670', async () => {
	assert.deepStrictEqual(
		(await requestCompletionListToVueServer('fixture.vue', 'vue', `<template><div click| /></template>`)).items.map(
			item => item.label,
		).filter(label => label.includes('click')),
		[
			'@dblclick',
			'v-on:dblclick',
			'@auxclick',
			'v-on:auxclick',
			'@click',
			'v-on:click',
		],
	);
});

test('HTML tags and built-in components', async () => {
	assert.deepStrictEqual(
		(await requestCompletionListToVueServer('tsconfigProject/empty.vue', 'vue', `<template><| /></template>`)).items
			.map(item => item.label),
		[
			'!DOCTYPE',
			'Teleport',
			'Suspense',
			'KeepAlive',
			'BaseTransition',
			'Transition',
			'TransitionGroup',
			'Empty',
			'a',
			'abbr',
			'address',
			'area',
			'article',
			'aside',
			'audio',
			'b',
			'base',
			'bdi',
			'bdo',
			'blockquote',
			'body',
			'br',
			'button',
			'canvas',
			'caption',
			'cite',
			'code',
			'col',
			'colgroup',
			'data',
			'datalist',
			'dd',
			'del',
			'details',
			'dfn',
			'dialog',
			'div',
			'dl',
			'dt',
			'em',
			'embed',
			'fieldset',
			'figcaption',
			'figure',
			'footer',
			'form',
			'h1',
			'h2',
			'h3',
			'h4',
			'h5',
			'h6',
			'head',
			'header',
			'hgroup',
			'hr',
			'html',
			'i',
			'iframe',
			'img',
			'input',
			'ins',
			'kbd',
			'keygen',
			'label',
			'legend',
			'li',
			'link',
			'main',
			'map',
			'mark',
			'menu',
			'meta',
			'meter',
			'nav',
			'noindex',
			'noscript',
			'object',
			'ol',
			'optgroup',
			'option',
			'output',
			'p',
			'param',
			'picture',
			'pre',
			'progress',
			'q',
			'rp',
			'rt',
			'ruby',
			's',
			'samp',
			'script',
			'section',
			'select',
			'small',
			'source',
			'span',
			'strong',
			'style',
			'sub',
			'summary',
			'sup',
			'table',
			'template',
			'tbody',
			'td',
			'textarea',
			'tfoot',
			'th',
			'thead',
			'time',
			'title',
			'tr',
			'track',
			'u',
			'ul',
			'var',
			'video',
			'wbr',
			'webview',
			'svg',
			'animate',
			'animateMotion',
			'animateTransform',
			'circle',
			'clipPath',
			'defs',
			'desc',
			'ellipse',
			'feBlend',
			'feColorMatrix',
			'feComponentTransfer',
			'feComposite',
			'feConvolveMatrix',
			'feDiffuseLighting',
			'feDisplacementMap',
			'feDistantLight',
			'feDropShadow',
			'feFlood',
			'feFuncA',
			'feFuncB',
			'feFuncG',
			'feFuncR',
			'feGaussianBlur',
			'feImage',
			'feMerge',
			'feMergeNode',
			'feMorphology',
			'feOffset',
			'fePointLight',
			'feSpecularLighting',
			'feSpotLight',
			'feTile',
			'feTurbulence',
			'filter',
			'foreignObject',
			'g',
			'image',
			'line',
			'linearGradient',
			'marker',
			'mask',
			'metadata',
			'mpath',
			'path',
			'pattern',
			'polygon',
			'polyline',
			'radialGradient',
			'rect',
			'set',
			'stop',
			'switch',
			'symbol',
			'text',
			'textPath',
			'tspan',
			'use',
			'view',
			'component',
			'slot',
		],
	);
});

test('Auto import', async () => {
	await configureAutoImports();
	assert.deepStrictEqual(
		(await requestCompletionListToVueServer('tsconfigProject/empty.vue', 'vue', `<template><| /></template>`)).items
			.map(item => item.label),
		[
			'!DOCTYPE',
			'Teleport',
			'Suspense',
			'KeepAlive',
			'BaseTransition',
			'Transition',
			'TransitionGroup',
			'Empty',
			'a',
			'abbr',
			'address',
			'area',
			'article',
			'aside',
			'audio',
			'b',
			'base',
			'bdi',
			'bdo',
			'blockquote',
			'body',
			'br',
			'button',
			'canvas',
			'caption',
			'cite',
			'code',
			'col',
			'colgroup',
			'data',
			'datalist',
			'dd',
			'del',
			'details',
			'dfn',
			'dialog',
			'div',
			'dl',
			'dt',
			'em',
			'embed',
			'fieldset',
			'figcaption',
			'figure',
			'footer',
			'form',
			'h1',
			'h2',
			'h3',
			'h4',
			'h5',
			'h6',
			'head',
			'header',
			'hgroup',
			'hr',
			'html',
			'i',
			'iframe',
			'img',
			'input',
			'ins',
			'kbd',
			'keygen',
			'label',
			'legend',
			'li',
			'link',
			'main',
			'map',
			'mark',
			'menu',
			'meta',
			'meter',
			'nav',
			'noindex',
			'noscript',
			'object',
			'ol',
			'optgroup',
			'option',
			'output',
			'p',
			'param',
			'picture',
			'pre',
			'progress',
			'q',
			'rp',
			'rt',
			'ruby',
			's',
			'samp',
			'script',
			'section',
			'select',
			'small',
			'source',
			'span',
			'strong',
			'style',
			'sub',
			'summary',
			'sup',
			'table',
			'template',
			'tbody',
			'td',
			'textarea',
			'tfoot',
			'th',
			'thead',
			'time',
			'title',
			'tr',
			'track',
			'u',
			'ul',
			'var',
			'video',
			'wbr',
			'webview',
			'svg',
			'animate',
			'animateMotion',
			'animateTransform',
			'circle',
			'clipPath',
			'defs',
			'desc',
			'ellipse',
			'feBlend',
			'feColorMatrix',
			'feComponentTransfer',
			'feComposite',
			'feConvolveMatrix',
			'feDiffuseLighting',
			'feDisplacementMap',
			'feDistantLight',
			'feDropShadow',
			'feFlood',
			'feFuncA',
			'feFuncB',
			'feFuncG',
			'feFuncR',
			'feGaussianBlur',
			'feImage',
			'feMerge',
			'feMergeNode',
			'feMorphology',
			'feOffset',
			'fePointLight',
			'feSpecularLighting',
			'feSpotLight',
			'feTile',
			'feTurbulence',
			'filter',
			'foreignObject',
			'g',
			'image',
			'line',
			'linearGradient',
			'marker',
			'mask',
			'metadata',
			'mpath',
			'path',
			'pattern',
			'polygon',
			'polyline',
			'radialGradient',
			'rect',
			'set',
			'stop',
			'switch',
			'symbol',
			'text',
			'textPath',
			'tspan',
			'use',
			'view',
			'component',
			'slot',
			'applyCheckboxModel',
			'applyDynamicModel',
			'applyRadioModel',
			'applySelectModel',
			'applyTextModel',
			'applyVShow',
			'BaseTransition',
			'BaseTransitionPropsValidators',
			'callWithAsyncErrorHandling',
			'callWithErrorHandling',
			'camelize',
			'capitalize',
			'child',
			'cloneVNode',
			'Comment',
			'Comment$1',
			'compile',
			'compileToFunction',
			'computed',
			'createApp',
			'createAssetComponent',
			'createBaseVNode',
			'createBlock',
			'createCommentVNode',
			'createComponent',
			'createComponentWithFallback',
			'createDynamicComponent',
			'createElementBlock',
			'createElementVNode',
			'createFor',
			'createForSlots',
			'createHydrationRenderer',
			'createIf',
			'createIfChain',
			'createInvoker',
			'createKeyedFragment',
			'createPlainElement',
			'createRenderer',
			'createSelector',
			'createSlot',
			'createSlots',
			'createSSRApp',
			'createStaticVNode',
			'createTemplateRefSetter',
			'createTextNode',
			'createTextVNode',
			'createVaporApp',
			'createVaporSSRApp',
			'createVNode',
			'customRef',
			'defineAsyncComponent',
			'defineComponent',
			'defineCustomElement',
			'defineSSRCustomElement',
			'defineVaporAsyncComponent',
			'defineVaporComponent',
			'defineVaporCustomElement',
			'defineVaporSSRCustomElement',
			'delegate',
			'delegateEvents',
			'DeprecationTypes',
			'devtools',
			'DynamicFragment',
			'effect',
			'effectScope',
			'EffectScope',
			'ErrorCodes',
			'extend',
			'Fixture',
			'Fragment',
			'getCurrentApp',
			'getCurrentInstance',
			'getCurrentScope',
			'getCurrentWatcher',
			'getDefaultValue',
			'getRestElement',
			'getTransitionRawChildren',
			'guardReactiveProps',
			'h',
			'handleError',
			'hasInjectionContext',
			'hydrate',
			'hydrateOnIdle',
			'hydrateOnInteraction',
			'hydrateOnMediaQuery',
			'hydrateOnVisible',
			'initCustomFormatter',
			'inject',
			'insert',
			'isFragment',
			'isKeepAliveEnabled',
			'isMemoSame',
			'isProxy',
			'isReactive',
			'isReadonly',
			'isRef',
			'isRuntimeOnly',
			'isShallow',
			'isSuspenseEnabled',
			'isTransitionEnabled',
			'isVaporComponent',
			'isVaporInteropEnabled',
			'isVNode',
			'jsx',
			'jsxDEV',
			'jsxs',
			'KeepAlive',
			'markRaw',
			'mergeProps',
			'MoveType',
			'next',
			'nextTick',
			'nodeOps',
			'normalizeClass',
			'normalizeProps',
			'normalizeStyle',
			'nthChild',
			'NULL_DYNAMIC_COMPONENT',
			'on',
			'onActivated',
			'onBeforeMount',
			'onBeforeUnmount',
			'onBeforeUpdate',
			'onBinding',
			'onDeactivated',
			'onErrorCaptured',
			'onMounted',
			'onRenderTracked',
			'onRenderTriggered',
			'onScopeDispose',
			'onServerPrefetch',
			'onUnmounted',
			'onUpdated',
			'onWatcherCleanup',
			'openBlock',
			'patchProp',
			'popScopeId',
			'provide',
			'proxyRefs',
			'pushScopeId',
			'queuePostFlushCb',
			'reactive',
			'ReactiveEffect',
			'ReactiveFlags',
			'readonly',
			'ref',
			'registerRuntimeCompiler',
			'remove',
			'render',
			'renderEffect',
			'renderList',
			'renderSlot',
			'resolveComponent',
			'resolveDirective',
			'resolveDynamicComponent',
			'resolveOwnerComponent',
			'resolveTransitionHooks',
			'setAttr',
			'setBlockKey',
			'setBlockTracking',
			'setClass',
			'setClassName',
			'setDevtoolsHook',
			'setDOMProp',
			'setDynamicEvents',
			'setDynamicProps',
			'setElementText',
			'setHtml',
			'setInsertionState',
			'setIsHydratingEnabled',
			'setListener',
			'setProp',
			'setStaticTemplateRef',
			'setStyle',
			'setTemplateRefBinding',
			'setText',
			'setTransitionHooks',
			'setValue',
			'setVaporInteropEnabled',
			'shallowReactive',
			'shallowReadonly',
			'shallowRef',
			'ssrContextKey',
			'Static',
			'stop',
			'Suspense',
			'syncSelectValue',
			'Teleport',
			'template',
			'Text',
			'toDisplayString',
			'toHandlerKey',
			'toHandlers',
			'toRaw',
			'toRef',
			'toRefs',
			'toValue',
			'TrackOpTypes',
			'transformVNodeArgs',
			'Transition',
			'TransitionGroup',
			'TriggerOpTypes',
			'triggerRef',
			'txt',
			'unref',
			'useAttrs',
			'useCssModule',
			'useCssVars',
			'useHost',
			'useId',
			'useInstanceInfo',
			'useModel',
			'useShadowRoot',
			'useSlots',
			'useSSRContext',
			'useTemplateRef',
			'useTransitionState',
			'useVaporCssVars',
			'VaporComponentInstance',
			'VaporElement',
			'VaporFragment',
			'vaporInteropPlugin',
			'VaporKeepAlive',
			'VaporTeleport',
			'VaporTransition',
			'VaporTransitionGroup',
			'version',
			'vModelCheckbox',
			'vModelDynamic',
			'vModelRadio',
			'vModelSelect',
			'vModelText',
			'vShow',
			'VueElement',
			'VueElementBase',
			'warn',
			'watch',
			'watchEffect',
			'watchPostEffect',
			'watchSyncEffect',
			'withCtx',
			'withDirectives',
			'withKeepAliveEnabled',
			'withKeys',
			'withMemo',
			'withModifiers',
			'withOnce',
			'withScopeId',
			'withSuspenseEnabled',
			'withTransitionEnabled',
			'withVaporDirectives',
			'withVaporKeys',
			'withVaporModifiers',
		],
	);
});

test('A component is not imported by a name that the script has', async () => {
	await configureAutoImports();
	const isImport = ({ source }: ts.CompletionEntry) => !!source?.endsWith('/empty.vue');

	for (
		const [attrs, script, count] of [
			['setup lang="ts"', `const Other = 1;`, 1],
			['setup lang="ts"', `const Empty = 1;`, 0],
			['setup lang="ts"', `const { a: [Empty] } = { a: [1] };`, 0],
			['setup lang="ts"', `function Empty() {}`, 0],
			['setup lang="ts"', `enum Empty {}`, 0],
			['setup lang="ts"', `namespace Empty { export const a = 1; }`, 0],
			['setup lang="ts"', `import type { Empty } from './other';`, 0],
			// a type and a value can have one name
			['setup lang="ts"', `type Empty = 1;`, 1],
			['setup lang="ts"', `interface Empty {}`, 1],
			['setup lang="ts"', `declare namespace Empty { type A = 1; }`, 1],
			['setup lang="ts"', `interface Empty {}\nconst Empty: Empty = {};`, 0],
			['setup lang="ts"', `const Empty: Empty = {};\ninterface Empty {}`, 0],
			['setup lang="ts"', `import Empty from './empty.vue';`, 0],
			['setup lang="ts"', `import Empty from './other.vue';`, 0],
			['setup lang="ts"', `import { Empty } from './other';`, 0],
			['setup lang="ts"', `import { ref as Empty } from 'vue';`, 0],
			['setup lang="ts"', `import { Empty as Other } from './other';`, 1],
			// the code of the script is that of a function here
			['setup lang="ts" generic="T"', `const Empty = 1;`, 0],
			['lang="ts"', `const Empty = 1;\nexport default {};`, 0],
		] as const
	) {
		const { items } = await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script ${attrs}>\n${script}\n</script>\n<template><Em|</template>`,
		);
		assert.strictEqual(
			items.filter(item => item.label === 'Empty' && item.labelDetails?.description === './empty.vue').length,
			count,
			`${attrs} ${script}`,
		);
	}

	for (
		const [fileName, content, count] of [
			['fixture.vue', `<script setup lang="ts">\nEm|\n</script>`, 1],
			['fixture.vue', `<script setup lang="ts">\nconst Empty = 1;\nEm|\n</script>`, 0],
			['fixture.vue', `<script setup lang="ts">\nimport Empty|\n</script>`, 1],
			['fixture.ts', `Em|`, 1],
			['fixture.ts', `const Empty = 1;\nEm|`, 0],
			['fixture.ts', `interface Empty {}\nEm|`, 1],
		] as const
	) {
		const entries = await requestCompletionListToTsServer(
			`tsconfigProject/${fileName}`,
			fileName.endsWith('.ts') ? 'typescript' : 'vue',
			content,
		);
		assert.strictEqual(entries.filter(entry => entry.name === 'Empty' && isImport(entry)).length, count, content);
	}
});

test('A component is not completed at a tag by a name that no tag can have', async () => {
	await configureAutoImports();
	const { items } = await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`<template><|</template>`,
	);
	const labels = items.map(item => item.label);
	assert.ok(labels.includes('Empty'));
	// `<按鈕>` is text for the parser
	assert.ok(!labels.includes('按鈕'));
	const entries = await requestCompletionListToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`<script setup lang="ts">\n按|\n</script>`,
	);
	assert.ok(entries.some(({ name }) => name === '按鈕'));
});

test('A component that the script imports and the template cannot use yet', async () => {
	await configureAutoImports();
	for (
		const [script, expected] of [
			[
				`<script setup lang="ts">\nimport type Empty from './empty.vue';\n</script>`,
				`<script setup lang="ts">\nimport Empty from './empty.vue';\n</script>`,
			],
			[
				`<script lang="ts">\nimport Empty from './empty.vue';\nexport default { name: 'A' };\n</script>`,
				`<script lang="ts">\nimport Empty from './empty.vue';\nexport default { name: 'A', components: { Empty } };\n</script>`,
			],
			[
				`<script lang="ts">\nimport type Empty from './empty.vue';\nexport default { components: {} };\n</script>`,
				`<script lang="ts">\nimport Empty from './empty.vue';\nexport default { components: { Empty } };\n</script>`,
			],
			// nothing is missing
			[
				`<script lang="ts">\nimport Empty from './empty.vue';\nexport default { components: { Empty } };\n</script>`,
				undefined,
			],
			// no component
			[`<script lang="ts">\nimport Empty from './empty';\nexport default {};\n</script>`, undefined],
		] as const
	) {
		const content = `${script}\n<template><Em|</template>`;
		const { items } = await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content);
		const imports = items.filter(item => item.label === 'Empty' && item.labelDetails?.description);
		assert.strictEqual(imports.length, expected ? 1 : 0, script);
		if (expected) {
			const server = await getLanguageServer();
			const { textEdit, additionalTextEdits } = await server.vueserver.sendCompletionResolveRequest(imports[0]!);
			const document = await prepareDocument('tsconfigProject/fixture.vue', 'vue', content.replace('|', ''));
			let text = document.getText();
			for (const { newText, range } of [textEdit as TextEdit, ...[...additionalTextEdits!].reverse()]) {
				text = text.slice(0, document.offsetAt(range.start)) + newText + text.slice(document.offsetAt(range.end));
			}
			assert.strictEqual(text, `${expected}\n<template><Empty</template>`);
		}
	}
});

test('Boolean props', async () => {
	assert.deepStrictEqual(
		await requestCompletionItemToVueServer(
			'fixture.vue',
			'vue',
			`
		<template>
			<Comp f| />
		</template>

		<script setup lang="ts">
		declare function Comp(props: { foo: boolean }): void;
		</script>
		`,
			'foo',
		),
		{
			insertTextFormat: 1,
			kind: 12,
			label: 'foo',
			textEdit: {
				newText: 'foo',
				range: {
					end: {
						character: 10,
						line: 2,
					},
					start: {
						character: 9,
						line: 2,
					},
				},
			},
		},
	);

	assert.deepStrictEqual(
		await requestCompletionItemToVueServer(
			'fixture.vue',
			'vue',
			`
		<template>
			<div sty| />
		</template>
		`,
			'style',
		),
		{
			command: {
				command: 'editor.action.triggerSuggest',
				title: 'Suggest',
			},
			insertTextFormat: 1,
			kind: 12,
			label: 'style',
			textEdit: {
				newText: 'style="$1"',
				range: {
					end: {
						character: 11,
						line: 2,
					},
					start: {
						character: 8,
						line: 2,
					},
				},
			},
		},
	);
});

test('Globals are offered in the script of a VitePress page and not in its template', async () => {
	const page = (script: string, template: string) =>
		`<script setup lang="ts">\nconst a = ${script};\n</script>\n\n<div>{{ ${template} }}</div>\n`;
	// a page on disk: the TypeScript server finds the pages of a project on disk
	const labels = async (content: string) =>
		(await requestCompletionListToTsServer('tscBuild/vitepress/main.md', 'markdown', content)).map(entry => entry.name);

	assert.ok((await labels(page('docum|', 'a'))).includes('document'));
	assert.ok(!(await labels(page('1', 'docum|'))).includes('document'));
});

test('Directives', async () => {
	await requestCompletionItemToVueServer('fixture.vue', 'vue', `<template><div v-ht|></div></template>`, 'v-html');
	await requestCompletionItemToVueServer('fixture.vue', 'vue', `<template><div v-cl|></div></template>`, 'v-cloak');
	await requestCompletionItemToVueServer('fixture.vue', 'vue', `<template><div v-el|></div></template>`, 'v-else');
	await requestCompletionItemToVueServer('fixture.vue', 'vue', `<template><div v-p|></div></template>`, 'v-pre');
});

test('Directive modifiers', async () => {
	assert.strictEqual(
		(await requestCompletionListToVueServer(
			'fixture.vue',
			'vue',
			`<template><div :foo.|></div></template>`,
		)).items.filter(item => item.label === 'camel').length,
		1,
	);

	assert.deepStrictEqual(
		(await requestCompletionListToTsServer(
			'fixture.vue',
			'vue',
			`
			<template>
				<div v-foo.|></div>
			</template>

			<script setup lang="ts">
			let vFoo!: import('vue').FunctionDirective<any, any, 'attr' | 'prop'>;
			</script>
		`,
		)).map(item => item.name),
		[
			'attr',
			'prop',
		],
	);
});

for (const expression of ['|count', 'cou|nt', 'count|']) {
	test(`setup binding completion at ${expression}`, async () => {
		const completions = await requestCompletionListToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts">
import { ref } from 'vue';
const count = ref(1);
const counter = ref(2);
</script>
<template>{{ ${expression} }}</template>`,
		);
		const names = completions.map(item => item.name);
		assert.ok(names.includes('count'));
		assert.ok(names.includes('counter'));
		assert.ok(!names.includes('value'));
	});
}

for (
	const template of [
		'<span v-for="item in [1]">{{ cou|nt }}</span>',
		'{{ [1].map(item => cou|nt) }}',
	]
) {
	test(`setup binding completion retains local scope in ${template}`, async () => {
		const completions = await requestCompletionListToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts">
import { ref } from 'vue';
const count = ref(1);
const counter = ref(2);
</script>
<template>${template}</template>`,
		);
		const names = completions.map(item => item.name);
		assert.ok(names.includes('count'));
		assert.ok(names.includes('counter'));
		assert.ok(names.includes('item'));
		assert.ok(!names.includes('value'));
	});
}

// every place where an expression starts: with nothing typed, and with a name that no scope has yet
for (
	const [place, ...locals] of [
		// where the expression is empty
		['<template>{{ | }}</template>'],
		['<template>{{|}}</template>'],
		['<template><div :title="|"></div></template>'],
		['<template><Foo :title="|" /></template>'],
		['<template><div v-if="|"></div></template>'],
		['<template><div v-show="|"></div></template>'],
		['<template><input v-model="|"></template>'],
		['<template><div v-bind="|"></div></template>'],
		['<template><div @click="|"></div></template>', '$event'],
		['<template><div v-for="item in [1]" :key="|"></div></template>', 'item'],
		['<template><div v-for="item in |"></div></template>'],
		['<template><div /></template>\n<style>div { color: v-bind(|); }</style>'],
		// where a name is missing
		['<template>{{ count + | }}</template>'],
		['<template>{{ !| }}</template>'],
		['<template>{{ (() => { const x = | })() }}</template>'],
		['<template><div v-for="item in [1]">{{ (() => { const x = | })() }}</div></template>', 'item'],
		['<template>{{ count ? | : 1 }}</template>'],
		['<template><div v-for="item in [1]" @click="item ? | : 1"></div></template>', 'item', '$event'],
		['<template><div :class="{ a: | }"></div></template>'],
		['<template><div @click="count = |"></div></template>', '$event'],
		// where the code is complete
		['<template>{{ String(|) }}</template>'],
		['<template>{{ [|] }}</template>'],
		['<template>{{ (() => { | })() }}</template>'],
		// in a function of the expression
		['<template>{{ [1].map(local => |) }}</template>', 'local'],
		['<template>{{ [1].map(local => lo|) }}</template>', 'local'],
		['<template><div @click="() => { const local = 1; return lo|; }"></div></template>', 'local'],
	]
) {
	test(`names of a new expression in ${place}`, async () => {
		const completions = await requestCompletionListToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts">
import { ref } from 'vue';
const count = ref(1);
const counter = ref(2);
defineProps<{ size: number }>();
</script>
${place}`,
		);
		const names = completions.map(item => item.name);
		const expected = ['count', 'counter', 'size', '$attrs', 'Math', ...locals];
		assert.deepStrictEqual(expected.filter(name => !names.includes(name)), []);
		assert.strictEqual(new Set(names).size, names.length);
		assert.ok(!names.includes('window'));
	});
}

for (const place of ['{{ count as | }}', '{{ count.| }}', '<Foo v-bind="{ | }" />']) {
	test(`no names of an expression in ${place}`, async () => {
		const completions = await requestCompletionListToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts">
const count = 1;
function Foo(props: { size: number }) {}
</script>
<template>${place}</template>`,
		);
		const names = completions.map(item => item.name);
		assert.ok(names.length);
		assert.ok(!names.includes('$attrs'));
		assert.ok(!names.includes('count'));
	});
}

// `name` is also a global variable, which a template does not read
for (const place of ['{{ | }}', '{{ String(|) }}']) {
	test(`members of a component without <script setup> in ${place}`, async () => {
		const content = `<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({ data: () => ({ name: 1, count: 1 }) });
</script>
<template>${place}</template>`;
		const completions = await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content);
		assert.deepStrictEqual(
			completions.filter(item => ['name', 'count'].includes(item.name))
				.sort((a, b) => a.name.localeCompare(b.name))
				.map(item => [item.name, item.kind]),
			[['count', 'property'], ['name', 'property']],
		);
		assert.strictEqual(await requestCompletionDisplay(content, 'name'), '(property) name: number');
	});
}

for (
	const [place, name, expected] of [
		['{{ | }}', 'count', 'const count: 1'],
		['{{ | }}', 'size', '(property) size: number'],
		['{{ co| }}', 'count', 'const count: 1'],
		['{{ [1].map(local => lo|) }}', 'local', '(parameter) local: number'],
	] as const
) {
	test(`details of ${name} in ${place}`, async () => {
		const content = `<script setup lang="ts">
const count = 1;
defineProps<{ size: number }>();
</script>
<template>${place}</template>`;
		await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content);
		assert.strictEqual(await requestCompletionDisplay(content, name), expected);
	});
}

test('$event argument', async () => {
	await requestCompletionItemToTsServer(
		'fixture.vue',
		'vue',
		`<template><div @click="console.log($eve|)"></div></template>`,
		'$event',
	);
});

test('<script setup>', async () => {
	await requestCompletionItemToTsServer(
		'fixture.vue',
		'vue',
		`
		<template>{{ f| }}</template>

		<script lang="ts" setup>
		const foo = 1;
		</script>
	`,
		'foo',
	);
});

test('a name that is written with escapes', async () => {
	await requestCompletionItemToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		String.raw`
		<template>{{ co\u006co| }}</template>

		<script lang="ts" setup>
		const color = 1;
		</script>
	`,
		'color',
	);
});

test('completion while typing into a new <script setup>', async () => {
	await requestCompletionItemToTsServer(
		'fixture.vue',
		'vue',
		`
		<template>{{ message }}</template>

		<script lang="ts">
		const message = 'Hello';
		</script>
		<script setup lang="ts">
		mes|
		</script>
	`,
		'message',
	);
});

test('Slot name', async () => {
	const completion = await requestCompletionItemToTsServer(
		'fixture.vue',
		'vue',
		`
		<template>
			<Foo>
				<template #|></template>
			</Foo>
		</template>

		<script lang="ts" setup>
		let Foo: new () => {
			$slots: {
				default: any;
			};
		};
		</script>
	`,
		'default',
	);
	assert.notStrictEqual(completion.replacementSpan, undefined);
	assert.strictEqual(
		(completion.replacementSpan as any).end.offset - (completion.replacementSpan as any).start.offset,
		0,
	);
});

test('Slot name (v-slot:)', async () => {
	const completion = await requestCompletionItemToTsServer(
		'fixture.vue',
		'vue',
		`
		<template>
			<Foo>
				<template v-slot:|></template>
			</Foo>
		</template>

		<script lang="ts" setup>
		let Foo: new () => {
			$slots: {
				default: any;
			};
		};
		</script>
		`,
		'default',
	);
	assert.notStrictEqual(completion.replacementSpan, undefined);
	assert.strictEqual(
		(completion.replacementSpan as any).end.offset - (completion.replacementSpan as any).start.offset,
		0,
	);
});

test('Slot name with a character that no identifier has', async () => {
	for (const name of ['#my|', '#my-|', '#my-sl|', '#my-sl|ot="{ a }"', 'v-slot:my-sl|', `#it's|`]) {
		const content = `<template><Foo><template ${name}></template></Foo></template>
			<script lang="ts" setup>
			declare const Foo: new () => { $slots: { foo(): any; 'my-slot'(props: { a: 1 }): any; "it's"(): any } };
			</script>`;
		const entries = await requestCompletionListToTsServer('fixture.vue', 'vue', content);
		assert.deepStrictEqual(entries.map(({ name }) => name), ['foo', `it's`, 'my-slot'], name);
		// what is written before the cursor and after it
		const { start, end } = entries[2]!.replacementSpan as any;
		const [, written] = /^(?:#|v-slot:)([^=]*)/.exec(name)!;
		assert.strictEqual(end.offset - start.offset, written!.replace('|', '').length, name);
		assert.strictEqual(entries[2]!.insertText, undefined, name);
	}
});

test('Slot name (bare v-slot)', async () => {
	const content = `
	<template>
		<Foo v-slot|></Foo>
	</template>

	<script lang="ts" setup>
	let Foo: new () => {
		$slots: {
			default: any;
		};
	};
	</script>
	`;
	const offset = content.indexOf('|');
	assert.ok(offset >= 0);
	const document = await prepareDocument(
		'fixture.vue',
		'vue',
		content.slice(0, offset) + content.slice(offset + 1),
	);
	const server = await getLanguageServer();
	const res = await server.tsserver.message({
		seq: server.nextSeq(),
		command: 'completions',
		arguments: {
			file: URI.parse(document.uri).fsPath,
			position: offset,
		},
	});
	const completions = (res.success ? res.body : undefined) as ts.CompletionEntry[] | undefined;
	assert.strictEqual(completions?.find(item => item.name === 'default'), undefined);
});

test('#2454', async () => {
	await requestCompletionItemToVueServer(
		'fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		let vLoading: any;
		</script>

		<template>
		<div v-load|="vLoading"></div>
		</template>
	`,
		'v-loading',
	);
});

test('Directives of the directives option', async () => {
	const content = `
		<script lang="ts">
		const myDir = {};
		export default {
			directives: { myDir, Focus: {}, 'kebab-dir': {} },
		};
		</script>

		<template>
		<div v-|></div>
		</template>
	`;
	for (const label of ['v-my-dir', 'v-focus', 'v-kebab-dir']) {
		await requestCompletionItemToVueServer('tsconfigProject/fixture.vue', 'vue', content, label);
	}
});

test.skip('#2511', async () => {
	await prepareDocument('tsconfigProject/component-for-auto-import.vue', 'vue', `<script setup lang="ts"></script>`);
	assert.deepStrictEqual(
		await requestCompletionItemToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			import componentFor|
			</script>
		`,
			'ComponentForAutoImport',
		),
		{
			newText: "import ComponentForAutoImport$1 from './component-for-auto-import.vue';",
			range: {
				end: {
					character: 23,
					line: 2,
				},
				start: {
					character: 4,
					line: 2,
				},
			},
		},
	);
});

test('#3658', async () => {
	await requestCompletionItemToTsServer(
		'fixture.vue',
		'vue',
		`
		<template>
			<Comp>
				<template #foo="foo">
					{{ fo| }}
				</template>
			</Comp>
		</template>
	`,
		'foo',
	);
});

test('#4639', async () => {
	await requestCompletionItemToVueServer(
		'fixture.vue',
		'vue',
		`
		<template>
			<div @click.| />
		</template>
	`,
		'capture',
	);
});

test('#6132', async () => {
	const item = await requestCompletionItemToVueServer(
		'fixture.vue',
		'vue',
		`
		<template>
			<div @click.|.stop />
		</template>
	`,
		'capture',
	);
	assert.deepStrictEqual(item.textEdit, {
		newText: 'capture',
		range: {
			end: {
				character: 15,
				line: 2,
			},
			start: {
				character: 15,
				line: 2,
			},
		},
	});
});

test('Alias path', async () => {
	await requestCompletionItemToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		import Component from '@/|';
		</script>
	`,
		'empty.vue',
	);
});

test('Relative path', async () => {
	await requestCompletionItemToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		import Component from './|';
		</script>
	`,
		'empty.vue',
	);
});

test.skip('Component auto import', async () => {
	assert.deepStrictEqual(
		await requestCompletionItemToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<Emp| />
			</template>
		`,
			'Empty',
		),
		{
			additionalTextEdits: [
				{
					newText: dedent`

						import ComponentForAutoImport from './ComponentForAutoImport.vue';

					`,
					range: {
						end: {
							character: 28,
							line: 1,
						},
						start: {
							character: 28,
							line: 1,
						},
					},
				},
			],
			commitCharacters: [
				'.',
				',',
				';',
				'(',
			],
			detail: dedent`
				Add import from "./ComponentForAutoImport.vue"
				(property) default: DefineComponent<{}, {}, {}, {}, {}, ComponentOptionsMixin, ComponentOptionsMixin, {}, string, PublicProps, ToResolvedProps<{}, {}>, ... 8 more ..., any>
			`,
			documentation: {
				kind: 'markdown',
				value: '',
			},
			insertTextFormat: 1,
			kind: 5,
			label: 'ComponentForAutoImport',
			labelDetails: {
				description: './ComponentForAutoImport.vue',
			},
			sortText: '￿16',
			textEdit: {
				newText: 'ComponentForAutoImport',
				range: {
					end: {
						character: 19,
						line: 5,
					},
					start: {
						character: 6,
						line: 5,
					},
				},
			},
		},
	);
});

test('core#8811', async () => {
	await requestCompletionItemToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		declare const Foo: new () => {
			$props: {
				FooBar: string;
			};
		};
		</script>

		<template>
			<Foo :-| ></Foo>
		</template>
	`,
		':-foo-bar',
	);
});

test('#4796', async () => {
	assert.deepStrictEqual(
		await requestCompletionItemToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<HelloWorld :msg| />
			</template>

			<script lang="ts" setup>
			import { defineComponent } from 'vue';

			const HelloWorld = defineComponent({
				props: {
					/**
					 * The message to display
					 */
					msg: String
				}
			})
			</script>
		`,
			':msg',
		),
		{
			documentation: {
				kind: 'plaintext',
				value: 'The message to display',
			},
			insertTextFormat: 1,
			kind: 5,
			label: ':msg',
			textEdit: {
				newText: ':msg="$1"',
				range: {
					end: {
						character: 20,
						line: 2,
					},
					start: {
						character: 16,
						line: 2,
					},
				},
			},
		},
	);
});

test('Auto insert defines', async () => {
	assert.deepStrictEqual(
		await requestCompletionItemToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script lang="ts" setup>
			defineProps<{
				foo: string;
			}>();
			props|
			</script>
		`,
			'props',
		),
		{
			additionalTextEdits: [
				{
					newText: 'const props = ',
					range: {
						end: {
							character: 3,
							line: 2,
						},
						start: {
							character: 3,
							line: 2,
						},
					},
				},
			],
			commitCharacters: [
				'.',
				',',
				';',
			],
			kind: 6,
			label: 'props',
		},
	);
});

test('Auto insert defines only in script setup', async () => {
	const content = `
<script lang="ts" setup>
defineProps<{ foo: string }>();
</script>

<script lang="ts">
props
</script>

<template>
	<div>{{ props }}</div>
</template>
`;
	for (const textBefore of ['\nprops', '{{ props']) {
		const offset = content.indexOf(textBefore) + textBefore.length;
		const completions = await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			content.slice(0, offset) + '|' + content.slice(offset),
		);
		assert.deepStrictEqual(completions.items.filter(item => item.label === 'props' && item.additionalTextEdits), []);
	}
});

test('#5847', async () => {
	await prepareDocument(
		'tsconfigProject/fixture.ts',
		'typescript',
		`export function testFn() { console.log('testFn'); }`,
	);
	assert.deepStrictEqual(
		await requestCompletionItemToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup></script>

			<template>{{ testFn| }}</template>
			`,
			'testFn',
		),
		{
			hasAction: true,
			kind: 'function',
			kindModifiers: 'export',
			name: 'testFn',
			sortText: '16',
			source: '../fixture',
			sourceDisplay: [
				{
					kind: 'text',
					text: './fixture',
				},
			],
		},
	);
});

test('#6110', async () => {
	await requestCompletionItemToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		import { Comp } from './comp';
		</script>

		<template>
			<C|
		</template>
	`,
		'Comp',
	);
});

test('#6259', async () => {
	const item = await requestCompletionItemToTsServer(
		'fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		const obj = { 'foo-bar': 1 };
		</script>

		<template>{{ obj.| }}</template>
	`,
		'foo-bar',
	);
	assert.deepStrictEqual(item, {
		insertText: "['foo-bar']",
		kind: 'property',
		kindModifiers: '',
		name: 'foo-bar',
		replacementSpan: {
			end: {
				line: 6,
				offset: 20,
			},
			start: {
				line: 6,
				offset: 19,
			},
		},
		sortText: '11',
	});
});

test('#6259 (partially typed member)', async () => {
	const item = await requestCompletionItemToTsServer(
		'fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		const obj = { 'foo-bar': 1 };
		</script>

		<template>{{ obj.fo| }}</template>
	`,
		'foo-bar',
	);
	assert.deepStrictEqual(item, {
		insertText: "['foo-bar']",
		kind: 'property',
		kindModifiers: '',
		name: 'foo-bar',
		replacementSpan: {
			end: {
				line: 6,
				offset: 22,
			},
			start: {
				line: 6,
				offset: 19,
			},
		},
		sortText: '11',
	});
});

test('#6259 (ref binding)', async () => {
	const item = await requestCompletionItemToTsServer(
		'fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		import { ref } from 'vue';
		const error = ref<Error>();
		</script>

		<template>{{ error.| ?? 'Unknown Error' }}</template>
	`,
		'message',
	);
	assert.deepStrictEqual(item, {
		insertText: '?.message',
		kind: 'property',
		kindModifiers: 'declare',
		name: 'message',
		replacementSpan: {
			end: {
				line: 7,
				offset: 22,
			},
			start: {
				line: 7,
				offset: 21,
			},
		},
		sortText: '11',
	});
});

// The `.` is the last character of the expression: no chunk after it starts at the cursor.
test('#6370', async () => {
	const completions = await requestCompletionListToTsServer(
		'fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		const user = { name: 'user1', age: 24 };
		</script>

		<template><div v-if="user.|"></div></template>
	`,
	);
	assert.deepStrictEqual(completions.map(item => item.name), ['age', 'name']);
});

test('An end tag closes the element that is open', async () => {
	for (
		const [template, expected] of [
			// elements without an end tag
			['<section><img src="x"></|</section>', '/section'],
			['<section><br>text<input></|</section>', '/section'],
			// components that have the name of one
			['<section><Input></|</section>', '/Input'],
			['<section><Input><br></|</section>', '/Input'],
		] as const
	) {
		// the same after a completion of tags
		for (const before of [undefined, '<d|']) {
			if (before) {
				await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', `<template>${before}</template>`);
			}
			const completions = await requestCompletionListToVueServer(
				'tsconfigProject/fixture.vue',
				'vue',
				`<template>${template}</template>`,
			);
			assert.deepStrictEqual(
				completions.items.map(item => item.label).filter(label => label.startsWith('/')),
				[expected],
				template,
			);
		}
	}
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

/** Also for the tests after it: the server is the same. */
async function configureAutoImports() {
	const server = await getLanguageServer();
	await server.tsserver.message({
		seq: server.nextSeq(),
		command: 'configure',
		arguments: {
			preferences: {
				includeCompletionsForImportStatements: true,
				includeCompletionsForModuleExports: true,
				includeCompletionsWithInsertText: true,
			},
		} satisfies import('typescript').server.protocol.ConfigureRequestArguments,
	});
}

async function requestCompletionItemToVueServer(
	fileName: string,
	languageId: string,
	content: string,
	itemLabel: string,
) {
	const completions = await requestCompletionListToVueServer(fileName, languageId, content);
	let completion = completions.items.find(item => item.label === itemLabel);
	assert.notStrictEqual(completion, undefined);
	if (completion!.data) {
		const server = await getLanguageServer();
		completion = await server.vueserver.sendCompletionResolveRequest(completion!);
		assert.notStrictEqual(completion, undefined);
	}
	return completion!;
}

async function requestCompletionListToVueServer(fileName: string, languageId: string, content: string) {
	const offset = content.indexOf('|');
	assert.ok(offset >= 0);
	content = content.slice(0, offset) + content.slice(offset + 1);

	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	const position = document.positionAt(offset);
	const completions = await server.vueserver.sendCompletionRequest(document.uri, position);
	assert.notStrictEqual(completions, undefined);

	return completions!;
}

async function requestCompletionItemToTsServer(
	fileName: string,
	languageId: string,
	content: string,
	itemLabel: string,
) {
	const completions = await requestCompletionListToTsServer(fileName, languageId, content);
	let completion = completions.find((item: any) => item.name === itemLabel);
	assert.notStrictEqual(completion, undefined);
	delete completion!.data;
	completion!.source &&= path.relative(testWorkspacePath, completion!.source).replace(/\\/g, '/');
	return completion!;
}

async function requestCompletionListToTsServer(fileName: string, languageId: string, content: string) {
	const offset = content.indexOf('|');
	assert.ok(offset >= 0);
	content = content.slice(0, offset) + content.slice(offset + 1);

	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	const res = await server.tsserver.message({
		seq: server.nextSeq(),
		command: 'completions',
		arguments: {
			file: URI.parse(document.uri).fsPath,
			position: offset,
		},
	});
	assert.strictEqual(res.success, true);

	return res.body as ts.CompletionEntry[];
}

/** The declaration that the list shows beside the entry `name` of the `tsconfigProject/fixture.vue` opened last. */
async function requestCompletionDisplay(content: string, name: string) {
	const server = await getLanguageServer();
	const res = await server.tsserver.message({
		seq: server.nextSeq(),
		command: 'completionEntryDetails',
		arguments: {
			file: path.join(testWorkspacePath, 'tsconfigProject/fixture.vue'),
			position: content.indexOf('|'),
			entryNames: [name],
		},
	});
	return res.body?.[0]?.displayParts.map((part: ts.SymbolDisplayPart) => part.text).join('');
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
