<script setup lang="ts" generic="T">
defineProps<{ value: T }>();
defineEmits<{
	fooBar: [value: T];
}>();
</script>
