<script lang="ts">
export default { name: 'ScriptComponent' };
</script>

<script setup lang="ts" generic="T">
defineProps<{ value: T }>();
</script>
