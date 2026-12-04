import type { TextDocument } from '@volar/language-server';
import * as path from 'node:path';
import type * as ts from 'typescript';
import { afterEach, expect, test } from 'vitest';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server';

test('Vue tags', async () => {
	expect(
		(await requestCompletionListToVueServer('fixture.vue', 'vue', `<|`)).items.map(item => item.label),
	).toMatchInlineSnapshot(`
			[
			  "template",
			  "script",
			  "script setup",
			  "style",
			  "script lang="ts"",
			  "script lang="js"",
			  "script lang="tsx"",
			  "script lang="jsx"",
			  "script setup lang="ts"",
			  "script setup lang="js"",
			  "script setup lang="tsx"",
			  "script setup lang="jsx"",
			  "style lang="css"",
			  "style lang="css" scoped",
			  "style lang="css" module",
			  "style lang="scss"",
			  "style lang="scss" scoped",
			  "style lang="scss" module",
			  "style lang="less"",
			  "style lang="less" scoped",
			  "style lang="less" module",
			  "style lang="stylus"",
			  "style lang="stylus" scoped",
			  "style lang="stylus" module",
			  "style lang="postcss"",
			  "style lang="postcss" scoped",
			  "style lang="postcss" module",
			  "style lang="sass"",
			  "style lang="sass" scoped",
			  "style lang="sass" module",
			  "template lang="pug"",
			]
		`);
});

test('#4670', async () => {
	expect(
		(await requestCompletionListToVueServer('fixture.vue', 'vue', `<template><div click| /></template>`)).items.map(
			item => item.label,
		).filter(label => label.includes('click')),
	).toMatchInlineSnapshot(`
		[
		  "@dblclick",
		  "v-on:dblclick",
		  "@auxclick",
		  "v-on:auxclick",
		  "@click",
		  "v-on:click",
		]
	`);
});

test('HTML tags and built-in components', async () => {
	expect(
		(await requestCompletionListToVueServer('tsconfigProject/empty.vue', 'vue', `<template><| /></template>`)).items
			.map(item => item.label),
	).toMatchInlineSnapshot(`
		[
		  "!DOCTYPE",
		  "Teleport",
		  "Suspense",
		  "KeepAlive",
		  "BaseTransition",
		  "Transition",
		  "TransitionGroup",
		  "Empty",
		  "a",
		  "abbr",
		  "address",
		  "area",
		  "article",
		  "aside",
		  "audio",
		  "b",
		  "base",
		  "bdi",
		  "bdo",
		  "blockquote",
		  "body",
		  "br",
		  "button",
		  "canvas",
		  "caption",
		  "cite",
		  "code",
		  "col",
		  "colgroup",
		  "data",
		  "datalist",
		  "dd",
		  "del",
		  "details",
		  "dfn",
		  "dialog",
		  "div",
		  "dl",
		  "dt",
		  "em",
		  "embed",
		  "fieldset",
		  "figcaption",
		  "figure",
		  "footer",
		  "form",
		  "h1",
		  "h2",
		  "h3",
		  "h4",
		  "h5",
		  "h6",
		  "head",
		  "header",
		  "hgroup",
		  "hr",
		  "html",
		  "i",
		  "iframe",
		  "img",
		  "input",
		  "ins",
		  "kbd",
		  "keygen",
		  "label",
		  "legend",
		  "li",
		  "link",
		  "main",
		  "map",
		  "mark",
		  "menu",
		  "meta",
		  "meter",
		  "nav",
		  "noindex",
		  "noscript",
		  "object",
		  "ol",
		  "optgroup",
		  "option",
		  "output",
		  "p",
		  "param",
		  "picture",
		  "pre",
		  "progress",
		  "q",
		  "rp",
		  "rt",
		  "ruby",
		  "s",
		  "samp",
		  "script",
		  "section",
		  "select",
		  "small",
		  "source",
		  "span",
		  "strong",
		  "style",
		  "sub",
		  "summary",
		  "sup",
		  "table",
		  "template",
		  "tbody",
		  "td",
		  "textarea",
		  "tfoot",
		  "th",
		  "thead",
		  "time",
		  "title",
		  "tr",
		  "track",
		  "u",
		  "ul",
		  "var",
		  "video",
		  "wbr",
		  "webview",
		  "svg",
		  "animate",
		  "animateMotion",
		  "animateTransform",
		  "circle",
		  "clipPath",
		  "defs",
		  "desc",
		  "ellipse",
		  "feBlend",
		  "feColorMatrix",
		  "feComponentTransfer",
		  "feComposite",
		  "feConvolveMatrix",
		  "feDiffuseLighting",
		  "feDisplacementMap",
		  "feDistantLight",
		  "feDropShadow",
		  "feFlood",
		  "feFuncA",
		  "feFuncB",
		  "feFuncG",
		  "feFuncR",
		  "feGaussianBlur",
		  "feImage",
		  "feMerge",
		  "feMergeNode",
		  "feMorphology",
		  "feOffset",
		  "fePointLight",
		  "feSpecularLighting",
		  "feSpotLight",
		  "feTile",
		  "feTurbulence",
		  "filter",
		  "foreignObject",
		  "g",
		  "image",
		  "line",
		  "linearGradient",
		  "marker",
		  "mask",
		  "metadata",
		  "mpath",
		  "path",
		  "pattern",
		  "polygon",
		  "polyline",
		  "radialGradient",
		  "rect",
		  "set",
		  "stop",
		  "switch",
		  "symbol",
		  "text",
		  "textPath",
		  "tspan",
		  "use",
		  "view",
		  "component",
		  "slot",
		]
	`);
});

