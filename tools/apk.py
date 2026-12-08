"""Package and v2-sign the locally compiled DEX and bundled app assets."""
from io import BytesIO
from pathlib import Path
import hashlib
import struct
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile

def pack(fmt, *args):
    return struct.pack("<" + fmt, *args)

def chunk(kind, header, parts):
    return pack("HHI", kind, 8 + len(header), 8 + len(header) + len(parts)) + header + parts

NS = "http://schemas.android.com/apk/res/android"
ATTR = {
    "theme":0x01010000, "label":0x01010001, "icon":0x01010002, "name":0x01010003,
    "permission":0x01010006, "exported":0x01010010, "excludeFromRecents":0x01010017, "launchMode":0x0101001d,
    "minSdkVersion":0x0101020c, "versionCode":0x0101021b, "versionName":0x0101021c,
    "targetSdkVersion":0x01010270, "allowBackup":0x01010280, "directBootAware":0x01010505,
    "foregroundServiceType":0x01010599, "configChanges":0x0101001f,
    "roundIcon":0x0101052c,
}
RES = {
    "@mipmap/zaoba_launcher":0x7f020000,
    "@drawable/zaoba_background":0x7f010000,
    "@drawable/zaoba_foreground":0x7f010001,
    "@android:style/Theme.Material.Light.NoActionBar":0x01030241,
}
MISSING = 0xffffffff

