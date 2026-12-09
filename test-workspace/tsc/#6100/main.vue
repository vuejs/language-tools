<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import parentDeclared from './parent-declared.vue';
import parent from './parent.vue';
</script>

<template>
	<!-- a prop the wrapper sets on its root stays accepted, as optional: the attribute overrides it -->
	<parent />
	<parent optional="override" />
	<parent required="override" />
	<!-- @vue-expect-error the attribute is checked against the child's prop -->
	<parent :required="1" />

	<!-- a prop the wrapper declares is not an attribute: its own type decides -->
	<parentDeclared :required="1" />
	<!-- @vue-expect-error -->
	<parentDeclared required="override" />
</template>
