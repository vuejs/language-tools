<script setup lang="ts">
defineProps<{
	/**
	 * See {@link Array}, {@link https://vuejs.org the guide} and {@linkcode save}.
	 *
	 * Second paragraph.
	 * @param id the id
	 * @throws {Error} without one
	 * @see Array for more
	 * @deprecated
	 */
	save: string;
}>();
defineEmits<{
	/**
	 * See {@link Array}, {@link https://vuejs.org the guide} and {@linkcode save}.
	 *
	 * Second paragraph.
	 * @param id the id
	 * @throws {Error} without one
	 * @see Array for more
	 * @deprecated
	 */
	(e: 'save', id: number): void;
}>();
</script>
