<script setup lang="ts">
import { exactType } from '../shared';
import Generic from './generic.vue';
import Js from './js.vue';
import Model from './model.vue';
import Plain from './plain.vue';

exactType({} as InstanceType<typeof Plain>['fooBar'], {} as any);
exactType({} as InstanceType<typeof Model>['$props']['modelValue'], {} as string | undefined);
</script>

<template>
	<Plain />
	<Plain foo-bar :fooBaz="1" />
	<Js foo-bar />
	<Model foo-bar model-value="" />
	<!-- @vue-expect-error -->
	<Model :model-value="1" />
	<Generic foo-bar @foo="value => value" />
</template>
