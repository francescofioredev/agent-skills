#!/usr/bin/env python3
"""Parse an XLSX file and output structured JSON to stdout.

Usage:
  python3 parse_xlsx.py <file.xlsx>                  # Full extraction of all sheets
  python3 parse_xlsx.py <file.xlsx> --summary        # Sheet overview only (names, dims, headers, types)
  python3 parse_xlsx.py <file.xlsx> --sheets "A,B"   # Extract only named sheets

Requires: pip install openpyxl
"""

import sys
import json
import os
from datetime import datetime, date

def check_openpyxl():
    try:
        import openpyxl
        return openpyxl
    except ImportError:
        print(json.dumps({
            "error": "openpyxl is not installed. Run: pip install openpyxl",
            "fix": "pip install openpyxl"
        }), file=sys.stderr)
        sys.exit(1)

def detect_column_type(values):
    """Detect column type by sampling non-None values."""
    samples = [v for v in values if v is not None and str(v).strip() != ""]
    if not samples:
        return "empty"

    numeric_count = 0
    pct_count = 0
    date_count = 0
    currency_count = 0

    for v in samples[:50]:
        s = str(v).strip()

        # Check percentage
        if s.endswith("%"):
            pct_count += 1
            continue

        # Check currency patterns
        if s.startswith(("$", "EUR", "GBP", "USD", "CHF")) or s.startswith(("\u20ac", "\u00a3")):
            currency_count += 1
            continue

        # Check date
        if isinstance(v, (datetime, date)):
            date_count += 1
            continue

        # Check numeric
        try:
            cleaned = s.replace(",", "").replace(" ", "")
            if cleaned.startswith(("-", "+")):
                cleaned = cleaned[1:]
            if cleaned.replace(".", "", 1).isdigit():
                numeric_count += 1
                # Also check if it looks like a percentage (0-1 range)
                fval = float(s.replace(",", ""))
                if 0 < fval < 1 and "." in s:
                    pct_count += 1
                continue
        except (ValueError, TypeError):
            pass

    total = len(samples)
    if total == 0:
        return "empty"

    if pct_count / total > 0.5:
        return "percentage"
    if currency_count / total > 0.5:
        return "currency"
    if date_count / total > 0.5:
        return "date"
    if numeric_count / total > 0.5:
        return "numeric"
    return "text"

def serialize_value(v):
    """Convert cell value to JSON-serializable form."""
    if v is None:
        return None
    if isinstance(v, datetime):
        return v.isoformat()
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, (int, float)):
        return v
    return str(v)

def find_header_row(ws, max_scan=10):
    """Find the first row that looks like a header (most non-empty text cells)."""
    best_row = 1
    best_score = 0

    for row_idx in range(1, min(max_scan + 1, ws.max_row + 1)):
        score = 0
        for col_idx in range(1, ws.max_column + 1):
            cell = ws.cell(row=row_idx, column=col_idx)
            if cell.value is not None and isinstance(cell.value, str) and cell.value.strip():
                score += 1
        if score > best_score:
            best_score = score
            best_row = row_idx

    return best_row

