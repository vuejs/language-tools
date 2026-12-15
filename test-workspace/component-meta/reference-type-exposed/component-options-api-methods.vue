<script lang="ts">
import { defineComponent } from 'vue';

declare module 'vue' {
  interface ComponentCustomProperties {
    $translate: (key: string) => string;
  }
}

export default defineComponent({
  data() {
    return {
      counter: 0
    };
  },
  methods: {
    /** Resets the counter to zero */
    reset() {
      (this as any).counter = 0;
    },
    add: function () {
      (this as any).counter += 1;
    },
    log: () => {},
  }
})
</script>
