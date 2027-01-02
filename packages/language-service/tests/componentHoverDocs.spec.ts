import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { ComponentMeta, PropMeta, TypeNode } from 'vue-component-meta';
import { formatJSDoc, formatTable, supportsHtmlTable } from '../lib/plugins/template/componentHoverDocs.js';

function prop(name: string, fields: Partial<Omit<PropMeta, 'type'> & { type: string }> = {}) {
	return { name, description: '', type: 'string', global: false, required: false, tags: [], ...fields };
}

// only the fields the hover reads; a member gives its type as text, an event the types of its parameters, and
// the type table is built from them
function component(
	fields: Partial<
		Record<
			'props' | 'events' | 'slots' | 'exposed',
			{ [key: string]: unknown; type?: string; parameters?: Record<string, string> }[]
		>
	>,
) {
	const types: TypeNode[] = [];
	const ref = (text: string) => types.push({ text, kind: 'primitive' }) - 1;
	const members = (list: { [key: string]: unknown; type?: string; parameters?: Record<string, string> }[] = []) =>
		list.map(({ parameters, ...member }) => ({
			...member,
			type: parameters
				? types.push({
					text: `(${Object.entries(parameters).map(([name, type]) => `${name}: ${type}`).join(', ')}) => void`,
					kind: 'function',
					parameters: Object.entries(parameters)
						.map(([name, type]) => ({ name, optional: false, rest: false, type: ref(type) })),
					returns: ref('void'),
				}) - 1
				: ref(member.type!),
		}));
	return {
		props: members(fields.props),
		events: members(fields.events),
		slots: members(fields.slots),
		exposed: members(fields.exposed),
		types,
	} as unknown as ComponentMeta;
}

// sent by vscode-languageclient 9 when `markdown.supportHtml` is set, as the VS Code extension does
const vscodeAllowedTags =
	'ul li p code blockquote ol h1 h2 h3 h4 h5 h6 hr em pre table thead tbody tr th td div del a strong br img span'
		.split(' ');

describe('supportsHtmlTable', () => {
	test('a client that allows the table tags gets the table', () => {
		assert.strictEqual(
			supportsHtmlTable({ general: { markdown: { parser: 'marked', allowedTags: vscodeAllowedTags } } }),
			true,
		);
	});

	test('a client that declares no HTML tags does not', () => {
		assert.strictEqual(supportsHtmlTable({ general: { markdown: { parser: 'marked' } } }), false);
		assert.strictEqual(supportsHtmlTable({}), false);
		assert.strictEqual(supportsHtmlTable(undefined), false);
	});
});

test('formatJSDoc', () => {
	const meta = component({
		props: [
			prop('title', { required: true, description: 'The title.' }),
			prop('size', { type: '"sm" | "lg"', default: '"sm"', description: 'The size.' }),
			prop('color', { tags: [{ name: 'deprecated', text: 'Use `variant`.' }] }),
			prop('modelValue', { type: 'number' }),
			prop('key', { global: true }),
			prop('aria-label', { description: 'Ends with */ alert(1)\nand a block:\n```ts\nfoo()\n```' }),
		],
		events: [
			{
				name: 'update:modelValue',
				description: '',
				tags: [],
				parameters: { value: 'number' },
			},
			{
				name: 'select',
				description: 'Fired on select.',
				tags: [],
				parameters: { id: 'string' },
			},
		],
		slots: [{
			name: 'default',
			description: 'Item slot.',
			tags: [],
			type: '{ item: string; }',
		}],
		exposed: [{ name: 'focus', description: '', tags: [], type: '() => void' }],
	});

	assert.strictEqual(
		formatJSDoc(meta),
		`\
\`\`\`\`ts
interface Props {
  /** The title. */
  title: string;
  /**
   * The size.
   * @default "sm"
   */
  size?: "sm" | "lg";
  /** @deprecated Use \`variant\`. */
  color?: string;
  /** @model */
  modelValue?: number;
  /**
   * Ends with *\\/ alert(1)
   * and a block:
   * \`\`\`ts
   * foo()
   * \`\`\`
   */
  "aria-label"?: string;
}
\`\`\`\`

\`\`\`ts
interface Emits {
  (event: "update:modelValue", value: number): void;
  /** Fired on select. */
  (event: "select", id: string): void;
}
\`\`\`

\`\`\`ts
interface Slots {
  /** Item slot. */
  default(props: { item: string; }): any;
}
\`\`\`

\`\`\`ts
interface Exposed {
  focus: () => void;
}
\`\`\``,
	);
});

test('formatTable closes a code block that ends a description', () => {
	const table = formatTable(component({
		props: [prop('run', { description: 'Runs it:\n```ts\nrun()\n```' })],
	}));
	// a closing fence followed by `<br>` on its line does not close the block, which then takes the rest of the table
	assert.ok(table.split('\n').includes('```'));
});

