export function f() {
	try {} catch (e) { e = 1; } // BAD
	try {} catch (e) { [e] = [1]; } // BAD
	try {} catch ({ message }) { message = ''; } // BAD
	try {} catch (e) { let e2 = e; e2 = 1; e2; } // ok
	try {} catch (e) { { let e = 1; e = 2; e; } }
	try {} catch (e: any) { e++; } // BAD
	try {} catch (e) { ({ x: e } = { x: 1 }); } // BAD
}
