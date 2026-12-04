declare let a: any, b: any;
export function f() {
	a = a; // BAD
	a.b = a.b; // BAD
	a['b'] = a['b']; // BAD
	a[b] = a[b]; // BAD
	a.b.c = a.b.c; // BAD
	[a, b] = [a, b]; // BAD
	[a, b] = [b, a]; // ok
	({ a } = { a }); // BAD
	a ||= a; // BAD
	a += a;
	a = b;
	a[b()] = a[b()];
	a.b = a.c;
}
