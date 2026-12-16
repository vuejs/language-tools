import * as CompilerDOM from '@vue/compiler-dom';
import { createIRPipeline, getDefaultCompilerOptions, type TypeScript } from '@vue/content-mapper';
import { compile as compilePug, type CompileResult } from 'muggle-pug';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as pug from '../index.js';

function compile(source: string, options: CompilerDOM.CompilerOptions = {}) {
	const pipeline = createIRPipeline({} as TypeScript, {
		...getDefaultCompilerOptions(),
		plugins: [{ name: 'pug', file: '/project/node_modules/pug/index.js', config: {}, module: pug }],
	});
	const errors: CompilerDOM.CompilerError[] = [];
	const warnings: CompilerDOM.CompilerError[] = [];
	const ast = pipeline.compileTemplate('pug', source, {
		...options,
		onError: error => errors.push(error),
		onWarn: warning => warnings.push(warning),
	})?.result.ast;
	return { ast: ast!, errors, warnings };
}

function element(node: CompilerDOM.ParentNode, tag: string): CompilerDOM.ElementNode {
	for (const child of node.children) {
		if (child.type === CompilerDOM.NodeTypes.ELEMENT) {
			if (child.tag === tag) {
				return child;
			}
			const found = element(child, tag);
			if (found) {
				return found;
			}
		}
		else if (child.type === CompilerDOM.NodeTypes.IF) {
			for (const branch of child.branches) {
				const found = element(branch, tag);
				if (found) {
					return found;
				}
			}
		}
	}
	return undefined!;
}