test('Auto import', async () => {
	const server = await getLanguageServer();
	server.tsserver.message({
		seq: server.nextSeq(),
		command: 'configure',
		arguments: {
			preferences: {
				includeCompletionsForModuleExports: true,
				includeCompletionsWithInsertText: true,
			},
		} satisfies import('typescript').server.protocol.ConfigureRequestArguments,
	});
	expect(
		(await requestCompletionListToVueServer('tsconfigProject/empty.vue', 'vue', `<template><| /></template>`)).items
			.map(item => item.label),
	).toMatchInlineSnapshot(`
		[
		  "!DOCTYPE",
		  "Teleport",
		  "Suspense",
		  "KeepAlive",
		  "BaseTransition",
		  "Transition",
		  "TransitionGroup",
		  "Empty",
		  "a",
		  "abbr",
		  "address",
		  "area",
		  "article",
		  "aside",
		  "audio",
		  "b",
		  "base",
		  "bdi",
		  "bdo",
		  "blockquote",
		  "body",
		  "br",
		  "button",
		  "canvas",
		  "caption",
		  "cite",
		  "code",
		  "col",
		  "colgroup",
		  "data",
		  "datalist",
		  "dd",
		  "del",
		  "details",
		  "dfn",
		  "dialog",
		  "div",
		  "dl",
		  "dt",
		  "em",
		  "embed",
		  "fieldset",
		  "figcaption",
		  "figure",
		  "footer",
		  "form",
		  "h1",
		  "h2",
		  "h3",
		  "h4",
		  "h5",
		  "h6",
		  "head",
		  "header",
		  "hgroup",
		  "hr",
		  "html",
		  "i",
		  "iframe",
		  "img",
		  "input",
		  "ins",
		  "kbd",
		  "keygen",
		  "label",
		  "legend",
		  "li",
		  "link",
		  "main",
		  "map",
		  "mark",
		  "menu",
		  "meta",
		  "meter",
		  "nav",
		  "noindex",
		  "noscript",
		  "object",
		  "ol",
		  "optgroup",
		  "option",
		  "output",
		  "p",
		  "param",
		  "picture",
		  "pre",
		  "progress",
		  "q",
		  "rp",
		  "rt",
		  "ruby",
		  "s",
		  "samp",
		  "script",
		  "section",
		  "select",
		  "small",
		  "source",
		  "span",
		  "strong",
		  "style",
		  "sub",
		  "summary",
		  "sup",
		  "table",
		  "template",
		  "tbody",
		  "td",
		  "textarea",
		  "tfoot",
		  "th",
		  "thead",
		  "time",
		  "title",
		  "tr",
		  "track",
		  "u",
		  "ul",
		  "var",
		  "video",
		  "wbr",
		  "webview",
		  "svg",
		  "animate",
		  "animateMotion",
		  "animateTransform",
		  "circle",
		  "clipPath",
		  "defs",
		  "desc",
		  "ellipse",
		  "feBlend",
		  "feColorMatrix",
		  "feComponentTransfer",
		  "feComposite",
		  "feConvolveMatrix",
		  "feDiffuseLighting",
		  "feDisplacementMap",
		  "feDistantLight",
		  "feDropShadow",
		  "feFlood",
		  "feFuncA",
		  "feFuncB",
		  "feFuncG",
		  "feFuncR",
		  "feGaussianBlur",
		  "feImage",
		  "feMerge",
		  "feMergeNode",
		  "feMorphology",
		  "feOffset",
		  "fePointLight",
		  "feSpecularLighting",
		  "feSpotLight",
		  "feTile",
		  "feTurbulence",
		  "filter",
		  "foreignObject",
		  "g",
		  "image",
		  "line",
		  "linearGradient",
		  "marker",
		  "mask",
		  "metadata",
		  "mpath",
		  "path",
		  "pattern",
		  "polygon",
		  "polyline",
		  "radialGradient",
		  "rect",
		  "set",
		  "stop",
		  "switch",
		  "symbol",
		  "text",
		  "textPath",
		  "tspan",
		  "use",
		  "view",
		  "component",
		  "slot",
		  "applyCheckboxModel",
		  "applyDynamicModel",
		  "applyRadioModel",
		  "applySelectModel",
		  "applyTextModel",
		  "applyVShow",
		  "BaseTransition",
		  "BaseTransitionPropsValidators",
		  "callWithAsyncErrorHandling",
		  "callWithErrorHandling",
		  "camelize",
		  "capitalize",
		  "child",
		  "cloneVNode",
		  "Comment",
		  "Comment$1",
		  "compile",
		  "compileToFunction",
		  "computed",
		  "createApp",
		  "createAssetComponent",
		  "createBaseVNode",
		  "createBlock",
		  "createCommentVNode",
		  "createComponent",
		  "createComponentWithFallback",
		  "createDynamicComponent",
		  "createElementBlock",
		  "createElementVNode",
		  "createFor",
		  "createForSlots",
		  "createHydrationRenderer",
		  "createIf",
		  "createInvoker",
		  "createKeyedFragment",
		  "createPlainElement",
		  "createRenderer",
		  "createSelector",
		  "createSlot",
		  "createSlots",
		  "createSSRApp",
		  "createStaticVNode",
		  "createTemplateRefSetter",
		  "createTextNode",
		  "createTextVNode",
		  "createVaporApp",
		  "createVaporSSRApp",
		  "createVNode",
		  "customRef",
		  "defineAsyncComponent",
		  "defineComponent",
		  "defineCustomElement",
		  "defineSSRCustomElement",
		  "defineVaporAsyncComponent",
		  "defineVaporComponent",
		  "defineVaporCustomElement",
		  "defineVaporSSRCustomElement",
		  "delegate",
		  "delegateEvents",
		  "DeprecationTypes",
		  "devtools",
		  "DynamicFragment",
		  "effect",
		  "effectScope",
		  "EffectScope",
		  "ErrorCodes",
		  "extend",
		  "Fixture",
		  "Fragment",
		  "getCurrentInstance",
		  "getCurrentScope",
		  "getCurrentWatcher",
		  "getDefaultValue",
		  "getRestElement",
		  "getTransitionRawChildren",
		  "guardReactiveProps",
		  "h",
		  "handleError",
		  "hasInjectionContext",
		  "hydrate",
		  "hydrateOnIdle",
		  "hydrateOnInteraction",
		  "hydrateOnMediaQuery",
		  "hydrateOnVisible",
		  "initCustomFormatter",
		  "inject",
		  "insert",
		  "isFragment",
		  "isMemoSame",
		  "isProxy",
		  "isReactive",
		  "isReadonly",
		  "isRef",
		  "isRuntimeOnly",
		  "isShallow",
		  "isVaporComponent",
		  "isVNode",
		  "jsx",
		  "jsxDEV",
		  "jsxs",
		  "KeepAlive",
		  "markRaw",
		  "mergeProps",
		  "MoveType",
		  "next",
		  "nextTick",
		  "nodeOps",
		  "normalizeClass",
		  "normalizeProps",
		  "normalizeStyle",
		  "nthChild",
		  "NULL_DYNAMIC_COMPONENT",
		  "on",
		  "onActivated",
		  "onBeforeMount",
		  "onBeforeUnmount",
		  "onBeforeUpdate",
		  "onBinding",
		  "onDeactivated",
		  "onErrorCaptured",
		  "onMounted",
		  "onRenderTracked",
		  "onRenderTriggered",
		  "onScopeDispose",
		  "onServerPrefetch",
		  "onUnmounted",
		  "onUpdated",
		  "onWatcherCleanup",
		  "openBlock",
		  "patchProp",
		  "popScopeId",
		  "provide",
		  "proxyRefs",
		  "pushScopeId",
		  "queuePostFlushCb",
		  "reactive",
		  "ReactiveEffect",
		  "ReactiveFlags",
		  "readonly",
		  "ref",
		  "registerRuntimeCompiler",
		  "remove",
		  "render",
		  "renderEffect",
		  "renderList",
		  "renderSlot",
		  "resolveComponent",
		  "resolveDirective",
		  "resolveDynamicComponent",
		  "resolveTransitionHooks",
		  "setAttr",
		  "setBlockKey",
		  "setBlockTracking",
		  "setClass",
		  "setClassName",
		  "setDevtoolsHook",
		  "setDOMProp",
		  "setDynamicEvents",
		  "setDynamicProps",
		  "setElementText",
		  "setHtml",
		  "setInsertionState",
		  "setIsHydratingEnabled",
		  "setProp",
		  "setStaticTemplateRef",
		  "setStyle",
		  "setTemplateRefBinding",
		  "setText",
		  "setTransitionHooks",
		  "setValue",
		  "shallowReactive",
		  "shallowReadonly",
		  "shallowRef",
		  "ssrContextKey",
		  "Static",
		  "stop",
		  "Suspense",
		  "Teleport",
		  "template",
		  "Text",
		  "toDisplayString",
		  "toHandlerKey",
		  "toHandlers",
		  "toRaw",
		  "toRef",
		  "toRefs",
		  "toValue",
		  "TrackOpTypes",
		  "transformVNodeArgs",
		  "Transition",
		  "TransitionGroup",
		  "TriggerOpTypes",
		  "triggerRef",
		  "txt",
		  "unref",
		  "useAttrs",
		  "useCssModule",
		  "useCssVars",
		  "useHost",
		  "useId",
		  "useModel",
		  "useShadowRoot",
		  "useSlots",
		  "useSSRContext",
		  "useTemplateRef",
		  "useTransitionState",
		  "useVaporCssVars",
		  "VaporComponentInstance",
		  "VaporElement",
		  "VaporFragment",
		  "vaporInteropPlugin",
		  "VaporKeepAlive",
		  "VaporTeleport",
		  "VaporTransition",
		  "VaporTransitionGroup",
		  "version",
		  "vModelCheckbox",
		  "vModelDynamic",
		  "vModelRadio",
		  "vModelSelect",
		  "vModelText",
		  "vShow",
		  "VueElement",
		  "VueElementBase",
		  "warn",
		  "watch",
		  "watchEffect",
		  "watchPostEffect",
		  "watchSyncEffect",
		  "withAsyncContext",
		  "withCtx",
		  "withDirectives",
		  "withKeys",
		  "withMemo",
		  "withModifiers",
		  "withScopeId",
		  "withVaporDirectives",
		  "withVaporKeys",
		  "withVaporModifiers",
		]
	`);
});

