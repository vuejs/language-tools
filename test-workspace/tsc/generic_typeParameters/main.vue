<script setup lang="ts">
import { exactType } from '../shared';
import Comp from './comp.vue';
</script>

<template>
	<!-- `const T`: the rows are inferred as literals; `K` is inferred from `pick`; `D` takes its default -->
	<Comp
		:rows="[{ id: 1, name: 'a' }]"
		pick="name"
		@choose="(row, key) => [exactType(row.id, {} as 1), exactType(key, {} as 'name')]"
		v-slot="{ row, fallback }"
	>
		{{ exactType(row.name, {} as 'a') }}
		{{ exactType(fallback, {} as string | undefined) }}
	</Comp>
	<Comp :rows="[{ id: 1 }]" :fallback="1" v-slot="{ fallback }">
		{{ exactType(fallback, {} as number | undefined) }}
	</Comp>
	<!-- @vue-expect-error not a key of a row -->
	<Comp :rows="[{ id: 1 }]" pick="name" />
	<!-- @vue-expect-error a row has an id -->
	<Comp :rows="[{ name: 'a' }]" />
</template>