describe('pug template compiler', () => {
	it('gives the offsets of the pug source', () => {
		const source = [
			`div(class="a" :title="msg" @click="go")`,
			`  span {{ count }}`,
			`  p(v-if="ok") x`,
		].join('\n');
		const { ast, errors } = compile(source);
		assert.deepStrictEqual(errors, []);

		const div = element(ast, 'div');
		assert.strictEqual(div.loc.start.offset, 0);
		const [attr, title, click] = div.props as [
			CompilerDOM.AttributeNode,
			CompilerDOM.DirectiveNode,
			CompilerDOM.DirectiveNode,
		];
		assert.strictEqual(attr.loc.start.offset, source.indexOf('class'));
		assert.strictEqual(attr.nameLoc.start.offset, source.indexOf('class'));
		assert.strictEqual(attr.value!.loc.start.offset, source.indexOf('"a"'));
		assert.strictEqual((title.arg as CompilerDOM.SimpleExpressionNode).loc.start.offset, source.indexOf('title'));
		assert.strictEqual(title.exp!.loc.start.offset, source.indexOf('msg'));
		assert.strictEqual(title.exp!.loc.end.offset, source.indexOf('msg') + 3);
		assert.strictEqual(click.exp!.loc.start.offset, source.indexOf('go'));

		const span = element(ast, 'span');
		assert.strictEqual(span.loc.start.offset, source.indexOf('span'));
		const interpolation = span.children[0] as CompilerDOM.InterpolationNode;
		assert.strictEqual(interpolation.content.loc.start.offset, source.indexOf('count'));

		const p = element(ast, 'p');
		assert.strictEqual(p.loc.start.offset, source.indexOf('p('));
		const ifNode = ast.children[0]!.type === CompilerDOM.NodeTypes.ELEMENT
			? (ast.children[0] as CompilerDOM.ElementNode).children.find(child => child.type === CompilerDOM.NodeTypes.IF)
			: undefined;
		assert.strictEqual((ifNode as CompilerDOM.IfNode).branches[0]!.condition!.loc.start.offset, source.indexOf('ok'));
	});

	it('gives errors at the offsets of the pug source', () => {
		const source = `div\n  p(v-if)`;
		assert.deepStrictEqual(compile(source).errors.map(errorLoc), [
			[CompilerDOM.ErrorCodes.X_V_IF_NO_EXPRESSION, source.indexOf('v-if'), source.indexOf('v-if') + 4],
		]);
	});

	it('gives warnings at the offsets of the pug source', () => {
		// the compiler only warns of deprecations in compat mode
		const warned = `div\n  em(v-if="a" v-for="n in b")`;
		const { warnings } = compile(warned, { compatConfig: { MODE: 2 } });
		assert.deepStrictEqual(warnings.map(warning => [warning.loc?.start.offset, warning.loc?.end.offset]), [
			[warned.indexOf('em'), warned.length],
		]);
	});

	// #5099
	it('does not report a class attribute that duplicates a class literal', () => {
		const source = `div.foo(class="bar")`;
		const htmlErrors: (number | string)[] = [];
		CompilerDOM.parse(toString(compilePug(source).pieces, source), { onError: error => htmlErrors.push(error.code) });
		assert.deepStrictEqual(htmlErrors, [CompilerDOM.ErrorCodes.DUPLICATE_ATTRIBUTE]);

		assert.deepStrictEqual(compile(source).errors, []);
	});

	// #118 with CRLF line ends
	it('keeps the name of a multiline attribute with CRLF line ends', () => {
		const source = ['div(', `  :class="[ \\`, `    'a', \\`, `  ]"`, ') Foo'].join('\r\n');
		const div = element(compile(source).ast, 'div');
		assert.deepStrictEqual(div.props.map(prop => prop.name), ['bind']);
	});

	// #13
	it('does not report a v-else without a value', () => {
		assert.deepStrictEqual(compile(`div(v-if="a")\ndiv(v-else)`).errors, []);
	});

	// #721
	it('does not report a v-model of an element of a block expansion', () => {
		assert.deepStrictEqual(compile(`table: tr: td: input(v-model="name")`).errors, []);
	});

	// #1767: the value of a class literal is `.foo`, its `.` in place of the opening quote
	it('gives a class literal the range of its name', () => {
		const source = `.foo\ndiv.bar`;
		const ranges = compile(source).ast.children.map(child => {
			const { loc } = ((child as CompilerDOM.ElementNode).props[0] as CompilerDOM.AttributeNode).value!;
			return [loc.start.offset, loc.end.offset];
		});
		assert.deepStrictEqual(ranges, [[0, 4], [8, 12]]);
	});

	it('ends an element with an end tag at the end of its children', () => {
		// the generated `</div>` maps to the start of the element and to the end of its children
		const source = `div\n  p x`;
		const div = element(compile(source).ast, 'div');
		assert.strictEqual(div.loc.end.offset, source.length);
	});

	it('ends an element where its content ends, not where the next one starts', () => {
		const source = `div #[b x] y\np {{ a }}   \n\ni`;
		const { ast } = compile(source);
		const texts = [element(ast, 'b'), element(ast, 'p')].map(({ loc }) =>
			source.slice(loc.start.offset, loc.end.offset)
		);
		assert.deepStrictEqual(texts, ['b x', 'p {{ a }}   ']);
	});

	it('keeps an empty range empty', () => {
		const source = `p(:a="" b="") {{}}\nb {{}}\ni(:a="")`;
		const { ast } = compile(source);
		const empty = ['p', 'b'].map(tag => (element(ast, tag).children[0] as CompilerDOM.InterpolationNode).content.loc);
		assert.deepStrictEqual(empty.map(loc => [loc.start.offset, loc.end.offset]), [[16, 16], [23, 23]]);
		for (const [path, start, end] of locations(ast)) {
			assert.ok(start <= end, path);
		}
	});

	for (
		const source of [
			`div(class="a" :title="msg" @click="go")\n  span {{ count }}\n  p(v-if="ok") x`,
			`div.foo(class="bar")`,
			`div\n  p(v-if)`,
			`div(disabled)`,
			`div #[span x] y`,
			`ul\n  li(v-for="item in items" :key="item") {{ item }}`,
			`template(#default="{ a }")\n  | {{ a }}`,
		]
	) {
		it(`gives the locations of ${JSON.stringify(source)}`, t => {
			const { ast, errors, warnings } = compile(source);
			// recorded in compile.spec.ts.snapshot (`--test-update-snapshots` rewrites it)
			t.assert.snapshot({ locations: locations(ast), errors: errors.map(errorLoc), warnings: warnings.map(errorLoc) });
		});
	}
});

