<script lang="ts">
export const name = 'x';
</script>

<script setup lang="ts">
withDefaults(defineProps<{ foo?: number; bar?: string }>(), { foo: 1 });
defineModel<number>({ default: 3 });
</script>
