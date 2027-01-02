// @ts-check
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

generateNames();

async function generateNames() {
	const typePath = join(import.meta.dirname, '../types/template-helpers.d.ts');
	const typeText = await readFile(typePath, 'utf-8');

	const namesPath = join(import.meta.dirname, '../lib/codegen/names.ts');
	let namesText = await readFile(namesPath, 'utf-8');

	for (
		const [region, declarationRE] of /** @type {const} */ ([
			['global template helper types', /^\ttype __VLS_(\w+)/gm],
			// the types of `__VLS_helpers`
			['template helper types', /^\t\ttype __VLS_(\w+)/gm],
			// its values
			['template helper values', /(?<=^\t\tinterface __VLS_Values \{\n(?:(?!\t\t\}).*\n)*)\t{3}(\w+)[<(:]/gm],
		])
	) {
		const names = new Set([...typeText.matchAll(declarationRE)].map(match => match[1]));
		namesText = namesText.replace(
			new RegExp(`(?<=\\/\\/ #region ${region}\\n).*?(?=\\t\\/\\/ #endregion)`, 's'),
			[...names].sort().map(name => `\t${name}: '',\n`).join(''),
		);
	}

	await writeFile(namesPath, namesText);
}
