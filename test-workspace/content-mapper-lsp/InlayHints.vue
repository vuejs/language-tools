<script setup lang="ts">
import { ref } from 'vue';
import SlotsChild from './SlotsChild.vue';
const { total } = defineProps<{ total: number }>();
const count = ref(1);
const size = 1;
const box = { size };
const move = (by: number, unit?: string) => by;
</script>

<template>
	<p :title="String(move(size))" @click="move(1)">{{ move(count) }}</p>
	<p>{{ move(box.size, 'px') }} {{ move(total) }}</p>
	<SlotsChild :fooBar="String(size)" />
	<slot :name="String(size)" />
	<SlotsChild><template #[size]></template></SlotsChild>
</template>
