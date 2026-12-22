<script setup lang="ts">
withDefaults(defineProps<{ fn?: () => number; list?: string[]; either?: (() => string[]) | string[] }>(), {
	fn: () => 1,
	list: () => [],
	either: () => [],
});
defineModel<() => number>({ default: () => 1 });
</script>
