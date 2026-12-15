import GBase from './lib/GBase.vue';
import GWrap from './lib/GWrap.vue';
import WImport from './lib/WImport.vue';

// a generic component called as a function: what a consumer without the content mapper sees of its declaration
GWrap({ items: [1], label: 'x' });
// @ts-expect-error
GWrap({ items: [1], label: 1 });
// @ts-expect-error
GBase({ items: 1 });

type IsAny<T> = 0 extends 1 & T ? true : false;
// the props of a generic component whose attributes fall through are a type
export const genericProps: IsAny<Parameters<typeof GWrap>[0]> = false;
export const genericRootProps: IsAny<Parameters<typeof GBase>[0]> = false;
// and so is what a component names as its root
type Link = typeof WImport extends { __VLS_fallthrough: infer F } ? F : 'none';
export const link: IsAny<Link> = false;

// the attributes that a template writes on a generic component are passed to it by name, and it looks up those that
// it does not declare: through its root, with the type parameters of the call
GWrap({ items: [1], selected: 2 }, undefined, undefined, undefined, {} as 'items' | 'selected');
// @ts-expect-error
GWrap({ items: [1], selected: 'x' }, undefined, undefined, undefined, {} as 'items' | 'selected');
// @ts-expect-error
GWrap({ items: [1], nope: 1 }, undefined, undefined, undefined, {} as 'items' | 'nope');
GBase({ items: [1], id: 'a' }, undefined, undefined, undefined, {} as 'items' | 'id');
// @ts-expect-error
GBase({ items: [1], id: 1 }, undefined, undefined, undefined, {} as 'items' | 'id');
