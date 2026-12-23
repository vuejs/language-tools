import type { ComponentPublicInstance, VNode } from 'vue';
import OptionalPanel from './DefineSlots.vue';
import InterfacePanel from './InterfaceSlots.vue';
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
