<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import { exactType } from '../shared';
import child from './child.vue';
import declaredProp from './declared-prop.vue';
import inheritAttrsFalse from './inherit-attrs-false.vue';
import defineOptionsInheritAttrsFalse from './inherit-attrs-false-define-options.vue';
import inheritAttrsFalseVBind from './inherit-attrs-false-v-bind.vue';
</script>

<template>
	<child bar="foo" @foo="s => exactType(s, '' as string)" />
	<!-- @vue-expect-error -->
	<inheritAttrsFalse bar="1" />
	<!-- @vue-expect-error -->
	<defineOptionsInheritAttrsFalse bar="1" />
	<inheritAttrsFalseVBind bar="1" />
	<!-- a declared prop is not an attribute: its own type decides -->
	<declaredProp :bar="1" />
	<!-- @vue-expect-error -->
	<declaredProp bar="1" />
</template>
