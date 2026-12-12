# 2631140624.github.io

xiaolong 的个人主页与项目展示站点，部署于 GitHub Pages。

## 站点内容

- `/`：个人作品集主站，展示 `qinmusic`、`my-lens` 等原创项目，附带 Web Audio 实时声波试听。
- `/qinmusic/`：**清音 Web 版**在线极简音乐播放器，复刻 [qinmusic](https://github.com/2631140624/qinmusic) 的 Apple Music 极简视觉与 5 段均衡器预设，支持：
  - 内置 Web Audio 合成无损氛围演示曲目（开箱即响，支持真实进度跳转）
  - 拖拽导入本地音频（MP3 / FLAC / WAV / OGG / M4A）与同名 `.lrc` 歌词文件
  - Radio Browser 公开全球网络电台搜索与直连播放
  - 5 段实时 Web Audio 均衡器（60Hz / 230Hz / 910Hz / 3.6k / 14k）及 8 套原版预设
  - Apple Music 风格大字同步滚动歌词、拖拽排序播放队列与睡眠定时器

## 本地预览

纯静态资源，无需构建工具，在仓库根目录运行任意静态服务器即可预览：

```bash
python3 -m http.server 8080
```
