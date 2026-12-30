<script setup lang="ts">
import Asserted from './asserted.vue';
import Both from './both.vue';
import CallAsserted from './call-asserted.vue';
import CallSatisfies from './call-satisfies.vue';
import Const from './const.vue';
import SatisfiesAsserted from './satisfies-asserted.vue';
import Satisfies from './satisfies.vue';
</script>

<template>
	<Satisfies foo="a" />
	<Const foo="a" />
	<Both foo="a" />
	<CallAsserted foo="a" />
	<CallSatisfies foo="a" />
	<!-- @vue-expect-error: foo is a string -->
	<Satisfies :foo="1" />
	<!-- @vue-expect-error: foo is a string -->
	<Const :foo="1" />
	<!-- @vue-expect-error: foo is a string -->
	<Both :foo="1" />
	<!-- @vue-expect-error: foo is a string -->
	<CallAsserted :foo="1" />
	<!-- @vue-expect-error: foo is a string -->
	<CallSatisfies :foo="1" />
	<!-- components of any props, as they are asserted -->
	<Asserted :foo="1" />
	<SatisfiesAsserted :foo="1" />
</template>
