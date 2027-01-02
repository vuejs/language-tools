<script lang="ts">
import { type DefineComponent, defineComponent } from 'vue';
export default defineComponent({ props: { foo: { type: String, required: true } } }) as DefineComponent<{ foo: string }>;
</script>

<template>
	<div>
		<OptionsAsserted foo="a" />
		<!-- foo is missing -->
		<OptionsAsserted />
		<!-- foo is a string -->
		<OptionsAsserted :foo="1" />
	</div>
</template>
