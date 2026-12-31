# 站内通知与实时刷新

当前页面通过账号私有频道接收失效通知，再从现有业务接口读取获准内容。载荷不携带正文、照片、位置或个人资料。

## 实现与权限

- `src/utils/events/live-updates.ts` 管理连接与重新鉴权，`src/utils/content/live-updates.ts` 合并事件、隔离账号并关闭失效订阅。
- 只订阅 `fishing:user:<当前账号 UUID>` 的私有 Broadcast 频道。客户端没有广播发送或 Presence 权限。
- 评论、点赞、处理结果和拉黑会触发刷新。每次业务读取仍校验当前 RLS 与内容权限。
- 退到后台时关闭实时连接并暂停页面刷新；恢复后只刷新当前页面。切换账号后拒绝旧连接和迟到回包。
- 这是前台站内通知能力，没有系统推送、后台保活或在线状态展示。

## 验证

```powershell
pnpm exec tsx --test tests/live-updates.test.ts tests/app-foreground.test.ts tests/page-activity.test.ts
```

以上为隔离实现测试。真实接口权限使用 `pnpm test:remote`；设备前后台、网络重连和小程序 SocketTask 仍需真机验收。
