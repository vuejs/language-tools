<script setup lang="ts">
import { ExportsOptions } from './ExportsOptions.vue';
import { ExportsOptionsSlots } from './ExportsOptionsSlots.vue';
import ExportsScript, { ExportsScript as NamedExportsScript } from './ExportsScript.vue';
import NamedDefault, { NamedExport, SecondExport } from './NamedExport.vue';
import NoDefaultDefault, { NoDefault } from './NoDefault.vue';
</script>

<template>
	<ExportsScript />
	<NamedExportsScript />
	<ExportsOptions msg="a" />
	<!-- @vue-expect-error the named export of a component of options has its props -->
	<ExportsOptions :msg="1" />
	<ExportsOptionsSlots msg="a">
		<template #default="{ n }">
			{{ n.toFixed() }}
			<!-- @vue-expect-error and the slots of its template, where its own code reads the slots -->
			<i :title="n" />
		</template>
	</ExportsOptionsSlots>
	<NamedDefault />
	<NamedExport />
	<SecondExport />
	<NoDefaultDefault />
	<NoDefault />
</template>
