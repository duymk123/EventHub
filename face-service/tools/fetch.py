"""Tải một file zip lúc build image và giải nén các file cần, không cần apt/curl/git trong image.

python fetch.py <url> <sha256|-> <thư mục đích> <tên file trong zip>... (tên kết thúc bằng / là cả thư mục)
Kiểm SHA-256 nếu được cho, sai thì dừng build. Biến môi trường HTTP(S)_PROXY được urllib dùng sẵn.
"""
import hashlib
import io
import os
import sys
import urllib.request
import zipfile


def main() -> None:
    url, expected, target, *members = sys.argv[1:]
    with urllib.request.urlopen(url, timeout=120) as response:
        data = response.read()
    digest = hashlib.sha256(data).hexdigest()
    print(f"{url}: {len(data)} bytes, sha256 {digest}")
    if expected != "-" and digest != expected:
        sys.exit(f"SHA-256 mismatch for {url}: expected {expected}")
    os.makedirs(target, exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for wanted in members:
            if wanted.endswith("/"):
                # Cả thư mục, bỏ thành phần đầu (tên-repo-nhánh/) của zip GitHub.
                for name in archive.namelist():
                    rest = name.split("/", 1)[1] if "/" in name else ""
                    if rest.startswith(wanted) and not name.endswith("/"):
                        path = os.path.join(target, rest)
                        os.makedirs(os.path.dirname(path), exist_ok=True)
                        with open(path, "wb") as out:
                            out.write(archive.read(name))
                continue
            matches = [n for n in archive.namelist() if n == wanted or n.endswith("/" + wanted)]
            if not matches:
                sys.exit(f"{wanted} not found in {url}")
            with open(os.path.join(target, os.path.basename(wanted)), "wb") as out:
                out.write(archive.read(matches[0]))


if __name__ == "__main__":
    main()
