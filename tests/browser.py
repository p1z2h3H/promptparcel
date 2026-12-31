"""Run against docs/index.html (default), an extracted ZIP, or the deployed URL.

Requires Python Playwright, Chromium and tiktoken. Uses synthetic source files only.
"""

import io
import json
import os
import sys
import tempfile
import zipfile
from pathlib import Path

import tiktoken
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = sys.argv[1] if len(sys.argv) > 1 else (ROOT / "docs/index.html").as_uri()


def download(page, button):
    with page.expect_download() as result:
        page.click(button)
    return result.value.path().read_bytes()


def check(page):
    errors, requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text[:100]) if m.type == "error" else None)
    page.goto(URL)
    expect(page.locator("#part")).to_have_text("Part 1 / 2", timeout=20000)
    page.locator("#file-0").press("Space")
    expect(page.locator("#selected")).to_contain_text("8 of 9")
    expect(page.locator("#file-0")).to_be_focused()
    page.locator("#file-0").press("Space")
    expect(page.locator("#selected")).to_contain_text("9 of 9")
    page.on("request", lambda req: requests.append(req.url) if req.url.startswith("http") else None)
    enc = tiktoken.get_encoding("o200k_base")
    expect(page.locator("#used")).to_have_text("703")
    expect(page.locator("#excluded")).to_contain_text("1 excluded")
    initial = page.locator("#text").text_content()
    assert download(page, "#md") == initial.encode()
    with zipfile.ZipFile(io.BytesIO(download(page, "#zip"))) as z:
        manifest = json.loads(z.read("manifest.json"))
        assert manifest["unit"] == "o200k_base"
        assert ".env.local" not in str(manifest)
        assert len(manifest["files"]) == 9
        for idx, number in enumerate(manifest["parts"], 1):
            text = z.read(f"part-{idx:03}.md").decode("utf-8")
            assert len(enc.encode_ordinary(text)) == number <= 800
            if idx > 1:
                page.click("#next")
                expect(page.locator("#part")).to_have_text(f"Part {idx} / 2")
            assert text == page.locator("#text").text_content()
    page.click("#prev")
    expect(page.locator("#part")).to_have_text("Part 1 / 2")
    page.click("#expand")
    assert page.locator("#dialogContent pre").text_content() == initial
    page.keyboard.press("Escape")
    page.uncheck("#split")
    expect(page.locator("#part")).to_have_text("Part 1 / 1")
    expect(page.locator("#notice")).to_be_visible()
    page.click("#excluded")
    expect(page.locator("#dialogContent")).to_contain_text("Over budget")
    page.click("#close")
    page.fill("#cap", "0")
    expect(page.locator("#copy")).to_be_disabled()
    expect(page.locator("#notice")).to_contain_text("whole number")
    page.fill("#cap", "1600")
    expect(page.locator("#notice")).to_be_hidden()
    page.fill("#query", "pace.test")
    expect(page.locator(".file")).to_have_count(1)
    page.locator(".file button").click()
    expect(page.locator("#text b").first).to_contain_text("pace.test")
    page.fill("#query", "")
    page.uncheck("#all")
    expect(page.locator("#zip")).to_be_disabled()
    page.check("#all")
    page.select_option("#unit", "bytes")
    expect(page.locator("#counter")).to_have_text("UTF-8")
    assert len(download(page, "#md")) == int(page.locator("#used").inner_text().replace(",", ""))
    page.click("#language")
    expect(page.locator("h1")).to_contain_text("打包代码")
    page.click("#help")
    expect(page.locator("#dialogContent")).to_contain_text("o200k_base")
    page.click("#close")
    for width in (320, 390, 570, 880, 890, 1024, 1280):
        page.set_viewport_size({"width": width, "height": 800})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    page.click("#language")
    page.click("#reset")
    expect(page.locator("#used")).to_have_text("703")
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        (folder / ".env").write_text("not for export")
        (folder / ".gitignore").write_text("note.log\n")
        (folder / "note.log").write_text("ignored")
        (folder / "binary").write_bytes(b"\x00\xff")
        (folder / "private.txt").write_text("-----BEGIN PRIVATE KEY-----")
        (folder / "readme.md").write_bytes(b"\xef\xbb\xbf<svg onload=alert(1)>\r\n" + b"\x60" * 4)
        (folder / "示例.py").write_text("print('🧑‍💻 <|endoftext|>')", encoding="utf-8")
        page.locator("#folder").set_input_files(tmp)
        expect(page.locator("#excluded")).to_contain_text("4 excluded")
        expect(page.locator("#text")).to_contain_text("示例.py")
        assert page.locator("#text svg").count() == 0
        with zipfile.ZipFile(io.BytesIO(download(page, "#zip"))) as z:
            body = z.read("part-001.md")
            assert body == (page.locator("#text").text_content()).encode()
            assert b"\xef\xbb\xbf" in body and b"\r\n" in body
            assert b"not for export" not in body and b"ignored" not in body
            assert len(enc.encode_ordinary(body.decode())) == int(
                page.locator("#used").inner_text()
            )
            assert [i["path"] for i in json.loads(z.read("manifest.json"))["files"]] == [
                ".gitignore",
                "readme.md",
                "示例.py",
            ]
        page.locator("#files").set_input_files([folder / "readme.md"])
        expect(page.locator("#excluded")).to_contain_text("5 excluded")
    page.click("#clear")
    expect(page.locator("#copy")).to_be_disabled()
    assert not page.locator(".file").count()
    assert not requests, requests
    assert not errors, errors


def check_guide(page):
    for filename in ("index.html", "zh.html"):
        page.goto((ROOT / "docs/token-budget" / filename).as_uri())
        expect(page.locator(".part")).to_have_count(2, timeout=20000)
        for cap, sizes in [(800, [703, 255]), (400, [395, 308, 255]), (1600, [958])]:
            page.locator(f'button[data-budget="{cap}"]').press("Enter")
            expect(page.locator("progress")).to_have_count(len(sizes))
            assert page.locator("progress").evaluate_all("els => els.map(e => e.value)") == sizes
        page.locator('[data-budget="160"]').click()
        expect(page.locator("#skipped")).to_contain_text("src/geo.ts (169)")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("PW_EXE"))
        check(browser.new_page())
        if len(sys.argv) == 1:
            check_guide(browser.new_page())
        browser.close()
        print("PromptParcel browser checks passed")
