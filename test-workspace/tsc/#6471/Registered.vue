<!-- @fallthroughAttributes true -->
<script lang="ts">
import PlainRoot from './PlainRoot.vue';

export default {
	components: { PlainRoot },
};
</script>

<script setup lang="ts">
</script>

<template>
	<component :is="'plain-root'" />
</template>
