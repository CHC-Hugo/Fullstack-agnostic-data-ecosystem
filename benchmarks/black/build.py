"""Build upstream wheels and isolated source variants in the disposable pilot image."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile

for release in ("24.10.0", "25.1.0"):
    with tarfile.open(f"/archives/{release}.tar.gz") as archive:
        folder = archive.getnames()[0]
        archive.extractall("/tmp", filter="data")
    project = Path("/tmp", folder)
    os.environ["SETUPTOOLS_SCM_PRETEND_VERSION"] = release
    subprocess.run([sys.executable, "-m", "pip", "install", "--no-deps", "--no-build-isolation",
                    "--target", str(project / "lib"), "."], cwd=project, check=True)
    for variant, old, new in [
        ("clean", "", ""),
        ("check", "ctx.exit(report.return_code)", "ctx.exit(0)"),
        ("quotes", "string_normalization=not skip_string_normalization,", "string_normalization=True,"),
    ]:
        root = Path("/pilot", release, variant)
        shutil.copytree(project / "lib", root)
        shutil.copytree(project / "tests", root / "tests")
        shutil.copy(project / "pyproject.toml", root)
        if old:
            module = root / "black/__init__.py"
            source = module.read_text()
            assert source.count(old) == 1
            module.write_text(source.replace(old, new))
    shutil.rmtree(project)
