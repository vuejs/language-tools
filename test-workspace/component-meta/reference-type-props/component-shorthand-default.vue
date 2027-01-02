<script lang="ts">
const label = 'Hello';
const count = 1;
const items = () => ['item'];
const __typename = 'User';
const ___triple = 3;
</script>

<script setup lang="ts">
withDefaults(
	defineProps<{
		label?: string;
		count?: number;
		items?: string[];
		__typename?: string;
		___triple?: number;
	}>(),
	{
		// Display label
		label,
		/** Initial count */
		count,
		items,
		__typename,
		___triple,
	},
);
</script>
