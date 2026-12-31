<script setup lang="ts">
import { exactType } from '../shared';
import child from './child.vue';
import declaredProp from './declared-prop.vue';
import inheritAttrsFalse from './inherit-attrs-false.vue';
import defineOptionsInheritAttrsFalse from './inherit-attrs-false-define-options.vue';
import inheritAttrsFalseVBind from './inherit-attrs-false-v-bind.vue';
import libraryLink from './library-link.vue';
import scriptOptionsJs from './script-options-js.vue';
import selfName from './self-name.vue';
import self from './self.vue';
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
	<self :depth="1" @click="e => exactType(e, {} as PointerEvent)" />
	<!-- @vue-expect-error -->
	<self depth="1" />
	<selfName :depth="1" @click="e => exactType(e, {} as PointerEvent)" />
	<!-- @vue-expect-error -->
	<selfName depth="1" />
	<libraryLink replace />
	<!-- @vue-expect-error -->
	<libraryLink replace="1" />
	<scriptOptionsJs required="a" />
	<!-- @vue-expect-error neither a prop nor an attribute -->
	<scriptOptionsJs required="a" unknown="a" />
</template>
