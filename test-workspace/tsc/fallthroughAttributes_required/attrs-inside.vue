<script setup lang="ts">
import basic from './basic.vue';

defineOptions({ inheritAttrs: false });
</script>

<template>
	<div>
		<!-- @vue-expect-error `bar` is required, and the tag does not set it -->
		<basic foo="x" v-bind="$attrs" />
	</div>
</template>
