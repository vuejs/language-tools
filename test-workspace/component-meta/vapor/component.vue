<script setup vapor lang="ts">
defineProps<{ msg: string; count?: number }>();
defineEmits<{ ping: [n: number] }>();
defineModel<string>('val');
defineSlots<{ default(p: { x: number }): any }>();
defineExpose({ focus() {} });
</script>
