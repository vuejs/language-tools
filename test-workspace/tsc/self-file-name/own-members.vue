<script setup lang="ts">
import { exactType } from '../shared';
import OwnEl from './own-el.vue';
import OwnRefExposed from './own-ref-exposed.vue';
import OwnRefs from './own-refs.vue';

// neither has the members of itself
declare const el: InstanceType<typeof OwnEl>;
exactType(el.$el, {} as HTMLAnchorElement);
declare const refs: InstanceType<typeof OwnRefs>;
exactType(refs.$refs.link, {} as HTMLAnchorElement);
declare const exposed: InstanceType<typeof OwnRefExposed>;
exactType(exposed.link, {} as HTMLAnchorElement | null);
</script>
