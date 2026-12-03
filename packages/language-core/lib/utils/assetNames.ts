import { camelize, capitalize, hyphenate } from '@vue/shared';

/**
 * The keys that a registry of directives or components is searched by for the `name` that a template uses, in order,
 * like `resolveAsset` of `@vue/runtime-core` searches them.
 */
export function getAssetKeys(name: string) {
	return [...new Set([name, camelize(name), capitalize(camelize(name))])];
}

/** A name that a template can use the registry key `key` by: its hyphenated form if `getAssetKeys` resolves it. */
export function getAssetName(key: string) {
	const name = hyphenate(key);
	return getAssetKeys(name).includes(key) ? name : key;
}
