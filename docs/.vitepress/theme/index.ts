// 自定义主题入口：继承默认主题，做两件事——
// 1. 404 重定向：旧栏目 URL（gh-ost 并入 mysql、两篇 MySQL 案例迁出 stateful/cases）
//    借 GitHub Pages 的 404.html fallback 做客户端跳转。放在 enhanceApp 而不是
//    docs/404.md 的 <script setup> 里，是因为客户端路由对未知路径挂载的是主题
//    NotFound 组件，404.md 的 setup() 不会执行；enhanceApp 在任何路由渲染前运行。
// 2. 自定义 NotFound 页：见 NotFound.vue（包装默认 Layout 的 #not-found 插槽）。

import DefaultTheme from 'vitepress/theme'
import NotFound from './NotFound.vue'
import type { Theme } from 'vitepress'

// cleanUrls 模式下 .html 与 /index 后缀、尾斜杠先归一化再查表
const REDIRECTS: Record<string, string> = {
  '/gh-ost': '/mysql/',
  '/gh-ost/gh-ost-principles-and-source': '/mysql/gh-ost-principles-and-source',
  '/gh-ost/gh-ost-unique-index-data-loss': '/mysql/gh-ost-unique-index-data-loss',
  '/gh-ost/gh-ost-critical-load-connection-spike': '/mysql/gh-ost-critical-load-connection-spike',
  '/gh-ost/goinception-718-ghost-pipe-deadlock': '/mysql/goinception-718-ghost-pipe-deadlock',
  '/gh-ost/goinception-720-backup-thread-id': '/mysql/goinception-720-backup-thread-id',
  '/gh-ost/count-distinct-shard-merge': '/mysql/count-distinct-shard-merge',
  '/stateful/cases/xtrabackup-backup-lock-replica-lag': '/mysql/xtrabackup-backup-lock-replica-lag',
  '/stateful/cases/replica-lag-false-zero-sbm': '/mysql/replica-lag-false-zero-sbm',
  // 根级页面带尾斜杠在 GH Pages 上没有对应目录（无 about/index.html），
  // 会落到 404 fallback；归一到无尾斜杠的真实文件
  '/about/': '/about'
}

export default {
  extends: DefaultTheme,
  Layout: NotFound,
  enhanceApp({ router }) {
    if (typeof window === 'undefined') return

    const path =
      window.location.pathname
        .replace(/\.html$/, '')
        .replace(/\/index$/, '')
        .replace(/\/+$/, '') || '/'
    const target = REDIRECTS[path]
    if (target) {
      // 保留 query/hash（VitePress 本地搜索用 query 做高亮）
      window.location.replace(target + window.location.search + window.location.hash)
      return
    }

    if (router) {
      router.onBeforeRouteChange = (to) => {
        // 站内跳到旧路径（理论上不会发生，防一手）
        const cleanTo = to.replace(/\.html$/, '').replace(/\/+$/, '')
        if (REDIRECTS[cleanTo]) {
          window.location.replace(REDIRECTS[cleanTo])
          return false
        }
        return true
      }
    }
  }
} satisfies Theme
