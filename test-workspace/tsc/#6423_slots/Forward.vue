<template vapor>
	<div>
		<slot name="title" />
		<template v-for="(_, name) in $slots">
			<slot :name="name" />
		</template>
	</div>
</template>
