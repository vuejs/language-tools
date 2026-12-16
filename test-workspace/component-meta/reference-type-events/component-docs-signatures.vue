<script setup lang="ts">
import type { SignatureEvents } from './documented-events';

/** The value. */
defineModel<string>();
defineEmits<SignatureEvents>();
</script>
