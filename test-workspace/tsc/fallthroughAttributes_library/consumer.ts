import { anchor, components, create, functionLink, Installed, InstalledGeneric, writtenLink } from './lib/derived';
import GBase from './lib/GBase.vue';
import GIs from './lib/GIs.vue';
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
type Link = typeof WImport extends { __VLS_ft: infer F } ? F : 'none';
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

// what a root is called with, where no import names the root: each is a type, and takes what the root does
export const functionRoot: IsAny<typeof functionLink> = false;
functionLink({ size: 'sm' });
// @ts-expect-error
functionLink({ size: 1 });
export const writtenRoot: IsAny<typeof writtenLink> = false;
writtenLink({ type: 'submit', fooBar: 1, label: 'x' });
// @ts-expect-error
writtenLink({ type: 1 });
// @ts-expect-error
writtenLink({ fooBar: 'x' });

// a root that only a type parameter of the component knows
type LinkOf<T extends 'a' | 'button'> = Awaited<ReturnType<typeof GIs.__VLS_ftSetup<T>>>['__VLS_ft'];
export const typeParameterRoot: IsAny<LinkOf<'a'>> = false;
GIs({ as: 'a', href: 'x' }, undefined, undefined, undefined, {} as 'as' | 'href');
// @ts-expect-error
GIs({ as: 'a', href: 1 }, undefined, undefined, undefined, {} as 'as' | 'href');
// @ts-expect-error
GIs({ as: 'button', href: 'x' }, undefined, undefined, undefined, {} as 'as' | 'href');

// the types of a file that is no component, derived from those of components
export const derived: IsAny<
	| (typeof components)['WWritten']
	| (typeof components)['GWrap']
	| typeof Installed
	| typeof InstalledGeneric
	| typeof anchor
	| ReturnType<typeof create<string>>
> = false;
export const installedLabel: string | undefined = new Installed().$props.label2;
// @ts-expect-error
export const installedLabelType: number = new Installed().$props.label2;
InstalledGeneric({ items: [1], selected: 2 }, undefined, undefined, undefined, {} as 'items' | 'selected');
// @ts-expect-error
InstalledGeneric({ items: [1], selected: 'x' }, undefined, undefined, undefined, {} as 'items' | 'selected');
