<!-- 自定义 NotFound：默认主题 Layout 有 #not-found 插槽（kebab-case），
     未匹配路由时渲染该插槽，fallback 是默认的 PAGE NOT FOUND 页。 -->
<template>
  <Layout>
    <template #not-found>
      <div class="not-found">
        <p class="title">404</p>
        <p class="hint">页面不存在——可能是在 2026-12 栏目重组时移动了位置。</p>
        <p class="actions">
          去 <a href="/mysql/">MySQL 运维与中间件</a> 或
          <a href="/stateful/">有状态负载</a> 栏目看看，或回到 <a href="/">首页</a>。
        </p>
      </div>
    </template>
  </Layout>
</template>

<script setup>
import DefaultTheme from 'vitepress/theme'
const Layout = DefaultTheme.Layout
</script>

<style scoped>
.not-found {
  padding: 6rem 1.5rem 4rem;
  max-width: 42rem;
  margin: 0 auto;
  text-align: center;
}
.title {
  font-size: 3rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  margin-bottom: 0.75rem;
}
.hint {
  color: var(--vp-c-text-2);
  margin-bottom: 1.5rem;
}
</style>
