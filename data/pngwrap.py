# Any file inside a valid PNG, because the web host hands out unknown binary types only as downloads. The pixels are the bytes themselves (gunzipped first if the file is gzip):
# 8-bit grey, 4096 wide, the first 8 bytes the true length (little-endian uint64), then the data, zeros to the end of the last row; every row filter 0. Read back by js/city.js and data/pngunwrap.py
# python3 data/pngwrap.py <in> <out.png>
import gzip, struct, sys, zlib
W = 4096
def wrap(data, out):
    body = struct.pack('<Q', len(data)) + data; h = -(-len(body) // W); body += bytes(h * W - len(body))
    z = zlib.compress(b''.join(b'\0' + body[y * W:(y + 1) * W] for y in range(h)), 9)
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    with open(out, 'wb') as f: # IDAT in pieces of 1 MB, so that a reader of the stream gets data early
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', W, h, 8, 0, 0, 0, 0)) + b''.join(chunk(b'IDAT', z[i:i + (1 << 20)]) for i in range(0, len(z), 1 << 20)) + chunk(b'IEND', b''))
if __name__ == '__main__':
    d = open(sys.argv[1], 'rb').read()
    wrap(gzip.decompress(d) if d[:2] == b'\x1f\x8b' else d, sys.argv[2])
