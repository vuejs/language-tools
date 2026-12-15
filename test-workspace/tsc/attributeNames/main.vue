<script setup lang="ts">
import Both from './both.vue';
import Camel from './camel.vue';
import CamelFragment from './camel-fragment.vue';
import CamelRequired from './camel-required.vue';
import Fragment from './fragment.vue';
import GenericCamel from './generic-camel.vue';
import GenericKebab from './generic-kebab.vue';
import Kebab from './kebab.vue';
import KebabRequired from './kebab-required.vue';
import None from './none.vue';
import OverCamelOrButton from './over-camel-or-button.vue';
import OverCamelRequired from './over-camel-required.vue';
import OverKebabRequired from './over-kebab-required.vue';
import OverFunctional from './over-functional.vue';
import OverGenericFragment from './over-generic-fragment.vue';
import OverGenericKebab from './over-generic-kebab.vue';
import OverIs from './over-is.vue';
import OverNone from './over-none.vue';
import OverOpen from './over-open.vue';
import OverSvg from './over-svg.vue';
import OverUntyped from './over-untyped.vue';
import RuntimeKebab from './runtime-kebab.vue';
import Svg from './svg.vue';
import { FunctionalCamel, FunctionalKebab, GenericKebab as LibraryGenericKebab, LibraryCamel, LibraryKebab, PublishedGeneric } from './library';

const text = 'x';

function onNumber(_n: number) {}
function onText(_s: string) {}
</script>

