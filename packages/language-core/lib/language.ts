import { defaultMapperFactory, forEachEmbeddedCode, type Mapper, type VirtualCode } from '@volar/language-core';
import type * as ts from 'typescript';
import type { LegacyVueLanguagePlugin } from './languagePlugin';

/** What a tool for Volar.js 2.4 has as a language plugin: that of `createVueLanguagePlugin` with `asFileName`, or its own. */
export interface LegacyLanguagePlugin<T> {
	getLanguageId?(scriptId: T): string | undefined;
	createVirtualCode?(
		scriptId: T,
		languageId: string,
		snapshot: ts.IScriptSnapshot,
		ctx: { getAssociatedScript(scriptId: T): undefined },
		old?: any,
	): VirtualCode | undefined;
	typescript?: unknown;
}

export interface LegacySourceScript<T, P = LegacyLanguagePlugin<T>> {
	id: T;
	languageId: string;
	snapshot: ts.IScriptSnapshot;
	generated?: {
		root: VirtualCode & { snapshot: ts.IScriptSnapshot };
		languagePlugin: P;
		embeddedCodes: Map<string, VirtualCode & { snapshot: ts.IScriptSnapshot }>;
	};
}

export interface Language<T = unknown, P = LegacyLanguagePlugin<T>> {
	plugins: P[];
	scripts: {
		get(id: T, includeFsFiles?: boolean, shouldRegister?: boolean): LegacySourceScript<T, P> | undefined;
		set(id: T, snapshot: ts.IScriptSnapshot, languageId?: string): LegacySourceScript<T, P> | undefined;
		delete(id: T): void;
		fromVirtualCode(virtualCode: VirtualCode): LegacySourceScript<T, P>;
	};
	maps: {
		get(virtualCode: VirtualCode, sourceScript: LegacySourceScript<T, P>): Mapper;
		forEach(virtualCode: VirtualCode): Generator<[sourceScript: LegacySourceScript<T, P>, map: Mapper]>;
	};
}

/**
 * Keeps the scripts of a tool and the code that the plugins generate from them, as `createLanguage` of Volar.js 2.4 does.
 *
 * That version has it in `@volar/language-core`, 2.5 has not, and published tools take it from here with any 3.x.
 *
 * @deprecated Use `createSourceScript` or `createScriptReader`.
 */
export function createLanguage<T, P extends LegacyLanguagePlugin<T> = LegacyVueLanguagePlugin<T>>(
	plugins: P[],
	scriptRegistry: Map<T, any>,
	sync: (id: T, includeFsFiles: boolean, shouldRegister: boolean) => void,
): Language<T, P> {
	const scripts: Map<T, LegacySourceScript<T, P>> = scriptRegistry;
	const codeToScript = new WeakMap<VirtualCode, LegacySourceScript<T, P>>();
	const codeToMapper = new WeakMap<VirtualCode, Mapper>();

	return {
		plugins,
		scripts: {
			get(id, includeFsFiles = true, shouldRegister = false) {
				sync(id, includeFsFiles, shouldRegister);
				return scripts.get(id);
			},
			set(id, snapshot, languageId) {
				for (const plugin of plugins) {
					languageId ??= plugin.getLanguageId?.(id);
				}
				if (!languageId) {
					console.warn(`languageId not found for ${String(id)}`);
					return;
				}
				const old = scripts.get(id);
				if (old?.snapshot === snapshot && old.languageId === languageId) {
					return old;
				}
				const script: LegacySourceScript<T, P> = { id, languageId, snapshot };
				script.generated = generate(script, old?.languageId === languageId ? old.generated : undefined);
				scripts.set(id, script);
				return script;
			},
			delete(id) {
				scripts.delete(id);
			},
			fromVirtualCode: virtualCode => codeToScript.get(virtualCode)!,
		},
		maps: {
			get: getMap,
			*forEach(virtualCode) {
				yield [codeToScript.get(virtualCode)!, getMap(virtualCode)];
			},
		},
	};

	function generate(
		script: LegacySourceScript<T, P>,
		old: LegacySourceScript<T, P>['generated'],
	): LegacySourceScript<T, P>['generated'] {
		for (const languagePlugin of plugins) {
			const root = languagePlugin.createVirtualCode?.(
				script.id,
				script.languageId,
				script.snapshot,
				{ getAssociatedScript: () => undefined },
				old?.languagePlugin === languagePlugin ? old.root : undefined,
			);
			if (root) {
				const embeddedCodes = new Map<string, any>();
				for (const code of forEachEmbeddedCode(root)) {
					codeToScript.set(code, script);
					embeddedCodes.set(code.id, code);
				}
				return { root: embeddedCodes.get(root.id), languagePlugin, embeddedCodes };
			}
		}
	}

	function getMap(virtualCode: VirtualCode) {
		let map = codeToMapper.get(virtualCode);
		if (!map) {
			codeToMapper.set(virtualCode, map = defaultMapperFactory(virtualCode.mappings ?? []));
		}
		return map;
	}
}
