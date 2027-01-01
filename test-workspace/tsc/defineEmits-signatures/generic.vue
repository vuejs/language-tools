<script setup lang="ts" generic="T extends 'a' | 'b'">
defineProps<{ type: T }>();
defineEmits<{
	<K extends 'a' | 'b'>(e: 'done', value: { type: K; list: K[] }): void;
	(e: 'closed'): void;
}>();
</script>
