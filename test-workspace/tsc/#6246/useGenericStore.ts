import { ref } from 'vue';
import GenericModal from './GenericModal.vue';

declare function useModal<T>(options: { component: T }): { open: () => void };

export function useGenericStore() {
	const items = ref<string[]>([]);
	const { open } = useModal({ component: GenericModal });
	return { items, open };
}
