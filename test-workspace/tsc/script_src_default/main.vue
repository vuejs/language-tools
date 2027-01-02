<script setup lang="ts">
import Commonjs from './commonjs.vue';
import ExportEquals from './exportEquals.vue';
</script>

<template>
	<!-- @vue-expect-error -->
	<Commonjs :msg="1" />
	<!-- @vue-expect-error -->
	<ExportEquals :msg="1" />
</template>
