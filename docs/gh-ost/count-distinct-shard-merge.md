---
title: 分库分表中间件 COUNT(DISTINCT) 跨分片聚合错误：一次修 bug 引发的线上故障
date: 2026-12-18
---

# 分库分表中间件 COUNT(DISTINCT) 跨分片聚合错误：一次修 bug 引发的线上故障

::: warning 一句话结论
分库分表中间件对 `COUNT(DISTINCT col)` 做跨分片合并时，默认把各分片返回的局部计数**直接相加**。只要同一个值出现在多个分片里，求和结果就必然虚高——这是一类**静默错误**，返回值看着合理，实际可能偏离真实值几十倍。而修这个 bug 的过程中，我又在改写链路上埋了一个新雷，炸在了 JOIN 查询上。
:::

两个阶段，两个教训：第一阶段是**聚合语义跨越分布式边界时丢失**；第二阶段是**在一条多趟改写的管线中间插入一个新 handler，没有审计它下游所有消费者对 AST 形状的假设**。

> 背景：Gaea 是小米开源的分库分表 MySQL 中间件（[GitHub: XiaoMi/Gaea](https://github.com/XiaoMi/Gaea)），生产上我们跑的是内部版本，公开仓库是下游镜像，本文涉及的部分改动不在镜像里——引用的代码只以上游公开符号为界。

## 现象一：一张优惠券表的 count 大了 20 多倍

业务方报了一个数对不上的问题。同一组条件下：

```sql
-- 各分片本地执行，返回去重后的值，拼起来约 800 行 —— 结果可信
SELECT DISTINCT type_id FROM t_coupon WHERE stat = 'unused';

-- 64 个分片，返回 2 万多 —— 不可信
SELECT COUNT(DISTINCT type_id) FROM t_coupon WHERE stat = 'unused';
```

真实去重后的值是 900 上下。返回值偏离了 20 多倍，而且它约等于**各分片本地 distinct 计数之和**——这个数量关系直接指向了"**没有做全局去重**"。

用两个分片就能构造出最小复现：

```sql
-- shard-0: 值 {a, b, c}
-- shard-1: 值 {b, c, d}

SELECT COUNT(DISTINCT col) ...  -- 正确答案: 4 (a,b,c,d)
-- 中间件实际返回: 6 = 3 + 3 —— 两个分片的本地 distinct 数直接相加
```

`b` 和 `c` 被数了两遍。跨分片重复的值越多，结果偏离越大。

## 根因一：聚合语义在分布式边界上丢失

中间件的跨分片聚合发生在 `AggregateFuncCountMerger`。看它的合并逻辑（上游公开代码）：

```go
// proxy/plan/merge_result.go
func (a *AggregateFuncCountMerger) MergeTo(from, to ResultRow) error {
	valueToMerge, err := from.GetInt(idx)
	originValue, err := to.GetInt(idx)
	to.SetValue(idx, originValue+valueToMerge)  // 就是相加
	return nil
}
```

**对普通 `COUNT(*)`，相加是对的**——每行只会路由到一个分片，分片间计数天然不重叠。`SUM`、`MAX`、`MIN` 也都是"分而治之再合并"语义。

但 `DISTINCT` 的语义是"先去重、再计数"，去重的范围是**全量数据**，不是单个分片。各分片先做局部去重、中间件再把局部计数相加，等价于：

```text
Σ |distinct(Sᵢ)|  ≠  |distinct(⋃Sᵢ)|
```

中间件 merger 收到的只是每个分片的一个数字，**原始值集合在分片侧已经被 `COUNT` 吃掉了**——它连"想去重"的机会都没有。这类问题的本质：聚合函数的**可分解性**（decomposability）不同。

| 聚合 | 分片可分解 | 合并方式 |
| --- | --- | --- |
| `COUNT(*)` / `SUM` | <span style="white-space:nowrap">✅ 完全可分解</span> | 直接相加 |
| `MAX` / `MIN` | <span style="white-space:nowrap">✅ 完全可分解</span> | 取最值 |
| `COUNT(DISTINCT)` 等 distinct 聚合 | <span style="white-space:nowrap">❌ 不可分解</span> | 需要原始值集合 |
| `AVG` | <span style="white-space:nowrap">⚠️ 半可分解</span> | 需同时回传 sum 和 count |

`COUNT(DISTINCT)` 属于**代数聚合之外的多集聚合**（用数据库术语说是 distinct aggregates 问题），MapReduce 里对应的就是"需要 shuffle 全量 key 而不能只 shuffle 部分计数"的那一类。中间件当时对它无差别套用了相加逻辑。

## 修复：把"不可分解"变成"两阶段可分解"

思路是把聚合**拆成两个阶段**，让中间件能拿到原始值集合：

```sql
-- 原始 SQL
SELECT COUNT(DISTINCT type_id) FROM t_coupon WHERE stat='unused';

-- 改写后，下推到每个分片：
SELECT type_id FROM t_coupon WHERE stat='unused' GROUP BY type_id;
```

1. **改写**：把 `COUNT(DISTINCT col)` 展开成裸列 + `GROUP BY col`，让每个分片返回**本地去重后的原始值**（不是计数）；
2. **分片本地去重**：`GROUP BY` 在分片内完成，每个分片只返回几百个不同值，而不是上百万行明细；
3. **全局去重**：中间件复用现有的 `GROUP BY` 合并逻辑，跨分片合并同值的行；
4. **计数**：数一下去重后的行数，就是全局 distinct 数。

为什么不是简单地改写为 `SELECT col` 让中间件收全量行去重？在 64 分片的表上，一个条件可能命中几百万行明细——全拉回中间件去重，网络和内存都不可接受。让分片先做本地 `GROUP BY`，每片只回传几百个不同值，**传输量降 99% 以上**。这是标准的两阶段聚合（partial aggregate → final aggregate），和 ClickHouse、Presto 处理 `countDistinct` 的结构一致。

改动的位置在 `HandleSelectStmt` 的改写链上，新加一个 handler：

```go
// 多分片执行时，在 handleGroupBy 之前插入
if !p.isExecOnSingleNode() {
    if err := handleCountDistinct(p, stmt); err != nil {
        return fmt.Errorf("handle CountDistinct error: %v", err)
    }
    if err := handleGroupBy(p, stmt); err != nil { ... }
    ...
}
```

同时给两类**改写后必然算错**的场景主动报错，而不是静默返回错值：

- `COUNT(DISTINCT a), SUM(b)` —— 混合其他聚合：回退透传会落回 `AggregateFuncCountMerger` 的相加逻辑，重复值又被多数一遍；
- `SELECT b, COUNT(DISTINCT a) ... GROUP BY b` —— 各分片同组的局部 distinct 数相加，同样多算。

**"算不了就报错"优于"静默算错"**——这也是这个 MR 评审时反复拉锯的点，后面会再回到它。

单测覆盖了改写后的 SQL 形状（单列/多列/带别名/去 LIMIT），e2e 对比了 `COUNT(DISTINCT)` 与 `SELECT DISTINCT` 行数的一致性。评审通过，合入主干。

## 现象二：合入三周后，JOIN 查询开始报错

发布后约三周，生产告警：一批**带 JOIN 的 COUNT(DISTINCT) 查询开始集中报错**，错误信息是：

```text
ByItem.Expr is not a ColumnNameExpr
```

单表查询完全正常。报错的 SQL 形态都类似：

```sql
SELECT COUNT(DISTINCT o.order_id)
FROM t_order o
LEFT JOIN t_waybill w ON o.order_id = w.order_id AND o.user_id = w.user_id
WHERE ... AND (w.status IS NULL OR w.status < 4000);
```

主表 LEFT JOIN 明细表，count 主表的业务主键——订单域里非常典型的写法。

## 根因二：改写产物没被下游的消费者理解

要理解这个雷，得先知道这条改写管线的**两个隐藏约定**。

**约定一：JOIN 的列会被"装饰"。** `handleFieldList` 在管线最前面跑一个 `ColumnNameRewriteVisitor`，它会把带表限定的列（`o.order_id`）包装成 `ColumnNameExprDecorator`——decorator 记录了别名 `o` → 真实分表的路由规则，最终生成 SQL 时把逻辑表名替换成物理分表名。**对 JOIN 查询，SELECT 列表里的列全部是带表限定的，所以全部变成了 decorator。**

```go
// 单表: SELECT COUNT(DISTINCT order_id) ...
//   order_id 是裸 *ast.ColumnNameExpr

// JOIN: SELECT COUNT(DISTINCT o.order_id) ...
//   o.order_id 已经被包装成 *ColumnNameExprDecorator
```

**约定二：管线下游只认裸 ColumnNameExpr。** 我的 handler 把 `COUNT(DISTINCT o.order_id)` 展开成裸列 + 合成的 `GROUP BY` 时，**复用了字段列表里已经装饰过的表达式**——合成 GROUP BY 的 ByItem 里装的也是 decorator。但下游：

```go
// handleGroupBy → createSelectFieldFromByItem 的 switch
switch item.Expr.(type) {
case *ast.ColumnNameExpr:      // 只认这一种
    ...
default:
    return nil, fmt.Errorf("ByItem.Expr is not a ColumnNameExpr")  // ← 线上报的就是它
}
```

单表时合成 GROUP BY 里是裸 `ColumnNameExpr`，一路畅通；JOIN 时是 decorator，直接落进 default 分支报错。

**更隐蔽的是第二层：补列去重会错删列。** `handleGroupBy`/`handleOrderBy` 会把 GROUP BY / ORDER BY 的列**追加**到 SELECT 列表末尾（下推取数需要），等合并完再由 `handleExtraFieldList` 把重复的列删掉。删除时按**裸列名**做键匹配：

```go
// handleExtraFieldList（上游公开代码）
selectFields[field.Name.Name.L] = i          // 按 "order_id" 建索引
...
if index, ok := selectFields[field.Name.Name.L]; ok {
    // 删掉末尾的补充列，指回前面的列
}
```

问题：**JOIN 的两张表经常有同名列**——`t_order` 和 `t_waybill` 都有 `order_id` 和 `user_id`。按裸列名匹配，`w.order_id` 的补充列会被错误地指回 `o.order_id` 的位置。轻则下推 SQL 语义变化，重则列错位返回错值。单表没有表限定、也不存在两表同名列，天然免疫。

一层 type switch 报错，一层按裸名匹配错删——同一个根因的两种表现：**我的 handler 在管线中间修改了 AST 的形状（裸列 → 装饰过的列），却假设下游能理解这个形状。**

### 为什么单测和 e2e 都没拦住

- 单测全部用**单表**构造——列上没有表限定，永远不会产生 decorator；
- e2e 的用例集同样只有单表；JOIN × COUNT(DISTINCT) 这个**组合维度**在两套测试里都是盲区。

测试矩阵漏的不是"功能没测"，而是**两个正交特性的交叉项**：改写（COUNT DISTINCT）× 路由改写（JOIN decorator）。各自测试都绿，交叉处是雷。

## 修复二：让下游认识 decorator，并按全限定名匹配

同事接手修复，改了两点（在内部仓，公开镜像暂无）：

1. `createSelectFieldFromByItem` 的 switch 增加 `*ColumnNameExprDecorator` 分支，装饰过的列原样透传，不再报错；
2. `handleExtraFieldList` 在 COUNT(DISTINCT) 改写路径下，识别 decorator 内部的真实列，并把匹配键从裸列名换成 `schema.table.column` 全限定名——两张表的 `order_id` 从此是两个不同的键，不再互相错指。

e2e 补上了那条真实生产 SQL 的最小化用例：主表 LEFT JOIN 明细表、count 主键、带一堆过滤条件——修复后返回正确计数。

顺带的兼容性回归：最初版本一刀切拒绝"多个 COUNT(DISTINCT)"，但 `SELECT COUNT(DISTINCT col1) AS c1, COUNT(DISTINCT col1) AS c2` 这种**重复相同表达式**在业务代码里并不罕见，被拒绝后直接报错。修复方式是按表达式签名比较：相同签名的重复 distinct 放行，不同 key 的才拒绝。

## 复盘：这个 bug 教会我的三件事

### 1. 分布式聚合要按"可分解性"分流

把聚合函数按可分解性分类，是不可分解聚合跨分片执行的**前置检查**。`COUNT(DISTINCT)` 的正确处理只能是"拿原始值集合做全局去重"，任何"在局部计数上做算术"的捷径都是错的。检查清单：

- 这个聚合函数，"对局部结果做合并"能得到全局正确值吗？
- 局部结果里保留了足够的信息吗？（一个数字 ≠ 一个值的集合）
- 换成 MapReduce，这个聚合需要 shuffle key 还是只需要 shuffle 计数？

### 2. 在多趟改写管线中间插入 handler，要审计下游的形状假设

这是第二阶段故障的核心教训。改写管线是**一串对 AST 形状有隐式约定的消费者**：字段装饰在管线头部完成，后续 handler 默认"列已经是裸 ColumnNameExpr 或已正确装饰"。任何新 handler 如果**复制管线中段的 AST 节点到下游消费的位置**，都要回答两个问题：

- 下游的 type switch 认不认识这个节点的实际类型？
- 下游按什么键做匹配（裸列名 vs 全限定名），会不会撞上 JOIN 同名列？

比"测试覆盖"更根本的是**把这两个约定变成显式契约**——要么在 handler 间传递"形状已变"的标记，要么让下游的匹配逻辑天然形状无关。

### 3. 测试矩阵要覆盖特性的交叉项

单表 × COUNT(DISTINCT)、JOIN × 普通聚合，这两个维度各自有测试。但**改写 × 路由**的组合才是雷区。之后给这类"改写类"特性立了规矩：e2e 用例至少覆盖 `{单表, JOIN} × {聚合, 非聚合} × {单分片, 跨分片}` 的组合面，特别是**带表限定列**的写法——它触发 decorator，是形状敏感路径的探针。

### 4. 正确性优先：算不了就报错

评审时最大的拉锯是"混合聚合场景报错还是透传"。透传的诱惑是"兼容性好，至少有结果返回"。但透传的终点是 `AggregateFuncCountMerger` 的相加——**静默返回虚大几十倍的数字**，业务方拿它做报表、做决策，错得比"报错"远得多。

这次故障没造成数据损坏，但教训是同一条：**在聚合语义无法保证的路径上，报错是唯一诚实的返回。**

## 尾注

第一阶段（COUNT(DISTINCT) 相加错误）的完整修复在内部仓合入；第二阶段（JOIN decorator 报错 + 同名列错删）由同事修复，同样在内部仓。公开镜像 [XiaoMi/Gaea](https://github.com/XiaoMi/Gaea) 截至本文写作时尚未同步这两段改动——上游若同步，`handleCountDistinct` 和 `handleExtraFieldList` 的全限定名匹配会出现在 `proxy/plan/plan_select.go`。

相关阅读：Gaea 上游的 `AggregateFuncCountMerger`、`handleExtraFieldList`、`ColumnNameRewriteVisitor`（都在 `proxy/plan/plan_select.go` 与 `proxy/plan/merge_result.go`）是理解这条改写管线的入口。
