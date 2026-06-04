# 优质稻项目农事记录

这是一个用于记录优质稻项目农事活动的静态网页应用，支持多地块管理、KML 地块边界展示、农事记录、生长观察、图片档案和数据导出。

## 文件结构

```text
.
├── index.html       # 页面入口
├── styles.css       # 页面样式
├── app.js           # 交互逻辑和本地数据存储
├── fields-data.js   # 由 KML 整理出的地块数据
├── supabase-schema.sql # Supabase 建表和权限 SQL
├── README.md        # 项目说明
└── .gitignore       # Git 忽略规则
```

## 本地预览

在项目目录运行：

```bash
python3 -m http.server 4173
```

然后在浏览器打开：

```text
http://127.0.0.1:4173/
```

## 数据说明

- 地块基础数据来自 `fields-data.js`。
- 农事记录、生长观察和图片档案会优先同步到 Supabase 的 `rice_app_state` 表。
- 如果 Supabase 暂时不可用，数据会先保存在当前浏览器的 `localStorage` 中。
- 通过“导出”按钮可以导出当前记录数据。

## Supabase 后台数据库

第一次使用前，在 Supabase 项目的 `SQL Editor` 中运行 `supabase-schema.sql`。

当前前端使用的是 Supabase publishable key，只适合配合 Row Level Security (RLS) policy 在浏览器中公开使用。不要把 secret key 或 database password 写进网页。

## 上传到 GitHub

1. 在 GitHub 新建一个空仓库，例如 `rice-field-records`。
2. 在本地项目目录提交代码：

```bash
git add .
git commit -m "Initial rice field record app"
```

3. 关联远程仓库并上传：

```bash
git remote add origin https://github.com/你的用户名/rice-field-records.git
git push -u origin main
```

4. 如果要用 GitHub Pages 发布：

在 GitHub 仓库页面进入 `Settings` -> `Pages`，将 `Source` 选择为 `Deploy from a branch`，分支选择 `main`，目录选择 `/root`，保存后等待生成访问链接。
