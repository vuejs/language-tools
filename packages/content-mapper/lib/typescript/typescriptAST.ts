import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { IRBlock, TypeScript } from '../types.js';

const cacheMaps = new WeakMap<IRBlock, [content: string, Map<string, [ts.SourceFile, usages: number]>]>();

export function getTypeScriptAST(ts: TypeScript, block: IRBlock, text: string): ts.SourceFile {
	return getTypeScriptASTs(ts, [{ block, text }])[0]!;
}

/** The syntax trees of `expressions`, in their order. The ones that their blocks do not have yet take one request. */
export function getTypeScriptASTs(
	ts: TypeScript,
	expressions: readonly { block: IRBlock; text: string }[],
): ts.SourceFile[] {
	const missing = new Set<string>();
	for (const { block, text } of expressions) {
		if (!getCache(block).has(text)) {
			missing.add(text);
		}
	}
	const parsed = new Map<string, ts.SourceFile>();
	if (missing.size) {
		const texts = [...missing];
		const asts = ts.createSourceFiles(texts.map(sourceText => ({ fileName: '/dummy.ts', sourceText })));
		texts.forEach((text, i) => parsed.set(text, asts[i]!));
	}
	return expressions.map(({ block, text }) => {
		const cache = getCache(block);
		let info = cache.get(text);
		if (!info) {
			cache.set(text, info = [parsed.get(text)!, 0]);
		}
		info[1]++;
		return info[0];
	});
}

function getCache(block: IRBlock) {
	if (!cacheMaps.has(block)) {
		cacheMaps.set(block, [block.content, new Map()]);
	}
	const cacheMap = cacheMaps.get(block)!;
	if (cacheMap[0] !== block.content) {
		cacheMap[0] = block.content;
		for (const [key, info] of cacheMap[1]) {
			if (info[1]) {
				info[1] = 0;
			}
			else {
				cacheMap[1].delete(key);
			}
		}
	}
	return cacheMap[1];
}

export function* forEachNode(node: ts.Node): Generator<ts.Node> {
	const children: ts.Node[] = [];
	node.forEachChild(child => {
		children.push(child);
	});
	for (const child of children) {
		yield child;
	}
}
