<script setup lang="ts">
import This from './this.vue';
import Setup from './setup.vue';
import Render from './render.vue';
import Dynamic from './dynamic.vue';
</script>

<template>
	<!-- a component without `<script setup>` that reads its own slots takes any slot, and the slots of its template keep their props -->
	<This v-slot="{ item }">{{ item.missing }}</This>
	<Setup v-slot="{ item }">{{ item.missing }}</Setup>
	<Render v-slot="{ item }">{{ item.missing }}</Render>
	<Dynamic name="a" v-slot="{ item }">{{ item.missing }}</Dynamic>
	<This><template #other="{ any }">{{ any }}</template></This>
	<Dynamic name="a"><template #other="{ any }">{{ any }}</template></Dynamic>
</template>
