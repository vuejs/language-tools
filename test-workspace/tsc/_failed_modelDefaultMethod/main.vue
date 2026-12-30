<script setup lang="ts">
defineProps<{ foo: string }>();

// A default that is a method is checked as one that is a function.
defineModel<number>('function', {
	default: props => props.foo,
});
defineModel<number>('method', {
	default(props) {
		return props.foo;
	},
});
defineModel<number>('quoted', {
	'default'(props) {
		return props.foo;
	},
});
defineModel<number>('right', {
	default(props) {
		return props.foo.length;
	},
});
</script>