test('Boolean props', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "insertTextFormat": 1,
		  "kind": 12,
		  "label": "foo",
		  "textEdit": {
		    "newText": "foo",
		    "range": {
		      "end": {
		        "character": 10,
		        "line": 2,
		      },
		      "start": {
		        "character": 9,
		        "line": 2,
		      },
		    },
		  },
		}
	`);

	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "command": {
		    "command": "editor.action.triggerSuggest",
		    "title": "Suggest",
		  },
		  "insertTextFormat": 1,
		  "kind": 12,
		  "label": "style",
		  "textEdit": {
		    "newText": "style="$1"",
		    "range": {
		      "end": {
		        "character": 11,
		        "line": 2,
		      },
		      "start": {
		        "character": 8,
		        "line": 2,
		      },
		    },
		  },
		}
	`);
});

test('Directives', async () => {
	await requestCompletionItemToVueServer('fixture.vue', 'vue', `<template><div v-ht|></div></template>`, 'v-html');
	await requestCompletionItemToVueServer('fixture.vue', 'vue', `<template><div v-cl|></div></template>`, 'v-cloak');
	await requestCompletionItemToVueServer('fixture.vue', 'vue', `<template><div v-el|></div></template>`, 'v-else');
	await requestCompletionItemToVueServer('fixture.vue', 'vue', `<template><div v-p|></div></template>`, 'v-pre');
});

