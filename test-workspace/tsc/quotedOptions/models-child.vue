<script setup lang="ts">
import type { PropType } from 'vue';

defineProps<{ label?: string }>();
defineModel('required', { 'type': String, 'required': true });
defineModel('typed', { 'type': String as PropType<'a' | 'b'>, 'default': 'a' });
defineModel('defaulted', { 'default': 1 });
defineModel<{ id: number }>('factory', { 'default': () => ({ id: 1 }) });
defineModel<{ id: number }>('method', {
	'default'() {
		return { id: 1 };
	},
});
defineModel('computed', { ['type']: Number, ['required']: true });
</script>
