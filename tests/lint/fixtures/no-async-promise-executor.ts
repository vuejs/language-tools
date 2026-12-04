export function f() {
	new Promise(async (resolve) => resolve(1)); // BAD
	new Promise(async function (resolve) { resolve(1); }); // BAD
	new Promise((async () => {})); // BAD
	new Promise((resolve) => resolve(1)); // ok
	new globalThis.Promise(async () => {});
}
