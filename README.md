# LiveCanvas · 幽灵画板

把学习资料整理成可追溯的知识图和复习单。星云和白板共享同一份项目，切换视图时可以继续查看建卡、连线和分组过程。自测后可回到原文核对答案。

## 在 Windows 上启动

准备 64 位 Windows、Python 3.12 和 Edge 或 Chrome。进入 `studio-v2` 目录。

1. 双击 `Setup-MCP.cmd`，联网创建独立 Python 环境并安装依赖。生成的 `.mcp.json` 仅供需要接入 AStudio 的用户导入。
2. 双击 `LiveCanvas.cmd`，打开 [本地画板](http://127.0.0.1:8766/)。
3. 如需实时规划，双击 `Configure-MaaS.cmd` 输入自己的星辰 MaaS API Key。密钥由 Windows DPAPI 加密保存。

**资料与费用**　配置后导入资料默认会触发自动规划。应用可能将标题、文字节选、图片 OCR 结果和相关画板内容发送给星辰 MaaS（spark-x2.6-4b），补充规划和复核可能产生额外费用。请只导入允许外发的资料。

项目保存在本机浏览器中。清理浏览器数据或迁移电脑前，请用「备份项目（含原图）」导出 `.livecanvas` 文件。复习单也可导出 PNG、Markdown 或 JSON。

## 开发与验证

保留目录结构。服务从 `frontend/vendor/three` 加载 Three.js，从 `output/playwright/astudio` 加载内置示例。修改自测界面时编辑 `studio-v2/practice-ui.js`，在该目录运行 `python build_math.py` 重新生成 `math.js`。

启动服务后，在装有 Chrome 的电脑上进入 `studio-v2`，用以下命令检查动画、补充规划和视图同步。测试使用模拟模型回复。

```powershell
.\.mcp-env\Scripts\python.exe -m pip install playwright
.\.mcp-env\Scripts\python.exe agent_motion_check.py
.\.mcp-env\Scripts\python.exe agent_view_check.py
```

第三方许可见 [Three.js](frontend/vendor/three/LICENSE) 和 [KaTeX](studio-v2/KaTeX-LICENSE.txt)。
