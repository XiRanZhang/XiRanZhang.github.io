import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'zh-CN',
  title: 'XiRanZhang',
  description: '云原生、分布式数据库与有状态工作负载的调度与运维笔记',

  // 发布到 https://xiranzhang.github.io/ （仓库名 XiRanZhang.github.io）时用 '/'
  // 若改为项目仓库（如 blog），需同步改为 '/blog/'
  base: '/',

  cleanUrls: true,
  lastUpdated: true,

  // `_` 前缀的文件是「被 @include 的片段」，不应生成独立页面
  // （否则 docs/gh-ost/_contributions.md 会变成一个只有表格的孤儿路由，并被搜索引擎收录）
  srcExclude: ['**/_*.md'],

  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    ['meta', { name: 'author', content: 'XiRanZhang' }],
  ],

  markdown: {
    lineNumbers: true,
  },

  themeConfig: {
    nav: [
      { text: '有状态负载', link: '/stateful/' },
      { text: 'MySQL', link: '/mysql/' },
      { text: '关于', link: '/about/' },
    ],

    sidebar: {
      '/stateful/': [
        {
          text: '有状态负载在 Kubernetes 上',
          items: [
            { text: '主题与文章列表', link: '/stateful/' },
            { text: 'Quorum 与角色感知的变更与中断', link: '/stateful/quorum-role-aware' },
            {
              text: '重状态系统的沙箱化（dbfork）',
              items: [
                { text: '（一）从控制论、波普尔哲学到 MCP 四大陷阱', link: '/stateful/sandbox/01-philosophy-and-mcp-traps' },
                { text: '（二）时空折叠：块级 CoW 与零恢复 1 秒克隆', link: '/stateful/sandbox/02-storage-cow-and-instant-boot' },
                { text: '（三）同构与欺骗：小沙箱复刻生产执行计划', link: '/stateful/sandbox/03-cbo-equivalence-and-logical-io-judge' },
                { text: '（四）深水区突围与 5 条通用系统设计公理', link: '/stateful/sandbox/04-deep-waters-and-5-design-axioms' },
              ],
            },
            {
              text: '故障案例（节点与内核）',
              items: [
                { text: 'fs.aio-max-nr 耗尽导致实例初始化失败', link: '/stateful/cases/aio-max-nr' },
                { text: '内核 OOM Killer 导致实例起不来', link: '/stateful/cases/oom-killer' },
              ],
            },
          ],
        },
      ],
      '/mysql/': [
        {
          text: 'MySQL 运维与中间件',
          items: [
            { text: '总览与贡献索引', link: '/mysql/' },
            {
              text: '在线改表（gh-ost）',
              items: [
                { text: '原理及源码解析', link: '/mysql/gh-ost-principles-and-source' },
                { text: '加唯一索引为什么会静默丢数据', link: '/mysql/gh-ost-unique-index-data-loss' },
                { text: 'DROP 旧表后连接数暴涨', link: '/mysql/gh-ost-critical-load-connection-spike' },
              ],
            },
            {
              text: '变更平台（goInception）',
              items: [
                { text: '复盘 · 管道死锁（#718）', link: '/mysql/goinception-718-ghost-pipe-deadlock' },
                { text: '复盘 · 线程号错配（#720）', link: '/mysql/goinception-720-backup-thread-id' },
              ],
            },
            {
              text: '分库分表中间件（Gaea）',
              items: [
                { text: 'COUNT(DISTINCT) 跨分片聚合与 JOIN 改写事故', link: '/mysql/count-distinct-shard-merge' },
              ],
            },
            {
              text: '备份与复制',
              items: [
                { text: 'XtraBackup backup lock 导致从库延迟', link: '/mysql/xtrabackup-backup-lock-replica-lag' },
                { text: 'Seconds_Behind_Master 假 0 与跨地域追 binlog', link: '/mysql/replica-lag-false-zero-sbm' },
              ],
            },
          ],
        },
      ],
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/XiRanZhang' },
    ],

    outline: { level: [2, 3], label: '本页目录' },

    search: {
      provider: 'local',
      options: {
        translations: {
          button: { buttonText: '搜索', buttonAriaLabel: '搜索' },
          modal: {
            displayDetails: '显示详情',
            resetButtonTitle: '清除查询',
            noResultsText: '没有找到相关结果',
            footer: {
              selectText: '选择',
              navigateText: '切换',
              closeText: '关闭',
            },
          },
        },
      },
    },

    editLink: {
      pattern: 'https://github.com/XiRanZhang/XiRanZhang.github.io/edit/main/docs/:path',
      text: '在 GitHub 上编辑此页',
    },

    docFooter: { prev: '上一节', next: '下一节' },
    returnToTopLabel: '回到顶部',
    sidebarMenuLabel: '目录',
    darkModeSwitchLabel: '主题',
    lightModeSwitchLabel: '主题',
    externalLinkIcon: true,

    footer: {
      message: '内容采用 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer">CC BY-NC-SA 4.0</a> 许可协议',
      copyright: 'Copyright © 2026 XiRanZhang',
    },
  },
})
