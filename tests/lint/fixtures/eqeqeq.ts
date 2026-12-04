declare let a: any, b: any;
export function f() {
	if (a == b) {} // BAD
	if (a != b) {} // BAD
	if (a == null) {} // BAD
	if (typeof a == 'string') {} // BAD
	if ('x' == 'y') {} // BAD
	if (a === b || a !== b) {} // ok
}
