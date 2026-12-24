import { forEachEmbeddedCode, getMapper, type Mapper, type VirtualCode } from '@volar/language-core';
import type * as ts from 'typescript';
import type { LegacyVueLanguagePlugin } from './languagePlugin';
import type { VueVirtualCode } from './virtualCode';
import type { VueEmbeddedVirtualCode } from './virtualCode/embeddedCodes';

export interface LegacySourceScript<T> {
	id: T;
	languageId: string;
	snapshot: ts.IScriptSnapshot;
	generated?: {
		root: VueVirtualCode;
		languagePlugin: Partial<LegacyVueLanguagePlugin<T>>;
		embeddedCodes: Map<string, VueEmbeddedVirtualCode>;
	};
}

export interface Language<T = unknown> {
	/** That of `createVueLanguagePlugin` with `asFileName`, and any that only names the language of other files. */
	plugins: Partial<LegacyVueLanguagePlugin<T>>[];
	scripts: {
		get(id: T, includeFsFiles?: boolean, shouldRegister?: boolean): LegacySourceScript<T> | undefined;
		set(id: T, snapshot: ts.IScriptSnapshot, languageId?: string): LegacySourceScript<T> | undefined;
		delete(id: T): void;
		fromVirtualCode(virtualCode: VirtualCode): LegacySourceScript<T>;
	};
	maps: {
		get(virtualCode: VirtualCode, sourceScript: LegacySourceScript<T>): Mapper;
		forEach(virtualCode: VirtualCode): Generator<[sourceScript: LegacySourceScript<T>, map: Mapper]>;
	};
}

/**
 * Keeps the scripts of a tool and the code that the plugins generate from them, as `createLanguage` of Volar.js 2.4 does.
 *
 * That version has it in `@volar/language-core`, 2.5 has not, and published tools take it from here with any 3.x.
 *
 * @deprecated Use `createSourceScript` or `createScriptReader`; removed in v4.
 */
export function createLanguage<T>(
	plugins: Partial<LegacyVueLanguagePlugin<T>>[],
	scriptRegistry: Map<T, any>,
	sync: (id: T, includeFsFiles: boolean, shouldRegister: boolean) => void,
): Language<T> {
	const scripts: Map<T, LegacySourceScript<T>> = scriptRegistry;
	const codeToScript = new WeakMap<VirtualCode, LegacySourceScript<T>>();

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
				const script: LegacySourceScript<T> = { id, languageId, snapshot };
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
		script: LegacySourceScript<T>,
		old: LegacySourceScript<T>['generated'],
	): LegacySourceScript<T>['generated'] {
		for (const languagePlugin of plugins) {
			const root = languagePlugin.createVirtualCode?.(
				script.id,
				script.languageId,
				script.snapshot,
				{ getAssociatedScript: () => undefined },
				old?.languagePlugin === languagePlugin ? old.root : undefined,
			);
			if (root) {
				const embeddedCodes = new Map<string, VueEmbeddedVirtualCode>();
				for (const code of forEachEmbeddedCode(root)) {
					codeToScript.set(code, script);
					embeddedCodes.set(code.id, code as VueEmbeddedVirtualCode);
				}
				return { root, languagePlugin, embeddedCodes };
			}
		}
	}

	function getMap(virtualCode: VirtualCode) {
		return getMapper({ fileName: String(codeToScript.get(virtualCode)?.id) }, virtualCode);
	}
}
