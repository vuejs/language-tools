<script setup lang="ts">
import DefineSlots from './DefineSlots.vue';
import DollarOnly from './DollarOnly.vue';
import Dynamic from './Dynamic.vue';
import DynamicRead from './DynamicRead.vue';
import Forward from './Forward.vue';
import GenericDefine from './GenericDefine.vue';
import GenericDollarOnly from './GenericDollarOnly.vue';
import GenericNone from './GenericNone.vue';
import GenericVIf from './GenericVIf.vue';
import Lib from './Lib';
import NoSlots from './NoSlots.vue';
import PlainObject from './PlainObject.vue';
import ReadAndOutlet from './ReadAndOutlet.vue';
import Recursive from './Recursive.vue';
import ScriptOnly from './ScriptOnly.vue';
import ScriptOnlyJs from './ScriptOnlyJs.vue';
import ScriptOnlyNoSlots from './ScriptOnlyNoSlots.vue';
import ScriptOnlyProps from './ScriptOnlyProps.vue';
import ScriptRender from './ScriptRender.vue';
import SetupNoTemplate from './SetupNoTemplate.vue';
import SlotsTypeSfc from './SlotsTypeSfc.vue';
import TemplateOnly from './TemplateOnly.vue';
import ThisSlots from './ThisSlots.vue';
import UseSlots from './UseSlots.vue';
</script>

<template>
	<!-- the slots a component declares or renders: another name is reported -->
	<DefineSlots><template #title>ok</template></DefineSlots>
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
	<SlotsTypeSfc><template #title>ok</template></SlotsTypeSfc>
	<!-- @vue-expect-error -->
	<SlotsTypeSfc><template #titel>typo</template></SlotsTypeSfc>
	<ScriptOnly><template #title>ok</template></ScriptOnly>
	<!-- @vue-expect-error -->
	<ScriptOnly><template #titel>typo</template></ScriptOnly>
	<!-- @vue-expect-error -->
	<ScriptOnlyNoSlots><template #titel>typo</template></ScriptOnlyNoSlots>
	<ScriptOnlyProps><template #title="{ n }">{{ n.toFixed() }}</template></ScriptOnlyProps>
	<!-- @vue-expect-error -->
	<ScriptOnlyProps><template #titel>typo</template></ScriptOnlyProps>
	<PlainObject><template #title>ok</template></PlainObject>
	<!-- @vue-expect-error -->
	<PlainObject><template #titel>typo</template></PlainObject>
	<ScriptOnlyJs><template #title>ok</template></ScriptOnlyJs>
	<!-- @vue-expect-error -->
	<ScriptOnlyJs><template #titel>typo</template></ScriptOnlyJs>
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
	<ThisSlots><template #titel>any</template></ThisSlots>
	<ScriptRender><template #titel>any</template></ScriptRender>
	<SetupNoTemplate><template #titel>any</template></SetupNoTemplate>
	<Lib><template #titel>any</template></Lib>
</template>
