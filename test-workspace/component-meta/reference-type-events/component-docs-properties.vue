<script setup lang="ts">
import type { PropertyEvents } from './documented-events';

const emit = defineEmits<PropertyEvents>();
emit('close');
</script>
