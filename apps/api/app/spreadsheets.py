from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import pandas as pd

from .spreadsheet_analysis import ai_plan, analyse, compare_sheets, records, worksheet_questions, worksheet_schema

MAX_ROWS = 100_000
MAX_COLUMNS = 200
MAX_CELLS = 1_000_000
MAX_SHEETS = 30
EXTENSIONS = {".csv", ".xls", ".xlsx"}


def parse(raw, extension):
    options = {"nrows": MAX_ROWS + 1, "keep_default_na": False, "na_values": [""]}
    if extension == ".csv":
        frame = pd.read_csv(BytesIO(raw), encoding="utf-8-sig", **options)
        if not isinstance(frame.index, pd.RangeIndex):
            raise ValueError("The CSV has more values in a row than column headings. Check the delimiter and quote values containing commas.")
        sheets = {"CSV": frame}
    else:
        if extension == ".xlsx":
            with ZipFile(BytesIO(raw)) as archive:
                if sum(entry.file_size for entry in archive.infolist()) > 100 * 1024**2:
                    raise ValueError("The expanded Excel workbook is too large.")
        engine = "openpyxl" if extension == ".xlsx" else "xlrd"
        with pd.ExcelFile(BytesIO(raw), engine=engine) as workbook:
            if len(workbook.sheet_names) > MAX_SHEETS:
                raise ValueError(f"Choose a workbook with at most {MAX_SHEETS} worksheets.")
            sheets = {}
            cells = 0
            for name in workbook.sheet_names:
                frame = pd.read_excel(workbook, sheet_name=name, **options)
                if len(frame) > MAX_ROWS or len(frame.columns) > MAX_COLUMNS:
                    raise ValueError(f"Each worksheet can have up to {MAX_ROWS:,} rows and {MAX_COLUMNS} columns.")
                cells += frame.size
                if cells > MAX_CELLS:
                    raise ValueError("The workbook exceeds the one-million-cell limit.")
                sheets[name] = frame
    sheets = {name: frame for name, frame in sheets.items() if not frame.empty}
    if not sheets:
        raise ValueError("The spreadsheet needs a header row and at least one data row.")
    if any(len(f) > MAX_ROWS or len(f.columns) > MAX_COLUMNS or f.size > MAX_CELLS for f in sheets.values()):
        raise ValueError(f"Use at most {MAX_ROWS:,} rows, {MAX_COLUMNS} columns and one million cells.")
    for frame in sheets.values():
        frame.columns = frame.columns.map(str)
    return sheets


def load_workbook(name, raw):
    extension = Path(name).suffix.lower()
    if extension not in EXTENSIONS:
        raise ValueError("Choose a CSV, XLSX, or XLS spreadsheet.")
    try:
        return parse(raw, extension)
    except (UnicodeError, pd.errors.ParserError, pd.errors.EmptyDataError) as exc:
        raise ValueError("Use a readable spreadsheet with a header row.") from exc
    except ValueError as exc:
        if str(exc).startswith(("The ", "Choose ", "Use ", "Each ")):
            raise
        raise ValueError("The spreadsheet could not be read.") from exc
    except Exception as exc:
        raise ValueError("The spreadsheet could not be read. Check that it opens in Excel.") from exc


def worksheet(sheets, name=None, comparison=None):
    name = next(iter(sheets)) if name is None else name
    if not isinstance(name, str) or name not in sheets:
        raise ValueError("Choose an available worksheet.")
    if comparison is not None and (not isinstance(comparison, str) or comparison == name or comparison not in sheets):
        raise ValueError("Choose a different worksheet from the same workbook.")
    frame = sheets[name]
    schema = worksheet_schema(frame)
    if comparison:
        other_schema = {column["name"]: column["type"] for column in worksheet_schema(sheets[comparison])}
        schema = [column if other_schema[column["name"]] == column["type"] else {**column, "type": "text"}
                  for column in schema if column["name"] in other_schema]
    return name, frame, schema


def preview_workbook(sheets, name=None, comparison=None):
    name, frame, schema = worksheet(sheets, name, comparison)
    return {"sheet": name, "sheets": list(sheets), "row_count": len(frame), "columns": list(frame.columns),
            "sample_rows": records(frame.head(8)), "questions": list(worksheet_questions(schema, bool(comparison), frame))}


def run_analysis(sheets, inputs, options, gateway):
    comparison = inputs.get("comparison_sheet")
    name, frame, schema = worksheet(sheets, inputs.get("sheet"), comparison)
    question = inputs["question"].strip()
    if not question:
        raise ValueError("Enter a question about the worksheet.")
    if options.get("analysis_mode") == "Suggested":
        plan = worksheet_questions(schema, bool(comparison), frame).get(question)
        if plan is None:
            raise ValueError("Choose a suggested question for the selected worksheet.")
        usage = None
    else:
        plan, usage = ai_plan(gateway, question, schema, bool(comparison))
    result = compare_sheets({name: frame, comparison: sheets[comparison]}, plan) if comparison else analyse(frame, plan)
    return {**result, "text": result["answer"], "sheet": name, "comparison_sheet": comparison,
            "sample_rows": records(frame.head(8)), "row_count": len(frame)}, usage


