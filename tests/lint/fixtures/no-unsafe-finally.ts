export function f(): any {
	try {} finally { return 1; } // BAD
	try {} finally { throw new Error(); } // BAD
	for (;;) { try {} finally { break; } } // BAD
	for (;;) { try {} finally { continue; } } // BAD
	try {} finally { for (;;) { break; } } // ok
	try {} finally { const g = () => { return 1; }; g; }
	try {} finally { switch (1) { case 1: break; } }
	try {} finally { class K { m() { return 1; } } K; }
	l: for (;;) { try {} finally { for (;;) { break l; } } } // BAD
	try {} finally { m: for (;;) { break m; } }
}
