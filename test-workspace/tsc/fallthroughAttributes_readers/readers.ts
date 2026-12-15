import { defineComponent, h } from 'vue';
import type { ComponentProps } from 'vue-component-type-helpers';
import Button from './button.vue';

// what reads the props of a component whose attributes fall through, outside a template
type Props = ComponentProps<typeof Button>;
type InstanceProps = InstanceType<typeof Button>['$props'];

export const declaredKey: keyof Props = 'label';
export const attributeKey: keyof Props = 'type';
export const listenerKey: keyof InstanceProps = 'onClick';
export const withAttribute: Props = { label: 'x', type: 'submit' };
// @ts-expect-error
export const withWrongAttribute: Props = { type: 1 };

h(Button, { label: 'x', type: 'submit' });
// @ts-expect-error
h(Button, { type: 1 });
h(Button, { nope: 1 });
// @ts-expect-error
h(Button, { label: 1 });

const Extended = defineComponent({ extends: Button });
type ExtendedProps = InstanceType<typeof Extended>['$props'];
export const extendedDeclaredKey: keyof ExtendedProps = 'label';
export const extendedAttributeKey: keyof ExtendedProps = 'type';
// @ts-expect-error
h(Extended, { type: 1 });

export const Wrapper = defineComponent({
	props: { tone: String },
	setup: (props, { attrs }) => () => h(Button, { ...attrs, label: props.tone }),
});
h(Wrapper, { tone: 'x', type: 1 });
