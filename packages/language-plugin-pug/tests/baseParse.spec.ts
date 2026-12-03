import * as CompilerDOM from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { baseParse } from '../lib/baseParse.js';

describe('baseParse', () => {
	describe('multiline class binding with backticks', () => {
		it('should parse multiline :class attribute with backtick template string', () => {
			const pugCode = `span(
  v-tooltip="{ text: 'Hello' }"
  @click="onClick('item')"
  :class=\`[
    "my-component__element",
    "my-component__modifier",
    {
      "my-component__element--active my-component__element--highlighted": (isActive === 'yes')
    }
  ]\`
  data-testid="my-element"
)`;

			const result = baseParse(pugCode);

			assert.strictEqual(result.error, undefined);
			assert.ok(result.htmlCode.includes('<span'));
			assert.ok(result.htmlCode.includes(':class='));
		});

		it('should correctly convert backtick to double quotes when no double quotes inside', () => {
			const pugCode = `div(:class=\`['foo', 'bar']\`)`;

			const result = baseParse(pugCode);

			assert.strictEqual(result.error, undefined);
			assert.ok(result.htmlCode.includes(":class=\"['foo', 'bar']\""));
		});

		it('should correctly convert backtick to single quotes when double quotes inside', () => {
			const pugCode = `div(:class=\`["foo", "bar"]\`)`;

			const result = baseParse(pugCode);

			assert.strictEqual(result.error, undefined);
			assert.ok(result.htmlCode.includes(':class=\'["foo", "bar"]\''));
		});

		it('should handle multiline backtick values with newlines', () => {
			const pugCode = `div(
  :class=\`[
    "foo",
    "bar"
  ]\`
)`;

			const result = baseParse(pugCode);

			assert.strictEqual(result.error, undefined);
		});

		it('should produce valid HTML that Vue compiler can parse when both quote types present', () => {
			const pugCode = `span(
  v-tooltip="{ text: 'Hello' }"
  @click="onClick('item')"
  :class=\`[
    "my-component__element",
    "my-component__modifier",
    {
      "my-component__element--active my-component__element--highlighted": (state.type === 'active')
    }
  ]\`
  data-testid="my-element"
)`;

			const result = baseParse(pugCode);
			assert.strictEqual(result.error, undefined);

			const errors: any[] = [];
			CompilerDOM.parse(result.htmlCode, {
				onError(error) {
					errors.push(error);
				},
			});

			assert.strictEqual(errors.length, 0);
		});

		it('should convert inner single quotes to double quotes when both quote types present', () => {
			const pugCode = `div(:class=\`["foo", 'bar']\`)`;
			const result = baseParse(pugCode);

			assert.strictEqual(result.error, undefined);
			// Inner single quotes are converted to double quotes, outer delimiter becomes single quote
			assert.ok(result.htmlCode.includes(':class=\'["foo", "bar"]\''));
		});

		it('should produce valid JavaScript expression when both quote types present', () => {
			const pugCode = `div(:class=\`["foo", 'bar']\`)`;
			const result = baseParse(pugCode);

			const errors: any[] = [];
			const ast = CompilerDOM.parse(result.htmlCode, {
				onError(error) {
					errors.push(error);
				},
			});

			assert.strictEqual(errors.length, 0);

			const div = ast.children[0] as CompilerDOM.ElementNode;
			const classDir = div.props.find((p): p is CompilerDOM.DirectiveNode =>
				p.type === CompilerDOM.NodeTypes.DIRECTIVE && p.name === 'bind'
			);

			// Single quotes in the original are converted to double quotes
			assert.strictEqual((classDir?.exp as CompilerDOM.SimpleExpressionNode)?.content, '["foo", "bar"]');
		});
	});

	describe('mixins', () => {
		const compact = (code: string) => code.replace(/\s+/g, '');

		it('should expand a mixin where it is called', () => {
			const result = baseParse(`mixin row
  span {{ item }}

div
  template(v-for="item in items")
    +row
`);

			assert.strictEqual(result.error, undefined);
			// the definition itself is not emitted, only the expansion inside the loop
			assert.strictEqual(
				compact(result.htmlCode),
				compact('<div><template v-for="item in items"><span>{{ item }}</span></template></div>'),
			);
		});

		it('should expand a mixin once per call', () => {
			const result = baseParse(`mixin row
  span a

div
  +row
  +row
`);

			assert.strictEqual(compact(result.htmlCode), '<div><span>a</span><span>a</span></div>');
		});

		it('should emit the definition of a mixin that is never called', () => {
			const result = baseParse(`mixin row
  span {{ item }}
`);

			assert.strictEqual(compact(result.htmlCode), '<span>{{item}}</span>');
		});

		it('should place the block of a call where the mixin uses `block`', () => {
			const result = baseParse(`mixin card
  section
    block

div
  +card
    span {{ item }}
`);

			assert.strictEqual(result.error, undefined);
			assert.strictEqual(compact(result.htmlCode), '<div><section><span>{{item}}</span></section></div>');
		});

		it('should not expand a recursive mixin forever', () => {
			const result = baseParse(`mixin tree
  li
    +tree

ul
  +tree
`);

			assert.strictEqual(result.error, undefined);
			assert.strictEqual(compact(result.htmlCode), '<ul><li></li></ul>');
		});
	});
});