function toString(pieces: CompileResult['pieces'], pug: string) {
	return pieces.map(piece => typeof piece === 'string' ? piece : piece.text ?? pug.slice(piece.start, piece.end)).join(
		'',
	);
}

// Open v4 bug (owner: muggle-pug): a mixin is compiled where it is defined and a call compiles to nothing, so the
// body is not checked in the scope of its call (#6369).
describe('mixins', () => {
	it('expands a mixin where it is called', { expectFailure: true }, () => {
		const { ast, errors } = compile(
			'mixin row\n  span {{ item }}\n\ndiv\n  template(v-for="item in items")\n    +row\n',
		);
		assert.deepStrictEqual(errors, []);
		// the definition itself is not emitted, only the expansion inside the loop
		assert.strictEqual(shape(ast), '<div><template v-for="item in items"><span>{{item}}</span></template></div>');
	});

	it('expands a mixin once per call', { expectFailure: true }, () => {
		assert.strictEqual(
			shape(compile('mixin row\n  span a\n\ndiv\n  +row\n  +row\n').ast),
			'<div><span>a</span><span>a</span></div>',
		);
	});

	it('emits the definition of a mixin that is never called', () => {
		assert.strictEqual(shape(compile('mixin row\n  span {{ item }}\n').ast), '<span>{{item}}</span>');
	});

	it('places the block of a call where the mixin uses `block`', { expectFailure: true }, () => {
		const { ast, errors } = compile('mixin card\n  section\n    block\n\ndiv\n  +card\n    span {{ item }}\n');
		assert.deepStrictEqual(errors, []);
		assert.strictEqual(shape(ast), '<div><section><span>{{item}}</span></section></div>');
	});

	it('does not expand a recursive mixin forever', { expectFailure: true }, () => {
		const { ast, errors } = compile('mixin tree\n  li\n    +tree\n\nul\n  +tree\n');
		assert.deepStrictEqual(errors, []);
		assert.strictEqual(shape(ast), '<ul><li></li></ul>');
	});
});

/** The elements, directives, interpolations and texts of a node, without white space. */
function shape(node: any): string {
	switch (node.type) {
		case CompilerDOM.NodeTypes.ELEMENT: {
			const directives = node.props
				.filter((prop: any) => prop.type === CompilerDOM.NodeTypes.DIRECTIVE)
				.map((prop: any) => ` ${prop.rawName}="${prop.exp?.loc.source ?? ''}"`)
				.join('');
			return `<${node.tag}${directives}>${node.children.map(shape).join('')}</${node.tag}>`;
		}
		case CompilerDOM.NodeTypes.INTERPOLATION:
			return `{{${node.content.loc.source.trim()}}}`;
		case CompilerDOM.NodeTypes.TEXT:
			return node.content.trim();
		case CompilerDOM.NodeTypes.FOR:
			return `[v-for="${node.source.loc.source}"]${node.children.map(shape).join('')}`;
		default:
			return (node.children ?? node.branches).map(shape).join('');
	}
}

function errorLoc(error: CompilerDOM.CompilerError) {
	return [error.code, error.loc?.start.offset, error.loc?.end.offset];
}

/** Every location of the AST as `[path, start, end]`. */
function locations(ast: CompilerDOM.RootNode) {
	const result: [string, number, number][] = [];
	const visited = new Set<object>();
	visit(ast, 'root');
	return result;

	function visit(obj: any, path: string) {
		if (!obj || typeof obj !== 'object' || visited.has(obj)) {
			return;
		}
		visited.add(obj);
		if (typeof obj.start?.offset === 'number' && typeof obj.end?.offset === 'number') {
			result.push([path, obj.start.offset, obj.end.offset]);
			return;
		}
		for (const key in obj) {
			if (key !== 'parent' && key !== 'helpers' && key !== 'components') {
				visit(obj[key], `${path}.${key}`);
			}
		}
	}
}
