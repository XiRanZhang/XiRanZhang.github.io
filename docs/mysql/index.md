---
title: MySQL 运维与中间件
editLink: false
---

# MySQL 运维与中间件

这个栏目围绕同一条链路：**MySQL 的在线变更、备份复制、以及挡在业务与分片之间的 SQL 中间件**。前面是对机制与原理的拆解，后面是在生产上踩过的坑——每篇都按「现象 → 定位 → 根因 → 取舍」写，而不是罗列参数。

四个主题正好构成一条 SQL 的生命周期：业务 SQL 先经分库分表中间件路由改写，变更 SQL 走在线 DDL 工具执行，变更平台负责调用、解析与校验，实例层面则依赖备份与复制的正确性——好几个问题恰恰出在这些环节的接缝上。

## 在线改表（gh-ost）

- [gh-ost 原理及源码解析](./gh-ost-principles-and-source.md) —— 从改表流程、三种执行模式，到 row-copy／binlog 回放的顺序无关性证明，最后用 8 个阶段拆解原子表交换（cut-over）算法及其失败场景。
- [gh-ost 加唯一索引为什么会静默丢数据](./gh-ost-unique-index-data-loss.md) —— 一次"成功"的迁移把 7 行变成 2 行。拆开 ALTER、行拷贝、binlog 回放三步，说明数据在哪一步丢的，以及上游争论六年后才给出的修复为什么默认关闭。
- [gh-ost DROP 旧表后连接数暴涨：一次 critical-load 误判的根因分析](./gh-ost-critical-load-connection-spike.md) —— cut-over 收尾窗口里的瞬时尖峰，被每秒一次的瞬时采样判定成持续过载。

## 变更平台（goInception）

- [gh-ost 管道死锁：一次 3 行修复背后的定位过程](./goinception-718-ghost-pipe-deadlock.md) —— `session/osc.go`，+3 −6。从 `strace` 推到"把逻辑完成误当成进程结束"，以及顺带发现的第二个静默 bug。
- [备份校验的线程号错配：把亚毫秒竞态变成确定性复现](./goinception-720-backup-thread-id.md) —— 5 个文件，+632 −2（其中 520 行是测试）。身份取自另一条连接，以及怎么用连接池的 LIFO 语义把"间歇性"变成构造保证。

## 分库分表中间件（Gaea）

- [COUNT(DISTINCT) 跨分片聚合错误与 JOIN 改写事故](./count-distinct-shard-merge.md) —— 各分片局部计数直接相加，结果虚大 20 多倍；修复的改写又在 JOIN 上踩了 AST 形状假设的雷。聚合可分解性、多趟改写管线的形状契约、特性交叉项的测试盲区。

## 备份与复制

- [XtraBackup 8.0 热备为什么全程持锁](./xtrabackup-backup-lock-replica-lag.md) —— backup lock 只挡 DDL，但备份跑在从库时，一条 DDL 的等待会被提交顺序放大成整段复制延迟。
- [Seconds_Behind_Master 为 0，从库却落后 6GB](./replica-lag-false-zero-sbm.md) —— 它测的是 SQL 线程相对已收到 relay log 的延迟；IO 线程跨地域拉不动 binlog 时，延迟指标会稳定显示 0。

## 贡献索引

下面这张表由 GitHub Actions 每周拉取 API 自动生成，**只显示真实存在的提交记录**——复盘可以讲故事，索引不行。

<!-- @include: ./_contributions.md -->