def process_sheet(ws, sheet_name, summary_only=False):
    """Process a single worksheet."""
    if ws.max_row is None or ws.max_row < 1:
        return {
            "name": sheet_name,
            "row_count": 0,
            "col_count": 0,
            "headers": [],
            "column_types": [],
            "rows": [],
            "summary": {"numeric_cols": [], "pct_cols": [], "currency_cols": [], "date_cols": [], "text_cols": []}
        }

    header_row_idx = find_header_row(ws)

    # Extract headers
    headers = []
    for col_idx in range(1, (ws.max_column or 0) + 1):
        val = ws.cell(row=header_row_idx, column=col_idx).value
        headers.append(str(val).strip() if val is not None else f"Column_{col_idx}")

    # Remove trailing empty columns
    while headers and headers[-1].startswith("Column_"):
        last_col = len(headers)
        has_data = False
        for row_idx in range(header_row_idx + 1, min((ws.max_row or 0) + 1, header_row_idx + 20)):
            if ws.cell(row=row_idx, column=last_col).value is not None:
                has_data = True
                break
        if not has_data:
            headers.pop()
        else:
            break

    num_cols = len(headers)
    if num_cols == 0:
        return {
            "name": sheet_name,
            "row_count": 0,
            "col_count": 0,
            "headers": [],
            "column_types": [],
            "rows": [],
            "summary": {"numeric_cols": [], "pct_cols": [], "currency_cols": [], "date_cols": [], "text_cols": []}
        }

    # Extract data rows
    data_rows = []
    for row_idx in range(header_row_idx + 1, (ws.max_row or 0) + 1):
        row_values = []
        all_empty = True
        for col_idx in range(1, num_cols + 1):
            val = ws.cell(row=row_idx, column=col_idx).value
            row_values.append(val)
            if val is not None and str(val).strip() != "":
                all_empty = False
        if not all_empty:
            data_rows.append(row_values)

    # Detect column types
    column_types = []
    for col_idx in range(num_cols):
        col_values = [row[col_idx] for row in data_rows]
        column_types.append(detect_column_type(col_values))

    # Build summary
    summary = {
        "numeric_cols": [headers[i] for i, t in enumerate(column_types) if t == "numeric"],
        "pct_cols": [headers[i] for i, t in enumerate(column_types) if t == "percentage"],
        "currency_cols": [headers[i] for i, t in enumerate(column_types) if t == "currency"],
        "date_cols": [headers[i] for i, t in enumerate(column_types) if t == "date"],
        "text_cols": [headers[i] for i, t in enumerate(column_types) if t == "text"]
    }

    result = {
        "name": sheet_name,
        "row_count": len(data_rows),
        "col_count": num_cols,
        "headers": headers,
        "column_types": column_types,
        "summary": summary
    }

    if not summary_only:
        rows = []
        for row_values in data_rows:
            row_dict = {}
            for col_idx, header in enumerate(headers):
                row_dict[header] = serialize_value(row_values[col_idx])
            rows.append(row_dict)
        result["rows"] = rows

    return result

def main():
    args = sys.argv[1:]

    if not args or args[0] in ("-h", "--help"):
        print(__doc__)
        sys.exit(0)

    filepath = args[0]
    summary_only = "--summary" in args
    sheets_filter = None

    for i, arg in enumerate(args):
        if arg == "--sheets" and i + 1 < len(args):
            sheets_filter = [s.strip() for s in args[i + 1].split(",")]

    if not os.path.isfile(filepath):
        print(json.dumps({"error": f"File not found: {filepath}"}), file=sys.stderr)
        sys.exit(1)

    if not filepath.lower().endswith(".xlsx"):
        print(json.dumps({"error": f"Not an XLSX file: {filepath}"}), file=sys.stderr)
        sys.exit(1)

    openpyxl = check_openpyxl()

    try:
        wb = openpyxl.load_workbook(filepath, read_only=True, data_only=True)
    except Exception as e:
        print(json.dumps({"error": f"Could not open workbook: {str(e)}"}), file=sys.stderr)
        sys.exit(1)

    sheet_names = wb.sheetnames
    if sheets_filter:
        sheet_names = [s for s in sheet_names if s in sheets_filter]
        missing = [s for s in sheets_filter if s not in wb.sheetnames]
        if missing:
            print(json.dumps({"warning": f"Sheets not found: {missing}", "available": wb.sheetnames}), file=sys.stderr)

    sheets_output = []
    for name in sheet_names:
        ws = wb[name]
        sheet_data = process_sheet(ws, name, summary_only=summary_only)
        sheets_output.append(sheet_data)

    output = {
        "filename": os.path.basename(filepath),
        "sheet_count": len(wb.sheetnames),
        "extracted_sheets": len(sheets_output),
        "all_sheet_names": wb.sheetnames,
        "sheets": sheets_output
    }

    wb.close()
    print(json.dumps(output, indent=2, ensure_ascii=False))

if __name__ == "__main__":
    main()
