<script lang="ts">
import { defineComponent } from 'vue';
import PlainRoot from './PlainRoot.vue';

export default defineComponent({
	components: { PlainRoot },
});
</script>

<template>
	<component :is="'plain-root'" href="x" />
	<!-- @vue-expect-error -->
	<component :is="'plain-root'" :href="1" />
</template>
