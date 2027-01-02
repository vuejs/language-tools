import GIs from './GIs.vue';
import GWrap from './GWrap.vue';
import WFunction from './WFunction.vue';
import WWritten from './WWritten.vue';

// what a library exports from a file that is no component: TypeScript writes these types too
export const components = { GWrap, WFunction, WWritten };
export const Installed = Object.assign(WWritten, { install() {} });
export const InstalledGeneric = Object.assign(GWrap, { install() {} });
export const functionLink = WFunction.__VLS_ft;
export const writtenLink = WWritten.__VLS_ft;
export const anchor = GIs({ as: 'a' });
export const create = <T>(item: T) => GWrap({ items: [item] });
