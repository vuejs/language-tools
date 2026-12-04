import { defineRule } from '@tsslint/config';

// A number literal that the runtime cannot store exactly evaluates to a different value than written.
export default defineRule(({ typescript: ts, file, report }) => {
	// The significant digits of a decimal literal: leading zeros are dropped, and trailing zeros of an integer
	// or of a fraction (`1200` and `1.20` have 2 significant digits, `1200.0` has 4).
	const significantDigits = (text: string) => {
		let mantissa = text.toLowerCase().split('e')[0]!;
		mantissa = mantissa.includes('.') ? mantissa.replace(/0+$/, '').replace(/\.$/, '') : mantissa.replace(/0+$/, '');
		return mantissa.replace('.', '').replace(/^0+/, '');
	};
	const losesPrecision = (raw: string) => {
		const text = raw.replace(/_/g, '');
		const value = Number(text);
		if (/^0[box]/i.test(text)) {
			return BigInt(text) !== BigInt(value);
		}
		if (!Number.isFinite(value)) {
			return true;
		}
		const written = significantDigits(text);
		return written.length > 0 && significantDigits(value.toPrecision(Math.min(written.length, 100))) !== written;
	};
	ts.forEachChild(file, function visit(node) {
		if (ts.isNumericLiteral(node) && losesPrecision(node.getText(file))) {
			report('This number literal will lose precision at runtime.', node.getStart(file), node.getEnd());
		}
		ts.forEachChild(node, visit);
	});
});
