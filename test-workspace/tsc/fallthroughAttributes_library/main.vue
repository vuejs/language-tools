<script setup lang="ts">
import WImport from './lib/WImport.vue';
import WImport2 from './lib/WImport2.vue';
import WEl from './lib/WEl.vue';
import WIs from './lib/WIs.vue';
import WIsComp from './lib/WIsComp.vue';
import WGeneric from './lib/WGeneric.vue';
import GBase from './lib/GBase.vue';
import GWrap from './lib/GWrap.vue';
import { InstalledGeneric } from './lib/derived';
import WGlobal from './lib/WGlobal.vue';
import WU from './lib/WU.vue';
import WConst from './lib/WConst.vue';
import WLocal from './lib/WLocal.vue';
import WScripts from './lib/WScripts.vue';
import WFunction from './lib/WFunction.vue';
import WWritten from './lib/WWritten.vue';
import GIs from './lib/GIs.vue';
function onClick(_e: MouseEvent) {}
</script>
<template>
	<WImport label="x" size="sm" type="submit" @click="onClick" />
	<!-- @vue-expect-error -->
	<WImport :size="1" />
	<!-- @vue-expect-error -->
	<WImport :type="1" />
	<!-- @vue-expect-error -->
	<WImport nope="x" />
	<WImport2 label2="x" size="sm" type="submit" />
	<!-- @vue-expect-error -->
	<WImport2 :disabled="{}" />
	<!-- @vue-expect-error -->
	<WImport2 :size="1" />
	<WEl type="submit" />
	<!-- @vue-expect-error -->
	<WEl :type="1" />
	<!-- @vue-expect-error -->
	<WEl nope="x" />
	<WIs href="x" />
	<!-- @vue-expect-error -->
	<WIs nope="x" />
	<WIsComp to="/" />
	<!-- @vue-expect-error -->
	<WIsComp anything="x" />
	<WGeneric :selected="'a'" />
	<!-- @vue-expect-error -->
	<WGeneric :selected="1" />
	<GWrap :items="[1]" :selected="2" />
	<!-- @vue-expect-error -->
	<GWrap :items="[1]" :selected="'x'" />
	<!-- @vue-expect-error -->
	<GWrap :items="[1]" nope="x" />
	<GBase :items="[1]" id="a" />
	<!-- @vue-expect-error -->
	<GBase :items="[1]" :id="{}" />
	<InstalledGeneric :items="[1]" :selected="2" />
	<!-- @vue-expect-error -->
	<InstalledGeneric :items="[1]" :selected="'x'" />
	<WGlobal size="sm" />
	<!-- @vue-expect-error -->
	<WGlobal :size="1" />
	<WU size="sm" />
	<!-- @vue-expect-error -->
	<WU :size="1" />
	<WConst size="sm" />
	<!-- @vue-expect-error -->
	<WConst :size="1" />
	<!-- @vue-expect-error -->
	<WLocal :size="1" />
	<WScripts size="sm" />
	<!-- @vue-expect-error -->
	<WScripts :size="1" />
	<WFunction label="x" size="sm" anything="x" />
	<!-- @vue-expect-error -->
	<WFunction :size="1" />
	<WWritten label="x" label2="x" type="reset" :foo-bar="2" :disabled="true" />
	<WWritten :fooBar="2" />
	<!-- @vue-expect-error -->
	<WWritten :type="1" />
	<!-- @vue-expect-error -->
	<WWritten foo-bar="x" />
	<!-- @vue-expect-error -->
	<WWritten nope="x" />
	<GIs as="a" href="x" />
	<GIs as="button" type="submit" />
	<!-- @vue-expect-error -->
	<GIs as="button" href="x" />
	<!-- @vue-expect-error -->
	<GIs as="a" :href="1" />
</template>
