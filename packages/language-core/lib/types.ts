import type { CodeInformation } from '@volar/language-core';
import type * as CompilerDOM from '@vue/compiler-dom';
import type { SFCParseResult } from '@vue/compiler-sfc';
import type { Segment } from 'muggle-string';
import type * as ts from 'typescript';
import type { VueEmbeddedCode } from './virtualCode/embeddedCodes';

export type { SFCParseResult } from '@vue/compiler-sfc';

export { VueEmbeddedCode };

export type RawVueCompilerOptions =
	& Partial<
		Omit<VueCompilerOptions, 'target' | 'plugins' | 'isDataAttribute' | 'isHtmlAttribute' | 'vModelPropRules'>
	>
	& {
		strictTemplates?: boolean;
		target?: 'auto' | 3 | 3.3 | 3.4 | 3.5 | 3.6 | 99 | (number & {});
		plugins?: RawPlugin[];
	};

export type RawPlugin =
	| string
	| Record<string, any> & {
		name: string;
	};

export interface VueCodeInformation extends CodeInformation {
	__importCompletion?: boolean;
	__instanceCompletion?: boolean;
	__propsCompletion?: boolean;
	__shorthandExpression?: 'html' | 'js';
	__combineToken?: symbol;
	/**
	 * Why a rename that would change this place is refused: a style writes the name of a class with escapes, `.md\:flex`,
	 * where the new name would be without them.
	 */
	__renameRefusal?: 'escapedClassName';
}

export type Code = Segment<VueCodeInformation>;

export interface VueCompilerOptions {
	target: number;
	lib: string;
	typesRoot: string;
	extensions: string[];
	vitePressExtensions: string[];
	petiteVueExtensions: string[];
	jsxSlots: boolean;
	strictVModel: boolean;
	strictCssModules: boolean;
	checkUnknownProps: boolean;
	checkUnknownEvents: boolean;
	checkUnknownDirectives: boolean;
	checkUnknownComponents: boolean;
	inferComponentDollarEl: boolean;
	inferComponentDollarRefs: boolean;
	inferTemplateDollarAttrs: boolean;
	inferTemplateDollarEl: boolean;
	inferTemplateDollarRefs: boolean;
	inferTemplateDollarSlots: boolean;
	skipTemplateCodegen: boolean;
	vapor: boolean;
	fallthroughAttributes: boolean;
	checkRequiredFallthroughAttributes: boolean;
	resolveStyleImports: boolean;
	resolveStyleClassNames: boolean | 'scoped';
	fallthroughComponentNames: string[];
	dataAttributes: string[];
	htmlAttributes: string[];
	isDataAttribute: (name: string) => boolean;
	isHtmlAttribute: (name: string) => boolean;
	optionsWrapper: [string, string] | [];
	macros: {
		defineProps: string[];
		defineSlots: string[];
		defineEmits: string[];
		defineExpose: string[];
		defineModel: string[];
		defineOptions: string[];
		withDefaults: string[];
	};
	composables: {
		useAttrs: string[];
		useCssModule: string[];
		useSlots: string[];
		useTemplateRef: string[];
	};
	plugins: VueLanguagePlugin[];
	/**
	 * Prop that an argument-less `v-model` binds, keyed by tag, or `false` to bind none. Entries override
	 * the built-in rules of native elements, which follow `@vue/compiler-dom`; other tags bind `modelValue`.
	 */
	vModelPropName: Record<string, string | false>;
	/**
	 * @deprecated Use `vModelPropName`; removed in v4. Prop that an argument-less `v-model` binds, keyed by prop
	 * name, then by tag; a tag maps to `true` or to the attribute values it must carry. The `''` prop name binds
	 * no prop. Setting it replaces the built-in rules of native elements; unset, it resolves to its old default.
	 */
	experimentalModelPropName: Record<
		string,
		Record<string, boolean | Record<string, string> | Record<string, string>[]>
	>;
	/**
	 * What an argument-less `v-model` binds, resolved from `vModelPropName` and `experimentalModelPropName`;
	 * codegen reads only this.
	 */
	vModelPropRules: VModelPropRules;
}

export interface VModelPropRules {
	/** Tried in order; the first that matches decides. */
	rules: VModelPropRule[];
	/**
	 * Whether elements no rule matches follow `@vue/compiler-dom`'s `transformModel`; off when
	 * `experimentalModelPropName` is set, which replaces them.
	 */
	nativeRules: boolean;
}

export interface VModelPropRule {
	tag: string;
	/** The prop bound, or `undefined` for none: the expression is only checked on its own. */
	prop: string | undefined;
	/**
	 * Set by `experimentalModelPropName`: the rule matches a tag spelled `tag` or its hyphenated form, on
	 * elements and components alike, only when the element carries one of these sets of static attribute
	 * values (no conditions when absent), and its `update:modelValue` event is checked as for `modelValue`.
	 * Without it, the rule matches its tag in any casing, does not apply a native tag to a component, and a
	 * component bound to another prop is checked for writing that prop back.
	 */
	legacy?: {
		attributes?: Record<string, string>;
	};
}

