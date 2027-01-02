import type { FunctionalComponent } from 'vue';

export const Functional: FunctionalComponent<{ size?: number }> = () => null;
export function Plain(_props: { size?: number }) {
	return null;
}
export const Untyped: any = null;
