<script setup>
    import { ref, onMounted } from 'vue'

    const scan1 = ref('')
    const scan2 = ref('')

    const firstInput = ref(null)
    const secondInput = ref(null)

    onMounted(() => {
    firstInput.value?.focus()
    })


    const focusSecond = () => {
    secondInput.value?.focus()
    }


    const handleDone = () => {
    console.log('scan1 =', scan1.value)
    console.log('scan2 =', scan2.value)
    scan1.value = ''
    scan2.value = ''
    firstInput.value?.focus()
    }
</script>

<template>
    <div class="container">
      <h1 class="mb-3">Сканер-форма</h1>
  
      <div class="field-wrapper">
        <p>EAN</p>
        <input
        ref="firstInput"
        v-model="scan1"
        type="text"
        class="form-control mb-3"
        placeholder="EAN"
        autocomplete="off"
        @keyup.enter="focusSecond"
      />
      </div>

  
    <div class="field-wrapper">
        <p>Box</p>
        <input
        ref="secondInput"
        v-model="scan2"
        type="text"
        class="form-control mb-3"
        placeholder="Box"
        autocomplete="off"
        @keyup.enter="handleDone"
        />
    </div>
  
        <pre class="mt-3">
            EAN: {{ scan1 }}
            Box number: {{ scan2 }}
        </pre>
    <button class="btn btn-primary" @click="handleDone">Coinfirm</button>
    </div>
</template>
  


<style scoped>
    .container{
        color: white;
    }
    .field-wrapper{
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 10px;
    }
    .field-wrapper p{
        font-size: 1.2rem;
        width: 50px;
        font-weight: bold;
    }
</style>