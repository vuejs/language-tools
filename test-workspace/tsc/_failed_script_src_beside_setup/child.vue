<!-- Vue refuses this `src`, which the editor and the build report: the component is that of `<script setup>` -->
<script lang="ts" src="./component.ts"></script>

<script setup lang="ts">
const props = defineProps<{ foo: string }>();
const upper = props.foo.toUpperCase();
</script>

<template>
	<div>{{ upper }}{{ foo.nope }}</div>
</template>
