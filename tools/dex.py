"""Offline DEX writer for the Java bytecode subset used by this project."""
from collections import defaultdict, deque
from pathlib import Path
import hashlib
import re
import struct
import sys
import zlib

def u16(*values):
    return struct.pack("<" + "H" * len(values), *(value & 65535 for value in values))

def u32(*values):
    return struct.pack("<" + "I" * len(values), *(value & 0xffffffff for value in values))

def uleb(value):
    result = bytearray()
    while value > 127:
        result.append((value & 127) | 128)
        value >>= 7
    result.append(value)
    return result

def sleb(value):
    result = bytearray()
    while not (-64 <= value < 64):
        result.append((value & 127) | 128)
        value >>= 7
    result.append(value & 127)
    return result

def width(typ):
    return 2 if typ in ("J", "D") else int(typ != "V")

def args(desc):
    return tuple(re.findall(r"\[*L[^;]+;|\[*[VZBCSIJFD]", desc[1:desc.index(")")]))

def ret(desc):
    return desc.split(")", 1)[1]

def shorty(desc):
    return "".join("L" if value[0] in "L[" else value for value in (ret(desc), *args(desc)))

def field_offset(typ):
    return {"[": 2, "L": 2, "Z": 3, "B": 4, "C": 5, "S": 6, "J": 1, "D": 1}.get(typ[0], 0)

