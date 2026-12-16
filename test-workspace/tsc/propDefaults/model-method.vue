<script setup lang="ts">
defineModel<number>({
	default(props) {
		return Number(props.seed ?? 1);
	},
});
defineModel<number>('destructured', {
	default({ seed }) {
		return Number(seed ?? 1);
	},
});
defineModel<() => void>('fn', { default() { return () => {}; } });
</script>
