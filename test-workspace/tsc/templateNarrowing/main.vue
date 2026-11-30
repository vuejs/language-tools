<script setup lang="ts">
import { computed, type MaybeRef } from 'vue';
import { Status } from './status';

declare function getValue(): MaybeRef<string | undefined>;
const maybe = getValue();
const readonlyValue = computed(() => 'value');
const rows: { meta?: { id: number } }[] = [];
const pages: (number | 'ellipsis')[] = [];
const shadows: { value?: { id: number } }[] = [];
const select = (id: number) => id;
</script>

<template>
	<div>
		<!-- @vue-expect-error -->
		{{ maybe.toUpperCase() }}
	</div>
	<div v-if="maybe">
		<!-- @vue-expect-error -->
		{{ maybe.doesNotExist }}
	</div>
	<div v-if="readonlyValue">
		<!-- @vue-expect-error -->
		<button @click="readonlyValue = 'changed'" />
	</div>
	<template v-for="row in rows">
		<button v-if="row.meta" @click="select(row.meta.id)" />
		<button v-if="(row).meta" @click="select(row.meta.id)" />
		<button v-if="row!.meta" @click="select(row.meta.id)" />
		<button v-if="row['meta']" @click="select(row.meta.id)" />
	</template>
	<template v-for="page in pages">
		<span v-if="page === 'ellipsis'" />
		<button v-else @click="select(page)" />
		<template v-for="row in rows">
			<span v-if="page === 'ellipsis' || !row.meta" />
			<button v-else @click="select(page); select(row.meta.id)" />
		</template>
	</template>
	<div v-if="maybe">
		<template v-for="maybe in shadows">
			<!-- @vue-expect-error -->
			<button @click="select(1); select(maybe.value.id)" />
		</template>
	</div>
	<template v-for="row in rows">
		<div v-if="row.meta">
			<template v-for="row in rows">
				<!-- known failure: the guard of the outer `row.meta` is replayed in the handler, where it reads the inner `row` -->
				<!-- @vue-expect-error -->
				<button @click="select(1); select(row.meta.id)" />
			</template>
		</div>
	</template>
	<!-- the parameter of a callback in a condition is no name that a loop within declares again -->
	<div v-if="maybe && rows.some(row => row.meta)">
		<button v-for="row in rows" @click="select(maybe.length); select(row.meta?.id ?? 0)" />
	</div>
	<!-- @vue-ignore -->
	{{ Status.Active }}
	<div v-if="Status.Active">{{ Status.Active }}</div>
</template>
