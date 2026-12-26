<script setup lang="ts">
import { useTemplateRef } from 'vue';
import Child from './Child.vue';

const child = useTemplateRef('child');
function reset() {
	child.value?.reset();
}
</script>

<template>
	<div>
		<Child ref="child" title="Hello" />
		<button @click="reset">Reset</button>
	</div>
</template>
