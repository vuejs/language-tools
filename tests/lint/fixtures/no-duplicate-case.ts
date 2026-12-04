declare let a: any, b: any;
export function f() {
	switch (a) {
		case 1: break; // ok
		case 1: break; // BAD
		case b.c: break;
		case b . c: break; // BAD
		case (2): break;
		case 2: break; // BAD
		case 'x': break;
		case "x": break;
		case b(): break;
		case b(): break; // BAD
	}
}
