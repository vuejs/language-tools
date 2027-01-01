<script setup lang="ts">
import type { ComponentProps } from 'vue-component-type-helpers';
import { exactType } from '../shared';
import Generic from './generic.vue';

declare function popup<T>(component: T, props: { [K in keyof ComponentProps<T>]: ComponentProps<T>[K] }): void;
popup(Generic, { type: 'a' });
</script>

<template>
	<Generic type="a" @done="value => exactType(value, {} as any)" @closed="() => {}" />
</template>
