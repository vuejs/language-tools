import type { ComponentPublicInstance, VNode } from 'vue';
import OptionalPanel from './DefineSlots.vue';
import InterfacePanel from './InterfaceSlots.vue';
import OverloadedPanel from './OverloadedPublicSlots.vue';
import Panel from './RequiredPublicSlots.vue';

declare const panel: InstanceType<typeof Panel>;
const instance: ComponentPublicInstance = panel;
void instance;
const rendered: VNode[] = panel.$slots.default({ value: 'test' });
void rendered;
// @ts-expect-error
panel.$slots.default({ value: 1 });
// @ts-expect-error
panel.$slots.optional({ count: 1 });
panel.$slots.optional?.({ count: 1 });
// @ts-expect-error
const noDefault: typeof panel.$slots = {};
void noDefault;

declare const optionalPanel: InstanceType<typeof OptionalPanel>;
const optionalInstance: ComponentPublicInstance = optionalPanel;
void optionalInstance;

declare const interfacePanel: InstanceType<typeof InterfacePanel>;
const interfaceInstance: ComponentPublicInstance = interfacePanel;
void interfaceInstance;
interfacePanel.$slots.default({ value: 'test' });

declare const overloadedPanel: InstanceType<typeof OverloadedPanel>;
const overloadedInstance: ComponentPublicInstance = overloadedPanel;
void overloadedInstance;
const text: VNode[] = overloadedPanel.$slots.default({ kind: 'text', text: 'sample' });
const count: VNode[] = overloadedPanel.$slots.default({ kind: 'count', count: 2 });
void [text, count];
// @ts-expect-error
overloadedPanel.$slots.default({ kind: 'bad' });
// @ts-expect-error
overloadedPanel.$slots.optional({ kind: 'text', text: 'sample' });
const optionalText: VNode[] | undefined = overloadedPanel.$slots.optional?.({ kind: 'text', text: 'sample' });
const optionalCount: VNode[] | undefined = overloadedPanel.$slots.optional?.({ kind: 'count', count: 2 });
void [optionalText, optionalCount];
// @ts-expect-error
overloadedPanel.$slots.optional?.({ kind: 'bad' });
const generic: VNode[] = overloadedPanel.$slots.generic({ item: 1, list: ['a'] });
void generic;
// @ts-expect-error
overloadedPanel.$slots.generic({ item: 1 });
