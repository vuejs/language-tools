<script setup lang="ts">
import IsSelf from './is-self.vue';
</script>

<template>
	<!-- `<component :is="Self">` as the root: the link copies itself, which is circular (errors inside the generated
	code, not shown); an undeclared attribute is accepted, an error is right. -->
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
