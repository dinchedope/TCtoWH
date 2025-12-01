// src/router/index.ts
import { createRouter, createWebHashHistory } from 'vue-router'
import Sheet from '../components/Sheet.vue'
import Scan from '../components/Scan.vue'


const router = createRouter({
  history: createWebHashHistory(),
  routes:[
    { path: '/', component: Scan},
    { path: '/overview', component: Sheet},
  ]
})

export default router