test('Directive modifiers', async () => {
	expect(
		(await requestCompletionListToVueServer(
			'fixture.vue',
			'vue',
			`<template><div :foo.|></div></template>`,
		)).items.filter(item => item.label === 'camel').length,
	).toBe(1);

	expect(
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
	).toMatchInlineSnapshot(`
			[
			  "attr",
			  "prop",
			]
		`);
});

test.each(['|count', 'cou|nt', 'count|'])('setup binding completion at %s', async expression => {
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
	expect(names).toContain('count');
	expect(names).toContain('counter');
	expect(names).not.toContain('value');
});

test.each([
	'<span v-for="item in [1]">{{ cou|nt }}</span>',
	'{{ [1].map(item => cou|nt) }}',
])('setup binding completion retains local scope in %s', async template => {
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
	expect(names).toContain('count');
	expect(names).toContain('counter');
	expect(names).toContain('item');
	expect(names).not.toContain('value');
});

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
	expect(completion.replacementSpan).toBeDefined();
	expect((completion.replacementSpan as any).end.offset - (completion.replacementSpan as any).start.offset).toBe(0);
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
	expect(completion.replacementSpan).toBeDefined();
	expect((completion.replacementSpan as any).end.offset - (completion.replacementSpan as any).start.offset).toBe(0);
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
	expect(offset).toBeGreaterThanOrEqual(0);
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
	expect(completions?.find(item => item.name === 'default')).toBeUndefined();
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
	expect(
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
	).toMatchInlineSnapshot(`
			{
			  "newText": "import ComponentForAutoImport$1 from './component-for-auto-import.vue';",
			  "range": {
			    "end": {
			      "character": 23,
			      "line": 2,
			    },
			    "start": {
			      "character": 4,
			      "line": 2,
			    },
			  },
			}
		`);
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
	expect(item.textEdit).toMatchInlineSnapshot(`
		{
		  "newText": "capture",
		  "range": {
		    "end": {
		      "character": 15,
		      "line": 2,
		    },
		    "start": {
		      "character": 15,
		      "line": 2,
		    },
		  },
		}
	`);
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
	expect(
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
	).toMatchInlineSnapshot(`
			{
			  "additionalTextEdits": [
			    {
			      "newText": "
			import ComponentForAutoImport from './ComponentForAutoImport.vue';
			",
			      "range": {
			        "end": {
			          "character": 28,
			          "line": 1,
			        },
			        "start": {
			          "character": 28,
			          "line": 1,
			        },
			      },
			    },
			  ],
			  "commitCharacters": [
			    ".",
			    ",",
			    ";",
			    "(",
			  ],
			  "detail": "Add import from "./ComponentForAutoImport.vue"
			(property) default: DefineComponent<{}, {}, {}, {}, {}, ComponentOptionsMixin, ComponentOptionsMixin, {}, string, PublicProps, ToResolvedProps<{}, {}>, ... 8 more ..., any>",
			  "documentation": {
			    "kind": "markdown",
			    "value": "",
			  },
			  "insertTextFormat": 1,
			  "kind": 5,
			  "label": "ComponentForAutoImport",
			  "labelDetails": {
			    "description": "./ComponentForAutoImport.vue",
			  },
			  "sortText": "￿16",
			  "textEdit": {
			    "newText": "ComponentForAutoImport",
			    "range": {
			      "end": {
			        "character": 19,
			        "line": 5,
			      },
			      "start": {
			        "character": 6,
			        "line": 5,
			      },
			    },
			  },
			}
		`);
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
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "documentation": {
		    "kind": "plaintext",
		    "value": "The message to display",
		  },
		  "insertTextFormat": 1,
		  "kind": 5,
		  "label": ":msg",
		  "textEdit": {
		    "newText": ":msg="$1"",
		    "range": {
		      "end": {
		        "character": 20,
		        "line": 2,
		      },
		      "start": {
		        "character": 16,
		        "line": 2,
		      },
		    },
		  },
		}
	`);
});

test('Auto insert defines', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "additionalTextEdits": [
		    {
		      "newText": "const props = ",
		      "range": {
		        "end": {
		          "character": 3,
		          "line": 2,
		        },
		        "start": {
		          "character": 3,
		          "line": 2,
		        },
		      },
		    },
		  ],
		  "commitCharacters": [
		    ".",
		    ",",
		    ";",
		  ],
		  "kind": 6,
		  "label": "props",
		}
	`);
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
		expect(completions.items.filter(item => item.label === 'props' && item.additionalTextEdits)).toEqual([]);
	}
});

