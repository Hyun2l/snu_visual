"""외부 라이브러리 없이 .xlsx 시트(기본 첫 시트)를 행 목록으로 읽는다 (xlsx = xml 묶음 zip).
값만 읽고 수식·매크로는 실행하지 않는다."""
import re
import zipfile
import xml.etree.ElementTree as ET

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def _col(ref):
    n = 0
    for ch in re.match(r"[A-Z]+", ref).group(0):
        n = n * 26 + ord(ch) - 64
    return n - 1


def read_rows(path, sheet_index=0):
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS):
                shared.append("".join(t.text or "" for t in si.iter("{%s}t" % NS["m"])))
        sheets = sorted((n for n in z.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)),
                        key=lambda n: int(re.search(r"\d+", n).group()))
        sheet = sheets[sheet_index]
        with z.open(sheet) as f:
            for _, el in ET.iterparse(f):
                if el.tag != "{%s}row" % NS["m"]:
                    continue
                row = {}
                for c in el.findall("m:c", NS):
                    v = c.find("m:v", NS)
                    if v is None:
                        t = c.find("m:is/m:t", NS)
                        val = t.text if t is not None else ""
                    elif c.get("t") == "s":
                        val = shared[int(v.text)]
                    else:
                        val = v.text
                    row[_col(c.get("r"))] = val
                el.clear()
                yield [row.get(i, "") for i in range(max(row) + 1)] if row else []
