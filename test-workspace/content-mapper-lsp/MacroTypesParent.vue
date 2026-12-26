<script setup lang="ts">
import { useTemplateRef } from 'vue';
import MacroTemplateRef from './MacroTemplateRef.vue';
import MacroTypeImported from './MacroTypeImported.vue';
import MacroTypeLiteral from './MacroTypeLiteral.vue';
import MacroTypeLocal from './MacroTypeLocal.vue';
const child = useTemplateRef('child');
child.value?.root;
child.value?.later;
</script>

<template>
	<MacroTypeLiteral literal="" />
	<MacroTypeLocal local="" />
	<MacroTypeImported imported="" />
	<MacroTemplateRef ref="child" />
</template>
