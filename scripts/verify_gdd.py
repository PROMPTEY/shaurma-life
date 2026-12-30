from pathlib import Path
from zipfile import ZipFile
from docx import Document

ROOT = Path(__file__).resolve().parents[1]
path = ROOT / "GDD.docx"
assert path.exists() and path.stat().st_size > 10000
assert len(list(ROOT.glob("GDD*.docx"))) == 1, "Duplicate GDD files"
with ZipFile(path) as archive:
    assert archive.testzip() is None
    names = archive.namelist()
    assert "word/document.xml" in names
    external = []
    for name in names:
        if name.endswith(".rels"):
            text = archive.read(name).decode("utf-8", errors="replace")
            if 'TargetMode="External"' in text:
                external.append(name)
    assert not external, external
document = Document(path)
text = "\n".join(p.text for p in document.paragraphs) + "\n" + "\n".join(cell.text for table in document.tables for row in table.rows for cell in row.cells)
assert "__MORE__" not in text
assert "C:" + chr(92) + "Users" not in text and "/c/Users" not in text
assert "DRAFT" in text and "8 050" in text and "01.03.2027" in text
assert document.core_properties.title
assert document.core_properties.author
assert document.core_properties.subject
assert document.core_properties.comments
print(f"GDD CHECK: OK; {len(document.paragraphs)} paragraphs, {len(document.tables)} tables, {path.stat().st_size} bytes; no external relationships")
