import { navigationFeatures } from '../../mappings/features.js';
import { SpanMapFeature, SpanMapKind } from '../../protocol.js';
import type { CodeSource, IR, IRAttr, IRStyle } from '../../types.js';
import { Boundary, mapped, mappedRange, synthesizedIgnore, type TsCode } from '../tsCode.js';
import { endOfLine, identifierRE } from '../writers/index.js';
import { generateStringLiteral } from '../writers/stringLiteral.js';

/** The features whose results span a quoted name without its quotes. */
const quotedNameFeatures = SpanMapFeature.References | SpanMapFeature.DocumentHighlights | SpanMapFeature.Rename;

/**
 * A member of the type of the classes for `className`, one of `classNames` of a style. Members of one name in one type are
 * declarations of one property, so that TypeScript finds and renames them together.
 */
export function* generateClassProperty(
	source: CodeSource,
	className: IRStyle['classNames'][number],
	propertyType: string,
): Generator<TsCode> {
	const { name, offset } = className;
	const start = offset + 1;
	if (isEscaped(className)) {
		yield* generateMember(source, [generateEscapedClassName(source, className)], propertyType);
		return;
	}
	// An unquoted name maps verbatim, so it can be both a definition and renamed.
	if (identifierRE.test(name)) {
		yield* generateMember(source, [mapped(name, source, start, { features: navigationFeatures })], propertyType);
		return;
	}
	// TypeScript gives a definition the span of the quoted name and a reference the span inside the quotes; as a
	// segment inside another one keeps the outer one from mapping a span, the name is declared once for each.
	// Interim: declaring the name twice only works around TypeScript, which drops a result that falls in more than
	// one segment and gives one quoted name two spans. The right fix is for TypeScript to map such a result, or to
	// give the definition and the references of a quoted name the same span; once it does either, declare the name
	// once again, as a verbatim name inside the quotes.
	// One declaration does not do it: a single Atom over the quoted key links definitions and references, as a result
	// inside one Atom maps to it, but TypeScript writes an edit only through verbatim geometry, so a rename leaves the
	// style block; a verbatim segment over the quotes would claim that they are the characters around the name in the
	// style block; and the shape of a reference does not matter, as the span with the quotes is that of the declaration.
	yield* generateMember(source, generateQuotedDefinition(source, name, start), propertyType);
	yield* generateMember(source, [
		`'`,
		mapped(name, source, start, { features: navigationFeatures & quotedNameFeatures }),
		`'`,
	], propertyType);
}

/** Whether the style writes the name of the class with escapes, as in `.md\:flex`. */
export function isEscaped({ name, text }: IRStyle['classNames'][number]) {
	return name !== text.slice(1);
}

/**
 * A string literal of a name that the style writes with escapes. TypeScript finds a name only where the code has its text,
 * so that the literal cannot be as the style writes it, and a rename leaves the style to the Vue language server.
 */
export function generateEscapedClassName(source: CodeSource, { name, text, offset }: IRStyle['classNames'][number]) {
	// `*/` would end a comment
	const literal = JSON.stringify(name).replaceAll('*/', '*\\/');
	return mappedRange(
		// in the quotes that the name does not have
		name.includes(`'`) ? literal : `'${literal.slice(1, -1).replaceAll('\\"', '"')}'`,
		source,
		offset + 1,
		offset + text.length,
		{ features: navigationFeatures, kind: SpanMapKind.Atom },
	);
}

function* generateQuotedDefinition(source: CodeSource, className: string, start: number): Generator<TsCode> {
	const boundary = yield* Boundary.start(source, start, start + className.length, {
		features: navigationFeatures & ~quotedNameFeatures,
	});
	yield `'`;
	yield mapped(className, source, start, undefined);
	yield `'`;
	yield boundary.end();
}

function* generateMember(source: CodeSource, name: Iterable<TsCode>, propertyType: string): Generator<TsCode> {
	const ignore = yield* Boundary.start(source, 0, 0, synthesizedIgnore);
	yield* name;
	yield ignore.end();
	yield `: ${propertyType}${endOfLine}`;
}

export function* generateStyleSrc(ir: IR, src: Exclude<IRAttr, true>): Generator<TsCode> {
	const boundary = yield* Boundary.start(
		ir,
		src.offset,
		src.offset + src.text.length,
		{ features: navigationFeatures },
	);
	yield* generateStringLiteral([mapped(src.text, ir, src.offset, undefined)]);
	yield boundary.end();
}
