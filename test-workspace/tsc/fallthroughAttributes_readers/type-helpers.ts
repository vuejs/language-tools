import type { ComponentFallthrough, ComponentPropsWithFallthrough } from 'vue-component-type-helpers';
import DeclaresEmit from '../fallthroughAttributes_definitions/declares-emit.vue';
import GenericElement from '../fallthroughAttributes_definitions/generic-element.vue';
import NotOpted from '../fallthroughAttributes_definitions/not-opted.vue';
import IsWithComponent from '../fallthroughAttributes_roots/is-with-component.vue';
import TwoReceivers from '../fallthroughAttributes_roots/two-receivers.vue';
import TwoRoots from '../fallthroughAttributes_roots/two-roots.vue';
import Button from './button.vue';

// the attributes a component passes on to its root, as a type
export const attribute: keyof ComponentFallthrough<typeof Button> = 'type';
export const listener: keyof ComponentFallthrough<typeof Button> = 'onClick';
// @ts-expect-error a prop of the component is not passed on
export const declared: keyof ComponentFallthrough<typeof Button> = 'label';
export const passedOn: ComponentFallthrough<typeof Button> = { type: 'submit', disabled: true };
// @ts-expect-error
export const wrongValue: ComponentFallthrough<typeof Button> = { type: 1 };

// with the props the component declares
export const all: ComponentPropsWithFallthrough<typeof Button> = { label: 'x', type: 'submit' };
// @ts-expect-error
export const wrongAttribute: ComponentPropsWithFallthrough<typeof Button> = { type: 1 };
// @ts-expect-error
export const wrongProp: ComponentPropsWithFallthrough<typeof Button> = { label: 1 };
// @ts-expect-error
export const unknownName: ComponentPropsWithFallthrough<typeof Button> = { nope: 1 };

// through a component to its root in turn: a name is of the level nearest to the component that declares it
export const throughComponent: ComponentPropsWithFallthrough<typeof DeclaresEmit> = {
	size: 1,
	type: 'ghost',
	disabled: true,
};
// @ts-expect-error `type` is a prop of the root, not the attribute of its `<button>`
export const throughComponentWrong: ComponentPropsWithFallthrough<typeof DeclaresEmit> = { type: 'submit' };

// a generic component names its root in what its call returns
export const ofGeneric: ComponentFallthrough<typeof GenericElement> = { type: 'submit' };
// @ts-expect-error
export const ofGenericWrong: ComponentFallthrough<typeof GenericElement> = { type: 1 };

// one of several roots renders: what one of them takes
export const ofOneRoot: ComponentFallthrough<typeof IsWithComponent> = { href: '/x' };
export const ofAnotherRoot: ComponentFallthrough<typeof IsWithComponent> = { to: '/x', replace: true };
// @ts-expect-error
export const ofNoRoot: ComponentFallthrough<typeof IsWithComponent> = { href: 1 };

// several elements receive the attributes: a value fits all of them
export const ofReceivers: ComponentFallthrough<typeof TwoReceivers> = { type: 'submit', href: '/x', disabled: true };
// @ts-expect-error `type` of a `<button>` is one of three
export const ofReceiversWrong: ComponentFallthrough<typeof TwoReceivers> = { type: 'text/html' };

// nothing receives the attributes, or the component does not say
export const ofNoTarget: keyof ComponentFallthrough<typeof TwoRoots> = undefined as never;
export const ofNotOpted: keyof ComponentFallthrough<typeof NotOpted> = undefined as never;
