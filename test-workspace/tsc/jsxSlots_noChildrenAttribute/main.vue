<script setup lang="ts">
import { exactType } from '../shared';
import Model from './model.vue';

// without a `JSX.ElementChildrenAttribute` declaration, `jsxSlots` has no name for the children prop: the other props
// stay as they are
exactType({} as InstanceType<typeof Model>['a'], {} as number);
exactType({} as InstanceType<typeof Model>['m'], {} as string);
</script>

<template>
	<Model :a="1" m="x" />
	<!-- @vue-expect-error -->
	<Model :a="'1'" m="x" />
	<!-- @vue-expect-error -->
	<Model m="x" />
</template>
