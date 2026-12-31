<script lang="ts">
import { exactType } from '../shared';
export default { name: 'Both' };
</script>

<script setup lang="ts">
defineProps<{ depth: number }>();
</script>

<template>
	<div>
		<slot :depth="depth" />
		<Both v-if="depth" :depth="depth - 1" v-slot="props">
			{{ exactType(props, {} as { depth: number }) }}
			<slot v-bind="props" />
		</Both>
	</div>
</template>
