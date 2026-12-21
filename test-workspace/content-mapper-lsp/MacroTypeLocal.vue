<script lang="ts">
export default { name: 'MacroTypeLocal' };
</script>

<script setup lang="ts">
interface Local {
	local?: string;
}
const { local: renamed } = defineProps<Local>();
</script>

<template>{{ local }}{{ renamed }}</template>
