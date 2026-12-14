"""Local document import. Never starts Office or fetches external links."""
import base64
from io import BytesIO
from itertools import islice
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from zipfile import ZipFile

from analysis_data import Problem

serial = Lock()
engine = None
LIMIT = 100


def ocr(raw):
    global engine
    from PIL import Image
    import numpy as np
    from rapidocr_onnxruntime import RapidOCR
    with Image.open(BytesIO(raw)) as im:
        if im.width * im.height > 32000000:
            raise ValueError()
        im.thumbnail((1500, 1500))
        pixels = np.asarray(im.convert("RGB"))[:, :, ::-1].copy()
    if engine is None:
        engine = RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)
    rows, _ = engine(pixels, use_cls=False)
    return "\n".join(text for _, text, confidence in rows or [] if confidence >= .58)


def slide_text(shapes):
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    for shape in shapes:
        if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
            yield from slide_text(shape.shapes)
        elif shape.has_text_frame:
            yield shape.text
        elif shape.has_table:
            for row in shape.table.rows:
                yield " | ".join(cell.text for cell in row.cells)


def extract(fmt, raw):
    if fmt == "image":
        return [{"text": ocr(raw), "ocr": True}]
    if fmt == "pdf":
        import pymupdf as pdf
        pages = []
        with pdf.open(stream=raw, filetype="pdf") as doc:
            if doc.needs_pass:
                raise Problem("locked", "请先解除 PDF 密码保护。", 400)
            for i in range(min(len(doc), LIMIT + 1)):
                page = doc[i]
                text = page.get_text(sort=True).strip()
                scale = min(2, 1060 / max(page.rect.width, page.rect.height))
                jpg = page.get_pixmap(matrix=pdf.Matrix(scale, scale)).tobytes("jpeg", jpg_quality=75)
                scan = not text and i < 5
                pages.append({"text":ocr(jpg) if scan else text,"ocr":scan,
                              "preview":"data:image/jpeg;base64,"+base64.b64encode(jpg).decode()})
        return pages
    if fmt == "ppt":
        from legacy_ppt import pages
        with TemporaryDirectory() as folder:
            path = Path(folder)/"input.ppt"
            path.write_bytes(raw)
            return [{"text":text} for _, text in islice(pages(path), LIMIT+1)]
    with ZipFile(BytesIO(raw)) as archive:
        if sum(entry.file_size for entry in archive.infolist()) > 256*1024**2:
            raise ValueError()
    if fmt == "pptx":
        from pptx import Presentation
        result = []
        for slide in islice(Presentation(BytesIO(raw)).slides, LIMIT+1):
            lines = list(slide_text(slide.shapes))
            if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
                lines.append(slide.notes_slide.notes_text_frame.text)
            result.append({"text":"\n".join(filter(None,lines))})
        return result
    from docx import Document
    from docx.text.paragraph import Paragraph
    blocks = []
    for part in Document(BytesIO(raw)).iter_inner_content():
        text = part.text if isinstance(part, Paragraph) else "\n".join(
            " | ".join(cell.text for cell in row.cells) for row in part.rows)
        if text.strip():
            if not blocks or len(blocks[-1]["text"]) + len(text) > 1800:
                blocks.append({"text":""})
            blocks[-1]["text"] += text+"\n"
    return blocks


def read_document(data):
    fmt = data["format"]
    if fmt not in ("pdf","ppt","pptx","docx","image"):
        raise ValueError()
    raw = base64.b64decode(data["content"], validate=True)
    if len(raw) > 16*1024**2:
        raise ValueError()
    try:
        with serial:
            pages = extract(fmt, raw)
        if not pages:
            raise ValueError()
        for page in pages:
            page["text"] = page["text"].strip()[:12000]
        return {"pages":pages[:LIMIT],"partial":len(pages)>LIMIT}
    except Problem:
        raise
    except ImportError as exc:
        raise Problem("dependency", f"缺少 {exc.name}，请运行 Setup-MCP.cmd 并重启画板。", 503) from None
    except Exception:
        raise Problem("document", "无法读取该文件，请检查格式，或另存为 PDF 后重试。", 400) from None
