<script setup lang="ts">
declare module 'vue' {
	export interface GlobalComponents {
		// a custom element, which has no `modelValue` prop
		'my-input': new () => { $props: { value?: number; modelValue?: string } };
	}
}

declare const MyField: new () => { $props: { value?: number; modelValue?: string } };
declare const MySwitch: new () => {
	$props: { checked?: boolean; modelValue?: string };
	$emit: (event: 'update:modelValue', value: string) => void;
};

declare let bool: boolean;
declare let num: number;
declare let str: string;
</script>

<template>
	<!-- attribute conditions: `type="text"` binds `value` -->
	<my-input v-model="num" type="text" />
	<!-- @vue-expect-error `value` is a number -->
	<my-input v-model="str" type="text" />
	<!-- without the attribute, `modelValue` -->
	<my-input v-model="str" />
	<!-- @vue-expect-error `modelValue` is a string -->
	<my-input v-model="num" />
	<!-- the key is matched by its own spelling: `MyInput` is not `my-input` -->
	<MyInput v-model="str" />

	<!-- an array of conditions matches any of them, each with all its attributes -->
	<my-field v-model="num" type="a" />
	<MyField v-model="num" type="b" kind="c" />
	<!-- @vue-expect-error `kind` is missing: `modelValue` -->
	<MyField v-model="num" type="b" />

	<!-- a component mapped to another prop: `checked` is checked, and so is its `update:modelValue` event -->
	<!-- @vue-expect-error `update:modelValue` emits a string -->
	<MySwitch v-model="bool" />
	<!-- @vue-expect-error `checked` is a boolean -->
	<MySwitch v-model="str" />
	<!-- the key also matches its hyphenated spelling -->
	<!-- @vue-expect-error `update:modelValue` emits a string -->
	<my-switch v-model="bool" />

	<!-- setting the option replaces the defaults of native elements -->
	<input v-model="num" />
	<textarea v-model="bool"></textarea>
</template>
