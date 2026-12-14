"""Local read-only contract tools. No client-supplied paths or executable modules."""
import asyncio
import json
from typing import Literal

from jsonschema import ValidationError
from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations

from fae_contracts import BASELINES, ROOT, validate

Contract = Literal["user", "order"]
server = FastMCP("FAE")
read_only = ToolAnnotations(readOnlyHint=True, openWorldHint=False)


@server.tool(annotations=read_only)
def get_contract(name: Contract) -> dict:
    """Get the reviewed v1 JSON Schema for a Raw Entity before editing a provider."""
    return json.loads(BASELINES[name].read_text(encoding="utf-8"))


@server.tool(annotations=read_only)
def validate_response(name: Contract, payload: dict) -> dict:
    """Check a response against v1 without returning payload values."""
    try:
        validate(name, payload)
        return {"valid": True}
    except ValidationError as error:
        result = {"valid": False, "path": error.json_path, "rule": error.validator}
        if error.validator == "required":
            result["missing"] = [k for k in error.validator_value if k not in error.instance]
        return result


@server.tool(annotations=read_only)
async def compare_contract(name: Contract, candidate: dict) -> dict:
    """Compare a candidate JSON Schema with v1 using the same rules as FAE CI."""
    data = json.dumps(candidate, allow_nan=False).encode()
    if len(data) > 1024 * 1024:
        return {"status": "review", "details": "Schema exceeds 1 MiB"}
    process = await asyncio.create_subprocess_exec(
        "node", str(ROOT / "scripts/diff-schema.mjs"), str(BASELINES[name]), "-",
        cwd=ROOT, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        _, stderr = await asyncio.wait_for(process.communicate(data), timeout=10)
    finally:
        if process.returncode is None:
            process.kill()
            await process.wait()
    details = stderr.decode(errors="replace").strip()
    status = "review"
    if process.returncode == 0:
        status = "compatible"
    elif process.returncode == 1 and details.startswith("BREAKING "):
        status = "breaking"
    return {"status": status, "details": details[:4096]}


if __name__ == "__main__":
    server.run(transport="stdio")
