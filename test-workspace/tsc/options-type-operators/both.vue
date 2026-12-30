<script lang="ts">
import type { ComponentOptions } from 'vue';
export default { inheritAttrs: false } as const satisfies ComponentOptions;
</script>

<script setup lang="ts">
defineProps<{ foo: string }>();
</script>
