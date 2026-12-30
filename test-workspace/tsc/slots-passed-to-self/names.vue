<script setup lang="ts">
import { exactType } from '../shared';
import Self from './names.vue';

defineProps<{ depth: number }>();
</script>

<template>
	<div>
		<slot name="title" :depth="depth" />
		<Self v-if="depth" :depth="depth - 1">
			<!-- `#title` leads to `footer`, which leads back to `title` and gives it nothing else -->
			<template #title="title">
				{{ exactType(title, {} as { depth: number }) }}
				<slot name="footer" v-bind="title" />
			</template>
			<template #footer="footer">
				<slot name="title" v-bind="footer" />
			</template>
			<!-- `row` leads to `cell` by the variables of a `v-for` and of another slot, and `cell` nowhere -->
			<template #row="{ cells }">
				<Self v-for="cell in cells" :depth="0">
					<slot name="cell" :cell="cell" />
				</Self>
				<slot name="count" :count="depth" />
			</template>
		</Self>
		<slot name="row" :cells="['a']" />
	</div>
</template>
