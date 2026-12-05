#!/usr/bin/python3
# Nodevision/ApplicationSystem/Instrumentation/deployment/ProbeStatus.py
# Same-identity status-only acceptance; no captured data or hardware operations.
import json
import secrets
import socket
import struct
import sys

if len(sys.argv) != 2:
    raise SystemExit('Usage: ProbeStatus.py SOCKET_PATH')

def receive(sock):
    def exact(size):
        data = bytearray()
        while len(data) < size:
            chunk = sock.recv(size - len(data))
            if not chunk:
                raise RuntimeError('Status connection closed')
            data.extend(chunk)
        return bytes(data)
    length = struct.unpack('!I', exact(4))[0]
    if not 1 <= length <= 4096:
        raise RuntimeError('Invalid status frame')
    return json.loads(exact(length))

with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as peer:
    peer.settimeout(5)
    peer.connect(sys.argv[1])
    hello = receive(peer)
    request = {'version': 1, 'sessionId': hello['sessionId'], 'id': secrets.token_hex(16), 'sequence': 1, 'operation': 'status', 'args': {}}
    data = json.dumps(request, separators=(',', ':')).encode('utf8')
    peer.sendall(struct.pack('!I', len(data)) + data)
    response = receive(peer)
    if response.get('id') != request['id'] or response.get('outcome') != 'ok':
        raise RuntimeError('Status response rejected')
    print('status=ok; same-identity socket test only; physical devices disabled')
