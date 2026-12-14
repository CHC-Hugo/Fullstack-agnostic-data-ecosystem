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
            schema = await call("get_contract", name="order")
            assert (await call("compare_contract", name="order", candidate=schema))["status"] == "compatible"
            schema["properties"]["items"]["items"]["properties"]["cents"]["type"] = "string"
            diff = await call("compare_contract", name="order", candidate=schema)
            assert diff["status"] == "breaking" and "cents" in diff["details"]
            result = await call("compare_contract", name="user", candidate={"$ref": "unsupported"})
            assert result["status"] == "review"
            print("PASS MCP stdio: contract, validation, compatible, breaking, review")


if __name__ == "__main__":
    asyncio.run(main())
