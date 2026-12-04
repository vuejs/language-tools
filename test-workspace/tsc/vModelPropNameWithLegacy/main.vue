<script setup lang="ts">
declare const MyInput: new () => { $props: { value?: number; checked?: boolean } };
declare const MyField: new () => { $props: { value?: number; checked?: boolean } };

declare let bool: boolean;
declare let num: number;
</script>

<template>
	<!-- `vModelPropName` wins for the tags it lists -->
	<MyInput v-model="bool" />
	<!-- @vue-expect-error `checked` is a boolean -->
	<my-input v-model="num" />
	<!-- `experimentalModelPropName` still applies to other tags -->
	<my-field v-model="num" />
	<!-- @vue-expect-error `value` is a number -->
	<my-field v-model="bool" />
	<!-- and still replaces the native rules -->
	<textarea v-model="bool"></textarea>
</template>
