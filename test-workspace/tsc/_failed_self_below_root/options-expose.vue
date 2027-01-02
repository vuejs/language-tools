<script lang="ts">
export default { expose: [], props: { foo: { type: String, required: true } } };
</script>

<template>
	<div>
		<OptionsExpose foo="a" />
		<!-- foo is missing -->
		<OptionsExpose />
		<!-- foo is a string -->
		<OptionsExpose :foo="1" />
	</div>
</template>
