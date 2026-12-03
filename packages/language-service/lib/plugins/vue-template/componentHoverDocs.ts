import type { LanguageServiceEnvironment } from '@volar/language-service';
import type { ComponentMeta, PropertyMeta } from 'vue-component-meta';

const UPDATE_EVENT_PREFIX = 'update:';
const UPDATE_PROP_PREFIX = 'onUpdate:';

// The tags without which the table cannot be shown. A client declares the HTML tags its Markdown renderer
// allows in `general.markdown.allowedTags`; one that declares none renders no HTML.
const TABLE_TAGS = ['table', 'tr', 'th', 'td'];

export function supportsHtmlTable(capabilities: LanguageServiceEnvironment['clientCapabilities']) {
	const allowedTags = capabilities?.general?.markdown?.allowedTags;
	return !!allowedTags && TABLE_TAGS.every(tag => allowedTags.includes(tag));
}

function getLists(meta: ComponentMeta) {
	const props = meta.props.filter(p => !p.global);
	const modelProps = new Set<PropertyMeta>();

	for (const event of meta.events) {
		if (event.name.startsWith(UPDATE_EVENT_PREFIX)) {
			const modelName = event.name.slice(UPDATE_EVENT_PREFIX.length);
			const modelProp = props.find(p => p.name === modelName);
			if (modelProp) {
				modelProps.add(modelProp);
			}
		}
	}
	for (const prop of props) {
		if (prop.name.startsWith(UPDATE_PROP_PREFIX)) {
			const modelName = prop.name.slice(UPDATE_PROP_PREFIX.length);
			const modelProp = props.find(p => p.name === modelName);
			if (modelProp) {
				modelProps.add(modelProp);
			}
		}
	}

	return { props, modelProps, events: meta.events, slots: meta.slots, exposed: meta.exposed };
}

export function formatTable(meta: ComponentMeta) {
	const { props, modelProps, events, slots, exposed } = getLists(meta);
	const tableContents: string[] = [];

	if (props.length) {
		let table = `<tr><th align="left">Prop</th><th align="left">Description</th><th align="left">Default</th></tr>\n`;
		for (const p of props) {
			table += `<tr>
											<td>${printName(p, modelProps.has(p))}</td>
											<td>${printDescription(p)}</td>
											<td>${p.default ? printCode(p.default) : ''}</td>
										</tr>\n`;
		}
		tableContents.push(table);
	}

	if (events.length) {
		let table = `<tr><th align="left">Event</th><th align="left">Description</th><th></th></tr>\n`;
		for (const e of events) {
			table += `<tr>
											<td>${printName(e)}</td>
											<td colspan="2">${printDescription(e)}</td>
										</tr>\n`;
		}
		tableContents.push(table);
	}

	if (slots.length) {
		let table = `<tr><th align="left">Slot</th><th align="left">Description</th><th></th></tr>\n`;
		for (const s of slots) {
			table += `<tr>
											<td>${printName(s)}</td>
											<td colspan="2">${printDescription(s)}</td>
										</tr>\n`;
		}
		tableContents.push(table);
	}

	if (exposed.length) {
		let table = `<tr><th align="left">Exposed</th><th align="left">Description</th><th></th></tr>\n`;
		for (const e of exposed) {
			table += `<tr>
											<td>${printName(e)}</td>
											<td colspan="2">${printDescription(e)}</td>
										</tr>\n`;
		}
		tableContents.push(table);
	}

	// 2px height per <tr>
	const tableGap = `<tr></tr>`.repeat(4);
	return `<table>\n${tableContents.join(`\n${tableGap}\n`)}\n</table>`;

	function printName(meta: { name: string; tags: { name: string }[]; required?: boolean }, model?: boolean) {
		let name = escapeText(meta.name);
		if (meta.tags.some(tag => tag.name === 'deprecated')) {
			name = `<del>${name}</del>`;
		}
		if (meta.required) {
			name += ' <sup><em>required</em></sup>';
		}
		if (model) {
			name += ' <sup><em>model</em></sup>';
		}
		return name;
	}

	function printDescription(meta: { description?: string; type: string }) {
		let desc = printCode(meta.type);
		if (meta.description) {
			// blank line for terminate HTML to support markdown
			// see: https://github.github.com/gfm/#example-118
			// line break so that a fenced code block ending the description is closed
			desc = `\n\n${meta.description}\n<br>${desc}`;
		}
		return desc;
	}

	function printCode(text: string) {
		// on one line: a blank line would end the HTML block
		return `<code>${escapeText(text.replace(/\s+/g, ' '))}</code>`;
	}
}

/**
 * Types, default values and names are source text, but the table is HTML and, next to a description, Markdown:
 * unescaped, `Record<string, number>` loses `<string, number>` as an unknown tag, and `__a__` becomes bold.
 * A character reference is taken literally by both.
 */
function escapeText(text: string) {
	return text.replace(/[&<>*_`~[\]\\]/g, char => `&#${char.charCodeAt(0)};`);
}

/**
 * Prints each group as a TypeScript interface in its own `ts` code block, with the descriptions as JSDoc comments.
 */
export function formatJSDoc(meta: ComponentMeta) {
	const { props, modelProps, events, slots, exposed } = getLists(meta);
	return [
		printInterface(
			'Props',
			props.map(p =>
				printMember(
					[
						p.description,
						...printTags(p.tags),
						modelProps.has(p) ? '@model' : '',
						p.default ? `@default ${p.default}` : '',
					],
					`${printKey(p.name)}${p.required ? '' : '?'}: ${p.type};`,
				)
			),
		),
		printInterface(
			'Emits',
			events.map(e => printMember([e.description, ...printTags(e.tags)], `${e.signature};`)),
		),
		printInterface(
			'Slots',
			slots.map(s => printMember([s.description, ...printTags(s.tags)], `${printKey(s.name)}(props: ${s.type}): any;`)),
		),
		printInterface(
			'Exposed',
			exposed.map(e => printMember([e.description, ...printTags(e.tags)], `${printKey(e.name)}: ${e.type};`)),
		),
	].filter(block => block !== undefined).join('\n\n');

	function printInterface(name: string, members: string[]) {
		if (!members.length) {
			return;
		}
		const code = `interface ${name} {\n${members.join('\n')}\n}`;
		// a fence longer than every backtick run in the code is not closed by one of them
		const longestRun = Math.max(0, ...(code.match(/`+/g) ?? []).map(run => run.length));
		const fence = '`'.repeat(Math.max(3, longestRun + 1));
		return `${fence}ts\n${code}\n${fence}`;
	}

	function printMember(doc: string[], code: string) {
		const lines = doc
			.filter(Boolean)
			.join('\n')
			// `*/` would end the comment
			.replace(/\*\//g, '*\\/')
			.split(/\r?\n/);
		if (lines.length === 1 && !lines[0]) {
			return `  ${code}`;
		}
		if (lines.length === 1) {
			return `  /** ${lines[0]} */\n  ${code}`;
		}
		return `  /**\n${lines.map(line => line ? `   * ${line}` : '   *').join('\n')}\n   */\n  ${code}`;
	}

	function printTags(tags: { name: string; text?: string }[]) {
		return tags.map(tag => tag.text ? `@${tag.name} ${tag.text}` : `@${tag.name}`);
	}

	function printKey(name: string) {
		return /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
	}
}
