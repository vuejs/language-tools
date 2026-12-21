<script setup lang="ts">
import conditional from './conditional.vue';
import forgets1 from './forgets-1.vue';
import forgets2 from './forgets-2.vue';
import forgets3 from './forgets-3.vue';
import forwards3 from './forwards-3.vue';
import interface3 from './interface-3.vue';
import passesOn2 from './passes-on-2.vue';
import passesOn3 from './passes-on-3.vue';
import propsOf3 from './props-of-3.vue';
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
	<forwards3 item="a" id="x" />
	<!-- @vue-expect-error -->
	<forwards3 />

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

	<!-- its props declare `bar` as optional for `a`, and do not declare it for `b` -->
	<conditional item="a" />
	<conditional item="b" bar="x" />
	<!-- @vue-expect-error -->
	<conditional item="b" />
</template>
