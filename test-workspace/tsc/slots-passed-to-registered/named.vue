<script setup lang="ts">
import { exactType } from '../shared';

defineOptions({ name: 'RegisteredPanel' });
defineProps<{ depth: number }>();
</script>

<template>
	<div>
		<slot name="icon" :depth="depth" />
		<!-- this component by its `name`, which goes before the one that is registered globally -->
		<RegisteredPanel v-if="depth" :depth="depth - 1">
			<template #icon="props">
				{{ exactType(props, {} as { depth: number }) }}
				<slot name="icon" v-bind="props" />
			</template>
		</RegisteredPanel>
	</div>
</template>
