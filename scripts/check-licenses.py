"""Check MIT notices and metadata inside release artifacts without extracting them."""
import json
import tarfile
import zipfile
from email.parser import BytesHeaderParser
from pathlib import Path
from xml.etree import ElementTree

out = Path("dist/release")
notice = Path("LICENSE").read_text(encoding="utf-8")


def check(actual, expected, source):
    if actual != expected:
        raise SystemExit(f"{source}: expected {expected!r}, got {actual!r}")


def check_notice(data, source):
    if data.decode().splitlines() != notice.splitlines():
        raise SystemExit(f"{source}: LICENSE differs from repository")


check(notice.splitlines()[0], "MIT License", "LICENSE")
check(json.loads(Path("package.json").read_bytes()).get("license"), "MIT", "package.json")
for manifest in sorted(Path("packages").glob("*/package.json")):
    pkg = json.loads(manifest.read_bytes())
    name = pkg["name"].lstrip("@").replace("/", "-")
    path = out / f"{name}-{pkg['version']}.tgz"
    with tarfile.open(path) as archive:
        metadata = json.load(archive.extractfile("package/package.json"))
        check(metadata.get("license"), "MIT", path)
        check_notice(archive.extractfile("package/LICENSE").read(), path)
    print(path)

for pattern in ("*.tar.gz", "*.whl", "*.nupkg"):
    paths = list(out.glob(pattern))
    check(len(paths), 1, pattern)
    path = paths[0]
    if pattern == "*.tar.gz":
        prefix = path.name.removesuffix(".tar.gz")
        with tarfile.open(path) as archive:
            check_notice(archive.extractfile(f"{prefix}/LICENSE").read(), path)
            headers = archive.extractfile(f"{prefix}/PKG-INFO").read()
    elif pattern == "*.whl":
        with zipfile.ZipFile(path) as archive:
            [metadata] = [n for n in archive.namelist() if n.endswith(".dist-info/METADATA")]
            prefix = metadata.removesuffix("/METADATA")
            check_notice(archive.read(f"{prefix}/licenses/LICENSE"), path)
            headers = archive.read(metadata)
    else:
        with zipfile.ZipFile(path) as archive:
            check_notice(archive.read("LICENSE"), path)
            spec = ElementTree.fromstring(archive.read("FAE.Contracts.nuspec"))
            check(spec.findtext(".//{*}license[@type='expression']"), "MIT", path)
        print(path)
        continue
    fields = BytesHeaderParser().parsebytes(headers)
    check(fields.get("License-Expression"), "MIT", path)
    check(fields.get("License-File"), "LICENSE", path)
    print(path)
