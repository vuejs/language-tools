<script setup lang="ts">
const label = 'Hello';
withDefaults(
	defineProps<{
		label?: string;
		explicit?: string;
		method?: number[];
		arrow?: number[];
		'foo-bar'?: number;
	}>(),
	({
		label,
		explicit: label,
		method() {
			return [1];
		},
		arrow: () => [2],
		'foo-bar': 3,
	} as const),
);
</script>
