import * as path from 'node:path';

/**
 * What names the component of a Vue file wherever its type is read: the mark of the component is made of it
 * (`getSelfMark`), and two components that one lookup passes must not have the same.
 *
 * A file of a package that can be published is named as the registry names it, by the name and version of the package
 * and its path in it: the same on every machine, so the declaration file of a library does not depend on where it
 * was built, and different from every file of another package, wherever that one was built. A file of a private
 * package, or of none, is never read from a declaration file elsewhere: its path on this machine names it, which no
 * other file here has.
 */
export function createComponentIdentities(readFile: (fileName: string) => string | undefined) {
	// by directory: the package it belongs to, `undefined` for a private package or none
	const packages = new Map<string, { directory: string; name: string; version: string } | undefined>();

	return (fileName: string) => {
		const normalized = fileName.replace(/\\/g, '/');
		const found = getPackage(path.posix.dirname(normalized));
		return found
			? `${found.name}@${found.version}/${normalized.slice(found.directory.length + 1)}`
			: normalized;
	};

	function getPackage(directory: string): { directory: string; name: string; version: string } | undefined {
		if (packages.has(directory)) {
			return packages.get(directory);
		}
		let result: { directory: string; name: string; version: string } | undefined;
		let named = false;
		try {
			const content = readFile(`${directory}/package.json`);
			if (content !== undefined) {
				const { name, version, private: isPrivate } = JSON.parse(content);
				// a `package.json` without a name (one that only says `"type": "module"`) is no package
				if (typeof name === 'string' && name) {
					named = true;
					if (!isPrivate && typeof version === 'string' && version) {
						result = { directory, name, version };
					}
				}
			}
		}
		catch {}
		if (!named) {
			const parent = path.posix.dirname(directory);
			result = parent === directory ? undefined : getPackage(parent);
		}
		packages.set(directory, result);
		return result;
	}
}
