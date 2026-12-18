import type { LanguageServiceEnvironment } from '@volar/language-service';
import type { ComponentMeta, EventMeta, PropMeta, TypeId } from 'vue-component-meta';

const UPDATE_EVENT_PREFIX = 'update:';
const UPDATE_PROP_PREFIX = 'onUpdate:';

// Every tag the table writes. A client declares the HTML tags its Markdown renderer allows in
// `general.markdown.allowedTags`; one that declares none renders no HTML.
const TABLE_TAGS = ['table', 'tr', 'th', 'td', 'code', 'em', 'del'];

// A type or default longer than this is cut: the hover is at most about 750px wide and scrolls after a few
// hundred pixels, and component-meta prints a type in full, however large the union.
const MAX_CODE_LENGTH = 200;

export function supportsHtmlTable(capabilities: LanguageServiceEnvironment['clientCapabilities']) {
	const allowedTags = capabilities?.general?.markdown?.allowedTags;
	return !!allowedTags && TABLE_TAGS.every(tag => allowedTags.includes(tag));
}

function getLists(meta: ComponentMeta) {
	const props = meta.props.filter(p => !p.global);
	const modelProps = new Set<PropMeta>();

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

interface Member {
	name: string;
	type: TypeId;
	description?: string;
	tags: { name: string; text?: string }[];
	required?: boolean;
	default?: string;
}

export function formatTable(meta: ComponentMeta) {
	const lists = getLists(meta);
	const modelNames = new Set([...lists.modelProps].map(p => p.name));
	// a model is listed once, as its prop: its update event and update listener prop say nothing more
	const props = lists.props
		.filter(p => !(p.name.startsWith(UPDATE_PROP_PREFIX) && modelNames.has(p.name.slice(UPDATE_PROP_PREFIX.length))))
		// stable: otherwise in declaration order
		.sort((a, b) => Number(!!b.required) - Number(!!a.required));
	const events = lists.events.filter(e =>
		!(e.name.startsWith(UPDATE_EVENT_PREFIX) && modelNames.has(e.name.slice(UPDATE_EVENT_PREFIX.length))
			&& !e.description)
	);
	const groups: [singular: string, plural: string, title: string, rows: string[]][] = [
		['prop', 'props', 'Props', props.map(p => printMember(p, modelNames.has(p.name)))],
		['event', 'events', 'Events', events.map(e => printMember(e))],
		['slot', 'slots', 'Slots', lists.slots.map(s => printMember(s))],
		['exposed', 'exposed', 'Exposed', lists.exposed.map(e => printMember(e))],
	];
	const nonEmpty = groups.filter(([, , , rows]) => rows.length);
	const counts = nonEmpty
		.map(([singular, plural, , rows]) => `${rows.length} ${rows.length === 1 ? singular : plural}`)
		.join(' · ');
	const tables = nonEmpty.map(([, , title, rows]) =>
		[`<tr><th align="left" colspan="2">${title}</th></tr>`, ...rows].join('\n')
	);
	// rows start at column 0: after a description, an indented line would be a code block
	// 2px height per <tr>
	return `${counts}\n\n<table>\n${tables.join(`\n${'<tr></tr>'.repeat(4)}\n`)}\n</table>`;

	function printMember(member: Member, model = false) {
		let row = `<tr><td>${printName(member, model)}</td><td>${printCode(meta.types[member.type]!.text)}${
			member.default ? ` = ${printCode(member.default)}` : ''
		}</td></tr>`;
		const deprecated = member.tags.find(tag => tag.name === 'deprecated');
		const text = [
			deprecated && (deprecated.text ? `*Deprecated:* ${deprecated.text}` : '*Deprecated*'),
			member.description,
		].filter(Boolean).join('\n\n');
		if (text) {
			// under the type, as Markdown: a blank line ends the HTML block, another one ends the Markdown
			// see: https://github.github.com/gfm/#example-118
			row += `\n<tr><td></td><td>\n\n${closeCodeBlock(text)}\n\n</td></tr>`;
		}
		return row;
	}

	function printName(member: Member, model: boolean) {
		let name = escapeText(member.name);
		if (member.tags.some(tag => tag.name === 'deprecated')) {
			name = `<del>${name}</del>`;
		}
		// a no-break space: the name column is as narrow as the table allows, and a mark wrapped under the name
		// takes a line of the hover's height
		if (member.required) {
			name += '&nbsp;<em>required</em>';
		}
		if (model) {
			name += '&nbsp;<em>model</em>';
		}
		return name;
	}

	function printCode(text: string) {
		// on one line: a blank line would end the HTML block
		text = text.replace(/\s+/g, ' ');
		if (text.length > MAX_CODE_LENGTH) {
			text = text.slice(0, MAX_CODE_LENGTH - 1).replace(/[\uD800-\uDBFF]$/, '') + '…';
		}
		return `<code>${escapeText(text)}</code>`;
	}
}

/**
 * A fenced code block left open runs to the end of the document and would take the rest of the table.
 */
function closeCodeBlock(text: string) {
	let fence: string | undefined;
	for (const line of text.split(/\r?\n/)) {
		const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
		if (!match) {
			continue;
		}
		const marker = match[1]!;
		const rest = match[2]!;
		if (!fence) {
			// a backtick in the info string makes it no fence
			if (marker[0] === '~' || !rest.includes('`')) {
				fence = marker;
			}
		}
		else if (marker[0] === fence[0] && marker.length >= fence.length && !rest.trim()) {
			fence = undefined;
		}
	}
	return fence ? `${text}\n${fence}` : text;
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
					`${printKey(p.name)}${p.required ? '' : '?'}: ${meta.types[p.type]!.text};`,
				)
			),
		),
		printInterface(
			'Emits',
			events.map(e => printMember([e.description, ...printTags(e.tags)], `${printSignature(e)};`)),
		),
		printInterface(
			'Slots',
			slots.map(s =>
				printMember(
					[s.description, ...printTags(s.tags)],
					`${printKey(s.name)}(props: ${meta.types[s.type]!.text}): any;`,
				)
			),
		),
		printInterface(
			'Exposed',
			exposed.map(e =>
				printMember([e.description, ...printTags(e.tags)], `${printKey(e.name)}: ${meta.types[e.type]!.text};`)
			),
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

	/** The call signature of an event: its name, then the parameters of its function type. */
	function printSignature(event: EventMeta) {
		const type = meta.types[event.type]!;
		if (type.kind !== 'function') {
			throw new Error(`The type of the event ${JSON.stringify(event.name)} is not a function type.`);
		}
		const parameters = type.parameters.map(parameter =>
			`${parameter.rest ? '...' : ''}${parameter.name}${parameter.optional ? '?' : ''}: ${
				meta.types[parameter.type]!.text
			}`
		);
		return `(${[`event: ${JSON.stringify(event.name)}`, ...parameters].join(', ')}): ${meta.types[type.returns]!.text}`;
	}

	function printKey(name: string) {
		return /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
	}
}
