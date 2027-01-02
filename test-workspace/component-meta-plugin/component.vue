<script setup lang="ts">
withDefaults(defineProps<{ foo?: number; bar?: string }>(), { foo: 2 });
</script>
