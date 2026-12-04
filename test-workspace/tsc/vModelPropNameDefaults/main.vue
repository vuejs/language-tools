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
	<input v-model="obj" />
	<input v-model="obj" type="text" />
	<input v-model="list" type="checkbox" value="a" />
	<input v-model="bool" type="checkbox" />
	<input v-model="num" type="radio" :value="1" />
	<input v-model="obj" type="number" />
	<input v-model="obj" type="range" />
	<input v-model="obj" :type="type" />
	<input v-model="obj" v-bind="attrs" />
	<input v-model="obj" type="text" v-bind="attrs" />
	<input v-model.number="num" />
	<input v-model.trim="str" />
	<input v-model.lazy="str" type="text" />
	<textarea v-model="str"></textarea>
	<!-- @vue-expect-error `value` of a textarea is not a boolean -->
	<textarea v-model="bool"></textarea>
	<select v-model="obj"></select>
	<select v-model="list" multiple></select>
</template>
