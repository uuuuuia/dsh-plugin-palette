# 发布清单（作者用，不随包发布）

## 发布前

1. **名称**：`dsh-plugin-palette` 只是本地 scope，不能发布。校验过的可用名：
   - `dsh-plugin-palette`（空闲）
   - `dsh-color-palette`（空闲）
   - `dsh-palette` **已被占用**（npm 上已有 0.2.2），不要用。
   - 有自己的 npm scope 时，`@你的名字/palette` 更好，发布时加 `--access public`。

2. **package.json**：
   - 删掉 `"private": true`；
   - `"name"` 换成上面的名字；
   - 每次发布递增 `"version"`（semver）。

3. **cordis.patch.yml** 的行 id 已改为 `dsh-palette`，保持唯一即可。

4. **检查打包内容**：
   ```powershell
   npm pack --dry-run
   ```
   预期 8 个文件：`package.json`、`index.js`、`client.js`、`cordis.patch.yml`、`locale/en.json`、`locale/zh.json`、`icon.svg`、`README.md`。

## 发布

```powershell
npm login
npm publish --access public
```

（PowerShell 里如果 `npm` 被脚本执行策略拦住，用 `npm.cmd`。）

## 发布后

- 本地验证用的是 **目录链接**（profile 的 `package.json` 里是 `link:`）。如果想让本地 profile 也走 npm 版本：
  1. `plugin_manager` `remove_bundle` 目标 `dsh-plugin-palette`；
  2. `plugin_manager` `install_bundle` 目标 `@你的名字/palette@1.0.0`；
  3. 重启 DSH。
- 别人安装：Plugins → Add plugin 选目录，或 `install_bundle` 传 npm spec。
- Discover 页只显示「已配置的市场索引」里的包；要上架需要把包登记进某个索引。

## 必须写进 README / 详情页的注意事项

- 取色是 **Windows 专用**：宿主用 PowerShell + GDI，并在运行时用 `Add-Type` 把小 C# exe 编译到临时目录；其它平台 `/api/.../lens` 返回 501。
- 取色期间会安装全局低级鼠标钩子（只吞那一次点击），冻结模式会截整屏；调色板本身只在本机处理颜色，不上传任何数据。
- 存储键：`dsh.palette.v1`（首启会从旧键 `ether-workbench.palette.v1` 迁移一次并删除旧键）。
