<script setup lang="ts" generic="T">
defineProps<{ items: T[] }>();
defineSlots<{
	/**
	 * One row.
	 * @since 1.0
	 */
	row(props: { item: T }): any;
	footer?(): any;
}>();
</script>
