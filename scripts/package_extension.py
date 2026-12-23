"""从仓库根目录运行，生成 GitHub Release 安装包。"""
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

manifest = json.loads(Path("manifest.json").read_text(encoding="utf-8"))
version = manifest["version"]
if not re.fullmatch(r"\d+(?:\.\d+){0,3}", version):
    raise ValueError("扩展版本号无效")

files = {
    "manifest.json", "README.md", "popup.html", "popup.js", "options.html",
    "options.js", "css/bootstrap.min.css", "css/popup.css", "js/bootstrap.min.js", "js/favorites.js",
    manifest["background"]["service_worker"], *manifest["icons"].values(),
    *manifest["action"]["default_icon"].values(),
}
for script in manifest["content_scripts"]:
    files.update(path.removeprefix("./") for path in script["js"])

readme = Path("README.md").read_text(encoding="utf-8")
section = re.search(rf"^### v{re.escape(version)}[ \t]*[^\n]*\n(.*?)(?=^##?\s|^###\s|\Z)",
                    readme, re.MULTILINE | re.DOTALL)
notes = section.group(1).strip() if section else f"发布 B站学习助手 v{version}。"
dist = Path("dist")
dist.mkdir(exist_ok=True)
(dist / "notes.md").write_text(
    "下载下方的 **BiliBiliTimer.zip** 并解压，在 Chrome 或 Edge 扩展管理页开启开发者模式，"
    "选择「加载已解压的扩展程序」并选中含 manifest.json 的目录。\n\n"
    "### 本次更新\n\n" + notes + "\n", encoding="utf-8")
with ZipFile(dist / "BiliBiliTimer.zip", "w", ZIP_DEFLATED) as archive:
    for name in sorted(files):
        archive.write(name, name)
