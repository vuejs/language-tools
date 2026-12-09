<script setup lang="ts">
import { exactType } from '../../shared';
import GenericStringIs from './GenericStringIs.vue';
import KnownUnionIs from './KnownUnionIs.vue';
import NonOptedRoot from './NonOptedRoot.vue';
import StringIs from './StringIs.vue';
import TagMapIs from './TagMapIs.vue';
import TagOrComponentIs from './TagOrComponentIs.vue';

function onClick() {}
</script>

<template>
	<!-- an opted-in component whose root is not known from its type: what it does not declare is accepted -->
	<StringIs as="a" href="x" anything="x" @click="onClick" />
	<TagMapIs as="a" href="x" anything="x" @click="onClick" />
	<TagOrComponentIs as="a" href="x" anything="x" @click="onClick" />
	<NonOptedRoot id="x" anything="x" @click="onClick" />
	<GenericStringIs :items="[1]" href="x" @click="onClick" @pick="v => exactType(v, {} as number)" />

	<!-- what it declares is still checked -->
	<!-- @vue-expect-error -->
	<StringIs :size="'1'" />
	<!-- @vue-expect-error -->
	<StringIs :size="'1'" href="x" />
	<!-- @vue-expect-error -->
	<TagMapIs as="nope" />
	<!-- @vue-expect-error -->
	<TagOrComponentIs :size="'1'" />
	<!-- @vue-expect-error -->
	<NonOptedRoot :size="'1'" id="x" />
	<!-- @vue-expect-error -->
	<GenericStringIs :items="[1]" @pick="v => v.toUpperCase()" />

	<!-- a root whose tags are known is checked against them -->
	<KnownUnionIs href="x" type="button" @click="onClick" />
	<!-- @vue-expect-error -->
	<KnownUnionIs not-an-attribute="x" />
</template>
