<script setup lang="ts">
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

exactType(size.value, {} as number | undefined);
exactType(length.value, {} as number);
exactType(custom.value, {} as number | undefined);
</script>
