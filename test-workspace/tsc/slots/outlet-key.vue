<script setup lang="ts" generic="T extends { id: number }">
defineProps<{ items: T[] }>();
defineSlots<{
	default(props: T): any;
	row?(props: { item: T; index: number }): any;
	empty?(): any;
	keyed?(props: { key: string }): any;
}>();
</script>

<template>
	<slot v-for="item in items" :key="item.id" v-bind="item" />
	<slot v-for="(item, index) in items" :key="item.id" name="row" :item :index />
	<slot key="empty" name="empty" />
	<slot key="keyed" name="keyed" />

	<!-- @vue-expect-error another unknown prop is still reported -->
	<slot v-for="(item, index) in items" :key="item.id" name="row" :item :index :unknown="1" />
	<!-- @vue-expect-error a missing prop is still reported -->
	<slot v-for="item in items" :key="item.id" name="row" :item />
	<!-- @vue-expect-error a slot that declares `key` has it checked -->
	<slot :key="1" name="keyed" />
</template>
