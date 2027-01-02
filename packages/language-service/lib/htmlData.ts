import type * as html from 'vscode-html-languageservice';

let locale: { name: string; url: string }[] | undefined;
let requireData: NodeJS.Require | undefined;

/**
 * Reads a JSON file of the `data` directory of this package, relative to this module, when its data is first needed.
 * An ES module reads a file synchronously only through the `require` of Node.js; importing every file instead would
 * read the data of every locale at every start.
 */
function readData(fileName: string) {
	if (!requireData) {
		const module = (globalThis as { process?: Partial<NodeJS.Process> }).process?.getBuiltinModule?.('node:module');
		if (!module) {
			throw new Error(
				'@vue/language-service reads its HTML data with the `require` of Node.js 20.19, 22.12 or later, which this environment does not have.',
			);
		}
		requireData = module.createRequire(import.meta.url);
	}
	return requireData(fileName);
}

export function loadTemplateData(lang: string) {
	lang = lang.toLowerCase();

	let data: html.HTMLDataV1;

	if (lang === 'ja') {
		data = readData('../data/template/ja.json');
	}
	else if (lang === 'fr') {
		data = readData('../data/template/fr.json');
	}
	else if (lang === 'ko') {
		data = readData('../data/template/ko.json');
	}
	else if (lang === 'pt-br') {
		data = readData('../data/template/pt.json');
	}
	else if (lang === 'zh-cn') {
		data = readData('../data/template/zh-cn.json');
	}
	else if (lang === 'zh-tw') {
		data = readData('../data/template/zh-hk.json');
	}
	else if (lang === 'it') {
		data = readData('../data/template/it.json');
	}
	else if (lang === 'cs') {
		data = readData('../data/template/cs.json');
	}
	else if (lang === 'ru') {
		data = readData('../data/template/ru.json');
	}
	else {
		data = readData('../data/template/en.json');
	}

	resolveReferences(data);

	return data;
}

export function loadLanguageBlocks(lang: string): html.HTMLDataV1 {
	lang = lang.toLowerCase();

	let data: html.HTMLDataV1;

	if (lang === 'ja') {
		data = readData('../data/language-blocks/ja.json');
	}
	else if (lang === 'fr') {
		data = readData('../data/language-blocks/fr.json');
	}
	else if (lang === 'ko') {
		data = readData('../data/language-blocks/ko.json');
	}
	else if (lang === 'pt-br') {
		data = readData('../data/language-blocks/pt.json');
	}
	else if (lang === 'zh-cn') {
		data = readData('../data/language-blocks/zh-cn.json');
	}
	else if (lang === 'zh-tw') {
		data = readData('../data/language-blocks/zh-hk.json');
	}
	else if (lang === 'it') {
		data = readData('../data/language-blocks/it.json');
	}
	else if (lang === 'cs') {
		data = readData('../data/language-blocks/cs.json');
	}
	else if (lang === 'ru') {
		data = readData('../data/language-blocks/ru.json');
	}
	else {
		data = readData('../data/language-blocks/en.json');
	}

	resolveReferences(data);

	return data;
}

export function loadModelModifiersData(lang: string): html.HTMLDataV1 {
	lang = lang.toLowerCase();

	let data: html.HTMLDataV1;

	if (lang === 'ja') {
		data = readData('../data/model-modifiers/ja.json');
	}
	else if (lang === 'fr') {
		data = readData('../data/model-modifiers/fr.json');
	}
	else if (lang === 'ko') {
		data = readData('../data/model-modifiers/ko.json');
	}
	else if (lang === 'pt-br') {
		data = readData('../data/model-modifiers/pt.json');
	}
	else if (lang === 'zh-cn') {
		data = readData('../data/model-modifiers/zh-cn.json');
	}
	else if (lang === 'zh-tw') {
		data = readData('../data/model-modifiers/zh-hk.json');
	}
	else if (lang === 'it') {
		data = readData('../data/model-modifiers/it.json');
	}
	else if (lang === 'cs') {
		data = readData('../data/model-modifiers/cs.json');
	}
	else if (lang === 'ru') {
		data = readData('../data/model-modifiers/ru.json');
	}
	else {
		data = readData('../data/model-modifiers/en.json');
	}

	resolveReferences(data);

	return data;
}

function resolveReferences(data: html.HTMLDataV1) {
	locale ??= readData('../data/locale.json');

	for (
		const item of [
			...data.globalAttributes ?? [],
			...data.tags?.flatMap(tag => [tag, ...tag.attributes]) ?? [],
		]
	) {
		if (typeof item.references === 'string') {
			const relativeUrl = item.references as string;
			item.references = locale!.map(({ name, url }) => ({
				name,
				url: url + relativeUrl,
			}));
		}
	}
}
