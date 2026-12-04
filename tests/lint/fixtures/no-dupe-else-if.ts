declare let a: any, b: any, c: any;
export function f() {
	if (a) {} else if (a) {} // BAD
	if (a) {} else if (b) {} else if (a) {} // BAD
	if (a || b) {} else if (a) {} // BAD
	if (a) {} else if (b) {} else if (a || b) {} // BAD
	if (a && b) {} else if (a) {} // ok
	if (a) {} else if (a && b) {} // BAD
	if (a) {} else { if (a) {} }
	if (a) {} else if (b && c) {} else if (c && b) {} // BAD
	if (a === 1) {} else if (a === 1) {} // BAD
}