export const validVersions = [2, 2.1, 2.2] as const;

export interface VueLanguagePluginReturn {
	version: typeof validVersions[number];
	name?: string;
	order?: number;
	/**
	 * The names of the `compilerOptions` that the plugin reads. The projects of a workspace in which these are the same share
	 * one instance of the plugin and the code of the files they have in common. Without this list the plugin may read any of
	 * them, and each project gets its own.
	 */
	requiredCompilerOptions?: string[];
	/**
	 * The language ID of the files with an extension. It is called once for each extension of the options and of TypeScript,
	 * with the name `file` and that extension. The first plugin that returns an ID decides; to tell files with the same
	 * extension apart, use `isValidFile`. Only a host of Volar.js 2.4 calls it with the name of a file.
	 */
	getLanguageId?(fileName: string): string | undefined;
	/** Whether the file is compiled as an SFC. It is called with the real file name. */
	isValidFile?(fileName: string, languageId: string): boolean;
	parseSFC?(fileName: string, content: string): SFCParseResult | undefined;
	parseSFC2?(fileName: string, languageId: string, content: string): SFCParseResult | undefined;
	/** May change `oldResult`, which is a copy. Returns what parsing the new text would, or nothing to have it parsed. */
	updateSFC?(
		oldResult: SFCParseResult,
		textChange: { start: number; end: number; newText: string },
	): SFCParseResult | undefined;
	resolveTemplateCompilerOptions?(options: CompilerDOM.CompilerOptions): CompilerDOM.CompilerOptions;
	compileSFCScript?(lang: string, script: string): ts.SourceFile | undefined;
	compileSFCTemplate?(
		lang: string,
		template: string,
		options: CompilerDOM.CompilerOptions,
	): CompilerDOM.CodegenResult | undefined;
	/**
	 * Gives the result for the text after a change, for which it can change `oldResult`, or nothing for a change that needs
	 * another `compileSFCTemplate`. It is not asked after the tree of `oldResult` was read outside of the plugins.
	 */
	updateSFCTemplate?(
		oldResult: CompilerDOM.CodegenResult,
		textChange: { start: number; end: number; newText: string },
	): CompilerDOM.CodegenResult | undefined;
	compileSFCStyle?(lang: string, style: string):
		| Pick<IRStyle, 'imports' | 'bindings' | 'classNames'>
		| undefined;
	getEmbeddedCodes?(fileName: string, ir: IR): { id: string; lang: string }[];
	resolveEmbeddedCode?(fileName: string, ir: IR, embeddedFile: VueEmbeddedCode): void;
}

export type VueLanguagePlugin<T extends Record<string, any> = {}> = (
	ctx: {
		modules: {
			typescript: typeof ts;
			'@vue/compiler-dom': typeof CompilerDOM;
			'@vue/language-core': typeof import('../index');
		};
		compilerOptions: ts.CompilerOptions;
		vueCompilerOptions: VueCompilerOptions;
		config: T;
	},
) => VueLanguagePluginReturn | VueLanguagePluginReturn[];

export interface IR {
	content: string;
	comments: string[];
	vapor: boolean;
	template: IRTemplate | undefined;
	script: IRScript | undefined;
	scriptSetup: IRScriptSetup | undefined;
	styles: readonly IRStyle[];
	customBlocks: readonly IRCustomBlock[];
}

export type IRAttr = true | {
	text: string;
	offset: number;
};

export interface IRBlock {
	name: string;
	start: number;
	end: number;
	startTagEnd: number;
	endTagStart: number;
	/** Not for the template of a page (VitePress, petite-vue), which is the page itself, with blanks for the other blocks. */
	hasTags: boolean;
	lang: string;
	content: string;
	attrs: Record<string, string | true>;
}

export interface IRTemplate extends IRBlock {
	ast: CompilerDOM.RootNode | undefined;
	errors: CompilerDOM.CompilerError[];
	warnings: CompilerDOM.CompilerError[];
}

export interface IRScript extends IRBlock {
	src: IRAttr | undefined;
	ast: ts.SourceFile;
}

export interface IRScriptSetup extends IRBlock {
	generic: IRAttr | undefined;
	ast: ts.SourceFile;
}

export interface IRStyle extends IRBlock {
	src: IRAttr | undefined;
	module: IRAttr | undefined;
	scoped: boolean;
	imports: {
		text: string;
		offset: number;
	}[];
	bindings: {
		text: string;
		offset: number;
	}[];
	classNames: {
		/** the name as the style writes it, with the dot before it and its escapes */
		text: string;
		offset: number;
	}[];
}

export interface IRCustomBlock extends IRBlock {
	type: string;
}

declare module '@vue/compiler-sfc' {
	interface SFCBlock {
		__src?: IRAttr;
	}

	interface SFCScriptBlock {
		__generic?: IRAttr;
	}

	interface SFCStyleBlock {
		__module?: IRAttr;
	}
}

export interface TextRange<Node extends ts.Node = ts.Node> {
	node: Node;
	start: number;
	end: number;
}
