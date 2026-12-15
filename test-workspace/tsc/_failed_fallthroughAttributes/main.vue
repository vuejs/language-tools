<script setup lang="ts">
import GenericChain from '../fallthroughAttributes_definitions/generic-chain.vue';
import GenericTypedRoot from '../fallthroughAttributes_definitions/generic-typed-root.vue';
import SameNameProp from '../fallthroughAttributes_definitions/same-name-prop.vue';
</script>

<!-- the code and the position of these diagnostics are part of the answer: the corpus snapshot records them -->
<template>
	<!-- an attribute nobody declares, whose name is close to one the root declares -->
	<SameNameProp :form-action="'x'" />
	<SameNameProp disabeld />
	<!-- a value that does not fit the type parameter of a generic component -->
	<GenericTypedRoot :items="['a']" :default-value="1" />
	<GenericChain :list="[1]" :default-value="'x'" />
</template>
