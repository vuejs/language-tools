<script setup lang="ts">
import { ref, useTemplateRef } from 'vue';
import { exactType } from '../shared';
import Child from './Child.vue';
import NoExpose from './NoExpose.vue';
import SlotsUnknown from './SlotsUnknown.vue';
import TemplateChild from './TemplateChild.vue';

const child = useTemplateRef('child');
const templateChild = useTemplateRef('templateChild');
const noExpose = useTemplateRef('noExpose');
const val = ref<string>();

// a template ref of a Vapor component receives what it exposes
child.value?.focus();
// @ts-expect-error
child.value?.nope;
templateChild.value?.focus();
// @ts-expect-error
templateChild.value?.nope;
// @ts-expect-error
noExpose.value?.focus;

function onNumber(n: number) {
	return n;
}
</script>

<template>
	<Child ref="child" msg="a" />
	<!-- @vue-expect-error -->
	<Child :msg="1" />
	<!-- @vue-expect-error -->
	<Child />
	<!-- @vue-expect-error -->
	<Child msg="a" :nope="1" />
	<Child msg="a" v-slot="{ x }">{{ exactType(x, {} as number) }}</Child>
	<Child msg="a">
		<template #named="{ y }">{{ exactType(y, {} as string) }}</template>
	</Child>
	<Child msg="a">
		<!-- @vue-expect-error -->
		<template #nope />
	</Child>
	<Child msg="a" @ping="n => exactType(n, {} as number)" />
	<!-- @vue-expect-error -->
	<Child msg="a" @ping="(n: string) => n" />
	<Child msg="a" v-model:val="val" />
	<!-- @vue-expect-error -->
	<Child msg="a" @update:val="onNumber" />

	<TemplateChild ref="templateChild" msg="a" />
	<!-- @vue-expect-error -->
	<TemplateChild :msg="1" />
	<TemplateChild msg="a" v-slot="{ x }">{{ exactType(x, {} as number) }}</TemplateChild>
	<TemplateChild msg="a">
		<!-- @vue-expect-error -->
		<template #nope />
	</TemplateChild>
	<TemplateChild msg="a" @ping="n => exactType(n, {} as number)" />

	<NoExpose ref="noExpose" msg="a" />
	<!-- without a template, its slots are not knowable (#6349): any name -->
	<NoExpose msg="a">
		<template #nope />
	</NoExpose>

	<!-- a declared slot need not return what a Vapor slot returns -->
	<SlotsUnknown v-slot="{ x }">{{ exactType(x, {} as number) }}</SlotsUnknown>
	<SlotsUnknown>
		<template #title="{ y }">{{ exactType(y, {} as string) }}</template>
	</SlotsUnknown>
	<SlotsUnknown>
		<!-- @vue-expect-error -->
		<template #nope />
	</SlotsUnknown>
</template>
