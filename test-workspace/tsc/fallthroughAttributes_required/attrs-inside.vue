<script setup lang="ts">
import basic from './basic.vue';

defineOptions({ inheritAttrs: false });
</script>

<template>
	<div>
		<basic foo="x" v-bind="$attrs" />
	</div>
</template>
