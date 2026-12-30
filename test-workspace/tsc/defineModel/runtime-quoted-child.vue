<script setup lang="ts">
import { exactType } from '../shared';

defineProps<{ start: number }>();
const size = defineModel('size', { type: String, "required": true });
const count = defineModel('count', { 'type': Number });
const step = defineModel('step', { 'type': Number, 'default': 1 });
const total = defineModel('total', { 'type': Number, 'default'(props) { return props.start; } });

exactType(size.value, {} as string);
exactType(count.value, {} as number | undefined);
exactType(step.value, {} as number);
exactType(total.value, {} as number);
</script>
