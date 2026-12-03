<template>
	<p>{{ message }}</p>
	<p>{{ count + 1 }} of {{ total }}</p>
	<p>{{ ok ? 'yes' : 'no' }}</p>
	<p>{{ items.map(item => item.name).join(', ') }}</p>
	<p>
		{{
			message
				.split('')
				.reverse()
				.join('')
		}}
	</p>
</template>
