<script setup lang="ts">
import Comp from './comp.vue';

let fooBar!: string;
</script>

<template>
    <Comp v-model:foo-bar.foo="fooBar"></Comp>
    <Comp v-model:[fooBar].bar="fooBar"></Comp>
    <!-- @vue-expect-error -->
    <Comp v-model:foo-bar.unknown="fooBar"></Comp>

    <!-- Vue applies `trim` and `number` for every component -->
    <Comp v-model:foo-bar.trim="fooBar"></Comp>
    <Comp v-model:foo-bar.trim.number.foo="fooBar"></Comp>
    <!-- @vue-expect-error -->
    <Comp v-model:foo-bar.trim.unknown="fooBar"></Comp>
    <!-- `lazy` does nothing on a component -->
    <!-- @vue-expect-error -->
    <Comp v-model:foo-bar.lazy="fooBar"></Comp>
</template>
