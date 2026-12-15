<script setup lang="ts">
import DeclaresEmit from './declares-emit.vue';
import GenericChain from './generic-chain.vue';
import GenericElement from './generic-element.vue';
import GenericTypedRoot from './generic-typed-root.vue';
import Generic from './generic.vue';
import InnerAttrs from './inner-attrs.vue';
import IsTags from './is-tags.vue';
import OptionsApi from './options-api.vue';
import OverNotOpted from './over-not-opted.vue';
import RuntimeProps from './runtime-props.vue';
import SameNameProp from './same-name-prop.vue';
import TwoScripts from './two-scripts.vue';

function onMouse(_e: MouseEvent) {}
function onKey(_e: KeyboardEvent) {}
function onNum(_n: number) {}
function onBool(_b: boolean) {}
const ok = { disabled: true, title: 'x' };
const bad = { disabled: 3, nope: 1 };
const anyKey: Record<string, unknown> = {};
const s = 'x';
</script>

<template>
	<SameNameProp type="primary" label="l" />
	<!-- @vue-expect-error a declared prop is not an attribute of the root: its own type decides -->
	<SameNameProp type="submit" />
	<SameNameProp :disabled="true" aria-label="x" data-x="1" @click="onMouse" />
	<!-- @vue-expect-error -->
	<SameNameProp :disabled="3" />
	<!-- @vue-expect-error -->
	<SameNameProp @click="onKey" />
	<!-- @vue-expect-error -->
	<SameNameProp nope="1" />
	<!-- @vue-expect-error -->
	<SameNameProp :form-action="s" />
	<SameNameProp v-bind="ok" />
	<!-- @vue-expect-error the object is checked as a whole -->
	<SameNameProp v-bind="bad" />
	<SameNameProp v-bind="anyKey" />

	<DeclaresEmit :size="1" type="ghost" :disabled="true" @click="onNum" />
	<!-- @vue-expect-error an emit the wrapper declares is not the root's listener -->
	<DeclaresEmit @click="onMouse" />
	<!-- @vue-expect-error -->
	<DeclaresEmit nope="1" />

	<OverNotOpted base="b" />
	<OverNotOpted base="b" @click="onMouse" />
	<!-- @vue-expect-error the root did not opt in: it takes any attribute, and its declared props keep their types -->
	<OverNotOpted :req="1" />

	<IsTags as="a" href="/x" />
	<IsTags href="/x" :disabled="true" />
	<!-- @vue-expect-error -->
	<IsTags nope="1" />

	<InnerAttrs placeholder="p" />
	<InnerAttrs :maxlength="'3'" />
	<!-- @vue-expect-error -->
	<InnerAttrs :maxlength="{}" />

	<RuntimeProps :count="1" foo="x" disabled @click="onMouse" />
	<!-- @vue-expect-error -->
	<RuntimeProps :count="1" :foo="1" />
	<!-- @vue-expect-error -->
	<RuntimeProps :count="1" :disabled="{}" />
	<!-- @vue-expect-error -->
	<RuntimeProps :count="1" nope="x" />
	<!-- @vue-expect-error -->
	<RuntimeProps />

	<!-- @vue-expect-error -->
	<OptionsApi :foo="1" />
	<!-- @vue-expect-error -->
	<OptionsApi :disabled="{}" />
	<!-- @vue-expect-error -->
	<OptionsApi nope="x" />

	<TwoScripts foo="x" disabled />
	<!-- @vue-expect-error -->
	<TwoScripts :disabled="{}" />

	<Generic :items="['a']" :open="true" @update:model-value="v => v" />
	<!-- @vue-expect-error -->
	<Generic :items="[1]" :open="1" />
	<!-- @vue-expect-error -->
	<GenericTypedRoot :items="['a']" @update:model-value="onBool" />
	<!-- @vue-expect-error the attribute of the root is typed by the type parameter -->
	<GenericTypedRoot :items="['a']" :default-value="1" />
	<!-- @vue-expect-error -->
	<GenericChain :list="[1]" @update:model-value="onBool" />
	<!-- @vue-expect-error -->
	<GenericChain :list="[1]" :default-value="'x'" />
	<GenericElement :items="[1]" type="submit" @click="onMouse" />
	<!-- @vue-expect-error -->
	<GenericElement :items="[1]" :type="1" />
	<!-- @vue-expect-error -->
	<GenericElement :items="[1]" nope="x" />
</template>
