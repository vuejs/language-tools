<script setup lang="ts">
import { ref } from 'vue';

type Emitting<T> = new () => {
	$props: { modelValue?: unknown };
	$emit: (event: 'update:modelValue', value: T) => void;
};
declare const EmitsNumber: Emitting<number>;
declare const EmitsNumeric: Emitting<`${number}`>;
declare const EmitsString: Emitting<string>;
declare const EmitsNumberOrEmpty: Emitting<number | ''>;

const num = ref(0);
const str = ref('');
const numOrEmpty = ref<number | ''>(0);
const numOrStr = ref<number | string>(0);

// what the value of a number input is used as
function total(): number {
	// @ts-expect-error `'' + 1` is a string
	return numOrEmpty.value + 1;
}
function totalChecked(): number {
	return numOrEmpty.value === '' ? 0 : numOrEmpty.value + 1;
}
void total, totalChecked;
</script>

<template>
	<!-- a component: `.number` writes back what `looseToNumber` returns for the emitted value -->
	<EmitsNumber v-model.number="num" />
	<EmitsNumeric v-model.number="num" />
	<!-- @vue-expect-error a string that does not parse is written back as it is -->
	<EmitsString v-model.number="num" />
	<EmitsString v-model.number="numOrStr" />
	<!-- @vue-expect-error -->
	<EmitsNumberOrEmpty v-model.number="num" />
	<EmitsNumberOrEmpty v-model.number="numOrEmpty" />

	<!-- a text input writes back a string, `.number` what `looseToNumber` returns for it -->
	<input v-model="str" />
	<input v-model.trim.lazy="str" />
	<textarea v-model="str"></textarea>
	<!-- @vue-expect-error -->
	<input v-model="num" />
	<!-- @vue-expect-error -->
	<input v-model.number="num" />
	<!-- @vue-expect-error -->
	<input v-model.number="str" />
	<input v-model.number="numOrStr" />

	<!-- a number input casts without `.number`, and its value is a number or empty -->
	<!-- @vue-expect-error -->
	<input v-model="num" type="number" />
	<input v-model="numOrEmpty" type="number" />
	<input v-model.number="numOrEmpty" type="number" />

	<!-- a range input does not cast, and its value is always a number -->
	<!-- @vue-expect-error -->
	<input v-model="num" type="range" />
	<input v-model.number="num" type="range" />

	<!-- the values of the options are not followed -->
	<select v-model.number="num"></select>
</template>