<template>
	<!-- Vue camelizes the name a tag writes and the names of the declared props, so both forms reach a prop declared -->
	<!-- in either, and an attribute that nothing declares arrives at the root element as it is written. -->
	<!-- declared, optional -->
	<Camel aria-label="x" />
	<Camel :aria-label="text" />
	<!-- @vue-expect-error -->
	<Camel :aria-label="1" />
	<Camel ariaLabel="x" />
	<Camel :ariaLabel="text" />
	<!-- @vue-expect-error -->
	<Camel :ariaLabel="1" />
	<Kebab aria-label="x" />
	<Kebab :aria-label="text" />
	<!-- @vue-expect-error -->
	<Kebab :aria-label="1" />
	<Kebab ariaLabel="x" />
	<Kebab :ariaLabel="text" />
	<!-- @vue-expect-error -->
	<Kebab :ariaLabel="1" />
	<Both aria-label="x" />
	<Both :aria-label="text" />
	<!-- @vue-expect-error -->
	<Both :aria-label="1" />
	<Both ariaLabel="x" />
	<Both :ariaLabel="text" />
	<!-- @vue-expect-error -->
	<Both :ariaLabel="1" />
	<!-- declared, where no root has an attribute of that name -->
	<CamelFragment aria-label="x" />
	<CamelFragment :aria-label="text" />
	<!-- @vue-expect-error -->
	<CamelFragment :aria-label="1" />
	<CamelFragment ariaLabel="x" />
	<CamelFragment :ariaLabel="text" />
	<!-- @vue-expect-error -->
	<CamelFragment :ariaLabel="1" />
	<!-- declared, required -->
	<CamelRequired aria-label="x" />
	<CamelRequired :aria-label="text" />
	<!-- @vue-expect-error -->
	<CamelRequired :aria-label="1" />
	<CamelRequired ariaLabel="x" />
	<CamelRequired :ariaLabel="text" />
	<!-- @vue-expect-error -->
	<CamelRequired :ariaLabel="1" />
	<!-- @vue-expect-error -->
	<CamelRequired />
	<RuntimeKebab aria-label="x" />
	<RuntimeKebab :aria-label="text" />
	<!-- @vue-expect-error -->
	<RuntimeKebab :aria-label="1" />
	<RuntimeKebab ariaLabel="x" />
	<RuntimeKebab :ariaLabel="text" />
	<!-- @vue-expect-error -->
	<RuntimeKebab :ariaLabel="1" />
	<!-- @vue-expect-error -->
	<RuntimeKebab />
	<LibraryCamel aria-label="x" />
	<LibraryCamel :aria-label="text" />
	<!-- @vue-expect-error -->
	<LibraryCamel :aria-label="1" />
	<LibraryCamel ariaLabel="x" />
	<LibraryCamel :ariaLabel="text" />
	<!-- @vue-expect-error -->
	<LibraryCamel :ariaLabel="1" />
	<!-- @vue-expect-error -->
	<LibraryCamel />
	<LibraryKebab aria-label="x" />
	<LibraryKebab :aria-label="text" />
	<!-- @vue-expect-error -->
	<LibraryKebab :aria-label="1" />
	<LibraryKebab ariaLabel="x" />
	<LibraryKebab :ariaLabel="text" />
	<!-- @vue-expect-error -->
	<LibraryKebab :ariaLabel="1" />
	<!-- @vue-expect-error -->
	<LibraryKebab />
	<FunctionalCamel aria-label="x" />
	<FunctionalCamel :aria-label="text" />
	<!-- @vue-expect-error -->
	<FunctionalCamel :aria-label="1" />
	<FunctionalCamel ariaLabel="x" />
	<FunctionalCamel :ariaLabel="text" />
	<!-- @vue-expect-error -->
	<FunctionalCamel :ariaLabel="1" />
	<!-- @vue-expect-error -->
	<FunctionalCamel />
	<FunctionalKebab aria-label="x" />
	<FunctionalKebab :aria-label="text" />
	<!-- missed: the name is accepted as any attribute, and the prop counts as given -->
	<FunctionalKebab :aria-label="1" />
	<FunctionalKebab ariaLabel="x" />
	<FunctionalKebab :ariaLabel="text" />
	<!-- missed: the name is accepted as any attribute, and the prop counts as given -->
	<FunctionalKebab :ariaLabel="1" />
	<!-- @vue-expect-error -->
	<FunctionalKebab />
	<KebabRequired foo-bar="x" aria-label="x" />
	<KebabRequired foo-bar="x" :aria-label="text" />
	<!-- @vue-expect-error -->
	<KebabRequired foo-bar="x" :aria-label="1" />
	<KebabRequired foo-bar="x" ariaLabel="x" />
	<KebabRequired foo-bar="x" :ariaLabel="text" />
	<!-- @vue-expect-error -->
	<KebabRequired foo-bar="x" :ariaLabel="1" />
	<KebabRequired aria-label="x" fooBar="x" />
	<!-- @vue-expect-error -->
	<KebabRequired aria-label="x" />
	<!-- type parameters are inferred from either form -->
	<GenericCamel :item-list="[1]" :pick="onNumber" />
	<!-- @vue-expect-error -->
	<GenericCamel :item-list="[1]" :pick="onText" />
	<GenericCamel :itemList="[1]" :pick="onNumber" />
	<!-- @vue-expect-error -->
	<GenericCamel :itemList="[1]" :pick="onText" />
	<!-- @vue-expect-error -->
	<GenericCamel />
	<GenericKebab :item-list="[1]" :pick="onNumber" />
	<!-- @vue-expect-error -->
	<GenericKebab :item-list="[1]" :pick="onText" />
	<GenericKebab :itemList="[1]" :pick="onNumber" />
	<!-- @vue-expect-error -->
	<GenericKebab :itemList="[1]" :pick="onText" />
	<!-- @vue-expect-error -->
	<GenericKebab />
	<LibraryGenericKebab :item-list="[1]" :pick="onNumber" />
	<!-- missed: no type parameter is inferred from the other form -->
	<LibraryGenericKebab :item-list="[1]" :pick="onText" />
	<LibraryGenericKebab :itemList="[1]" :pick="onNumber" />
	<!-- missed: no type parameter is inferred from the other form -->
	<LibraryGenericKebab :itemList="[1]" :pick="onText" />
	<!-- @vue-expect-error -->
	<LibraryGenericKebab />
	<!-- what the component does not declare, through its root: an element takes the name as written -->
	<None aria-label="x" />
	<!-- @vue-expect-error -->
	<None :aria-label="{}" />
	<!-- @vue-expect-error -->
	<None ariaLabel="x" />
	<OverNone aria-label="x" />
	<!-- @vue-expect-error -->
	<OverNone :aria-label="{}" />
	<!-- @vue-expect-error -->
	<OverNone ariaLabel="x" />
	<Svg stroke-width="2" />
	<!-- @vue-expect-error -->
	<Svg :stroke-width="{}" />
	<!-- @vue-expect-error -->
	<Svg strokeWidth="2" />
	<!-- @vue-expect-error -->
	<Svg foo-bar="2" />
	<OverSvg stroke-width="2" />
	<!-- @vue-expect-error -->
	<OverSvg :stroke-width="{}" />
	<!-- @vue-expect-error -->
	<OverSvg strokeWidth="2" />
	<!-- @vue-expect-error -->
	<OverSvg foo-bar="2" />
	<!-- through a root component that declares it -->
	<OverCamelRequired aria-label="x" />
	<OverCamelRequired :aria-label="text" />
	<!-- @vue-expect-error -->
	<OverCamelRequired :aria-label="1" />
	<OverCamelRequired ariaLabel="x" />
	<OverCamelRequired :ariaLabel="text" />
	<!-- @vue-expect-error -->
	<OverCamelRequired :ariaLabel="1" />
	<!-- @vue-expect-error -->
	<OverCamelRequired />
	<OverKebabRequired foo-bar="x" aria-label="x" />
	<OverKebabRequired foo-bar="x" :aria-label="text" />
	<!-- @vue-expect-error -->
	<OverKebabRequired foo-bar="x" :aria-label="1" />
	<OverKebabRequired foo-bar="x" ariaLabel="x" />
	<OverKebabRequired foo-bar="x" :ariaLabel="text" />
	<!-- @vue-expect-error -->
	<OverKebabRequired foo-bar="x" :ariaLabel="1" />
	<!-- @vue-expect-error -->
	<OverKebabRequired foo-bar="x" />
	<!-- one of two possible roots declares the prop, the other is an element that takes the attribute -->
	<OverCamelOrButton aria-label="x" />
	<OverCamelOrButton :aria-label="text" />
	<!-- nothing receives the attributes -->
	<!-- @vue-expect-error -->
	<Fragment aria-label="x" />
	<!-- a generic component as vue-tsc 3 declares it -->
	<PublishedGeneric :items="[1]" aria-label="x" :pick="onNumber" />
	<PublishedGeneric :items="[1]" ariaLabel="x" :pick="onNumber" />
	<!-- @vue-expect-error -->
	<PublishedGeneric :items="[1]" :aria-label="1" />
	<!-- @vue-expect-error -->
	<PublishedGeneric :items="[1]" aria-label="x" :pick="onText" />
	<!-- @vue-expect-error -->
	<PublishedGeneric :items="[1]" />
	<!-- an object -->
	<CamelRequired v-bind="{ 'aria-label': text }" />
	<!-- @vue-expect-error -->
	<CamelRequired v-bind="{ 'aria-label': 1 }" />
	<CamelRequired v-bind="{ ariaLabel: text }" />
	<!-- @vue-expect-error -->
	<CamelRequired v-bind="{ ariaLabel: 1 }" />
	<KebabRequired foo-bar="x" v-bind="{ 'aria-label': text }" />
	<!-- @vue-expect-error -->
	<KebabRequired foo-bar="x" v-bind="{ 'aria-label': 1 }" />
	<KebabRequired foo-bar="x" v-bind="{ ariaLabel: text }" />
	<!-- @vue-expect-error -->
	<KebabRequired foo-bar="x" v-bind="{ ariaLabel: 1 }" />
	<!-- @vue-expect-error -->
	<None v-bind="{ 'aria-label': 1 }" />
	<OverCamelRequired v-bind="{ 'aria-label': text }" />
	<!-- a root that is a generic component, a functional component, one of a component and an element -->
	<OverGenericKebab :item-list="['b']" />
	<OverGenericKebab :itemList="['b']" />
	<!-- @vue-expect-error -->
	<OverGenericKebab :item-list="1" />
	<!-- @vue-expect-error -->
	<OverGenericKebab :itemList="1" />
	<OverGenericFragment foo-bar="x" />
	<OverGenericFragment fooBar="x" />
	<!-- @vue-expect-error -->
	<OverGenericFragment :fooBar="1" />
	<OverFunctional aria-label="x" />
	<OverFunctional ariaLabel="x" />
	<!-- @vue-expect-error -->
	<OverFunctional :aria-label="1" />
	<OverIs aria-label="x" />
	<OverIs ariaLabel="x" />
	<!-- @vue-expect-error -->
	<OverIs :aria-label="1" />
	<!-- a root that takes any attribute -->
	<OverOpen aria-label="x" foo-bar="x" role="img" />
	<OverOpen ariaLabel="x" />
	<OverUntyped aria-label="x" foo-bar="x" role="img" />
	<OverUntyped ariaLabel="x" />
	<!-- a name of many words -->
	<!-- @vue-expect-error -->
	<None aria-a-name-of-many-words-that-nothing-declares-and-that-is-longer-than-others="x" data-x />
	<!-- @vue-expect-error -->
	<Kebab ariaANameOfManyWordsThatNothingDeclaresAndThatIsLongerThanOthersAndLonger="x" />
</template>
