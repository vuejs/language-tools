import { defineComponent, h } from 'vue';
import type { ComponentProps } from 'vue-component-type-helpers';
import Button from './button.vue';

// what reads the props of a component whose attributes fall through, outside a template
type Props = ComponentProps<typeof Button>;
type InstanceProps = InstanceType<typeof Button>['$props'];

export const declaredKey: keyof Props = 'label';
// the props of a component are the ones it declares: what falls through to its root is not among them
// (`ComponentPropsWithFallthrough` of `vue-component-type-helpers` has both, see `type-helpers.ts`)
// @ts-expect-error
export const attributeKey: keyof Props = 'type';
// @ts-expect-error
export const listenerKey: keyof InstanceProps = 'onClick';
// @ts-expect-error
export const withAttribute: Props = { label: 'x', type: 'submit' };
// @ts-expect-error
export const withWrongAttribute: Props = { type: 1 };

h(Button, { label: 'x', type: 'submit' });
// `h` takes any attribute that the props do not declare, and does not look it up in the root
h(Button, { type: 1 });
h(Button, { nope: 1 });
// @ts-expect-error
h(Button, { label: 1 });

const Extended = defineComponent({ extends: Button });
type ExtendedProps = InstanceType<typeof Extended>['$props'];
export const extendedDeclaredKey: keyof ExtendedProps = 'label';
// @ts-expect-error
export const extendedAttributeKey: keyof ExtendedProps = 'type';
h(Extended, { type: 1 });

export const Wrapper = defineComponent({
	props: { tone: String },
	setup: (props, { attrs }) => () => h(Button, { ...attrs, label: props.tone }),
});
h(Wrapper, { tone: 'x', type: 1 });
