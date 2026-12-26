import { SourceMap } from '@volar/source-map';
import type * as CompilerDOM from '@vue/compiler-dom';
import type { VueLanguagePlugin } from '@vue/language-core';
import { baseParse } from './lib/baseParse';

const classRE = /^class\s*=/;

const plugin: VueLanguagePlugin = ({ modules }) => {
	const { allCodeFeatures, codeFeatures, compileTemplate } = modules['@vue/language-core'];

	return {
		name: require('./package.json').name,

		version: 2.2,

		requiredCompilerOptions: [],

		getEmbeddedCodes(_fileName, ir) {
			if (ir.template?.lang === 'pug') {
				return [{
					id: 'template',
					lang: ir.template.lang,
				}];
			}
			return [];
		},

		resolveEmbeddedCode(_fileName, ir, embeddedFile) {
			if (embeddedFile.id === 'template' && ir.template?.lang === 'pug') {
				const minIndent = calculateMinIndent(ir.template.content);
				if (minIndent !== 0) {
					embeddedFile.content.push(`template\n`);
				}
				embeddedFile.content.push([
					ir.template.content,
					ir.template.name,
					0,
					codeFeatures?.full ?? allCodeFeatures,
				]);
			}
		},

		compileSFCTemplate(lang, template, options) {
			if (lang === 'pug') {
				let parsed: ReturnType<typeof baseParse>;
				let baseOffset = 0;

				const minIndent = calculateMinIndent(template);
				if (minIndent === 0) {
					parsed = baseParse(template);
				}
				else {
					parsed = baseParse(`template\n${template}`);
					baseOffset = 'template\n'.length;
					parsed.htmlCode = ' '.repeat('<template>'.length)
						+ parsed.htmlCode.slice('<template>'.length, -'</template>'.length)
						+ ' '.repeat('</template>'.length);
				}

				const map = new SourceMap(parsed.mappings);
				// a position is converted once, also when a warning or an error shares it with the AST
				const visited = new Set<object>();
				let ast = compileTemplate(parsed.htmlCode, {
					...options,
					onWarn(warning) {
						if (warning.loc) {
							convertPosition(warning.loc.start);
							convertPosition(warning.loc.end);
						}
						options.onWarn?.(warning);
					},
					onError(error) {
						// #5099
						if (
							error.code === 2 satisfies CompilerDOM.ErrorCodes.DUPLICATE_ATTRIBUTE
							&& classRE.test(parsed.htmlCode.slice(error.loc?.start.offset))
						) {
							return;
						}
						if (error.loc) {
							convertPosition(error.loc.start);
							convertPosition(error.loc.end);
						}
						options.onError?.(error);
					},
				});

				visit(ast);

				return {
					ast,
					code: '',
					preamble: '',
				};

				function visit(obj: object) {
					for (const key in obj) {
						const value = (obj as any)[key];
						if (value && typeof value === 'object') {
							if (visited.has(value)) {
								continue;
							}
							if ('offset' in value && typeof value.offset === 'number') {
								convertPosition(value);
							}
							visited.add(value);
							visit(value);
						}
					}
				}

				function convertPosition(position: { offset: number }) {
					if (!visited.has(position)) {
						visited.add(position);
						position.offset = toPugOffset(position.offset);
					}
				}

				function toPugOffset(htmlOffset: number) {
					const nums: number[] = [];
					for (const mapped of map.toSourceLocation(htmlOffset)) {
						nums.push(mapped[0] - baseOffset);
					}
					return Math.max(-1, ...nums);
				}
			}
		},
	};
};
export = plugin;

function calculateMinIndent(s: string) {
	const lines = s.split('\n');
	const minIndent = lines.reduce(function(minIndent, line) {
		if (line.trim() === '') {
			return minIndent;
		}
		const indent = line.match(/^\s*/)?.[0]?.length || 0;
		return Math.min(indent, minIndent);
	}, Infinity);
	return minIndent;
}
