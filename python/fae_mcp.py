"""Local read-only contract tools. No client-supplied paths or executable modules."""
import asyncio
from contextlib import asynccontextmanager
import json
from typing import Literal

from jsonschema import ValidationError
from mcp.server.fastmcp import Context, FastMCP
from mcp.types import ToolAnnotations

from fae_contracts import BASELINES, ROOT, diagnostic, validate

Contract = Literal["user", "order"]
LIMIT = 1024 * 1024


class Worker:
    """One sequential JSON-lines channel per MCP lifespan."""

    def __init__(self):
        self.process = None
        self.lock = asyncio.Lock()

    async def close(self):
        process, self.process = self.process, None
        if process is not None and process.returncode is None:
            process.kill()
            await process.wait()

    async def request(self, **request):
        data = json.dumps(request, allow_nan=False).encode()
        if len(data) > LIMIT:
            return {"status": "review", "details": "Input exceeds 1 MiB. Split the scenario."}
        async with self.lock:
            if self.process is None or self.process.returncode is not None:
                self.process = await asyncio.create_subprocess_exec(
                    "node", str(ROOT / "scripts/agent-worker.mjs"), cwd=ROOT,
                    stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, limit=2 * LIMIT,
                )
            try:
                async with asyncio.timeout(10):
                    self.process.stdin.write(data + b"\n")
                    await self.process.stdin.drain()
                    return json.loads(await self.process.stdout.readline())
            except (Exception, asyncio.CancelledError):
                # A late reply must never be consumed by another tool call.
                await self.close()
                raise


@asynccontextmanager
async def lifespan(_server):
    worker = Worker()
    try:
        yield worker
    finally:
        await worker.close()


server = FastMCP("FAE", lifespan=lifespan)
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
        return {"valid": False, **diagnostic(error)}


@server.tool(annotations=read_only)
async def compare_contract(name: Contract, candidate: dict, ctx: Context) -> dict:
    """Compare a candidate JSON Schema with v1 using the same rules as FAE CI."""
    return await ctx.request_context.lifespan_context.request(
        action="compare", baseline=get_contract(name), candidate=candidate,
    )


@server.tool(annotations=read_only)
async def verify_behavior(spec: dict, trace: list[dict], ctx: Context) -> dict:
    """Check synthetic observations and replay allowed aliases. Apply a repairable mapping in the
    client mapper and capture a fresh trace before claiming success. Never edit expectations."""
    return await ctx.request_context.lifespan_context.request(action="verify", spec=spec, trace=trace)


@server.tool(annotations=read_only)
async def verify_change(baseline: dict, candidate: dict, consumers: list[dict], ctx: Context,
                        observations: list[dict] | None = None) -> dict:
    """Plan a migration and check affected scenarios against supplied {spec, trace} observations.
    Consumers declare name, JSON paths and scenario names. Coverage is limited to this manifest.
    Missing evidence requests review. Only use reviewed specifications and fresh synthetic traces."""
    return await ctx.request_context.lifespan_context.request(
        action="change", baseline=baseline, candidate=candidate, consumers=consumers,
        observations=observations or [],
    )


@server.tool(annotations=read_only)
async def draft_scenario(scenario: str, trace: list[dict], ctx: Context) -> dict:
    """Draft a reviewable spec from synthetic known-good action/input/state observations.
    Inspect expected values before adopting the draft. Never derive a baseline from a failing run."""
    return await ctx.request_context.lifespan_context.request(action="draft", scenario=scenario, trace=trace)


if __name__ == "__main__":
    server.run(transport="stdio")
