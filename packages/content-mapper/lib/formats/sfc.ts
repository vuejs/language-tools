import { keepsTokenEnd } from '../template/tokenEnd.js';
import type { IRAttr, VueFormat, VueFormatBlock, VueFormatResult } from '../types.js';
import { parse, templateTokenInsides, type TokenInside } from './parseSfc.js';

// the blocks of a file that parses with errors may not be where an edit would put them
const parsedWithErrors = new WeakSet<VueFormatResult>();

export const sfcParser: VueFormat = {
	parse(_fileName, content) {
		const sfc = parse(content);
		const { template } = sfc;
		if (sfc.errors.length) {
			parsedWithErrors.add(sfc);
		}
		for (const error of sfc.errors) {
			// Handle 'Element is missing end tag.' error, see #4893
			if (
				error.code === 24 && template?.element && error.loc
				&& template.element.start <= error.loc.start.offset && error.loc.start.offset < template.offset
			) {
				const endTagOffset = template.content.lastIndexOf('<');
				const endTagText = template.content.slice(endTagOffset).trimEnd();
				if ('</template>'.startsWith(endTagText)) {
					template.content = template.content.slice(0, endTagOffset);
				}
			}
		}
		if (template) {
			// the template compiler reports the errors in the content of the template
			const templateEnd = template.offset + template.content.length;
			sfc.errors = sfc.errors.filter(error =>
				(error.loc?.end.offset ?? 0) < template.offset || (error.loc?.start.offset ?? 0) >= templateEnd
			);
		}
		return sfc;
	},

	// Kept for what it saves the language service per edit, measured on a CI runner in components of 169 to 1436 lines: in the script
	// 0.2 ms, at most 0.6, which is 12 % of what the new version of the median component takes; in the template 0.2 ms, 7 %. The
	// content mapper, which generates the code as well, gains 0.1 ms.
	update(sfc, change) {
		if (parsedWithErrors.has(sfc)) {
			return;
		}
		const hit = getBlocks(sfc).find(([block]) =>
			change.start >= block.offset && change.end <= block.offset + block.content.length
		);
		if (!hit) {
			return;
		}
		const [hitBlock, tag] = hit;

		const oldContent = hitBlock.content;
		const newContent = oldContent.slice(0, change.start - hitBlock.offset)
			+ change.newText
			+ oldContent.slice(change.end - hitBlock.offset);
		if (newContent === oldContent) {
			return sfc;
		}
		// which blocks the component has depends on the empty ones
		if (hitBlock !== sfc.template && (!oldContent.trim() || !newContent.trim())) {
			return;
		}

		// the blocks end where they ended unless the edit ends a token early or makes one, which in the content of a block
		// of raw text is its end tag, in a template that Vue parses as HTML any tag, comment or interpolation
		const lengthDiff = change.newText.length - (change.end - change.start);
		let insides: TokenInside[] | undefined;
		if (hitBlock === sfc.template && hitBlock.lang === 'html') {
			const oldInsides = templateTokenInsides.get(sfc);
			const index = oldInsides?.findIndex(inside => inside.start <= change.start && change.end <= inside.end) ?? -1;
			const inside = oldInsides?.[index];
			if (!inside) {
				return;
			}
			const text = newContent.slice(inside.start - hitBlock.offset, inside.end + lengthDiff - hitBlock.offset);
			if (!keepsTokenEnd(text, inside.closer, inside.closer)) {
				return;
			}
			insides = oldInsides!.map((other, i) =>
				i < index
					? other
					: i === index
					? { ...other, end: other.end + lengthDiff }
					: { ...other, start: other.start + lengthDiff, end: other.end + lengthDiff }
			);
		}
		else {
			// a new end tag overlaps the inserted text, or the place of a deletion
			const endTag = '</' + tag.toLowerCase();
			const from = Math.max(0, change.start - hitBlock.offset - endTag.length);
			const to = change.start - hitBlock.offset + change.newText.length + endTag.length + 1;
			if (hasEndTag(newContent.slice(from, to).toLowerCase(), endTag)) {
				return;
			}
		}

		const shiftStart = (offset: number) => offset > change.end ? offset + lengthDiff : offset;
		const shiftEnd = (offset: number) => offset >= change.end ? offset + lengthDiff : offset;
		const shiftAttr = (attr: IRAttr | undefined) =>
			typeof attr === 'object' && attr.offset > change.end ? { ...attr, offset: attr.offset + lengthDiff } : attr;
		const updateBlock = <T extends VueFormatBlock>(block: T, shiftAttrs?: (block: T) => Partial<T>): T => {
			if (block !== hitBlock && block.offset < hitBlock.offset) {
				return block;
			}
			return {
				...block,
				content: block === hitBlock ? newContent : block.content,
				offset: shiftStart(block.offset),
				element: block.element && { start: shiftStart(block.element.start), end: shiftEnd(block.element.end) },
				...shiftAttrs?.(block),
			};
		};

		const updated: VueFormatResult = {
			...sfc,
			comments: sfc.comments.map(comment =>
				comment.offset < hitBlock.offset ? comment : { ...comment, offset: comment.offset + lengthDiff }
			),
			template: sfc.template && updateBlock(sfc.template),
			script: sfc.script && updateBlock(sfc.script, script => ({ src: shiftAttr(script.src) })),
			scriptSetup: sfc.scriptSetup
				&& updateBlock(sfc.scriptSetup, scriptSetup => ({ generic: shiftAttr(scriptSetup.generic) })),
			styles: sfc.styles.map(style =>
				updateBlock(style, style => ({ src: shiftAttr(style.src), module: shiftAttr(style.module) }))
			),
			customBlocks: sfc.customBlocks.map(block => updateBlock(block)),
			droppedScripts: sfc.droppedScripts?.map(script => updateBlock(script)),
		};
		const templateInsides = insides ?? templateTokenInsides.get(sfc);
		if (templateInsides) {
			templateTokenInsides.set(
				updated,
				insides || sfc.template!.offset < hitBlock.offset
					? templateInsides
					: templateInsides.map(inside => ({
						...inside,
						start: inside.start + lengthDiff,
						end: inside.end + lengthDiff,
					})),
			);
		}
		return updated;
	},
};

/** Whether `text` holds `endTag` where the tokenizer ends a block of raw text: before whitespace, `/` or `>`. */
function hasEndTag(text: string, endTag: string) {
	for (let i = text.indexOf(endTag); i >= 0; i = text.indexOf(endTag, i + 1)) {
		if (/[\t\n\f\r />]/.test(text[i + endTag.length] ?? '')) {
			return true;
		}
	}
	return false;
}

function getBlocks(sfc: VueFormatResult) {
	const blocks: [block: VueFormatBlock, tag: string][] = [];
	if (sfc.template) {
		blocks.push([sfc.template, 'template']);
	}
	if (sfc.script) {
		blocks.push([sfc.script, 'script']);
	}
	if (sfc.scriptSetup) {
		blocks.push([sfc.scriptSetup, 'script']);
	}
	for (const style of sfc.styles) {
		blocks.push([style, 'style']);
	}
	for (const block of sfc.customBlocks) {
		blocks.push([block, block.type]);
	}
	return blocks;
}
