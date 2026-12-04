<!-- @experimentalModelPropName { "": { "Unchecked": true }, "value": { "Checked": true } } -->

<script setup lang="ts">
declare const Checked: new () => { $props: { value?: number; modelValue?: string } };
declare const Unchecked: new () => { $props: { value?: number; modelValue?: string } };

declare const MySwitch: new () => { $props: { checked?: boolean; modelValue?: string } };

declare let bool: boolean;
</script>

<template>
	<!-- `""` binds no prop -->
	<Unchecked v-model="bool" />
	<!-- @vue-expect-error `value` is a number -->
	<Checked v-model="bool" />
	<!-- the root comment replaces the project's option -->
	<!-- @vue-expect-error `modelValue` is a string -->
	<MySwitch v-model="bool" />
</template>
