<script setup lang="ts">
import WImport from './lib/WImport.vue';
import WImport2 from './lib/WImport2.vue';
import WEl from './lib/WEl.vue';
import WIs from './lib/WIs.vue';
import WIsComp from './lib/WIsComp.vue';
import WGeneric from './lib/WGeneric.vue';
import GWrap from './lib/GWrap.vue';
import WGlobal from './lib/WGlobal.vue';
import WU from './lib/WU.vue';
import WConst from './lib/WConst.vue';
import WLocal from './lib/WLocal.vue';
import WScripts from './lib/WScripts.vue';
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
</template>