test('formatTable keeps the characters of types, defaults and names that HTML or Markdown would take', () => {
	const table = formatTable(component({
		props: [
			prop('map', { type: 'Record<string, number>', default: 'new Map<string, number>()' }),
			prop('data-<x>', { type: '`on${Capitalize<string>}` | __a__', description: 'A description.' }),
			prop('fn', { type: 'string', default: '() => {\n\n\treturn 1 & 2;\n}' }),
		],
	}));
	assert.ok(table.includes('<code>Record&#60;string, number&#62;</code>'));
	assert.ok(table.includes('<code>new Map&#60;string, number&#62;()</code>'));
	assert.ok(table.includes('<td>data-&#60;x&#62;</td>'));
	assert.ok(table.includes('<code>&#96;on${Capitalize&#60;string&#62;}&#96; | &#95;&#95;a&#95;&#95;</code>'));
	assert.ok(table.includes('<code>() =&#62; { return 1 &#38; 2; }</code>'));
});

describe('formatTable', () => {
	const event = (name: string, description = '') => ({ name, description, tags: [], parameters: { value: 'number' } });

	test('lists a model once, as its prop', () => {
		const table = formatTable(component({
			props: [prop('modelValue', { type: 'number' }), prop('onUpdate:checked'), prop('checked')],
			events: [event('update:modelValue'), event('update:title', 'Fired with the new title.')],
		}));
		assert.ok(table.includes('<td>modelValue&nbsp;<em>model</em></td>'));
		assert.ok(table.includes('<td>checked&nbsp;<em>model</em></td>'));
		assert.ok(!table.includes('onUpdate:checked'));
		assert.ok(!table.includes('update:modelValue'));
		// an update event that says something of its own stays
		assert.ok(table.includes('<td>update:title</td>'));
	});

	test('keeps a description in its own row, as a Markdown block', () => {
		const table = formatTable(component({
			props: [prop('items', { description: '- one\n- two' }), prop('after')],
		}));
		// a blank line ends the HTML block before the description and the Markdown after it; rows start at
		// column 0, where an indented line after a description would be a code block
		assert.ok(table.includes('<tr><td></td><td>\n\n- one\n- two\n\n</td></tr>\n<tr><td>after</td>'));
	});

	test('closes a code block that a description leaves open', () => {
		const table = formatTable(component({
			props: [prop('run', { description: 'Runs it:\n```ts\nrun()' }), prop('after')],
		}));
		assert.ok(table.includes('```ts\nrun()\n```\n\n</td></tr>'));
	});

	test('lists the required props first, the others in declaration order', () => {
		const table = formatTable(component({
			props: [prop('a'), prop('b', { required: true }), prop('c'), prop('d', { required: true })],
		}));
		const names = [...table.matchAll(/<tr><td>(\w)/g)].map(match => match[1]);
		assert.deepStrictEqual(names, ['b', 'd', 'a', 'c']);
	});

	test('cuts a long type', () => {
		const union = Array.from({ length: 100 }, (_, i) => `"option-${i}"`).join(' | ');
		const table = formatTable(component({ props: [prop('variant', { type: union })] }));
		const code = table.match(/<code>(.*?)<\/code>/)![1]!;
		assert.strictEqual(code.length, 200);
		assert.strictEqual(code.endsWith('…'), true);
	});

	test('starts with the count of each group it lists', () => {
		const table = formatTable(component({
			props: [prop('a'), prop('b')],
			slots: [{ name: 'default', description: '', tags: [], type: '{}' }],
		}));
		assert.strictEqual(table.split('\n')[0], '2 props · 1 slot');
	});

	test('writes only the tags it requires of the client', () => {
		const table = formatTable(component({
			props: [
				prop('title', { required: true, description: 'The title.' }),
				prop('modelValue', { default: '""' }),
				prop('color', { tags: [{ name: 'deprecated', text: 'Use `variant`.' }] }),
			],
			events: [event('update:modelValue'), event('close')],
			slots: [{ name: 'default', description: '', tags: [], type: '{}' }],
			exposed: [{ name: 'focus', description: '', tags: [], type: '() => void' }],
		}));
		const tags = new Set([...table.matchAll(/<\/?([a-z]+)/g)].map(match => match[1]!));
		assert.ok(tags.size > 0);
		for (const tag of tags) {
			assert.ok(vscodeAllowedTags.includes(tag), tag);
			const allowedTags = vscodeAllowedTags.filter(t => t !== tag);
			assert.strictEqual(supportsHtmlTable({ general: { markdown: { parser: 'marked', allowedTags } } }), false, tag);
		}
	});
});
