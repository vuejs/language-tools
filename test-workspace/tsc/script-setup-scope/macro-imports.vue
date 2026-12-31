<script lang="ts">
import { defineEmits, defineExpose, defineModel, defineOptions, defineProps, defineSlots, withDefaults } from 'vue';
</script>

<script setup lang="ts">
withDefaults(defineProps<{ foo?: string }>(), { foo: '' });
defineEmits<{ bar: [] }>();
defineModel<string>();
defineSlots<{ default(): any }>();
defineExpose({ baz: 1 });
defineOptions({ name: 'Comp' });
</script>
