import type { SFCBlock, SFCParseResult } from '@vue/compiler-sfc';
import { computed } from 'alien-signals';
import type * as ts from 'typescript';
import type {
	IR,
	IRAttr,
	IRBlock,
	IRCustomBlock,
	IRScript,
	IRScriptSetup,
	IRStyle,
	IRTemplate,
	VueLanguagePluginReturn,
} from '../types';
import { computedArray, reactiveArray } from '../utils/signals';
import { type ParsedTemplate, parseTemplate } from './parsedTemplate';

export function useIR(
	ts: typeof import('typescript'),
	plugins: VueLanguagePluginReturn[],
	fileName: string,
	getSnapshot: () => ts.IScriptSnapshot,
	getParseSfcResult: () => SFCParseResult | undefined,
) {
	const getFileContent = computed(() => {
		return getSnapshot().getText(0, getSnapshot().getLength());
	});
	const getComments = computedArray(() => {
		return getParseSfcResult()?.descriptor.comments ?? [];
	});
	const getVapor = computed(() => !!getParseSfcResult()?.descriptor.vapor);
	const getTemplateBlock = useNullableSfcBlock(
		'template',
		'html',
		computed(() => getParseSfcResult()?.descriptor.template ?? undefined),
		(_block, base) => base,
	);
	const getParsedTemplate = computed<ParsedTemplate | undefined>(last => {
		const block = getTemplateBlock();
		return block && parseTemplate(plugins, block.lang, block.content, last);
	});
	const getTemplate = computed((): IRTemplate | undefined => {
		const block = getTemplateBlock();
		return block && mergeObject(block, {
			get ast() {
				return getParsedTemplate()!.ast;
			},
			get errors() {
				return getParsedTemplate()!.errors;
			},
			get warnings() {
				return getParsedTemplate()!.warnings;
			},
		});
	});
	const getScript = useNullableSfcBlock(
		'script',
		'js',
		computed(() => getParseSfcResult()?.descriptor.script ?? undefined),
		(block, base): IRScript => {
			const getSrc = useAttrValue('__src', base, block);
			const getAst = computed(() => {
				for (const plugin of plugins) {
					const ast = plugin.compileSFCScript?.(base.lang, base.content);
					if (ast) {
						return ast;
					}
				}
				return ts.createSourceFile(fileName + '.' + base.lang, '', 99 satisfies ts.ScriptTarget.Latest);
			});
			return mergeObject(base, {
				get src() {
					return getSrc();
				},
				get ast() {
					return getAst();
				},
			});
		},
	);
	const getOriginalScriptSetup = useNullableSfcBlock(
		'scriptSetup',
		'js',
		computed(() => getParseSfcResult()?.descriptor.scriptSetup ?? undefined),
		(block, base): IRScriptSetup => {
			const getGeneric = useAttrValue('__generic', base, block);
			const getAst = computed(() => {
				for (const plugin of plugins) {
					const ast = plugin.compileSFCScript?.(base.lang, base.content);
					if (ast) {
						return ast;
					}
				}
				return ts.createSourceFile(fileName + '.' + base.lang, '', 99 satisfies ts.ScriptTarget.Latest);
			});
			return mergeObject(base, {
				get generic() {
					return getGeneric();
				},
				get ast() {
					return getAst();
				},
			});
		},
	);
	const hasScript = computed(() => !!getParseSfcResult()?.descriptor.script);
	const hasScriptSetup = computed(() => !!getParseSfcResult()?.descriptor.scriptSetup);
	const getScriptSetup = computed(() => {
		if (!hasScript() && !hasScriptSetup()) {
			// #region monkey fix: https://github.com/vuejs/language-tools/pull/2113
			return {
				content: '',
				lang: 'ts',
				name: '',
				start: 0,
				end: 0,
				startTagEnd: 0,
				endTagStart: 0,
				hasTags: false,
				generic: undefined,
				genericOffset: 0,
				attrs: {},
				ast: ts.createSourceFile('', '', 99 satisfies ts.ScriptTarget.Latest, false, 3 satisfies ts.ScriptKind.TS),
			};
		}
		return getOriginalScriptSetup();
	});
	const styles = reactiveArray(
		() => getParseSfcResult()?.descriptor.styles ?? [],
		(getBlock, i) => {
			const base = useSfcBlock('style_' + i, 'css', getBlock);
			const getSrc = useAttrValue('__src', base, getBlock);
			const getModule = useAttrValue('__module', base, getBlock);
			const getScoped = computed(() => !!getBlock().scoped);
			const getIr = computed(() => {
				for (const plugin of plugins) {
					const ast = plugin.compileSFCStyle?.(base.lang, base.content);
					if (ast) {
						return ast;
					}
				}
			});
			const getImports = computedArray(
				() => getIr()?.imports ?? [],
				(oldItem, newItem) => oldItem.text === newItem.text && oldItem.offset === newItem.offset,
			);
			const getBindings = computedArray(
				() => getIr()?.bindings ?? [],
				(oldItem, newItem) => oldItem.text === newItem.text && oldItem.offset === newItem.offset,
			);
			const getClassNames = computedArray(
				() => getIr()?.classNames ?? [],
				(oldItem, newItem) => oldItem.text === newItem.text && oldItem.offset === newItem.offset,
			);
			return (): IRStyle =>
				mergeObject(base, {
					get src() {
						return getSrc();
					},
					get module() {
						return getModule();
					},
					get scoped() {
						return getScoped();
					},
					get imports() {
						return getImports();
					},
					get bindings() {
						return getBindings();
					},
					get classNames() {
						return getClassNames();
					},
				});
		},
	);
	const customBlocks = reactiveArray(
		() => getParseSfcResult()?.descriptor.customBlocks ?? [],
		(getBlock, i) => {
			const base = useSfcBlock('custom_block_' + i, 'txt', getBlock);
			const getType = computed(() => getBlock().type);
			return (): IRCustomBlock =>
				mergeObject(base, {
					get type() {
						return getType();
					},
				});
		},
	);

	const ir: IR = {
		get content() {
			return getFileContent();
		},
		get comments() {
			return getComments();
		},
		get vapor() {
			return getVapor();
		},
		get template() {
			return getTemplate();
		},
		get script() {
			return getScript();
		},
		get scriptSetup() {
			return getScriptSetup();
		},
		get styles() {
			return styles;
		},
		get customBlocks() {
			return customBlocks;
		},
	};

	return { ir, getPlainIR };

	/** The values of now, which do not change with the file. */
	function getPlainIR(): IR {
		const parsedTemplate = getParsedTemplate();
		return {
			content: ir.content,
			comments: ir.comments,
			vapor: ir.vapor,
			template: ir.template && mergeObject({ ...ir.template }, {
				get ast() {
					return parsedTemplate!.readAst();
				},
			}),
			script: ir.script && { ...ir.script },
			scriptSetup: ir.scriptSetup && { ...ir.scriptSetup },
			styles: [...ir.styles].map(style => ({ ...style })),
			customBlocks: [...ir.customBlocks].map(block => ({ ...block })),
		};
	}

	function useNullableSfcBlock<T extends SFCBlock, K extends IRBlock>(
		name: string,
		defaultLang: string,
		getBlock: () => T | undefined,
		resolve: (block: () => T, base: IRBlock) => K,
	) {
		const hasBlock = computed(() => !!getBlock());
		return computed<K | undefined>(() => {
			if (!hasBlock()) {
				return;
			}
			const _block = computed(() => getBlock()!);
			return resolve(_block, useSfcBlock(name, defaultLang, _block));
		});
	}

	function useSfcBlock(
		name: string,
		defaultLang: string,
		getBlock: () => SFCBlock,
	) {
		const getLang = computed(() => getBlock().lang ?? defaultLang);
		const getAttrs = computed(() => getBlock().attrs); // TODO: computed it
		const getContent = computed(() => getBlock().content);
		const getStartTagEnd = computed(() => getBlock().loc.start.offset);
		const getEndTagStart = computed(() => getBlock().loc.end.offset);
		// before the first character of the file is no place for one
		const getHasTags = computed(() => getStartTagEnd() > 0);
		// They read the text of the file, which can change while the block does not: `</style>` -> `</style >`
		const getStart = computed(() => getFileContent().slice(0, getStartTagEnd()).lastIndexOf('<' + getBlock().type));
		const getEnd = computed(() => getEndTagStart() + getFileContent().slice(getEndTagStart()).indexOf('>') + 1);
		return {
			name,
			get lang() {
				return getLang();
			},
			get attrs() {
				return getAttrs();
			},
			get content() {
				return getContent();
			},
			get startTagEnd() {
				return getStartTagEnd();
			},
			get endTagStart() {
				return getEndTagStart();
			},
			get hasTags() {
				return getHasTags();
			},
			get start() {
				return getStart();
			},
			get end() {
				return getEnd();
			},
		};
	}

	function useAttrValue<T extends SFCBlock>(
		key: keyof T & string,
		base: ReturnType<typeof useSfcBlock>,
		getBlock: () => T,
	) {
		return computed(() => {
			const val = getBlock()[key] as IRAttr | undefined;
			if (typeof val === 'object') {
				return {
					...val,
					offset: base.start + val.offset,
				};
			}
			return val;
		});
	}
}

function mergeObject<T, K>(a: T, b: K): T & K {
	return Object.defineProperties(a, Object.getOwnPropertyDescriptors(b)) as T & K;
}
