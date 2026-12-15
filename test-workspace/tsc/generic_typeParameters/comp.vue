<script
	setup
	lang="ts"
	generic="const T extends readonly Base[], K extends keyof T[number] = keyof T[number], D = string"
>
import type { Base } from './types';

defineProps<{ rows: T; pick?: K; fallback?: D }>();
defineEmits<{ choose: [row: T[number], key: K] }>();
defineSlots<{ default(props: { row: T[number]; fallback: D | undefined }): any }>();
defineExpose({} as { first: T[0] | undefined });
</script>

<template>
	<slot :row="rows[0]!" :fallback />
</template>