def string_pool(strings):
    offsets, binary = [], bytearray()
    def length(n):
        return bytes((n,)) if n < 128 else bytes((0x80 | (n >> 8), n & 255))
    for s in strings:
        encoded = s.encode("utf-8")
        offsets.append(len(binary))
        binary += length(len(s.encode("utf-16le")) // 2) + length(len(encoded)) + encoded + b"\0"
    binary += b"\0" * (-len(binary) % 4)
    return chunk(1,pack("IIIII",len(strings),0,0x100,28+4*len(strings),0),
                 pack("I"*len(strings),*offsets)+binary)

def binary_xml(root, attributes):
    names = sorted(attributes, key=attributes.get)
    strings = names[:]
    order = dict(zip(strings,range(len(strings))))

    def index(s):
        if s not in order:
            order[s] = len(strings)
            strings.append(s)
        return order[s]

    def entry(key, val):
        ns, key = key[1:].split("}") if key.startswith("{") else (None,key)
        if val in RES:
            raw, kind, data = MISSING, 1, RES[val]
        elif val in ("true","false"):
            raw, kind, data = MISSING, 0x12, MISSING if val == "true" else 0
        elif key in ("versionCode","minSdkVersion","targetSdkVersion"):
            raw, kind, data = MISSING, 0x10, int(val)
        elif key == "launchMode":
            raw, kind, data = MISSING, 0x10, {"singleTop":1}[val]
        elif key == "configChanges":
            masks = {"keyboardHidden":0x20, "orientation":0x80, "screenSize":0x400}
            raw, kind, data = MISSING, 0x11, sum(masks[part] for part in val.split("|"))
        elif key == "foregroundServiceType":
            raw, kind, data = MISSING, 0x11, {"mediaPlayback":2,"systemExempted":0x400}[val]
        else:
            raw, kind, data = index(val), 3, index(val)
        return pack("IIIHBBI", index(ns) if ns else MISSING,index(key),raw,8,0,kind,data)

    line = pack("II", 1, MISSING)
    prefix = pack("II", index("android"), index(NS))
    def encode(elem):
        tag = pack("II", MISSING, index(elem.tag))
        attrs = sorted(elem.attrib.items(), key=lambda item:attributes.get(item[0].split("}")[-1],0))
        extension = tag + pack("HHHHHH", 20,20,len(attrs),0,0,0)
        start = chunk(0x0102, line, extension + b"".join(entry(k,v) for k,v in attrs))
        end = chunk(0x0103, line, tag)
        return start + b"".join(encode(child) for child in elem) + end

    xml = chunk(0x0100, line, prefix) + encode(root) + chunk(0x0101, line, prefix)
    table = string_pool(strings)
    mapping = chunk(0x0180,b"",pack("I"*len(names),*(attributes[n] for n in names)))
    return chunk(3,b"",table+mapping+xml)

def binary_manifest(path):
    root = ET.parse(path).getroot()
    root.set("package","com.zaoba.alarm")
    root.set("{"+NS+"}versionCode","25")
    root.set("{"+NS+"}versionName","1.24")
    sdk = ET.Element("uses-sdk", {"{"+NS+"}minSdkVersion":"28", "{"+NS+"}targetSdkVersion":"34"})
    root.insert(0, sdk)
    return binary_xml(root, ATTR)

ICON_PATHS = (
    "res/drawable-nodpi/zaoba_background.png",
    "res/drawable-nodpi/zaoba_foreground.png",
    "res/mipmap-anydpi-v26/zaoba_launcher.xml",
)

def resource_table():
    type_pool = string_pool(["drawable","mipmap"])
    key_pool = string_pool(["zaoba_background","zaoba_foreground","zaoba_launcher"])

    def file_type(typ, density, sdk, paths):
        prefix = pack("BBHI",typ,0,0,len(paths))
        spec = chunk(0x0202,prefix,pack("I"*len(paths),*(0 for _ in paths)))
        config = bytearray(64)
        struct.pack_into("<I",config,0,len(config))
        struct.pack_into("<H",config,14,density)
        struct.pack_into("<H",config,24,sdk)
        offsets = b"".join(pack("I",16*i) for i in range(len(paths)))
        values = b"".join(pack("HHIHBBI",8,0,i,8,0,3,i) for i in paths)
        return spec + chunk(0x0201,prefix+pack("I",20+len(config)+len(offsets))+config,offsets+values)

    name = "com.zaoba.alarm".encode("utf-16le").ljust(256,b"\0")
    package_header = pack("I",0x7f)+name+pack("IIIII",288,2,288+len(type_pool),3,0)
    package = chunk(0x0200,package_header,type_pool+key_pool
                    +file_type(1,0xffff,0,(0,1))+file_type(2,0xfffe,26,(2,)))
    return chunk(2,pack("I",1),string_pool(ICON_PATHS)+package)

def apk_zip(main, dex):
    out = BytesIO()
    with zipfile.ZipFile(out, "w") as apk:
        def write(name, data, store=False):
            info = zipfile.ZipInfo(name, (2026,12,1,0,0,0))
            info.compress_type = zipfile.ZIP_STORED if store else zipfile.ZIP_DEFLATED
            if store:
                offset = out.tell() + 30 + len(name.encode("utf-8"))
                if offset % 4:
                    length = -offset % 4
                    info.extra = pack("HH",0xd935,length) + b"\0"*length
            apk.writestr(info, data)
        write("AndroidManifest.xml",binary_manifest(main/"AndroidManifest.xml"))
        write("classes.dex",dex.read_bytes(),True)
        write("resources.arsc",resource_table(),True)
        for name in ICON_PATHS[:-1]:
            write(name,(main/name).read_bytes(),True)
        adaptive = ET.parse(main/ICON_PATHS[-1]).getroot()
        write(ICON_PATHS[-1],binary_xml(adaptive,{"drawable":0x01010199}))
        for path in sorted((main/"assets").iterdir()):
            write("assets/"+path.name,path.read_bytes())
    return out.getvalue()

def digest(parts):
    chunks = []
    for part in parts:
        for offset in range(0,len(part),1048576):
            value = part[offset:offset+1048576]
            chunks.append(hashlib.sha256(b"\xA5"+pack("I",len(value))+value).digest())
    return hashlib.sha256(b"\x5A"+pack("I",len(chunks))+b"".join(chunks)).digest()

def sign(apk, key, certificate):
    eocd = len(apk)-22
    assert apk[eocd:eocd+4] == b"PK\x05\x06"
    directory = struct.unpack_from("<I",apk,eocd+16)[0]
    algo = pack("I",0x0103)
    content = digest((apk[:directory],apk[directory:eocd],apk[eocd:]))
    def lp(value):
        return pack("I",len(value))+value
    def ssl(*args, data=None):
        return subprocess.run(("openssl",*args),input=data,check=True,stdout=subprocess.PIPE).stdout
    cert = ssl("x509","-in",str(certificate),"-outform","DER")
    pub = ssl("pkey","-in",str(key),"-pubout","-outform","DER")
    signed_data = lp(lp(algo+lp(content))) + lp(lp(cert)) + lp(b"")
    signature = ssl("dgst","-sha256","-sign",str(key),data=signed_data)
    signer = lp(signed_data) + lp(lp(algo+lp(signature))) + lp(pub)
    payload = lp(lp(signer))
    pair = pack("QI",4+len(payload),0x7109871a) + payload
    size = pack("Q",len(pair)+24)
    block = size + pair + size + b"APK Sig Block 42"
    return apk[:directory] + block + apk[directory:eocd+16] + pack("I",directory+len(block)) + apk[eocd+20:]

if __name__ == "__main__":
    main, dex, key, cert, target = map(Path,sys.argv[1:])
    target.write_bytes(sign(apk_zip(main,dex),key,cert))
