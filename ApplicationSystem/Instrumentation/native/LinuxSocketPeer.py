#!/usr/bin/python3
"""Read Linux SO_PEERCRED from an inherited connected Unix socket on stdin."""
import json
import socket
import struct
import sys


def peer_credentials(fd):
    connection = socket.socket(fileno=fd)
    try:
        pid, uid, gid = struct.unpack('3i', connection.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
        if pid < 1 or uid < 0 or gid < 0:
            raise ValueError('Invalid peer credentials')
        return {'pid': pid, 'uid': uid, 'gid': gid}
    finally:
        connection.detach()


if __name__ == '__main__':
    if sys.platform != 'linux' or len(sys.argv) != 1:
        raise SystemExit('A Linux connected socket is required')
    print(json.dumps(peer_credentials(0), separators=(',', ':')))
