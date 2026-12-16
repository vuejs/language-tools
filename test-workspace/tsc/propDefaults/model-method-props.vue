<script setup lang="ts">
defineModel<Promise<string>>('delayed', {
	async /* default factory */ default(props) {
		return props.foo;
	},
});
defineProps<{ foo: string }>();
defineModel<string>('bar', {
	default(props): string {
		return props.foo;
	},
});
</script>
