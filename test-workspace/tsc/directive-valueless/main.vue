<script setup lang="ts">
import type { Directive, DirectiveBinding } from 'vue';

// Vue passes `undefined` as the binding value of a valueless directive.
let vOptional!: Directive<HTMLElement, string | undefined>;
let vAny!: Directive<HTMLElement>;
let vFn!: (el: HTMLElement, binding: DirectiveBinding<number | undefined>) => void;

// A valueless directive is not checked against the value type, which libraries type without `undefined` (#6384).
let vRequired!: Directive<HTMLElement, boolean | number | string, 'mod', 'arg'>;
let vRequiredFn!: (el: HTMLElement, binding: DirectiveBinding<number, 'mod', 'arg'>) => void;
</script>

<template>
	<div v-optional />
	<div v-any />
	<div v-fn />

	<div v-required />
	<div v-required:arg.mod />
	<div v-required-fn />
	<div v-required-fn:arg.mod />

	<!-- a written value is checked -->
	<div v-required="1" />
	<!-- @vue-expect-error -->
	<div v-required="{}" />
	<div v-required-fn="1" />
	<!-- @vue-expect-error -->
	<div v-required-fn="'1'" />

	<!-- the argument and the modifiers of a valueless directive are checked -->
	<!-- @vue-expect-error -->
	<div v-required:other />
	<!-- @vue-expect-error -->
	<div v-required.other />
	<!-- @vue-expect-error -->
	<div v-required-fn:other />
	<!-- @vue-expect-error -->
	<div v-required-fn.other />
</template>
