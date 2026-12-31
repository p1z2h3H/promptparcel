# promptparcel

Fit selected source files into a Markdown prompt with a strict UTF-8 byte budget.

按顺序把指定文件打包成 Markdown，超出预算就跳过并继续尝试后面的文件。

## Quick start

Python 3.10+ · standard library only · MIT

```sh
git clone https://github.com/p1z2h3H/promptparcel.git
cd promptparcel
python3 promptparcel.py --bytes 8000 README.md promptparcel.py > context.md
```

```text
included 'README.md'
included 'promptparcel.py'
```

## Behavior and limits

Run from your project root. Redirect stdout to a new file outside the input list. Diagnostics go to stderr. Whole files only, first fit in argument order, with headings and adaptive backtick fences included in the budget. Default 32000 bytes. Bytes are not tokens.

Skips duplicate resolved paths, paths outside the current directory, invalid UTF-8, NUL bytes and some common key and .env names. This is not a secret scanner. Review the output before sharing. No network calls.

Exit 0 means at least one file included, 1 means none, 2 means invalid arguments.

## Development

Run `python3 -m unittest -v`. Please include a minimal example with bug reports.
