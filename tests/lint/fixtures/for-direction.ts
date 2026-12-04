declare let n: number;
export function f() {
	for (let i = 0; i < 10; i--) {} // BAD
	for (let i = 10; i >= 0; i++) {} // BAD
	for (let i = 0; i < 10; i -= 1) {} // BAD
	for (let i = 0; i > 10; i += 1) {} // BAD
	for (let i = 0; i < 10; i += -1) {} // BAD
	for (let i = 0; i < 10; i++) {} // ok
	for (let i = 10; i > 0; i--) {}
	for (let i = 0; i < 10; i += n) {}
	for (let i = 0; 10 > i; i--) {} // BAD
	for (let i = 0; i < 10; i = i + 1) {}
	for (let i = 0, j = 0; i < 10; j--) {}
}
