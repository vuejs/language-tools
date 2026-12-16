<script setup>
defineEmits({
	/**
	 * Fired on save.
	 * @since v1.0.0
	 */
	save: id => typeof id === 'number',
	/** Fired on close. */
	close: null,
});
</script>
