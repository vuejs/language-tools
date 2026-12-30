<script lang="ts">
export default { name: 'FromScript' };
</script>

<script setup lang="ts">
defineProps<{ foo: string }>();
</script>

<template>
	<div>
		<FromScript foo="a" />
		<!-- foo is missing -->
		<FromScript />
		<!-- foo is a string -->
		<FromScript :foo="1" />
	</div>
</template>
