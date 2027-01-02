import { type FunctionalComponent, h, type VNode } from 'vue';

export const Typed: FunctionalComponent<{ n: number }> = props => h('div', props.n);
export const Plain = (props: { n: number }) => h('div', props.n);
export const Weak = (props: { a?: string; b?: number }) => h('div', props.a);
export const GenericFunction = <T>(props: { value: T; check?: (value: T) => void }) => h('div', String(props.value));
export function Overloaded(props: { kind: 'a'; a: string }): VNode;
export function Overloaded(props: { kind: 'b'; b: number }): VNode;
export function Overloaded(props: { kind: string }) {
	return h('div', props.kind);
}
