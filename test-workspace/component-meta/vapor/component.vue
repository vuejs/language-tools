<script setup vapor lang="ts">
defineProps<{ msg: string; count?: number }>();
defineEmits<{ ping: [n: number] }>();
defineModel<string>('val');
defineSlots<{ default(p: { x: number }): any; title?(p: { y: string }): unknown }>();
defineExpose({ focus() {} });
</script>
