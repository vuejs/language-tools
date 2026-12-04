import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
// UMD modules: Node finds no named exports in them, only the default one
import oniguruma from 'vscode-oniguruma';
import textmate from 'vscode-textmate';

export interface GrammarSvgOptions {
	/** Grammars to load besides `contributes.grammars` (their scope name is read from the file). */
	extraGrammarPaths?: string[];
	/** Theme files (`dark_modern`, ...) without extension, in the order they are drawn, left to right. */
	themes: string[];
	themesDir: string;
	/**
	 * The root scope of a host file this extension does not own a language for (`.html`, `.md`): the grammar VS Code
	 * opens it with. The Vue injections reach it through their `injectTo`. `.vue` is found in `contributes.languages`.
	 */
	hostScopes?: Record<string, string>;
}

interface GrammarToken {
	line: number;
	start: number;
	/** Exclusive; one past the line length when the token includes the virtual end of line. */
	end: number;
	text: string;
	scopes: string[];
}

interface Theme {
	name: string;
	background: string;
	foreground: string;
	gutter: string;
	registry: textmate.Registry;
	colorMap: string[];
}

interface Grammar {
	language?: string;
	scopeName: string;
	path: string;
	injectTo?: string[];
}

interface PackageJson {
	contributes?: {
		grammars?: Grammar[];
		languages?: { id: string; extensions?: string[] }[];
	};
}

