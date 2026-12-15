<script setup lang="ts">
import { exactType } from '../../shared';
import GenericNonOptedRoot from './GenericNonOptedRoot.vue';
import GenericOverGenericRoot from './GenericOverGenericRoot.vue';
import GenericStringIs from './GenericStringIs.vue';
import KnownUnionIs from './KnownUnionIs.vue';
import NonOptedRoot from './NonOptedRoot.vue';
import StringIs from './StringIs.vue';
import TagMapIs from './TagMapIs.vue';
import TagOrComponentIs from './TagOrComponentIs.vue';

function onClick() {}
</script>

<template>
	<!-- a component whose root is not known from its type: what it does not declare is accepted -->
	<StringIs as="a" href="x" anything="x" @click="onClick" />
	<TagMapIs as="a" href="x" anything="x" @click="onClick" />
	<TagOrComponentIs as="a" href="x" anything="x" @click="onClick" />
	<NonOptedRoot id="x" @click="onClick" />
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

	<!-- so are the props and emits that a root component declares -->
	<!-- @vue-expect-error -->
	<NonOptedRoot :count="'1'" />
	<!-- @vue-expect-error -->
	<NonOptedRoot @pick="(v: string) => v" />
	<GenericNonOptedRoot :items="[1]" id="x" />
	<!-- @vue-expect-error -->
	<GenericNonOptedRoot :items="[1]" :count="'1'" />
	<!-- @vue-expect-error -->
	<GenericNonOptedRoot :items="[1]" @pick="(v: string) => v" />
	<GenericOverGenericRoot :items="['a']" id="x" @update:model-value="v => exactType(v, {} as string)" />
	<!-- @vue-expect-error -->
	<GenericOverGenericRoot :items="['a']" :open="1" />

	<!-- a root that is a component of a Vue file is followed to its own root: `anything` is no attribute of the element it ends at -->
	<!-- @vue-expect-error -->
	<NonOptedRoot id="x" anything="x" />
	<!-- @vue-expect-error -->
	<GenericNonOptedRoot :items="[1]" anything="x" />
	<!-- @vue-expect-error -->
	<GenericOverGenericRoot :items="['a']" anything="x" />

	<!-- a root whose tags are known is checked against them -->
	<KnownUnionIs href="x" type="button" @click="onClick" />
	<!-- @vue-expect-error -->
	<KnownUnionIs not-an-attribute="x" />
</template>
