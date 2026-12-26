const offsetBasis = 2166136261;
const prime = 16777619;

/** The 32-bit FNV-1a hash of the UTF-16 code units of `value`. */
export function fnv1a(value: string) {
	let result = offsetBasis;
	for (let index = 0; index < value.length; index++) {
		result = Math.imul(result ^ value.charCodeAt(index), prime);
	}
	return result >>> 0;
}