test('#5847', async () => {
	await prepareDocument(
		'tsconfigProject/fixture.ts',
		'typescript',
		`export function testFn() { console.log('testFn'); }`,
	);
	expect(
		await requestCompletionItemToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup></script>

			<template>{{ testFn| }}</template>
			`,
			'testFn',
		),
	).toMatchInlineSnapshot(`
		{
		  "hasAction": true,
		  "kind": "function",
		  "kindModifiers": "export",
		  "name": "testFn",
		  "sortText": "16",
		  "source": "../fixture",
		  "sourceDisplay": [
		    {
		      "kind": "text",
		      "text": "./fixture",
		    },
		  ],
		}
	`);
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
	expect(item).toMatchInlineSnapshot(`
		{
		  "insertText": "['foo-bar']",
		  "kind": "property",
		  "kindModifiers": "",
		  "name": "foo-bar",
		  "replacementSpan": {
		    "end": {
		      "line": 6,
		      "offset": 20,
		    },
		    "start": {
		      "line": 6,
		      "offset": 19,
		    },
		  },
		  "sortText": "11",
		}
	`);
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
	expect(item).toMatchInlineSnapshot(`
		{
		  "insertText": "['foo-bar']",
		  "kind": "property",
		  "kindModifiers": "",
		  "name": "foo-bar",
		  "replacementSpan": {
		    "end": {
		      "line": 6,
		      "offset": 22,
		    },
		    "start": {
		      "line": 6,
		      "offset": 19,
		    },
		  },
		  "sortText": "11",
		}
	`);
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
	expect(item).toMatchInlineSnapshot(`
		{
		  "insertText": "?.message",
		  "kind": "property",
		  "kindModifiers": "declare",
		  "name": "message",
		  "replacementSpan": {
		    "end": {
		      "line": 7,
		      "offset": 22,
		    },
		    "start": {
		      "line": 7,
		      "offset": 21,
		    },
		  },
		  "sortText": "11",
		}
	`);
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
	expect(completions.map(item => item.name)).toEqual(['age', 'name']);
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

async function requestCompletionItemToVueServer(
	fileName: string,
	languageId: string,
	content: string,
	itemLabel: string,
) {
	const completions = await requestCompletionListToVueServer(fileName, languageId, content);
	let completion = completions.items.find(item => item.label === itemLabel);
	expect(completion).toBeDefined();
	if (completion!.data) {
		const server = await getLanguageServer();
		completion = await server.vueserver.sendCompletionResolveRequest(completion!);
		expect(completion).toBeDefined();
	}
	return completion!;
}

async function requestCompletionListToVueServer(fileName: string, languageId: string, content: string) {
	const offset = content.indexOf('|');
	expect(offset).toBeGreaterThanOrEqual(0);
	content = content.slice(0, offset) + content.slice(offset + 1);

	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	const position = document.positionAt(offset);
	const completions = await server.vueserver.sendCompletionRequest(document.uri, position);
	expect(completions).toBeDefined();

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
	expect(completion).toBeDefined();
	delete completion!.data;
	completion!.source &&= path.relative(testWorkspacePath, completion!.source).replace(/\\/g, '/');
	return completion!;
}

async function requestCompletionListToTsServer(fileName: string, languageId: string, content: string) {
	const offset = content.indexOf('|');
	expect(offset).toBeGreaterThanOrEqual(0);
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
	expect(res.success).toBe(true);

	return res.body as ts.CompletionEntry[];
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
