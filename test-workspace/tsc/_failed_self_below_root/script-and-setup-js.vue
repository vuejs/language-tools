<script>
export default { expose: [] };
</script>

<script setup>
defineProps({ foo: { type: String, required: true } });
</script>

<template>
	<div>
		<ScriptAndSetupJs foo="a" />
		<!-- foo is missing -->
		<ScriptAndSetupJs />
		<!-- foo is a string -->
		<ScriptAndSetupJs :foo="1" />
	</div>
</template>
