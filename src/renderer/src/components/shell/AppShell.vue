<script setup lang="ts">
import TopBar from './TopBar.vue'
// B59：UToastProvider / UConfirmProvider 已上移 App.vue 根层——去壳路由
// （/snippets 等）不挂本组件，留在这里会让确认弹窗与 toast 在模块页消失
</script>

<template>
  <div class="FrondAppShell ray-canvas h-screen flex flex-col">
    <TopBar />
    <!-- Raycast 化：无左侧菜单栏，命令栏 + 全屏画布 -->
    <main class="app-scroll flex-1 min-w-0 overflow-auto">
      <slot />
    </main>
  </div>
</template>
