<script setup lang="ts">
import type { SharedProps } from '../lib/shared';

defineProps<SharedProps & { count?: number; total?: number }>();
</script>
