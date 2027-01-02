<script setup lang="ts">
interface Slots {
	default(props: { value: string }): any;
}
defineSlots<Slots>();
</script>

<template>
	<slot :value="'test'" />
	<InterfaceSlots v-if="false">
		<template #default="{ value }">{{ value.length }}</template>
	</InterfaceSlots>
</template>
