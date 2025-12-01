<script setup lang="ts">
    import { useRouter, useRoute } from 'vue-router'

    import { computed } from 'vue'

    const router = useRouter()
    const route = useRoute()

    const goScan = () => router.push('/')
    const goOverview = () => router.push('/overview')

    const activeClass = (target: string) =>
    `btn btn-lg ${route.path === target ? 'btn-primary' : 'btn-outline-primary'}`
</script>

<template>
    <header>
        <button type="button" :class="activeClass('/')" @click="goScan">Scan</button>
        <button type="button" :class="activeClass('/overview')" @click="goOverview">Overview</button>
    </header>
</template>

<style scoped>
header{
    display: flex;
    gap: 50px;
    padding: 20px;
}

.btn{
    min-width: 60px;
}
</style>