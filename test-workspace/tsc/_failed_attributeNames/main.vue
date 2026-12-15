<script setup lang="ts">
import Camel from '../attributeNames/camel.vue';
import CamelFragment from '../attributeNames/camel-fragment.vue';
import CamelRequired from '../attributeNames/camel-required.vue';
import Fragment from '../attributeNames/fragment.vue';
import Kebab from '../attributeNames/kebab.vue';
import None from '../attributeNames/none.vue';
import OverNone from '../attributeNames/over-none.vue';
</script>

<template>
	<!-- a wrong value is reported at the attribute, whichever form the component declares -->
	<Camel :aria-label="1" />
	<CamelFragment :aria-label="1" />
	<CamelRequired :aria-label="1" />
	<Kebab :aria-label="1" />
	<Kebab :ariaLabel="1" />
	<None :aria-label="{}" />
	<OverNone :aria-label="{}" />
	<OverNone :type="1" />
	<!-- a name that nothing takes is reported as written -->
	<None foo-bar="x" />
	<Fragment aria-label="x" />
	<Fragment role="img" />
</template>
