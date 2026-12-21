<script setup lang="ts">
import conditional from './conditional.vue';
import forwards3 from './forwards-3.vue';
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
</template>
