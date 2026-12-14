"""Read live slides of a binary PowerPoint presentation without starting Office."""
from struct import unpack_from
from olefile import OleFileIO


def pages(path):
    with OleFileIO(str(path)) as ole:
        user = ole.openstream('Current User').read()
        if user[12:16] != bytes.fromhex('5fc091e3'):
            raise ValueError('演示文稿可能已加密')
        edit = unpack_from('<I', user, 16)[0]
        data = ole.openstream('PowerPoint Document').read()

    def record(pos, limit):
        flag, kind, size = unpack_from('<HHI', data, pos)
        end = pos + 8 + size
        if end > limit:
            raise ValueError('PPT 记录越界')
        return flag, kind, pos + 8, end

    def scan(pos, end, depth=0):
        if depth > 32:
            raise ValueError('嵌套过深')
        while pos + 8 <= end:
            flag, kind, start, pos = record(pos, end)
            yield flag, kind, start, pos
            if flag & 15 == 15:
                yield from scan(start, pos, depth+1)

    offsets = {}
    visited = set()
    doc = None
    while edit:
        if edit in visited or len(visited) >= 4096:
            raise ValueError('版本链异常')
        visited.add(edit)
        _, kind, start, end = record(edit, len(data))
        if kind != 4085 or end-start < 28:
            raise ValueError('无有效编辑记录')
        edit, directory, root = unpack_from('<III', data, start+8)
        if doc is None:
            doc = root
        _, kind, pos, end = record(directory, len(data))
        if kind not in (6001,6002):
            raise ValueError('对象索引异常')
        while pos < end:
            header = unpack_from('<I',data,pos)[0]
            first, count = header & 0xfffff, header >> 20
            pos += 4
            if pos+count*4 > end:
                raise ValueError('对象索引越界')
            for i in range(count):
                offsets.setdefault(first+i,unpack_from('<I',data,pos)[0])
                pos += 4

    def text(kind, start, end):
        encoding = 'utf-16-le' if kind == 4000 else 'latin-1'
        return data[start:end].decode(encoding,errors='replace').replace('\r','\n').replace('\v','\n').strip('\x00 \n')

    _, kind, start, end = record(offsets[doc],len(data))
    if kind != 1000:
        raise ValueError('文档对象不可用')
    slides = []
    for flags, kind, lo, hi in scan(start,end):
        if kind != 4080 or flags >> 4 != 0:
            continue
        for _, tag, left, right in scan(lo,hi):
            if tag == 1011:
                slides.append((unpack_from('<I',data,left)[0],[]))
            elif slides and tag in (4000,4008):
                slides[-1][1].append(text(tag,left,right))
        break
    if not slides:
        raise ValueError('没有幻灯片索引')
    for page,(ref,lines) in enumerate(slides,1):
        _, kind, start, end = record(offsets[ref],len(data))
        if kind != 1006:
            raise ValueError('幻灯片对象不可用')
        for _,tag,left,right in scan(start,end):
            if tag in (4000,4008):
                lines.append(text(tag,left,right))
        yield f'第 {page} 页', '\n'.join(dict.fromkeys(filter(None,lines)))
