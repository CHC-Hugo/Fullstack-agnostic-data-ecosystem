"""Exercise the public stdio tools with a real MCP client."""
import asyncio
import json
from pathlib import Path
import sys

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main():
    server = Path(__file__).with_name("fae_mcp.py").resolve()
    params = StdioServerParameters(command=sys.executable, args=[str(server)])
    async with stdio_client(params) as (reader, writer):
        async with ClientSession(reader, writer) as client:
            await client.initialize()

            async def call(tool, **args):
                result = await client.call_tool(tool, args)
                assert not result.isError, result.content
                return json.loads(result.content[0].text)

            user = {"id": "1", "user_name": "Ada", "email_address": "ada@example.com"}
            assert (await call("validate_response", name="user", payload=user))["valid"]
            renamed = {"id": "1", "user_name": "Ada", "email": "ada@example.com"}
            invalid = await call("validate_response", name="user", payload=renamed)
            assert invalid["valid"] is False and invalid["missing"] == ["email_address"]
            assert invalid["actual"] == "missing" and invalid["path"] == "$.email_address"
            schema = await call("get_contract", name="order")
            assert (await call("compare_contract", name="order", candidate=schema))["status"] == "compatible"
            schema["properties"]["items"]["items"]["properties"]["cents"]["type"] = "string"
            diff = await call("compare_contract", name="order", candidate=schema)
            assert diff["status"] == "breaking" and "cents" in diff["details"]
            assert diff["diagnostics"][0]["expected"] == "number"
            result = await call("compare_contract", name="user", candidate={"$ref": "unsupported"})
            assert result["status"] == "review"
            root = server.parents[1]
            spec = json.loads((root / "contracts/behavior/switch-user.json").read_text())
            trace = json.loads((root / "examples/behavior/reference.json").read_text())
            assert (await call("verify_behavior", spec=spec, trace=trace))["status"] == "passed"
            baseline = await call("get_contract", name="user")
            candidate = json.loads(json.dumps(baseline))
            candidate["properties"]["phone"] = {"type": "string"}
            change = dict(baseline=baseline, candidate=candidate,
                          consumers=[{"name": "Profile", "paths": ["$"], "scenarios": ["switch-user"]}])
            pending = await call("verify_change", **change)
            assert pending["status"] == "review" and pending["missing"] == ["switch-user"]
            observed = [{"spec": spec, "trace": trace}]
            draft = await call("draft_scenario", scenario="profile", trace=trace)
            assert draft["status"] == "review" and draft["draft"]["steps"][0]["expect"] == trace[0]["state"]
            checked = await call("verify_change", **change, observations=observed)
            assert checked["status"] == "passed" and checked["impact"][0]["name"] == "Profile"
            candidate["required"].append("phone")
            assert (await call("verify_change", **change, observations=observed))["status"] == "breaking"
            user = trace[1]["state"]["data"]
            user["email_address"] = user.pop("email")
            fix = await call("verify_behavior", spec=spec, trace=trace)
            assert fix["status"] == "repairable" and fix["mapping"] == spec["aliases"]
            trace[2]["state"]["data"] = user
            candidate["required"].pop()
            assert (await call("verify_change", **change, observations=observed))["status"] == "failed"
            blocked = await call("verify_behavior", spec=spec, trace=trace)
            assert blocked["status"] == "failed" and not blocked["mapping"]
            print("PASS MCP stdio: contracts, diagnostics, behavior, repair and refusal of stale data")


if __name__ == "__main__":
    asyncio.run(main())
