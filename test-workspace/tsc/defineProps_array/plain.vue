<script setup lang="ts">
import { exactType } from '../shared';

const props = defineProps(['fooBar', 'foo-baz']);
exactType(props, {} as { readonly fooBar?: any; readonly 'foo-baz'?: any });
</script>
