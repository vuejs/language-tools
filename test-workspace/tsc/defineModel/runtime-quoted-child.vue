<script setup lang="ts">
import { exactType } from '../shared';

const size = defineModel('size', { type: String, "required": true });

exactType(size.value, {} as string);
</script>
