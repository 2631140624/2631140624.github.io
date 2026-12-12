# 2631140624.github.io

xiaolong 的个人主页与项目展示站点，部署于 GitHub Pages。

## 站点内容

- `/`：个人作品集主站，展示 `qingyin-kmp`、`my-lens` 等原创项目，附带 Web Audio 实时声波试听。
- `/qingyin-cmp/`：**清音 CMP 跨平台 Web 版**（由 [qingyin-kmp](https://github.com/2631140624/qingyin-kmp) Compose Multiplatform 编译生成，同套代码支持 Android / Desktop / Web / iOS + Kotlin Ktor 后端）。
- `/qinmusic/`：**清音纯 Web 归档版**（原纯 HTML/JS + IndexedDB 版本完整存档保留）：
  - **资料库与本地曲库**：IndexedDB 持久化存储，支持本地音频文件与文件夹递归导入（ID3v2 标签与嵌入式封面解析 + 同名 `.lrc` 自动配对）、自建歌单（支持封面编辑）、喜爱歌曲、最近播放（60 条）与内置双语演示无损音轨
  - **12 种多音源发现与聚合搜索**：支持 Audius、Internet Archive、民乐档案、Radio Browser 全球与华语电台、Apple iTunes 华语精选、网易云/QQ/酷我/咪咕/酷狗开源代理协议及 Navidrome / OpenSubsonic 自建服务器，启动自动健康检查并按延迟择优排序
  - **IndexedDB 离线缓存管理**：实时下载进度、按音源/格式空间分布条、未关联碎片清理、按大小/时间排序、批量清理与清空全部
  - **沉浸全屏播放与双语歌词**：动态模糊与封面取色氛围背景、多段缓冲指示条、LRCLIB 并发双语匹配与五种单文件双语解析、点击歌词跳转、手动滚动自动恢复、拖拽排序队列与队列批量清缓存
  - **音频均衡器与睡眠定时**：5 段 Web Audio 实时均衡器（60Hz–14kHz + 8 套原版预设）、15/30/45/60 分钟与自定义 5–120 分钟定时（结束前 3 秒平滑淡出）及「播完当前曲停止」

## 本地预览

纯静态资源，无需构建工具，在仓库根目录运行任意静态服务器即可预览：

```bash
python3 -m http.server 8080
```
