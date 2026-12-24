<script setup lang="ts">
import RenderProof from './RenderProof.vue'
import Studio from './book/Studio.vue'
const proof = new globalThis.URLSearchParams(globalThis.location.search).has('render')
</script>

<template>
  <RenderProof v-if="proof" />
  <Studio v-else />
</template>
