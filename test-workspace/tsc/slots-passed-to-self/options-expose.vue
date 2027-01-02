<script lang="ts">
import { defineComponent } from 'vue';
import { exactType } from '../shared';
export default defineComponent({
	expose: [],
	props: { depth: { type: Number, required: true } },
	methods: { exactType },
});
</script>

<template>
	<div>
		<slot :depth="depth" />
		<OptionsExpose v-if="depth" :depth="depth - 1" v-slot="props">
			{{ exactType(props, {} as { depth: number }) }}
			<slot v-bind="props" />
		</OptionsExpose>
	</div>
</template>
