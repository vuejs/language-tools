<script setup vapor lang="ts">
defineProps<{ msg: string }>();
defineEmits<{ ping: [n: number] }>();
defineSlots<{ default(p: { x: number }): any }>();
defineExpose({ focus() {} });
</script>
