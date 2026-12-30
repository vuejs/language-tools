<script setup lang="ts" generic="T">
defineProps<{ items: T[] }>();
</script>

<template>
	<div>
		<slot :items="items" />
		<Generic :items="items" v-slot="props"><slot v-bind="props" /></Generic>
	</div>
</template>
