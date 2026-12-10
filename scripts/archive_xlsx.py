"""Read worksheet cells and link targets from saved XLSX files."""

import posixpath
import xml.etree.ElementTree as ET
import zipfile

NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
RELATIONSHIP_ID = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def _relationship_targets(archive, path):
    return {
        relation.get("Id"): relation.get("Target")
        for relation in ET.fromstring(archive.read(path))
    }


def workbook_sheets(archive, allowed_names=None):
    shared_strings = [
        "".join(item.itertext())
        for item in ET.fromstring(archive.read("xl/sharedStrings.xml"))
    ]
    targets = _relationship_targets(archive, "xl/_rels/workbook.xml.rels")
    workbook = ET.fromstring(archive.read("xl/workbook.xml"))
    for sheet in workbook.find("s:sheets", NS):
        if allowed_names is not None and sheet.get("name") not in allowed_names:
            continue
        path = posixpath.normpath("xl/" + targets[sheet.get(RELATIONSHIP_ID)])
        yield sheet, path, ET.fromstring(archive.read(path)), shared_strings


def cached_cell_value(cell, cached, shared_strings, *, allow_empty_shared_value=False):
    if cached is None:
        return None
    value = cached.text
    if cell.get("t") == "s" and (value is not None or not allow_empty_shared_value):
        return shared_strings[int(value)]
    return value


def worksheet_link_targets(archive, path):
    folder, filename = posixpath.split(path)
    relationships = f"{folder}/_rels/{filename}.rels"
    if relationships not in archive.namelist():
        return {}
    return _relationship_targets(archive, relationships)


def read_linked_sheets(
    path, allowed_names, allowed_cell=None, *, allow_empty_shared_value=False
):
    sheets = {}
    with zipfile.ZipFile(path) as archive:
        for sheet, part, root, strings in workbook_sheets(archive, allowed_names):
            name = sheet.get("name")
            cells = {}
            for cell in root.findall(".//s:sheetData/s:row/s:c", NS):
                address = cell.get("r")
                if allowed_cell is not None and not allowed_cell(name, address):
                    continue
                cached = cell.find("s:v", NS)
                if cached is not None:
                    cells[address] = {
                        "v": cached_cell_value(
                            cell,
                            cached,
                            strings,
                            allow_empty_shared_value=allow_empty_shared_value,
                        )
                    }
            links = worksheet_link_targets(archive, part)
            for link in root.findall(".//s:hyperlink", NS):
                address = link.get("ref")
                if allowed_cell is None or allowed_cell(name, address):
                    cells.setdefault(address, {})["link"] = links.get(
                        link.get(RELATIONSHIP_ID), link.get("location")
                    )
            sheets[name] = cells
    return sheets
