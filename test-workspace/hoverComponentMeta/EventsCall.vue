<script setup lang="ts">
defineEmits<{
	(e: 'fooBar', id: number): void;
	(e: 'one' | 'two'): void;
}>();
</script>
