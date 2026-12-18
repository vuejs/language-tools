<script setup lang="ts" generic="T">
import type { SignatureEvents } from './documented-events';

defineProps<{ value: T }>();
defineEmits<SignatureEvents>();
</script>
