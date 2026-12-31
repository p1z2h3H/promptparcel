# PromptParcel

**Fit local source files into a token budget. Preview every part before you share it.**

[Open the live demo](https://p1z2h3h.github.io/promptparcel/) · [中文版](README.zh-CN.md) · [Download offline](https://github.com/p1z2h3H/promptparcel/releases/latest) · [Tests](https://github.com/p1z2h3H/promptparcel/actions/workflows/test.yml)

<a href="https://p1z2h3h.github.io/promptparcel/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/preview.png">
    <img src="assets/demo.gif" alt="PromptParcel packing a TypeScript project into two Markdown parts with 703 of 800 tokens used in the first part" width="100%">
  </picture>
</a>

You want an LLM to review a change across several files. You have room for 8,000 input tokens. Which files fit, and what will the model actually see?

PromptParcel wraps each file in a Markdown code block, counts the **finished text** and keeps files whole. A large file that cannot fit gets an explicit warning. Smaller files still get a chance. No account, API key or server required.

## Try it in 30 seconds

[Why start a new part with 97 tokens left?](https://p1z2h3h.github.io/promptparcel/token-budget/) Compare four budgets on the same nine files in an interactive example.

1. [Open the sample project](https://p1z2h3h.github.io/promptparcel/). Set the budget to **400 tokens** and watch the parts change.
2. Pin a file to pack it first, or sort smallest first to fit more files. Toggle **Split into parts** to compare with a single prompt.
3. Switch parts in the preview. Copy one, download its Markdown or export a ZIP with a size manifest.
4. Open your own folder or drop files. The first import replaces the sample.

The browser app runs the tokenizer in a local worker. After the static assets load, it needs no network connection. For offline use, extract the **web ZIP** from [Releases](https://github.com/p1z2h3H/promptparcel/releases/latest) and open `index.html` in a recent browser.

## CLI

Python 3.10+. Byte mode uses just the standard library. Git modes require Git.

With [uv](https://docs.astral.sh/uv/), run this inside a Git project to preview the split in bytes. It lists file paths and skip reasons locally without writing Markdown.

```sh
uvx --from git+https://github.com/p1z2h3H/promptparcel.git@v0.2.1 promptparcel --git --bytes 32000 --parts review --plan
```

For a regular installation, use pip and replace the sample paths with your own files.

```sh
python -m pip install git+https://github.com/p1z2h3H/promptparcel.git
promptparcel --bytes 32000 README.md src/main.py > context.md
```

Or download [promptparcel.py](https://github.com/p1z2h3H/promptparcel/releases/latest/download/promptparcel.py) and run `python promptparcel.py --help`.

For **token counts**, install the optional tokenizer. On first use, Python's tiktoken fetches the public vocabulary if it isn't cached. Source text stays on your machine. The browser ships the vocabulary in its download.

```sh
python -m pip install tiktoken

# Preview changed tracked files as local JSON metadata, without writing output
promptparcel --changed HEAD --tokens 8000 --parts review --plan

# Export numbered Markdown files and a manifest into a new directory
promptparcel --changed HEAD --tokens 8000 --parts review

# Pack a whole Git project in tracked order
promptparcel --git --tokens 16000 --parts project-pack

# Require all requested files to fit in a single part
promptparcel --strict --tokens 4000 README.md src/main.py
```

| Option | Behavior |
| --- | --- |
| Explicit paths | Work from the project root. Files are considered in argument order. |
| `--changed REV` | Current contents of tracked files changed against a revision, including staged additions. Excludes deleted and untracked files. |
| `--git` | Current working copies of tracked files under the current directory. |
| `--bytes N` / `--tokens N` | Per-part cap including Markdown headings and adaptive fences. Default 32,000 UTF-8 bytes. |
| `--parts DIR` | Open a new part when the next whole file no longer fits. Refuses to overwrite an existing directory. Without this option, one part goes to stdout. |
| `--plan` | Print JSON counts, names and skip reasons only. Combine with `--parts` to simulate splitting. |
| `--strict` | Withhold Markdown if any input is skipped. |

Git modes skip earlier PromptParcel `part-*.md` files and their `manifest.json` when the sibling manifest identifies a PromptParcel export (up to 1 MB). This also works when only the part changed. Check `--plan` for the `previous` reason. Pass a file explicitly to include it intentionally.

Success returns **0**. Empty results or strict failures return **1**. Invalid arguments and operational errors return **2**. Diagnostics go to stderr. Redirect stdout to a new path outside the input list. Shell redirection can truncate an existing file before Python starts.

## What counts toward the budget?

Both clients support UTF-8 bytes and ordinary-text **o200k_base** tokens. Counts cover headings, filenames, code fences, source and separators. Allow additional space for system instructions, chat formatting, tools and model output. Other tokenizers can give different counts. For byte-sensitive workflows, download the file to avoid clipboard newline conversion.

## Privacy and limits

- The web app checks selected `.gitignore` files, known sensitive names, generated directories, NUL bytes, invalid UTF-8 and a few private-key and token patterns. It skips recognized prior exports alongside their manifest. A folder selection can include files outside Git. Browser ignore checks do not know about your global Git configuration.
- Browser limits are 1 MB per input, 12 MB or 3,000 accepted text files overall and 60,000 directory entries. The CLI supports up to 8 MB per token-counted file and 100 MB of total Markdown. For large projects, start with `--changed`.
- The CLI rejects parent traversal, symlinks and outside-root files. Explicit CLI paths do not apply `.gitignore`. Git modes rely on the index, so previously committed secrets can be included.
- **Review the actual output before sharing.** Filters can miss credentials, personal data or malicious instructions inside source files. The shareable manifest lists included paths only. Local `--plan` JSON includes skipped filenames for inspection.

## Development

```sh
python -m unittest -v
npm ci --ignore-scripts
npm test
npm run build
```

Use Node 22+ for web development. The generated worker and third-party notices are committed so the static app also works from disk. To run the end-to-end checks, install Python packages `playwright` and `tiktoken`, run `python -m playwright install chromium`, then `python tests/browser.py`. See [third-party notices](docs/THIRD_PARTY.txt).

[MIT](LICENSE) · For checkout errors, [PathReef](https://github.com/p1z2h3H/pathreef) checks Git filenames across operating systems.
