<script lang="ts">
const base = {
	emits: {
		/** Fired on save. */
		save: (id: number) => id > 0,
	},
};

export default { name: 'SpreadOptions', ...base };
</script>

<script setup lang="ts" generic="T">
defineProps<{ items: T[] }>();
</script>
