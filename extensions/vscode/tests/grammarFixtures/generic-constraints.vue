<script setup lang="ts" generic="T extends Record<string, string>, V extends Map<T, string>">
defineProps<{ value: T; map: V }>();
</script>
