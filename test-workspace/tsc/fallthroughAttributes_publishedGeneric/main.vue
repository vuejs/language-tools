<script setup lang="ts">
import { exactType } from '../shared';
import Select from './select.vue';
import Wrapper from './wrapper.vue';
</script>
<template>
	<Select :options="[1]" multiple @change="e => exactType(e, {} as Event)">
		<template #default="{ option }">{{ exactType(option, {} as number) }}</template>
	</Select>
	<!-- @vue-expect-error -->
	<Select :options="1" />
	<!-- @vue-expect-error -->
	<Select :options="[1]" :multiple="{}" />
	<!-- @vue-expect-error -->
	<Select :options="[1]" nope="x" />
	<Wrapper :items="[1]" multiple @change="e => exactType(e, {} as Event)" />
	<!-- @vue-expect-error -->
	<Wrapper :items="[1]" :multiple="{}" />
	<!-- @vue-expect-error -->
	<Wrapper :items="[1]" nope="x" />
</template>
