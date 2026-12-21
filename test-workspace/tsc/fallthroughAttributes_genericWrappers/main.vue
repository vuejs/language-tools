<script setup lang="ts">
import bindsAndForgets from './binds-and-forgets.vue';
import forgets1 from './forgets-1.vue';
import forgets2 from './forgets-2.vue';
import forgets3 from './forgets-3.vue';
import interface3 from './interface-3.vue';
import passesOn2 from './passes-on-2.vue';
import passesOn3 from './passes-on-3.vue';
import propsOf3 from './props-of-3.vue';
import record from './record.vue';
import restOfObject from './rest-of-object.vue';
import union1 from './union-1.vue';
import union3 from './union-3.vue';
</script>

<template>
	<!-- each level binds what the one below requires, and is the one to require it of its user -->
	<propsOf3 item="a" id="x" />
	<!-- @vue-expect-error -->
	<propsOf3 />
	<!-- @vue-expect-error -->
	<propsOf3 :item="1" />
	<interface3 item="a" id="x" />
	<!-- @vue-expect-error -->
	<interface3 />

	<!-- `requires` needs `bar`, which no level binds: the user of each level has to write it -->
	<forgets1 item="a" bar="x" />
	<!-- @vue-expect-error -->
	<forgets1 item="a" />
	<forgets2 item="a" bar="x" />
	<!-- @vue-expect-error -->
	<forgets2 item="a" />
	<forgets3 item="a" bar="x" />
	<!-- @vue-expect-error -->
	<forgets3 item="a" />
	<passesOn2 item="a" bar="x" />
	<!-- @vue-expect-error -->
	<passesOn2 item="a" />
	<passesOn3 item="a" bar="x" />
	<!-- @vue-expect-error -->
	<passesOn3 item="a" />
	<bindsAndForgets item="a" bar="x" />
	<!-- @vue-expect-error -->
	<bindsAndForgets item="a" />
	<!-- and it has the type that `requires` declares -->
	<!-- @vue-expect-error -->
	<forgets1 item="a" :bar="1" />
	<!-- @vue-expect-error -->
	<forgets3 item="a" :bar="1" />
	<!-- @vue-expect-error -->
	<passesOn3 item="a" :bar="1" />

	<!-- what they bind has `bar`, which is not asked of their user -->
	<restOfObject :data="{ bar: 'x', own: 'x' }" />
	<record :data="{ bar: 'x' }" />
	<union1 item="a" bar="x" b="x" id="x" />
	<!-- @vue-expect-error -->
	<union1 item="a" bar="x" b="x" :id="{}" />
	<union3 item="a" bar="x" a="x" id="x" />
	<!-- @vue-expect-error -->
	<union3 item="a" a="x" />
	<!-- @vue-expect-error -->
	<union3 item="a" bar="x" a="x" :id="{}" />
</template>
