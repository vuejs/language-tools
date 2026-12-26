<script setup lang="ts">
import { exactType } from '../shared';
import Field from './Field.vue';
import Outer from './Outer.vue';
</script>

<template>
	<!-- @vue-generic {number} -->
	<Field :value="1" placeholder="explicit" @focus="e => exactType(e, {} as FocusEvent)" />
	<!-- @vue-generic {number} -->
	<Field :value="1" v-bind="{ placeholder: 'explicit' }" />
	<!-- @vue-generic {number} -->
	<Outer :value="1" placeholder="explicit" />
	<Outer :value="1" placeholder="inferred" />

	<!-- the root is asked for the attributes, and the type arguments are kept -->
	<!-- @vue-expect-error -->
	<!-- @vue-generic {number} -->
	<Field :value="1" :placeholder="1" />
	<!-- @vue-expect-error -->
	<!-- @vue-generic {number} -->
	<Field :value="1" unknown-attribute="x" />
	<!-- @vue-expect-error -->
	<!-- @vue-generic {number} -->
	<Field value="x" placeholder="explicit" />
</template>
