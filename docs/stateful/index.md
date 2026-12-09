---
title: 有状态负载在 Kubernetes 上
---

# 有状态负载在 Kubernetes 上

这是一组技术文章的合集，主题只有一个：**有状态负载在共享 Kubernetes 集群上的放置、变更、隔离与弹性**。

每篇都从"问题与约束"写起：先看 Kubernetes 原生提供了什么、缺什么，再谈可行解法和它们的能力边界——**尤其是解法在哪儿失效**。

## 核心矛盾

Kubernetes 的调度与运维抽象是为无状态负载设计的：管理 Pod、节点和资源对象，用 readiness 探针判断"能不能用"，用 PDB 判断"一次能停几个"，用 reconciliation 收敛到期望状态。

数据库和分布式中间件不是这么工作的。它们维护的是**角色关系、成员集合和协议不变式**：谁是 primary、谁有投票权、成员集合是否满足 quorum、成员变更是否串行。这些概念在 Kubernetes 的对象模型里没有对应物。

于是出现这样的错位：每一个动作单独看都合规——"一次只重启一个 Pod"满足 PDB，"单个节点排空"满足驱逐条件——叠在一起却击穿了 quorum。问题不在某个参数配错了，而在于**控制面看不见底层系统的真实约束**。

## 已发布

- [Quorum 与角色感知的变更与中断](./quorum-role-aware.md) —— 滚动升级、节点排空、并发运维如何依次击穿 quorum，以及 KubeBlocks 是怎么把这部分语义引入控制面的。
- **专题连载：重状态系统的沙箱化（[dbfork](https://github.com/XiRanZhang/dbfork)）**
  - [（一）从控制论、波普尔哲学到 AI 裸连生产库的 4 大陷阱](./sandbox/01-philosophy-and-mcp-traps.md) —— 为什么光有 MCP 直连生产从库仍然会引发 Buffer Pool 洗劫与 MDL 锁传染雪崩，以及三大技术路线的得失对比。
  - [（二）时空折叠：如何用块级 CoW 与零恢复预烘焙在 1 秒内克隆大库](./sandbox/02-storage-cow-and-instant-boot.md) —— 剖析 OverlayFS 在 MySQL 大表上的 `copy_up` 陷阱，用 `XFS Reflink` / `APFS` + `Clean Shutdown` 预烘焙把数十分钟恢复压缩到毫秒级。
  - [（三）同构与欺骗：512MB 小沙箱如何 100% 复刻 64GB 生产库的执行计划](./sandbox/03-cbo-equivalence-and-logical-io-judge.md) —— 揭秘 MySQL 8.0 `mysql.engine_cost` 动态缓存代价与 PG `effective_cache_size`，用逻辑读页数（`Innodb_buffer_pool_read_requests`）与 `CRC32` 异或哈希打造硬件无关的审判器。
  - [（四）深水区突围：并发锁仿真、时间漂移与 5 条通用设计公理](./sandbox/04-deep-waters-and-5-design-axioms.md) —— 解决背景并发锁冲突、`SESSION timestamp` 时间窗口平移、写放大配额熔断，并提炼出 5 条通用系统设计公理。
- [fs.aio-max-nr 耗尽：MySQL 实例初始化失败](./cases/aio-max-nr.md) —— 节点级内核配额被现有实例占满，新实例在 `io_setup()` 上确定性失败；CPU 和内存还有余量也救不了。
- [内核 OOM Killer：MySQL 实例起不来](./cases/oom-killer.md) —— 启动峰值打穿 cgroup 上限，崩溃恢复又把内存需求推高，形成重启闭环。
- [XtraBackup 8.0 热备为什么全程持锁](./cases/xtrabackup-backup-lock-replica-lag.md) —— backup lock 只挡 DDL，但备份跑在从库时，一条 DDL 的等待会被提交顺序放大成整段复制延迟。
- [Seconds_Behind_Master 为 0，从库却落后 6GB](./cases/replica-lag-false-zero-sbm.md) —— 它测的是 SQL 线程相对已收到 relay log 的延迟；IO 线程跨地域拉不动 binlog 时，延迟指标会稳定显示 0。

## 计划中

- 数据重力感知的放置与重平衡
- QoS 与性能隔离
- 原地扩缩与性能绑定的冲突
- 弹性扩缩与 Serverless

## 阅读约定

- 涉及具体项目的部分，描述基于**公开架构**。KubeBlocks 等版本演进较快，落地前请对照在用版本核对。
- 结论会明确区分「机制已具备」「需要额外编排」「当前仍缺」三类，避免把"配置能跑通"当成"语义已闭环"。
- 每篇末尾给出该主题的能力边界与仍待补齐项，可直接作为选型或提 KEP 的输入。

## 关于准确性

内容在 GitHub 上公开演进。如果某处描述与你手上的版本不一致，欢迎直接[提 Issue 或 PR](https://github.com/XiRanZhang)，这比让错误留着更有价值。
