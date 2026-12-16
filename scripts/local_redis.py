"""A small stand-in for Redis, for running on Windows without Docker. Never use it in production."""

from fakeredis import TcpFakeServer

server = TcpFakeServer(("127.0.0.1", 6380), server_type="redis")
print("Stand-in Redis is listening on 127.0.0.1:6380", flush=True)
server.serve_forever()
