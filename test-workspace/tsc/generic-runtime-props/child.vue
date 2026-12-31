<script setup lang="ts" generic="T">
import type { PropType } from 'vue';

defineProps({
	item: { type: Object as PropType<T>, required: true },
	label: { type: String, validator: value => typeof value === 'string' },
});
</script>
