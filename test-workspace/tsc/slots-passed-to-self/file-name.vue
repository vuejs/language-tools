<script setup lang="ts">
import { exactType } from '../shared';

defineOptions({ name: 'Other' });
defineProps<{ depth: number }>();
</script>

<template>
	<div>
		<slot :depth="depth" />
		<FileName v-if="depth" :depth="depth - 1" v-slot="props">
			{{ exactType(props, {} as { depth: number }) }}
			<slot v-bind="props" />
		</FileName>
	</div>
</template>
