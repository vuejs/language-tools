<script setup lang="ts">
import conditional from './conditional.vue';
import forwards3 from './forwards-3.vue';
import record from './record.vue';
import restOfObject from './rest-of-object.vue';
import union3 from './union-3.vue';
</script>

<template>
	<forwards3 item="a" id="x" />
	<!-- @vue-expect-error -->
	<forwards3 />

	<!-- its props declare `bar` as optional for `a`, and do not declare it for `b` -->
	<conditional item="a" />
	<conditional item="b" bar="x" />
	<!-- @vue-expect-error -->
	<conditional item="b" />

	<!-- what they bind has `bar`, which is not asked of their user -->
	<restOfObject :data="{ bar: 'x', own: 'x' }" />
	<record :data="{ bar: 'x' }" />
	<union3 item="a" bar="x" a="x" />
	<!-- @vue-expect-error -->
	<union3 item="a" a="x" />
</template>
