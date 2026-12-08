<script setup vapor lang="ts">
defineProps<{ msg: string }>();
defineEmits<{ ping: [n: number] }>();
defineSlots<{ default(p: { x: number }): any; title?(p: { y: string }): unknown }>();
defineExpose({ focus() {} });
</script>
