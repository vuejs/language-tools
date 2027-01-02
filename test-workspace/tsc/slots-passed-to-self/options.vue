<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({ props: { depth: { type: Number, required: true } } });
</script>

<template>
	<div>
		<slot :depth="depth" />
		<Options v-if="depth" :depth="depth - 1" v-slot="{ depth: inner }">{{ inner.toFixed() }}<slot :depth="inner" /></Options>
	</div>
</template>
