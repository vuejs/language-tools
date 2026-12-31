<!-- @strictCssModules true -->

<script lang="ts" setup>
import { useCssModule } from 'vue';
import { exactType } from '../shared';

const style = useCssModule();
exactType(style, {} as {
    foo: string;
    été: string;
    按钮: string;
    'w-1/2': string;
    'md:flex': string;
    '1a:b': string;
    "it's\\": string;
});
</script>

<template>
	<div :class="[$style.按钮, $style['md:flex']]" />
	<!-- @vue-expect-error -->
	<div :class="$style['md\\:flex']" />
</template>

<style module>
.foo {}
.été, .按钮 {}
.w-1\/2 {}
.md\:flex:hover, .md\:flex {}
.\31 a\3a b {}
.it\'s\\ {}
</style>