const newlineRe = /\r?\n/;
const tabSize = 4;
const fontSize = 13;
const lineHeight = 20;
const charWidth = fontSize * 0.6;
const margin = 16;
const gutterChars = 4;
const minColumns = 48;
const headerHeight = 28;
const panelGap = 16;
const fontFamily = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace`;

const require = createRequire(import.meta.url);
let onigLib: Promise<textmate.IOnigLib> | undefined;

function getOnigLib() {
	return onigLib ??= (async () => {
		const wasm = fs.readFileSync(path.join(path.dirname(require.resolve('vscode-oniguruma')), 'onig.wasm'));
		await oniguruma.loadWASM(wasm);
		return {
			createOnigScanner: patterns => new oniguruma.OnigScanner(patterns),
			createOnigString: s => new oniguruma.OnigString(s),
		} satisfies textmate.IOnigLib;
	})();
}

function parseJsonc(text: string): any {
	// Strip comments and trailing commas outside of strings.
	let out = '';
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (c === '"') {
			let j = i + 1;
			while (text[j] !== '"') {
				j += text[j] === '\\' ? 2 : 1;
			}
			out += text.slice(i, j + 1);
			i = j;
		}
		else if (c === '/' && text[i + 1] === '/') {
			while (i < text.length && text[i] !== '\n') {
				i++;
			}
			out += '\n';
		}
		else if (c === '/' && text[i + 1] === '*') {
			i = text.indexOf('*/', i + 2) + 1;
		}
		else {
			out += c;
		}
	}
	return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

function loadThemeFile(file: string): { colors: Record<string, string>; tokenColors: textmate.IRawTheme['settings'] } {
	const theme = parseJsonc(fs.readFileSync(file, 'utf8'));
	const parent = theme.include
		? loadThemeFile(path.resolve(path.dirname(file), theme.include))
		: { colors: {}, tokenColors: [] };
	return {
		colors: { ...parent.colors, ...theme.colors },
		tokenColors: [...parent.tokenColors, ...theme.tokenColors ?? []],
	};
}

function createRegistry(grammars: { grammar: Grammar; content: string }[]) {
	const grammarMap = new Map<string, textmate.IRawGrammar>();
	const injectionMap = new Map<string, string[]>();
	for (const { grammar, content } of grammars) {
		const rawGrammar = textmate.parseRawGrammar(content, grammar.path);
		grammarMap.set(grammar.scopeName || rawGrammar.scopeName!, rawGrammar);
		for (const injectScope of grammar.injectTo ?? []) {
			const injections = injectionMap.get(injectScope) ?? [];
			injections.push(grammar.scopeName);
			injectionMap.set(injectScope, injections);
		}
	}
	return (theme: textmate.IRawTheme) =>
		new textmate.Registry({
			onigLib: getOnigLib(),
			theme,
			async loadGrammar(scope) {
				return grammarMap.get(scope) ?? null;
			},
			getInjections(scope) {
				const scopeParts = scope.split('.');
				const injections: string[] = [];
				for (let index = 1; index <= scopeParts.length; index++) {
					injections.push(...injectionMap.get(scopeParts.slice(0, index).join('.')) ?? []);
				}
				return injections;
			},
		});
}

export async function createGrammarSvg(packageJsonPath: string, options: GrammarSvgOptions) {
	const packageJson: PackageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
	const rootDirectory = path.dirname(packageJsonPath);
	const grammars: Grammar[] = [
		...(options.extraGrammarPaths ?? []).map(file => ({ path: file, scopeName: '' })),
		...(packageJson.contributes?.grammars ?? []).map(grammar => ({
			...grammar,
			path: path.join(rootDirectory, grammar.path),
		})),
	];
	const languageToScope = Object.fromEntries(
		grammars.flatMap(({ language, scopeName }) => language ? [[language, scopeName]] : []),
	);
	const extensionToLanguage = Object.fromEntries(
		(packageJson.contributes?.languages ?? []).flatMap(({ extensions, id }) =>
			(extensions ?? []).map(extension => [extension, id])
		),
	);
	const registryFactory = createRegistry(
		grammars.map(grammar => ({ grammar, content: fs.readFileSync(grammar.path, 'utf8') })),
	);

	const themes: Theme[] = [];
	for (const id of options.themes) {
		const { colors, tokenColors } = loadThemeFile(path.join(options.themesDir, `${id}.json`));
		const foreground = colors['editor.foreground']!;
		const background = colors['editor.background']!;
		const registry = registryFactory({
			settings: [{ settings: { foreground, background } }, ...tokenColors],
		});
		themes.push({
			name: parseJsonc(fs.readFileSync(path.join(options.themesDir, `${id}.json`), 'utf8')).name,
			background,
			foreground,
			gutter: colors['editorLineNumber.foreground'] ?? foreground,
			registry,
			colorMap: registry.getColorMap(),
		});
	}

	function getScope(file: string) {
		const extension = path.extname(file);
		const scope = options.hostScopes?.[extension] ?? languageToScope[extensionToLanguage[extension]!];
		if (!scope) {
			throw new Error(`No scope found for ${file}`);
		}
		return scope;
	}

	/** The (line, start, end, scope stack) tokens, as the text snapshot recorded them. */
	async function tokenize(file: string) {
		const grammar = await themes[0]!.registry.loadGrammar(getScope(file));
		if (!grammar) {
			throw new Error(`Could not load scope ${getScope(file)}`);
		}
		const lines = fs.readFileSync(file, 'utf8').split(newlineRe);
		const tokens: GrammarToken[] = [];
		let stack: textmate.StateStack | null = null;
		for (const [line, text] of lines.entries()) {
			const result = grammar.tokenizeLine(text, stack);
			stack = result.ruleStack;
			for (const [index, token] of result.tokens.entries()) {
				const virtualEol = index === result.tokens.length - 1 && token.endIndex === text.length + 1;
				const end = virtualEol ? text.length : token.endIndex;
				if (token.startIndex < end || virtualEol) {
					tokens.push({
						line,
						start: token.startIndex,
						end: token.endIndex,
						text: text.slice(token.startIndex, end),
						scopes: token.scopes,
					});
				}
			}
		}
		return { lines, tokens };
	}

	/** Per theme and per token, `[foreground, fontStyle]` resolved by vscode-textmate's theme matching. */
	async function resolveStyles(file: string, lines: string[], tokens: GrammarToken[]) {
		const styles: { foreground: string; fontStyle: number }[][] = [];
		for (const theme of themes) {
			const grammar = await theme.registry.loadGrammar(getScope(file));
			const perLine: Uint32Array[] = [];
			let stack: textmate.StateStack | null = null;
			for (const text of lines) {
				const result = grammar!.tokenizeLine2(text, stack);
				stack = result.ruleStack;
				perLine.push(result.tokens);
			}
			styles.push(tokens.map(token => {
				const binary = perLine[token.line]!;
				let found = 0;
				for (let i = 0; i < binary.length; i += 2) {
					if (binary[i]! <= token.start) {
						found = i;
					}
				}
				const metadata = binary[found + 1]!;
				// Layout of vscode-textmate's EncodedTokenAttributes: font style in bits 11-14, foreground in 15-23.
				return {
					foreground: theme.colorMap[(metadata & 0xFF8000) >>> 15]!,
					fontStyle: (metadata & 0x7800) >>> 11,
				};
			}));
		}
		return styles;
	}

	async function render(file: string, title: string) {
		const { lines, tokens } = await tokenize(file);
		const styles = await resolveStyles(file, lines, tokens);
		const maxColumns = Math.max(
			minColumns,
			...lines.map(line => expandTabs(line, 0).length),
		);
		const gutterWidth = (gutterChars + 2) * charWidth;
		const panelWidth = margin + gutterWidth + (maxColumns + 2) * charWidth + margin;
		const panelHeight = margin * 2 + lines.length * lineHeight;
		const width = panelWidth * themes.length + panelGap * (themes.length - 1);
		const height = headerHeight + panelHeight;

		const out: string[] = [];
		out.push(`<?xml version="1.0" encoding="UTF-8"?>`);
		out.push(
			`<svg xmlns="http://www.w3.org/2000/svg" width="${round(width)}" height="${height}" viewBox="0 0 ${
				round(width)
			} ${height}" font-family="${escapeXml(fontFamily)}" font-size="${fontSize}">`,
		);
		out.push(`<title>${escapeXml(title)}</title>`);
		out.push(`<rect width="${round(width)}" height="${height}" fill="#808080" fill-opacity="0.15"/>`);
		out.push(
			`<text x="${margin}" y="18" font-size="12" font-weight="bold" fill="#808080" xml:space="preserve">${
				escapeXml(title)
			}</text>`,
		);
		for (const [themeIndex, theme] of themes.entries()) {
			const x = themeIndex * (panelWidth + panelGap);
			out.push(`<g transform="translate(${round(x)} ${headerHeight})">`);
			out.push(`<rect width="${round(panelWidth)}" height="${panelHeight}" fill="${theme.background}"/>`);
			out.push(
				`<text x="${
					round(panelWidth - margin)
				}" y="12" font-size="10" text-anchor="end" fill="#808080" xml:space="preserve">${escapeXml(theme.name)}</text>`,
			);
			let tokenIndex = 0;
			for (let line = 0; line < lines.length; line++) {
				const y = margin + line * lineHeight + 14;
				out.push(
					`<text x="${margin + gutterChars * charWidth}" y="${y}" text-anchor="end" fill="${theme.gutter}">${
						line + 1
					}</text>`,
				);
				let column = 0;
				let runs = '';
				let runAttrs = '';
				let runText = '';
				const flushRun = () => {
					if (runText) {
						runs += `<tspan${runAttrs}>${escapeXml(runText)}</tspan>`;
					}
					runText = '';
				};
				for (; tokenIndex < tokens.length && tokens[tokenIndex]!.line === line; tokenIndex++) {
					const token = tokens[tokenIndex]!;
					const style = styles[themeIndex]![tokenIndex]!;
					const content = expandTabs(token.text, column);
					column += content.length;
					let attrs = ` fill="${style.foreground}"`;
					if (style.fontStyle & 1) {
						attrs += ' font-style="italic"';
					}
					if (style.fontStyle & 2) {
						attrs += ' font-weight="bold"';
					}
					const decorations = [style.fontStyle & 4 ? 'underline' : '', style.fontStyle & 8 ? 'line-through' : '']
						.filter(Boolean).join(' ');
					if (decorations) {
						attrs += ` text-decoration="${decorations}"`;
					}
					// One run per stretch of one style: the picture changes only when a colour or a font style does.
					// (blank text has no colour to show, so it never starts a run of its own)
					if (attrs === runAttrs || (!content.trim() && !decorations)) {
						runText += content;
					}
					else {
						flushRun();
						runAttrs = attrs;
						runText = content;
					}
				}
				flushRun();
				out.push(
					`<text x="${margin + gutterWidth}" y="${y}" fill="${theme.foreground}" xml:space="preserve">${runs}</text>`,
				);
			}
			out.push(`</g>`);
		}
		out.push(`</svg>`);
		return { svg: out.join('\n') + '\n', scopes: renderScopes(lines, tokens) };
	}

	/** Every token's scope stack, under the line it is on: what the picture does not show. */
	function renderScopes(lines: string[], tokens: GrammarToken[]) {
		const out: string[] = [];
		let tokenIndex = 0;
		for (let line = 0; line < lines.length; line++) {
			out.push(`>${lines[line]}`);
			for (; tokenIndex < tokens.length && tokens[tokenIndex]!.line === line; tokenIndex++) {
				const token = tokens[tokenIndex]!;
				out.push(
					`#${' '.repeat(token.start)}${'^'.repeat(Math.max(token.end - token.start, 1))} ${token.scopes.join(' ')}`,
				);
			}
		}
		return out.join('\n') + '\n';
	}

	return { render, tokenize };
}

function expandTabs(text: string, column: number) {
	let result = '';
	for (const char of text) {
		if (char === '\t') {
			result += ' '.repeat(tabSize - (column + result.length) % tabSize);
		}
		else {
			result += char;
		}
	}
	return result;
}

function round(value: number) {
	return Math.round(value * 10) / 10;
}

function escapeXml(text: string) {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		// Control characters other than tab / newline are illegal in XML 1.0.
		.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, char => `&#x${char.charCodeAt(0).toString(16).toUpperCase()};`);
}
