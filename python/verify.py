"""Run Entity Services against temporary Python and optional ASP.NET Core servers."""
import argparse
import asyncio
from contextlib import asynccontextmanager
import os
import socket
import sys

import uvicorn
from example_api import app
from fae_contracts import ROOT


@asynccontextmanager
async def aspnet(executable):
    if not executable:
        yield []
        return
    process = await asyncio.create_subprocess_exec(
        executable, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, cwd=ROOT
    )
    try:
        line = await asyncio.wait_for(process.stdout.readline(), 60)
        provider, _, number = line.decode().strip().partition(":")
        expected = "SqlServer" if os.getenv("FAE_TEST_SQLSERVER") else "Sqlite"
        if provider != expected:
            raise RuntimeError(f"Expected EF Core {expected}, received {provider!r}")
        print(f"ASP.NET Core ready with EF Core {provider}", flush=True)
        port = int(number or 0)
        if not 1 <= port <= 65535:
            raise RuntimeError("ASP.NET Core did not report a valid port")
        yield [str(port)]
    finally:
        if process.returncode is None:
            process.stdin.close()
            try:
                await asyncio.wait_for(process.wait(), 30)
            except TimeoutError:
                process.kill()
                await process.wait()
                raise
        if process.returncode:
            raise RuntimeError(f"ASP.NET Core exited with {process.returncode}")


async def main(dotnet, check=None):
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
            async with aspnet(dotnet) as ports:
                if check is not None:
                    return await check(port, *ports)
                process = await asyncio.create_subprocess_exec(
                    "node", "scripts/verify-stacks.mjs", str(port), *ports, cwd=ROOT
                )
                return await process.wait()
        finally:
            server.should_exit = True
            await serving


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dotnet", help="Path to the built Fae.Api executable")
    sys.exit(asyncio.run(main(parser.parse_args().dotnet)))
