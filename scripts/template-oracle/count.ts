// Count-first: the Vue grammar's emitted parser, accept / reject only, over the oracle corpus.
// node --import ./scripts/strip-node-modules-types.mjs scripts/template-oracle/count.ts <emitted-parser.ts> <spec-dir>
import { corpusA, corpusB } from './corpus.ts';
const parser = await import(process.argv[2]!);
for (const [name, entries] of [['a', corpusA()], ['b', corpusB(process.argv[3]!)]] as const) {
	let strict = 0, totalNoErr = 0, lexFail = 0;
	const rejected: string[] = [];
	for (const { id, source } of entries) {
		const wrapped = `<template>${source}</template>`;
		let ok = false;
		try {
			ok = parser.parse(wrapped) !== null;
		}
		catch {
			lexFail++;
		}
		if (ok) strict++;
		else rejected.push(id);
		const total = parser.parseTotal(wrapped, parser.cstBuilder);
		if (!total.errors.length) totalNoErr++;
	}
	console.log(
		`corpus (${name}): ${entries.length} templates; strict accept ${strict}; lexer throw ${lexFail}; parseTotal without repairs ${totalNoErr}`,
	);
	console.log('  rejected sample:', rejected.slice(0, 40).join(', '));
}
