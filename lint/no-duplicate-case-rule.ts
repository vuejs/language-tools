import { defineRule } from '@tsslint/config';
import { tokensOf } from './utils.ts';

export default defineRule(({ typescript: ts, file, report }) => {
	ts.forEachChild(file, function visit(node) {
		if (ts.isCaseBlock(node)) {
			const seen = new Set<string>();
			for (const clause of node.clauses) {
				if (ts.isCaseClause(clause)) {
					const key = tokensOf(ts, file, clause.expression);
					if (seen.has(key)) {
						report('Duplicate case label.', clause.getStart(file), clause.expression.getEnd());
					}
					seen.add(key);
				}
			}
		}
		ts.forEachChild(node, visit);
	});
});
