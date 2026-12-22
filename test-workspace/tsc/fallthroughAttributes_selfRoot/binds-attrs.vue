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
		<!-- @vue-expect-error `label` is required, and the tag does not set it -->
		<Needs v-bind="$attrs" />
	</div>
</template>
