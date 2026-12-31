# PromptParcel

**把本地代码按 token 或字节预算打包成 Markdown，分享前可以逐份预览。**

[在线体验](https://p1z2h3h.github.io/promptparcel/?lang=zh) · [English](README.md) · [下载离线版](https://github.com/p1z2h3H/promptparcel/releases/latest) · [测试记录](https://github.com/p1z2h3H/promptparcel/actions/workflows/test.yml)

[![PromptParcel 对 TypeScript 示例项目进行分包，第一份使用 703 个 token](assets/preview.zh-CN.png)](https://p1z2h3h.github.io/promptparcel/?lang=zh)

想让大模型检查这次代码改动，只剩 8,000 个输入 token。哪些文件能放进去？会不会在函数中间截断？PromptParcel 会计算包含路径、标题、代码围栏和分隔符的最终文本，按完整文件分包。单个文件超出预算时会显示原因，继续尝试后面的文件。

## 先试一下

[还剩 97 个 token，为什么要另起一份？](https://p1z2h3h.github.io/promptparcel/token-budget/zh.html) 在同一组文件上切换四种预算，查看每份包含哪些文件。

1. [打开示例项目](https://p1z2h3h.github.io/promptparcel/?lang=zh)，把每份预算从 800 调到 400，观察分包和占用变化。
2. 点击图钉优先打包关键文件。也可以从小到大排序，或关闭自动分包，只生成一份。
3. 切换预览，复制当前分包、下载单份 Markdown，或导出含用量清单的 ZIP。
4. 打开自己的文件夹，或把文件拖入网页。首次导入会自动替换示例。

网页使用本地分词器，无需注册、API Key 或服务器。静态资源加载完成后无需联网。要完全离线使用，下载 [Releases](https://github.com/p1z2h3H/promptparcel/releases/latest) 中的网页 ZIP，完整解压后用新版浏览器打开 `index.html`。

## 命令行

要求 Python 3.10 或更高版本，字节模式只用标准库。也可直接下载 [promptparcel.py](https://github.com/p1z2h3H/promptparcel/releases/latest/download/promptparcel.py)，执行 `python promptparcel.py --help`。

已安装 [uv](https://docs.astral.sh/uv/) 时，可以在 Git 项目内直接预览分包计划。此命令只在本地列出路径、用量与跳过原因，不写入 Markdown。

```sh
uvx --from git+https://github.com/p1z2h3H/promptparcel.git@v0.2.1 promptparcel --git --bytes 32000 --parts review --plan
```

也可使用 pip 安装，再把下面的示例路径换成自己的文件。

```sh
python -m pip install git+https://github.com/p1z2h3H/promptparcel.git
promptparcel --bytes 32000 README.md src/main.py > context.md
```

需要按 token 计数时安装可选依赖。Python 版首次运行时，如果没有缓存，tiktoken 会联网获取公开词表。源文件内容在本机处理。网页包已经包含词表。

```sh
python -m pip install tiktoken

# 查看相对 HEAD 有改动的文件和分包方案，无文件写入
promptparcel --changed HEAD --tokens 8000 --parts review --plan

# 在新目录 review 中输出分包和清单
promptparcel --changed HEAD --tokens 8000 --parts review

# 按 Git 索引的顺序打包当前目录下所有已跟踪文件
promptparcel --git --tokens 16000 --parts project-pack

# 要求全部文件装进一份，出现跳过项时不输出正文
promptparcel --strict --tokens 4000 README.md src/main.py
```

| 参数 | 作用 |
| --- | --- |
| 直接列出文件 | 从项目根目录执行，按参数顺序尝试打包。 |
| `--changed REV` | 读取相对指定版本改动的已跟踪文件，包括暂存的新文件，使用工作区当前内容，排除已删除和未跟踪文件。 |
| `--git` | 读取当前目录及子目录中所有已跟踪的工作区文件。 |
| `--bytes N` 或 `--tokens N` | 每份上限，默认 32,000 个 UTF-8 字节。 |
| `--parts DIR` | 当前分包放不下时，新开一份。目标必须是新目录。省略时只输出一份到标准输出。 |
| `--plan` | 只打印 JSON 计划，包含文件名、用量和跳过原因。配合 `--parts` 可预演分包。 |
| `--strict` | 发生跳过时不输出 Markdown。 |

返回码 **0** 表示成功，**1** 表示空结果或严格模式失败，**2** 表示参数或运行错误。诊断信息写到标准错误。重定向时请使用输入列表以外的新文件，避免 Shell 在程序启动前覆盖原文件。

## 计数与隐私

- `--git` 和 `--changed` 会检查同目录下不超过 1 MB 的 `manifest.json`。如果它标明这是 PromptParcel 导出，旧的 `part-*.md` 和清单会被跳过。即使只有分包文件发生变化，也能在 `--plan` 里看到 `previous` 原因。需要重新打包时可直接指定文件路径。
- 两端支持 UTF-8 字节和普通文本的 **o200k_base** 计数，包括 Markdown 格式开销。聊天模板、系统提示、工具和模型回复还需要额外空间。其他分词器结果可能不同。严格控制字节数时建议下载文件，系统剪贴板可能转换换行符。
- 网页会读取导入范围内的 `.gitignore`，识别常见敏感文件名、密钥样式、生成目录、无效 UTF-8、含 NUL 的文件和带清单的旧导出。它无法读取你的全局 Git 配置。单个文件最多 1 MB，合计最多 12 MB 或 3,000 个可用文本文件，最多接收 60,000 个目录条目。
- 命令行拒绝跨出项目根目录、使用父路径和符号链接。直接点名的文件不应用 `.gitignore`，Git 模式按索引选取。token 模式每个文件上限 8 MB，Markdown 总量最多 100 MB。
- **发送前务必自己预览。** 过滤规则可能遗漏密钥、个人信息和源码中夹带的指令。导出清单只列打包成功的路径。本地 `--plan` 会额外显示被跳过的文件名。

## 开发验证

```sh
python -m unittest -v
npm ci --ignore-scripts
npm test
npm run build
```

网页开发使用 Node 22+。浏览器测试另需安装 Python 依赖 `playwright`、`tiktoken` 和 Chromium，执行 `python tests/browser.py`。仓库已包含静态网页所需文件及[第三方许可](docs/THIRD_PARTY.txt)。

[MIT 许可证](LICENSE) · 同作者的 [PathReef](https://github.com/p1z2h3H/pathreef) 用于在检出前检查跨平台文件名冲突。
