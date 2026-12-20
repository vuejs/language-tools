<script setup lang="ts">
declare let bool: boolean;
declare let num: number;
declare let str: string;
declare let list: string[];
declare let obj: { a: 1 };
declare const type: 'checkbox' | 'radio';
declare const attrs: Record<string, unknown>;
</script>

<template>
	<!-- @vue-expect-error a text input writes back a string -->
	<input v-model="obj" />
	<!-- @vue-expect-error a text input writes back a string -->
	<input v-model="obj" type="text" />
	<input v-model="list" type="checkbox" value="a" />
	<input v-model="bool" type="checkbox" />
	<input v-model="num" type="radio" :value="1" />
	<!-- @vue-expect-error a number input writes back `number | ''` -->
	<input v-model="obj" type="number" />
	<!-- @vue-expect-error a range input writes back a numeric string -->
	<input v-model="obj" type="range" />
	<input v-model="obj" :type="type" />
	<input v-model="obj" v-bind="attrs" />
	<!-- @vue-expect-error a text input writes back a string -->
	<input v-model="obj" type="text" v-bind="attrs" />
	<!-- @vue-expect-error `.number` writes back what does not parse as it is -->
	<input v-model.number="num" />
	<input v-model.trim="str" />
	<input v-model.lazy="str" type="text" />
	<textarea v-model="str"></textarea>
	<!-- @vue-expect-error `value` of a textarea is not a boolean -->
	<textarea v-model="bool"></textarea>
	<select v-model="obj"></select>
	<select v-model="list" multiple></select>
</template>
