<script setup lang="ts">
defineProps<{ nested?: boolean }>();
</script>

<template>
	<div>
		<Dynamic v-if="nested">
			<template v-for="(_, name) in $slots" #[name]="props">
				<slot :name="name" v-bind="props" />
			</template>
		</Dynamic>
		<slot v-else :id="1" />
	</div>
</template>
