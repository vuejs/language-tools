declare let a: any, b: any, c: any;
declare function fn(): void;
export function f() {
	a; // BAD
	a.b; // BAD
	a + b; // BAD
	a && fn(); // BAD
	a ? fn() : fn(); // BAD
	a, b; // BAD
	fn(), fn(); // BAD
	(a = 1), fn(); // BAD
	'use strict'; // BAD
	a = 1; a++; --a; a += 1; fn(); new Date(); delete a.b; // ok
	void a;
	void 0;
	a?.b(); a!; // BAD
	a as number; // BAD
	`x`; // BAD
	fn`x`; // BAD
	import('x');
	<number>b; // BAD
	c;  // BAD
}
async function g() { await a; }
function* h() { yield a; }
g; h; // BAD
