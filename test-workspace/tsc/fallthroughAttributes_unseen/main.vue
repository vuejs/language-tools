<script setup lang="ts">
import AttrsExpression from './attrs-expression.vue';
import EmitsDeclaredNone from './emits-declared-none.vue';
import EmitsDeclared from './emits-declared.vue';
import EmitsGeneric from './emits-generic.vue';
import EmitsInOptions from './emits-in-options.vue';
import EmitsInTemplate from './emits-in-template.vue';
import EmitsSeveralRoots from './emits-several-roots.vue';
import EmitsWrapper from './emits-wrapper.vue';
import NoInherit from './no-inherit.vue';
import NoTemplate from './no-template.vue';
import OptionsSetupContext from './options-setup-context.vue';
import OverFunctional from './over-functional.vue';
import OverPlain from './over-plain.vue';
import OverUntyped from './over-untyped.vue';
import OptionsThisAttrs from './options-this-attrs.vue';
import SeveralRoots from './several-roots.vue';
import SlotRoot from './slot-root.vue';
import ThroughSeveralRoots from './through-several-roots.vue';
import ThroughUseAttrs from './through-use-attrs.vue';
import UseAttrs from './use-attrs.vue';

function onPick(_n: number) {}
</script>

<template>
	<!-- a component that may read its attributes where it is not shown says nothing of them: any is accepted -->
	<UseAttrs placeholder="x" anything="x" />
	<AttrsExpression placeholder="x" anything="x" />
	<OptionsThisAttrs placeholder="x" anything="x" />
	<OptionsSetupContext placeholder="x" anything="x" />
	<NoTemplate anything="x" @pick="onPick" />
	<ThroughUseAttrs anything="x" />
	<!-- what it declares is still checked -->
	<!-- @vue-expect-error -->
	<OptionsThisAttrs :label="1" />
	<!-- @vue-expect-error -->
	<NoTemplate :label="1" />

	<!-- a root that is a function takes its props, and any attribute besides them: nothing says where they go -->
	<OverFunctional :size="1" anything="x" @pick="onPick" />
	<!-- @vue-expect-error -->
	<OverFunctional :size="'x'" />
	<OverPlain :size="1" anything="x" />
	<!-- @vue-expect-error -->
	<OverPlain :size="'x'" />
	<!-- a root of type `any` tells nothing -->
	<OverUntyped anything="x" :size="'x'" />

	<!-- nothing receives the attributes, and every read of them is in view: Vue warns, or drops them -->
	<!-- @vue-expect-error -->
	<SeveralRoots id="x" />
	<!-- @vue-expect-error -->
	<SeveralRoots @pick="onPick" />
	<!-- @vue-expect-error -->
	<SlotRoot id="x" />
	<!-- @vue-expect-error -->
	<NoInherit id="x" />
	<!-- @vue-expect-error -->
	<ThroughSeveralRoots id="x" />
	<SeveralRoots label="x" class="c" />

	<!-- A component that declares no emits and may emit takes any listener: `emit` calls it. One that the root -->
	<!-- declares keeps the type of the root, and what is no listener is looked up as for any component. -->
	<EmitsInTemplate @pick="onPick" @update:picked="onPick" />
	<EmitsInTemplate type="submit" @click="(e: MouseEvent) => e" />
	<!-- @vue-expect-error -->
	<EmitsInTemplate @click="(e: string) => e" />
	<!-- @vue-expect-error -->
	<EmitsInTemplate nope="x" />
	<!-- @vue-expect-error -->
	<EmitsInTemplate :type="1" />
	<!-- @vue-expect-error no listener: `on` and a lower-case letter -->
	<EmitsInTemplate online="x" />
	<EmitsInOptions @pick="onPick" />
	<!-- @vue-expect-error -->
	<EmitsInOptions nope="x" />
	<EmitsSeveralRoots @pick="onPick" />
	<!-- @vue-expect-error -->
	<EmitsSeveralRoots id="x" />
	<EmitsGeneric :items="[1]" @pick="onPick" />
	<!-- @vue-expect-error -->
	<EmitsGeneric :items="[1]" nope="x" />
	<!-- @vue-expect-error -->
	<EmitsGeneric :items="[1]" @click="(e: string) => e" />
	<!-- through a component whose root it is -->
	<EmitsWrapper @pick="onPick" />
	<!-- @vue-expect-error -->
	<EmitsWrapper nope="x" />

	<!-- a component that declares its emits, even none, takes the listeners of those and of its root only -->
	<EmitsDeclared @pick="onPick" @click="(e: MouseEvent) => e" />
	<!-- @vue-expect-error -->
	<EmitsDeclared @nope="onPick" />
	<!-- @vue-expect-error -->
	<EmitsDeclaredNone @pick="onPick" />
</template>
