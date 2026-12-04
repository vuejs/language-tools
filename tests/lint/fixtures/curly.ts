declare let a: any;
export function f() {
	if (a) a++; // BAD
	if (a) { a++; } else a--; // BAD
	if (a) { a++; } else if (a) { a--; } else { a = 0; } // ok
	while (a) a--; // BAD
	for (;;) break; // BAD
	for (const x in a) a = x; // BAD
	for (const x of a) a = x; // BAD
	do a--; while (a); // BAD
	if (a)
		a++; // BAD (reported on if line)
	if (a) return;  // BAD
}
