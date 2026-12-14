<script setup>
import { createUserEntityService } from '@faehq/core'
import { useUser } from '@faehq/vue'

const { data: initial } = await useAsyncData('first', () => createUserEntityService().fetch('1'))
const id = ref(null)
const ready = ref(false)
onMounted(() => { ready.value = true })
const state = useUser(id)
</script>

<template>
  <main :data-ready="ready">
    <output>{{ id ? state.data?.name ?? state.status : initial.name }}</output>
    <button @click="id = '2'">Next</button>
    <button @click="id = 'missing'">Missing</button>
    <button @click="id = null">Reset</button>
  </main>
</template>
