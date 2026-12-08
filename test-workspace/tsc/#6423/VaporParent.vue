<script setup vapor lang="ts">
import { exactType } from '../shared';
import Child from './Child.vue';
</script>

<template>
	<!-- @vue-expect-error -->
	<Child :msg="1" />
	<Child msg="a" v-slot="{ x }">{{ exactType(x, {} as number) }}</Child>
	<Child msg="a">
		<!-- @vue-expect-error -->
		<template #nope />
	</Child>
	<Child msg="a" @ping="n => exactType(n, {} as number)" />
</template>
