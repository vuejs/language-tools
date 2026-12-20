import * as path from 'node:path';

/**
 * What names the component of a Vue file wherever its type is read: the mark of the component is made of it
 * (`getSelfMark`), and two components that one lookup passes must not have the same.
 *
 * A file of a package is named by the name of the package and its path in it, with the version for a package that
 * can be published: the same on every machine, so that a declaration file does not depend on where it was built
 * (the checkout of a build server, a cache shared between machines), and different from every file of another
 * package or version, wherever that one was built. Two packages with the same name that are not published (two of
 * one repository, or two repositories) name the files at the same path in them alike. A file of no package with a
 * name is named by its path on this machine.
 */
export function createComponentIdentities(readFile: (fileName: string) => string | undefined) {
	// by directory: the package it belongs to, named as files of it are
	const packages = new Map<string, { directory: string; name: string } | undefined>();

	return (fileName: string) => {
		const normalized = fileName.replace(/\\/g, '/');
		const found = getPackage(path.posix.dirname(normalized));
		return found
			? `${found.name}/${normalized.slice(found.directory.length + 1)}`
			: normalized;
	};

	function getPackage(directory: string): { directory: string; name: string } | undefined {
		if (packages.has(directory)) {
			return packages.get(directory);
		}
		let result: { directory: string; name: string } | undefined;
		try {
			const content = readFile(`${directory}/package.json`);
			if (content !== undefined) {
				const { name, version, private: isPrivate } = JSON.parse(content);
				// a `package.json` without a name (one that only says `"type": "module"`) is no package
				if (typeof name === 'string' && name) {
					result = {
						directory,
						name: !isPrivate && typeof version === 'string' && version ? `${name}@${version}` : name,
					};
				}
			}
		}
		catch {}
		if (!result) {
			const parent = path.posix.dirname(directory);
			result = parent === directory ? undefined : getPackage(parent);
		}
		packages.set(directory, result);
		return result;
	}
}
