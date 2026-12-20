<script setup lang="ts">
import RingA from './ring-a.vue';
import RingB from './ring-b.vue';
</script>

<template>
	<!-- Three components round, one of them generic and with no root but the next: an undeclared attribute arrives at
	the `button` of the first or the `a` of the third, whichever the lookup starts at. -->
	<RingA a="x" type="submit" />
	<RingA a="x" href="/x" />
	<RingB b="x" href="/x" />
	<!-- @vue-expect-error -->
	<RingA :a="1" type="submit" />
	<!-- @vue-expect-error -->
	<RingA a="x" :type="1" />
	<!-- @vue-expect-error -->
	<RingA a="x" :href="1" />
	<!-- @vue-expect-error -->
	<RingA a="x" nope="x" />
	<!-- @vue-expect-error -->
	<RingB :b="1" href="/x" />
	<!-- @vue-expect-error -->
	<RingB b="x" :href="1" />
	<!-- @vue-expect-error -->
	<RingB b="x" nope="x" />
</template>
