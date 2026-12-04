import { defineRule } from '@tsslint/config';

// Two members of one enum initialized with the same literal value cannot be told apart.
export default defineRule(({ typescript: ts, file, report }) => {
	ts.forEachChild(file, function visit(node) {
		if (ts.isEnumDeclaration(node)) {
			const seen = new Set<string>();
			for (const member of node.members) {
				const init = member.initializer;
				const key = init && (ts.isStringLiteralLike(init)
					? 'string:' + init.text
					: ts.isNumericLiteral(init)
					? 'number:' + Number(init.text)
					: undefined);
				if (key !== undefined) {
					if (seen.has(key)) {
						report(`Duplicate enum member value ${init!.getText(file)}.`, member.getStart(file), member.getEnd());
					}
					seen.add(key);
				}
			}
		}
		ts.forEachChild(node, visit);
	});
});
