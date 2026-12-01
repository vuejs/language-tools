<template>
	<Comp>
		<template #default="{ value: counterValue }">{{ counterValue }}</template>
		<template v-if="ok" #header="props">{{ props.title }}</template>
		<template v-else-if="other" v-slot:footer="{ a, b }">{{ a + b }}</template>
		<template v-for="item in list" :key="item.id">{{ item }}</template>
	</Comp>
</template>
