<script lang="ts">
import { defineComponent } from 'vue';

export const Named = defineComponent({ name: 'Named' });
export const Unnamed = defineComponent({});
export const Quoted = defineComponent({ 'name': 'Quoted' });

export default { name: 'ScriptComponent' };
</script>

<script setup lang="ts">
defineOptions({ name: 'SetupComponent' });
</script>
