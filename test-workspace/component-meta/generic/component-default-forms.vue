<script lang="ts">
const size = 3;
</script>

<script setup lang="ts" generic="T extends string">
withDefaults(
	defineProps<{
		plain?: T;
		list?: T[];
		'foo-bar'?: number[];
		size?: number;
		method?: () => number;
		required: T;
	}>(),
	{
		list: () => [],
		'foo-bar': () => [2],
		size: size,
		method() {
			return () => 1;
		},
	},
);
defineModel<string[]>('names', { default: () => [] });
defineModel<T>('kind');
</script>
