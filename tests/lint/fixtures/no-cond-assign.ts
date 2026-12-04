declare let a: any, b: any;
export function f() {
	if (a = b) {} // BAD
	if ((a = b)) {} // ok
	while (a = b) {} // BAD
	do {} while (a = b); // BAD
	for (; a = b;) {} // BAD
	if (a && (a = b)) {}
	if (a += 1) {} // BAD
	const c = (a = b) ? 1 : 2; // BAD
	const d = ((a = b)) ? 1 : 2; d;
	if (a ||= b) {} // BAD
	return c;
}
