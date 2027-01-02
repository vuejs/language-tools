<script setup lang="ts">
import IsSelf from './is-self.vue';
</script>

<template>
	<!-- `<component :is="Self">` as the root: what renders is known from the type of the value only -->
	<IsSelf :depth="1" />
	<IsSelf :depth="1" type="submit" />
	<!-- @vue-expect-error -->
	<IsSelf :depth="'x'" />
	<!-- @vue-expect-error -->
	<IsSelf :depth="'x'" type="submit" />
	<!-- @vue-expect-error -->
	<IsSelf :depth="1" :type="1" />
	<!-- @vue-expect-error -->
	<IsSelf :depth="1" nope="x" />
</template>