def mutf8(value):
    units = struct.unpack("> " + "H" * (len(value.encode("utf-16be")) // 2), value.encode("utf-16be"))
    data = bytearray()
    for unit in units:
        if 1 <= unit <= 127:
            data.append(unit)
        elif unit < 2048:
            data.extend((0xc0 | (unit >> 6), 0x80 | (unit & 63)))
        else:
            data.extend((0xe0 | (unit >> 12), 0x80 | ((unit >> 6) & 63), 0x80 | (unit & 63)))
    return uleb(len(units)) + data + b"\0"

class Reader:
    def __init__(self, data):
        self.data = data
        self.pos = 0

    def take(self, size):
        result = self.data[self.pos:self.pos + size]
        assert len(result) == size
        self.pos += size
        return result

    def number(self, size):
        return int.from_bytes(self.take(size), "big")

    def b(self): return self.number(1)
    def s(self): return self.number(2)
    def i(self): return self.number(4)

class ClassFile:
    def __init__(self, path):
        reader = Reader(path.read_bytes())
        assert reader.i() == 0xcafebabe
        reader.i()
        count = reader.s()
        cp = [None]
        while len(cp) < count:
            tag = reader.b()
            if tag == 1:
                value = reader.take(reader.s()).decode("utf-8")
            elif tag in (3, 4):
                value = reader.i()
            elif tag in (5, 6):
                value = reader.number(8)
            elif tag in (7, 8, 16, 19, 20):
                value = reader.s()
            elif tag in (9, 10, 11, 12, 17, 18):
                value = (reader.s(), reader.s())
            elif tag == 15:
                value = (reader.b(), reader.s())
            else:
                raise ValueError(tag)
            cp.append((tag, value))
            if tag in (5, 6):
                cp.append(None)
        self.cp = cp
        self.flags = reader.s()
        self.name = self.typ(reader.s())
        self.parent = self.typ(reader.s())
        self.interfaces = [self.typ(reader.s()) for _ in range(reader.s())]
        self.fields = self.members(reader)
        self.methods = self.members(reader)
        self.attrs = self.attributes(reader)

    def text(self, index): return self.cp[index][1]

    def typ(self, index):
        name = self.text(self.text(index))
        return name if name.startswith("[") else "L" + name + ";"

    def ref(self, index):
        owner, names = self.text(index)
        name, desc = self.text(names)
        return (self.typ(owner), self.text(name), self.text(desc))

    def attributes(self, reader):
        return {self.text(reader.s()): reader.take(reader.i()) for _ in range(reader.s())}

    def members(self, reader):
        result = {}
        for _ in range(reader.s()):
            flags, name, desc = reader.s(), self.text(reader.s()), self.text(reader.s())
            result[(self.name, name, desc)] = (flags, self.attributes(reader))
        return result

    def constant(self, index):
        tag, value = self.cp[index]
        if tag == 8:
            return "string", self.text(value)
        if tag == 7:
            return "type", self.typ(index)
        if tag in (3, 4):
            return "int", value
        if tag in (5, 6):
            return "wide", value
        raise ValueError(tag)

    def code(self, member):
        reader = Reader(self.methods[member][1]["Code"])
        max_stack, locals_count = reader.s(), reader.s()
        bytecode = reader.take(reader.i())
        handlers = []
        for _ in range(reader.s()):
            start, end, target, typ = (reader.s() for _ in range(4))
            handlers.append((start, end, target, self.typ(typ) if typ else None))
        return max_stack, locals_count, bytecode, handlers

BRANCH = {
    0x99: 0x38, 0x9a: 0x39, 0x9b: 0x3a, 0x9c: 0x3b, 0x9d: 0x3c, 0x9e: 0x3d,
    0x9f: 0x32, 0xa0: 0x33, 0xa1: 0x34, 0xa2: 0x35, 0xa3: 0x36, 0xa4: 0x37,
    0xa5: 0x32, 0xa6: 0x33, 0xc6: 0x38, 0xc7: 0x39,
}
CONSTANT_POOL = set(range(0xb2, 0xba)) | {0x13, 0x14, 0xbb, 0xbd, 0xc0}
INDEXED = {0x15,0x16,0x17,0x18,0x19,0x36,0x37,0x38,0x39,0x3a}

class Instructions:
    def __init__(self, cls, method):
        self.cls = cls
        self.method = method
        self.flags = cls.methods[method][0]
        self.max_stack, self.locals, source, self.handlers = cls.code(method)
        self.reg_base = 8
        self.stack = self.reg_base + self.locals
        self.parameters = ([] if self.flags & 8 else [cls.name]) + list(args(method[2]))
        self.ins = sum(map(width, self.parameters))
        self.regs = self.stack + self.max_stack + self.ins
        self.outs = 0
        self.source_end = len(source)
        self.ops = {}
        reader = Reader(source)
        while reader.pos < len(source):
            pos = reader.pos
            op = reader.b()
            arg = None
            if op in BRANCH or op == 0xa7:
                arg = pos + int.from_bytes(reader.take(2), "big", signed=True)
            elif op in CONSTANT_POOL:
                arg = reader.s()
                if op == 0xb9:
                    reader.s()
            elif op in INDEXED or op in (0x12, 0xbc):
                arg = reader.b()
            elif op == 0x10:
                arg = int.from_bytes(reader.take(1), "big", signed=True)
            elif op == 0x11:
                arg = int.from_bytes(reader.take(2), "big", signed=True)
            elif op == 0x84:
                arg = (reader.b(), int.from_bytes(reader.take(1), "big", signed=True))
            self.ops[pos] = (op, arg, reader.pos)
        self.height = self.stack_heights()

    def effect(self, op, arg):
        if op in INDEXED:
            return (2 if op in (0x16,0x18) else 1) if op < 0x36 else (-2 if op in (0x37,0x39) else -1)
        if 0x1a <= op <= 0x2d:
            return 2 if (op - 0x1a) // 4 in (1,3) else 1
        if 0x3b <= op <= 0x4e:
            return -2 if (op - 0x3b) // 4 in (1,3) else -1
        if op in (0x01,0x02,0x03,0x04,0x05,0x06,0x07,0x08,0x10,0x11,0x12,0x13,0xbb,0x59):
            return 1
        if op in (0x09,0x0a,0x14): return 2
        if op in (0x32,0x57,0x60,0x68,0x6c,0x80,0xac,0xb0,0xbf): return -1
        if op in (0x61,0x65,0xad): return -2
        if op == 0x94: return -3
        if op == 0x50: return -4
        if op in (0x84,0xa7,0xb1,0xbc,0xbe,0xc0): return 0
        if op in BRANCH: return -2 if 0x9f <= op <= 0xa6 else -1
        if op in (0xb2,0xb3,0xb4,0xb5):
            w = width(self.cls.ref(arg)[2])
            return {0xb2:w,0xb3:-w,0xb4:w-1,0xb5:-w-1}[op]
        if 0xb6 <= op <= 0xb9:
            desc = self.cls.ref(arg)[2]
            return width(ret(desc)) - sum(map(width, args(desc))) - int(op != 0xb8)
        raise ValueError((hex(op), self.method))

    def stack_heights(self):
        tasks = deque([(0, 0)] + [(target, 1) for _, _, target, _ in self.handlers])
        heights = {}
        while tasks:
            pos, height = tasks.popleft()
            if pos in heights:
                assert heights[pos] == height, (self.method, pos)
                continue
            heights[pos] = height
            op, arg, following = self.ops[pos]
            next_height = height + self.effect(op, arg)
            assert 0 <= next_height <= self.max_stack, (self.method, pos, height, op)
            if op in BRANCH or op == 0xa7:
                tasks.append((arg, next_height))
            if op not in (0xa7, 0xac, 0xad, 0xb0, 0xb1, 0xbf):
                tasks.append((following, next_height))
        assert len(heights) == len(self.ops), self.method
        return heights

    def generate(self, pools):
        words, labels, patches = [], {}, []
        strings, types, methods, fields = pools.si, pools.ti, pools.mi, pools.fi
        handlers = {target for _, _, target, _ in self.handlers}

        def emit(*values):
            words.extend(value & 65535 for value in values)

        def move(dest, src, typ):
            if dest == src:
                return
            opcode = 9 if typ[0] in "L[" else (6 if width(typ) == 2 else 3)
            emit(opcode, dest, src)

        def const(dest, val, wide=False):
            if wide:
                emit(0x18 | dest << 8, val, val >> 16, val >> 32, val >> 48)
            else:
                emit(0x14 | dest << 8, val, val >> 16)

        incoming = self.regs - self.ins
        for typ in self.parameters:
            move(self.reg_base + incoming - (self.regs - self.ins), incoming, typ)
            incoming += width(typ)
        for pos, (op, arg, following) in self.ops.items():
            labels[pos] = len(words)
            if pos in handlers:
                emit(0x0d | self.stack << 8)
            top = self.stack + self.height[pos]
            if op in INDEXED or 0x1a <= op <= 0x2d or 0x3b <= op <= 0x4e:
                load = op < 0x36
                if op in INDEXED:
                    kind, index = op - (0x15 if load else 0x36), arg
                else:
                    kind, index = divmod(op - (0x1a if load else 0x3b), 4)
                typ = "IJFDL"[kind]
                local = self.reg_base + index
                if load:
                    move(top, local, typ)
                else:
                    move(local, top - width(typ), typ)
            elif op == 0x01:
                const(top, 0)
            elif 0x02 <= op <= 0x08:
                const(top, op - 3)
            elif op in (0x09,0x0a):
                const(top, op - 9, True)
            elif op in (0x10,0x11):
                const(top, arg)
            elif op in (0x12,0x13,0x14):
                kind, value = self.cls.constant(arg)
                if kind == "string":
                    emit(0x1a | top << 8, strings[value])
                elif kind == "type":
                    emit(0x1c | top << 8, types[value])
                else:
                    const(top, value, kind == "wide")
            elif op == 0xbb:
                emit(0x22 | top << 8, types[self.cls.typ(arg)])
            elif op == 0x59:
                move(top, top - 1, "L")
            elif op == 0x57:
                pass
            elif op == 0xc0:
                emit(0x1f | (top - 1) << 8, types[self.cls.typ(arg)])
            elif op == 0xbe:
                move(0, top - 1, "L")
                emit(0x21)
                move(top - 1, 0, "I")
            elif op == 0x32:
                emit(0x46 | (top - 2) << 8, (top - 2) | (top - 1) << 8)
            elif op == 0xbc:
                array_type = {8: "[B", 11: "[J"}[arg]
                move(0, top - 1, "I")
                emit(0x23, types[array_type])
                move(top - 1, 0, "L")
            elif op == 0x50:
                emit(0x4c | (top - 2) << 8, (top - 4) | (top - 3) << 8)
            elif op == 0x84:
                index, delta = arg
                register = self.reg_base + index
                emit(0xd8 | register << 8, register | (delta & 255) << 8)
            elif op in (0x60,0x68,0x6c,0x80):
                binary = {0x60:0x90,0x68:0x92,0x6c:0x93,0x80:0x96}[op]
                emit(binary | (top - 2) << 8, (top - 2) | (top - 1) << 8)
            elif op in (0x61,0x65,0x94):
                emit({0x61:0x9b,0x65:0x9c,0x94:0x31}[op] | (top - 4) << 8, (top - 4) | (top - 2) << 8)
            elif op in BRANCH:
                if 0x9f <= op <= 0xa6:
                    typ = "L" if op >= 0xa5 else "I"
                    move(0, top - 2, typ)
                    move(1, top - 1, typ)
                    where = len(words)
                    emit(BRANCH[op] | 1 << 12, 0)
                else:
                    where = len(words)
                    emit(BRANCH[op] | (top - 1) << 8, 0)
                patches.append((where, arg, False))
            elif op == 0xa7:
                patches.append((len(words), arg, True))
                emit(0x2a, 0, 0)
            elif op in (0xac,0xad,0xb0,0xb1,0xbf):
                opcode = {0xac:0x0f,0xad:0x10,0xb0:0x11,0xb1:0x0e,0xbf:0x27}[op]
                count = {0xad:2,0xb1:0}.get(op, 1)
                emit(opcode if not count else opcode | (top - count) << 8)
            elif op in (0xb2,0xb3,0xb4,0xb5):
                field = self.cls.ref(arg)
                typ = field[2]
                difference = field_offset(typ)
                w = width(typ)
                if op == 0xb2:
                    emit((0x60 + difference) | top << 8, fields[field])
                elif op == 0xb3:
                    emit((0x67 + difference) | (top - w) << 8, fields[field])
                elif op == 0xb4:
                    move(2, top - 1, "L")
                    emit((0x52 + difference) | 2 << 12, fields[field])
                    move(top - 1, 0, typ)
                else:
                    move(0, top - w, typ)
                    move(2, top - w - 1, "L")
                    emit((0x59 + difference) | 2 << 12, fields[field])
            elif 0xb6 <= op <= 0xb9:
                method = self.cls.ref(arg)
                desc = method[2]
                count = sum(map(width, args(desc))) + int(op != 0xb8)
                first = top - count
                invoke = {0xb6:0x74,0xb7:0x76,0xb8:0x77,0xb9:0x78}[op]
                if op == 0xb7 and method[1] != "<init>" and method[0] != self.cls.name:
                    invoke = 0x75
                emit(invoke | count << 8, methods[method], first if count else 0)
                self.outs = max(self.outs, count)
                typ = ret(desc)
                if width(typ):
                    result = 0x0c if typ[0] in "L[" else (0x0b if width(typ) == 2 else 0x0a)
                    emit(result | first << 8)
            else:
                raise ValueError((self.method, op))
        labels[self.source_end] = len(words)
        for start, target, wide in patches:
            delta = labels[target] - start
            assert delta and (wide or -32768 <= delta <= 32767)
            words[start + 1] = delta & 65535
            if wide:
                words[start + 2] = (delta >> 16) & 65535
        ranges = []
        boundaries = sorted({point for start,end,_,_ in self.handlers for point in (start,end)})
        for start, end in zip(boundaries, boundaries[1:]):
            members = []
            for begin, stop, target, typ in self.handlers:
                if begin <= start and end <= stop:
                    members.append((typ, labels[target]))
                    if typ is None:
                        break
            if members and labels[end] > labels[start]:
                ranges.append((labels[start], labels[end], tuple(members)))
        pool = list(dict.fromkeys(item[2] for item in ranges))
        encoded = uleb(len(pool))
        offsets = {}
        for group in pool:
            offsets[group] = len(encoded)
            all_handler = group[-1][0] is None
            typed = group[:-1] if all_handler else group
            encoded += sleb(-len(typed) if all_handler else len(typed))
            for typ, offset in typed:
                encoded += uleb(types[typ]) + uleb(offset)
            if all_handler:
                encoded += uleb(group[-1][1])
        body = u16(self.regs, self.ins, self.outs, len(ranges)) + u32(0, len(words)) + u16(*words)
        if ranges:
            if len(words) % 2:
                body += u16(0)
            for start, end, group in ranges:
                body += u32(start) + u16(end - start, offsets[group])
            body += encoded
        return body

class Dex:
    def __init__(self, classes):
        self.classes = sorted(classes, key=lambda cls: cls.name)
        self.code = {member: Instructions(cls, member) for cls in self.classes for member in cls.methods}
        fields, methods, types, strings = set(), set(), {"[B", "[J", "Landroid/webkit/JavascriptInterface;"}, set()
        for cls in self.classes:
            types.update((cls.name, cls.parent, *cls.interfaces))
            strings.add(cls.attrs.get("SourceFile") and cls.text(int.from_bytes(cls.attrs["SourceFile"], "big")) or "")
            fields.update(cls.fields)
            methods.update(cls.methods)
        for method, code in self.code.items():
            cls = code.cls
            types.update(typ for _,_,_,typ in code.handlers if typ)
            for op, arg, _ in code.ops.values():
                if 0xb2 <= op <= 0xb5:
                    fields.add(cls.ref(arg))
                elif 0xb6 <= op <= 0xb9:
                    methods.add(cls.ref(arg))
                elif op in (0xbb,0xc0):
                    types.add(cls.typ(arg))
                elif op in (0x12,0x13,0x14):
                    kind, value = cls.constant(arg)
                    if kind == "string": strings.add(value)
                    if kind == "type": types.add(value)
        for owner, name, typ in fields:
            types.update((owner, typ))
            strings.add(name)
        protos = {desc for _,_,desc in methods}
        for owner, name, desc in methods:
            types.update((owner, ret(desc), *args(desc)))
            strings.update((name, shorty(desc)))
        self.strings = sorted(strings | types, key=lambda s:s.encode("utf-16be"))
        self.si = {s:i for i,s in enumerate(self.strings)}
        self.types = sorted(types, key=self.si.get)
        self.ti = {s:i for i,s in enumerate(self.types)}
        self.protos = sorted(protos, key=lambda p:(self.ti[ret(p)], tuple(map(self.ti.get,args(p)))))
        self.pi = {s:i for i,s in enumerate(self.protos)}
        self.fields = sorted(fields, key=lambda f:(self.ti[f[0]],self.si[f[1]],self.ti[f[2]]))
        self.fi = {s:i for i,s in enumerate(self.fields)}
        self.methods = sorted(methods, key=lambda m:(self.ti[m[0]],self.si[m[1]],self.pi[m[2]]))
        self.mi = {s:i for i,s in enumerate(self.methods)}

    def build(self):
        layout = []
        data = bytearray(112)
        def section(kind, count, alignment=4):
            if not count:
                return 0
            data.extend(b"\0" * (-len(data) % alignment))
            offset = len(data)
            layout.append((kind, count, offset))
            return offset
        def align():
            data.extend(b"\0" * (-len(data) % 4))
        def reserve(kind, size, count):
            start = section(kind, count)
            data.extend(b"\0" * (count * size))
            return start

        layout.append((0,1,0))
        so = reserve(1,4,len(self.strings))
        to = section(2,len(self.types))
        for typ in self.types: data.extend(u32(self.si[typ]))
        po = reserve(3,12,len(self.protos))
        fo = section(4,len(self.fields))
        for owner,name,typ in self.fields:
            data.extend(u16(self.ti[owner],self.ti[typ]) + u32(self.si[name]))
        mo = section(5,len(self.methods))
        for owner,name,desc in self.methods:
            data.extend(u16(self.ti[owner],self.pi[desc]) + u32(self.si[name]))
        co = reserve(6,32,len(self.classes))
        data_start = len(data)

        tuples = list(dict.fromkeys(filter(bool, [args(p) for p in self.protos] + [tuple(c.interfaces) for c in self.classes])))
        section(0x1001, len(tuples))
        offsets = {():0}
        for tup in tuples:
            align()
            offsets[tup] = len(data)
            data.extend(u32(len(tup)) + u16(*(self.ti[t] for t in tup)))
        for index,p in enumerate(self.protos):
            struct.pack_into("<III",data,po+index*12,self.si[shorty(p)],self.ti[ret(p)],offsets[args(p)])

        section(0x2002,len(self.strings),1)
        for index,s in enumerate(self.strings):
            struct.pack_into("<I",data,so+index*4,len(data))
            data.extend(mutf8(s))
        bridge = next(c for c in self.classes if c.name.endswith("$Bridge;"))
        annotated = [self.mi[m] for m,(_,a) in bridge.methods.items() if "RuntimeVisibleAnnotations" in a]
        aitem = section(0x2004,1,1)
        data.extend(b"\x01" + uleb(self.ti["Landroid/webkit/JavascriptInterface;"]) + uleb(0))
        aset = section(0x1003,1)
        data.extend(u32(1,aitem))
        adir = section(0x2006,1)
        data.extend(u32(0,0,len(annotated),0))
        for method in sorted(annotated):
            data.extend(u32(method,aset))

        section(0x2001,len(self.code))
        locations = {}
        for key in self.methods:
            if key in self.code:
                align()
                locations[key] = len(data)
                data.extend(self.code[key].generate(self))

        def encode_members(members, indexer, has_code=False):
            previous = 0
            for key, flags in sorted(members,key=lambda member:indexer[member[0]]):
                index = indexer[key]
                data.extend(uleb(index-previous) + uleb(flags))
                previous = index
                if has_code: data.extend(uleb(locations[key]))

        section(0x2000,len(self.classes),1)
        for index,cls in enumerate(self.classes):
            sf, inf, dm, vm = [],[],[],[]
            for key,(flags,_) in cls.fields.items():
                (sf if flags & 8 else inf).append((key,flags))
            for key,(flags,_) in cls.methods.items():
                if key[1] in ("<init>","<clinit>"): flags |= 0x10000
                (dm if flags & 0x1000a else vm).append((key,flags))
            class_data = len(data)
            data.extend(uleb(len(sf)) + uleb(len(inf)) + uleb(len(dm)) + uleb(len(vm)))
            encode_members(sf,self.fi)
            encode_members(inf,self.fi)
            encode_members(dm,self.mi,True)
            encode_members(vm,self.mi,True)
            # Static final constants need their values when referenced by reflection or other builds.
            # The Java compiler inlines every read of these constant fields in this APK.
            static_values = 0
            source = cls.text(int.from_bytes(cls.attrs["SourceFile"],"big"))
            struct.pack_into("<8I",data,co+index*32,self.ti[cls.name],cls.flags&~0x20,self.ti[cls.parent],
                             offsets[tuple(cls.interfaces)],self.si[source],adir if cls is bridge else 0,class_data,static_values)

        mapoff = section(0x1000,1)
        data.extend(u32(len(layout)))
        for typ,count,offset in layout:
            data.extend(u16(typ,0) + u32(count,offset))
        data[:8] = b"dex\n039\0"
        struct.pack_into("<20I",data,32,len(data),112,0x12345678,0,0,mapoff,
                         len(self.strings),so,len(self.types),to,len(self.protos),po,
                         len(self.fields),fo,len(self.methods),mo,len(self.classes),co,len(data)-data_start,data_start)
        data[12:32] = hashlib.sha1(data[32:]).digest()
        struct.pack_into("<I",data,8,zlib.adler32(data[12:]))
        return data

if __name__ == "__main__":
    base = Path(sys.argv[1]) / "com" / "zaoba" / "alarm"
    classes = [ClassFile(path) for path in base.glob("*.class")]
    assert classes, base
    Path(sys.argv[2]).write_bytes(Dex(classes).build())
