<script setup lang="ts" generic="T">
withDefaults(defineProps<{ foo?: number; bar?: T }>(), { foo: 2 });
</script>
