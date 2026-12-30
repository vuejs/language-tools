<script setup lang="ts">
import Child from './nonAscii-child.vue';

const größe = 1;
const 名前 = '';
</script>

<template>
	<Child :größe :名前 />
	<template v-for="größe in ['1']">
		<!-- @vue-expect-error -->
		<Child :größe />
	</template>
</template>
