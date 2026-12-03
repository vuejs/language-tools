import { describe, expect, test } from 'vitest';
import type { ComponentMeta, PropertyMeta } from 'vue-component-meta';
import { formatJSDoc, formatTable, supportsHtmlTable } from '../lib/plugins/vue-template/componentHoverDocs';

function prop(name: string, fields: Partial<PropertyMeta> = {}) {
	return { name, description: '', type: 'string', global: false, required: false, tags: [], ...fields };
}

// only the fields the hover reads
function component(fields: Partial<Record<'props' | 'events' | 'slots' | 'exposed', object[]>>) {
	return { props: [], events: [], slots: [], exposed: [], ...fields } as unknown as ComponentMeta;
}

describe('supportsHtmlTable', () => {
	test('a client that allows the table tags gets the table', () => {
		// sent by vscode-languageclient 9 when `markdown.supportHtml` is set, as the VS Code extension does
		const allowedTags =
			'ul li p code blockquote ol h1 h2 h3 h4 h5 h6 hr em pre table thead tbody tr th td div del a strong br img span'
				.split(' ');
		expect(supportsHtmlTable({ general: { markdown: { parser: 'marked', allowedTags } } })).toBe(true);
	});

	test('a client that declares no HTML tags does not', () => {
		expect(supportsHtmlTable({ general: { markdown: { parser: 'marked' } } })).toBe(false);
		expect(supportsHtmlTable({})).toBe(false);
		expect(supportsHtmlTable(undefined)).toBe(false);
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
				type: '[number]',
				signature: '(event: "update:modelValue", value: number): void',
			},
			{
				name: 'select',
				description: 'Fired on select.',
				tags: [],
				type: '[string]',
				signature: '(event: "select", id: string): void',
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

	expect(formatJSDoc(meta)).toBe(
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
	expect(table.split('\n')).toContain('```');
});
