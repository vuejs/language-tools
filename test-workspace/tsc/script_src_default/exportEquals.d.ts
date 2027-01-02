import type { DefineComponent } from 'vue';

declare const component: DefineComponent<{ msg: { type: StringConstructor; required: true } }>;
export = component;
