import type { DefineComponent } from 'vue';
import Model from '../reference-type-model/component.vue';

export { default as ReExported } from '../reference-type-model/component.vue';
export { Model };
export default Model;

export declare const Declared: DefineComponent<{ foo?: boolean }>;

export function Functional(_props: { foo?: boolean }) {
	return null;
}
