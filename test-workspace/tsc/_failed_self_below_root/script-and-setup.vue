<script lang="ts">
export const other = 1;
</script>

<script setup lang="ts">
defineProps<{ foo: string }>();
</script>

<template>
	<div>
		<ScriptAndSetup foo="a" />
		<!-- foo is missing -->
		<ScriptAndSetup />
		<!-- foo is a string -->
		<ScriptAndSetup :foo="1" />
	</div>
</template>
