<script setup lang="ts">
import type { PropType } from 'vue';
import { exactType } from '../shared';

// the prop is a string, the ref a number
const size = defineModel('size', { type: String, get: value => value?.length ?? 0 });
const length = defineModel('length', { type: String, default: '', get: value => value.length });
const custom = defineModel('custom', {
	type: String,
	get(value) {
		return value?.length ?? 0;
	},
});
// the `default` is a function, the prop is not
const item = defineModel('item', { type: Object as PropType<{ id: number }>, default: () => ({ id: 1 }), get: value => value });
// no variable to read the type from
defineModel('label', { type: String });
defineModel('day', { type: Date });

exactType(size.value, {} as number | undefined);
exactType(length.value, {} as number);
exactType(custom.value, {} as number | undefined);
exactType(item.value, {} as { id: number });
</script>
