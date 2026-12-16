<script setup lang="ts">
import BindsAttrs from '@/binds-attrs.vue';
import Needs from './needs.vue';

defineOptions({ inheritAttrs: false });
defineProps<{ depth: number }>();
</script>

<template>
	<!-- no root receives the attributes: what binds them does -->
	<div>
		<BindsAttrs v-if="depth" v-bind="$attrs" :depth="depth - 1" />
		<Needs v-bind="$attrs" />
	</div>
</template>
