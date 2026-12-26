import type { JSDoc, JSDocTag, Node } from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { Tag, TypeScript } from './types.js';

/**
 * The documentation that the JSDoc of `declaration` gives, as the checker gives that of a symbol.
 *
 * The API documents symbols only (upstream ask TS-5), and neither a call signature nor the expression that a file
 * exports has one of its own. Exit: ask the checker for the documentation of a signature once it gives it.
 */
export function getDeclarationDocs(ts: TypeScript, declaration: Node): { description: string; tags: Tag[] } {
	const jsDocs = ts.getJSDocCommentsAndTags(declaration).filter(ts.isJSDoc);
	return {
		description: jsDocs.map(jsDoc => getDescription(ts, jsDoc)).find(text => !!text) ?? '',
		tags: jsDocs.flatMap(jsDoc => jsDoc.tags ?? []).map(tag => {
			const text = [getTagSubject(ts, tag), ts.getTextOfJSDocComment(tag.comment)].filter(text => !!text).join(' ');
			return text ? { name: tag.tagName.text, text } : { name: tag.tagName.text };
		}),
	};
}

/** The text of a JSDoc, with its links as they read: what they name, or `label (url)`. */
function getDescription(ts: TypeScript, { comment }: JSDoc) {
	if (!comment || typeof comment === 'string') {
		return comment;
	}
	return comment.map(part => {
		if (ts.isJSDocText(part)) {
			return part.text;
		}
		const name = part.name?.getText() ?? '';
		const [, url, label] = `${name}${part.text}`.match(/^(https?:\/\/[^\s|]+)[\s|]*(.*)$/s) ?? [];
		if (url) {
			return label ? `${label.trim()} (${url})` : url;
		}
		return part.text ? `${name} ${part.text}` : name;
	}).join('');
}

/** What a tag is about, which TypeScript parses out of its text: the name of a parameter, the type of an error. */
function getTagSubject(ts: TypeScript, tag: JSDocTag) {
	if (ts.isJSDocParameterTag(tag)) {
		return tag.name.getText();
	}
	if (ts.isJSDocSeeTag(tag)) {
		return tag.nameExpression?.getText();
	}
	if (ts.isJSDocThrowsTag(tag) || ts.isJSDocTypeTag(tag) || ts.isJSDocSatisfiesTag(tag)) {
		return tag.typeExpression?.getText();
	}
	if (ts.isJSDocAugmentsTag(tag) || ts.isJSDocImplementsTag(tag)) {
		return tag.className.getText();
	}
	if (ts.isJSDocTemplateTag(tag)) {
		return [tag.constraint?.getText(), tag.typeParameters.map(param => param.getText()).join(', ')]
			.filter(text => !!text).join(' ');
	}
}
