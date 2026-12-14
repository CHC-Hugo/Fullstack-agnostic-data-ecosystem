"""Run the JS Entity Service against a temporary local Python HTTP server."""
import asyncio
import socket
import sys

import uvicorn
from example_api import app
from fae_contracts import ROOT


async def main():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(app, log_level="error", lifespan="off"))
        serving = asyncio.create_task(server.serve(sockets=[sock]))
        try:
            while not server.started:
                if serving.done():
                    await serving
                    raise RuntimeError("Server failed to start")
                await asyncio.sleep(0.02)
            process = await asyncio.create_subprocess_exec(
                "node", "scripts/verify-stacks.mjs", str(port), cwd=ROOT
            )
            return await process.wait()
        finally:
            server.should_exit = True
            await serving


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
