declare const x: number;
export function f() {
	if (x === -0) {} // BAD
	if (-0 == x) {} // BAD
	if (x < -0) {} // BAD
	if (x !== -0.0) {} // BAD
	if (Object.is(x, -0)) {} // ok
	if (x === 0) {}
	if (x === -1) {}
	const y = -0; y;
}
