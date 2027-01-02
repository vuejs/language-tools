<script setup lang="ts" generic="T extends string">
import NotRoot from '@/not-root.vue';
import { GenericReexported } from './index';

defineProps<{ item: T; depth: number }>();
</script>

<template>
	<button>
		<!-- not the root: checked as any component it renders -->
		<NotRoot v-if="depth" :item="item" :depth="depth - 1" type="submit" />
		<!-- @vue-expect-error -->
		<NotRoot v-else-if="item" :item="item" :depth="depth - 1" nope="x" />
		<GenericReexported v-else item="a" :depth="1" label="x" />
	</button>
</template>
