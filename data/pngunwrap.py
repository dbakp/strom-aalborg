# The bytes back out of a PNG made by data/pngwrap.py, without an image library. python3 data/pngunwrap.py <in.png> <out>
import struct, sys, zlib
def unwrap(path):
    b = open(path, 'rb').read(); assert b[:8] == b'\x89PNG\r\n\x1a\n', 'not a PNG'; o = 8; z = []; t = None
    while t != b'IEND':
        n, t = struct.unpack('>I4s', b[o:o + 8]); d = b[o + 8:o + 8 + n]; assert zlib.crc32(t + d) == struct.unpack('>I', b[o + 8 + n:o + 12 + n])[0], 'bad crc'; o += 12 + n
        if t == b'IHDR': w, h, *kind = struct.unpack('>IIBBBBB', d); assert kind == [8, 0, 0, 0, 0]
        if t == b'IDAT': z.append(d)
    r = zlib.decompress(b''.join(z)); assert len(r) == h * (w + 1) and not any(r[::w + 1]), 'bad rows'
    body = b''.join(r[y * (w + 1) + 1:(y + 1) * (w + 1)] for y in range(h)); n = struct.unpack('<Q', body[:8])[0]; assert n <= len(body) - 8
    return body[8:8 + n]
if __name__ == '__main__': open(sys.argv[2], 'wb').write(unwrap(sys.argv[1]))
