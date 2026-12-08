<script setup lang="ts">
// the slots of a Vapor SFC follow the rule of #6349 for every SFC: the slots it declares or renders, else any name
import DefineSlots from './DefineSlots.vue';
import DollarOnly from './DollarOnly.vue';
import Dynamic from './Dynamic.vue';
import DynamicRead from './DynamicRead.vue';
import Forward from './Forward.vue';
import GenericDefine from './GenericDefine.vue';
import GenericDollarOnly from './GenericDollarOnly.vue';
import GenericNone from './GenericNone.vue';
import GenericVIf from './GenericVIf.vue';
import NoSlots from './NoSlots.vue';
import ReadAndOutlet from './ReadAndOutlet.vue';
import Recursive from './Recursive.vue';
import SetupNoTemplate from './SetupNoTemplate.vue';
import TemplateOnly from './TemplateOnly.vue';
import UseSlots from './UseSlots.vue';
</script>

<template>
	<!-- the slots a component declares or renders: another name is reported -->
	<DefineSlots><template #title>ok</template></DefineSlots>
	<!-- not reported (the directive is unused): Vue's `defineVaporComponent` takes only slots that return a Vapor
	`Block`, and a slot of this `defineSlots` returns `unknown`, so the component falls back to any slot -->
	<!-- @vue-expect-error -->
	<DefineSlots><template #titel>typo</template></DefineSlots>
	<TemplateOnly><template #title>ok</template></TemplateOnly>
	<!-- @vue-expect-error -->
	<TemplateOnly><template #titel>typo</template></TemplateOnly>
	<!-- @vue-expect-error -->
	<NoSlots><template #titel>typo</template></NoSlots>
	<GenericDefine :item="1"><template #title>ok</template></GenericDefine>
	<!-- @vue-expect-error -->
	<GenericDefine :item="1"><template #titel>typo</template></GenericDefine>
	<!-- @vue-expect-error -->
	<GenericNone :item="1"><template #titel>typo</template></GenericNone>
	<Recursive :depth="1"><template #title>ok</template></Recursive>
	<!-- @vue-expect-error -->
	<Recursive :depth="1"><template #titel>typo</template></Recursive>

	<!-- a slot read by a static name is a slot of the component -->
	<DollarOnly><template #icon>ok</template></DollarOnly>
	<!-- @vue-expect-error -->
	<DollarOnly><template #titel>typo</template></DollarOnly>
	<GenericDollarOnly :item="1"><template #icon>ok</template></GenericDollarOnly>
	<GenericVIf :item="1"><template #header>ok</template></GenericVIf>
	<!-- @vue-expect-error -->
	<GenericVIf :item="1"><template #titel>typo</template></GenericVIf>
	<ReadAndOutlet>
		<template #title="{ n }">
			<!-- @vue-expect-error the props of the outlet, not of the read -->
			{{ n.toFixed(1, 2) }}
		</template>
	</ReadAndOutlet>

	<!-- slots that cannot be listed: any name -->
	<Dynamic slot-name="x"><template #titel>any</template></Dynamic>
	<Forward><template #titel>any</template></Forward>
	<DynamicRead slot-name="x"><template #titel>any</template></DynamicRead>
	<UseSlots><template #titel>any</template></UseSlots>
	<SetupNoTemplate><template #titel>any</template></SetupNoTemplate>
</template>
