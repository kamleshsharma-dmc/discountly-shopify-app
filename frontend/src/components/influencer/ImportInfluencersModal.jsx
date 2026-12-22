import { useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";

import { platformApi } from "../../services/platformApi";
import { influencerSchema } from "../validations/influencerSchema";
import { PLATFORMS, normalizePlatform } from "./platforms";

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const MAX_ROWS = 5000;
const ALLOWED_EXTENSIONS = ["csv", "xlsx", "xls"];

// File ke header -> internal field
const HEADER_ALIASES = {
    name: "name",
    influencername: "name",
    email: "email",
    emailaddress: "email",
    contactnumber: "contactNumber",
    contact: "contactNumber",
    phone: "contactNumber",
    phonenumber: "contactNumber",
    mobile: "contactNumber",
    mobilenumber: "contactNumber",
    platform: "platform",
    socialplatform: "platform",
    handle: "handle",
    socialhandle: "handle",
    username: "handle",
    profileurl: "profileUrl",
    url: "profileUrl",
    notes: "notes",
    internalnotes: "notes",
    note: "notes",
    instagramhandle: "handle",
    profilelink: "profileUrl",
    fullname: "name",
    status: "status",
    code: "code",
    couponcode: "code",
    discountcode: "code",
    commissiontype: "commissionType",
    commissionvalue: "commissionValue",
    commission: "commissionValue",
};

const REQUIRED_FIELDS = ["name", "email", "contactNumber"];

const normalizeHeader = (value) =>
    String(value || "")
        .toLowerCase()
        .replace(/[^a-z]/g, "");

// Sample template ke columns: Add influencer form ke labels jaise (profile photo import nahi hoti)
const TEMPLATE_COLUMNS = [
    { header: "Influencer Name", width: 24, required: true, rule: "2–50 characters. Letters, spaces, dots, apostrophes and hyphens." },
    { header: "Email Address", width: 30, required: true, rule: "Valid email. Must be unique; existing emails are skipped." },
    { header: "Contact Number", width: 18, required: true, rule: "7–15 digits. May start with + (e.g. +919876543210)." },
    { header: "Social Platform", width: 18, required: false, rule: `One of: ${PLATFORMS.join(", ")}` },
    { header: "Handle", width: 20, required: false, rule: "Username, with or without @ (max 60 characters)." },
    { header: "Profile URL", width: 38, required: false, rule: "Must start with http:// or https://" },
    { header: "Internal Notes", width: 40, required: false, rule: "Only visible to your team (max 2000 characters)." },
];
const TEMPLATE_SAMPLE_ROWS = [
    ["Riya Sharma", "riya.sharma@example.com", "9876543210", "Instagram", "@riyastyle", "https://instagram.com/riyastyle", "Fashion niche, Mumbai"],
    ["Aman Verma", "aman.verma@example.com", "+91 98765 43211", "YouTube", "amanreviews", "https://youtube.com/@amanreviews", ""],
];

function downloadTemplate() {
    const sheet = XLSX.utils.aoa_to_sheet([TEMPLATE_COLUMNS.map((c) => c.header), ...TEMPLATE_SAMPLE_ROWS]);
    sheet["!cols"] = TEMPLATE_COLUMNS.map((c) => ({ wch: c.width }));
    // Contact Number text hi rahe (Excel leading + / 0 na hataye)
    for (let r = 1; r <= TEMPLATE_SAMPLE_ROWS.length + 200; r += 1) {
        const ref = XLSX.utils.encode_cell({ r, c: 2 });
        sheet[ref] = { ...(sheet[ref] || { v: "" }), t: "s", z: "@" };
    }
    sheet["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: TEMPLATE_SAMPLE_ROWS.length + 200, c: TEMPLATE_COLUMNS.length - 1 } });

    const help = XLSX.utils.aoa_to_sheet([
        ["Column", "Required", "Rules"],
        ...TEMPLATE_COLUMNS.map((c) => [c.header, c.required ? "Yes" : "Optional", c.rule]),
        [],
        ["Fill your influencers in the first sheet (Influencers). Replace or delete the sample rows. Keep the header row as it is."],
    ]);
    help["!cols"] = [{ wch: 18 }, { wch: 10 }, { wch: 90 }];

    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Influencers");
    XLSX.utils.book_append_sheet(book, help, "Instructions");
    XLSX.writeFile(book, "influencer-import-template.xlsx");
}

export default function ImportInfluencersModal({
    existingInfluencers = [],
    onClose,
    onImported,
    campaignId = "",
    campaignName = "",
}) {
    const fileInputRef = useRef(null);

    const [fileName, setFileName] = useState("");
    const [rows, setRows] = useState([]);
    const [fileError, setFileError] = useState("");
    const [importing, setImporting] = useState(false);
    const [progress, setProgress] = useState(0);
    const [result, setResult] = useState(null);

    const existingEmails = useMemo(
        () =>
            new Set(
                existingInfluencers.map((item) =>
                    String(item.email || "").toLowerCase()
                )
            ),
        [existingInfluencers]
    );

    const validRows = rows.filter((row) => row.errors.length === 0);
    const invalidCount = rows.length - validRows.length;

    // ----------------------------------------
    // READ + VALIDATE FILE
    // ----------------------------------------
    const handleFile = async (event) => {
        const file = event.target.files?.[0];

        setRows([]);
        setResult(null);
        setFileError("");
        setFileName("");

        if (!file) return;

        const extension = file.name.split(".").pop().toLowerCase();

        if (!ALLOWED_EXTENSIONS.includes(extension)) {
            setFileError("Only .csv, .xlsx or .xls files are allowed.");
            return;
        }

        if (file.size > MAX_FILE_SIZE) {
            setFileError("File is too large. Maximum size is 5 MB.");
            return;
        }

        try {
            const buffer = await file.arrayBuffer();
            const workbook = XLSX.read(buffer, { type: "array" });
            const sheet = workbook.Sheets[workbook.SheetNames[0]];

            if (!sheet) {
                setFileError("The file has no data.");
                return;
            }

            const rawRows = XLSX.utils.sheet_to_json(sheet, {
                defval: "",
                raw: false, // phone number text hi rahe
            }).filter((row) => Object.values(row).some((v) => String(v).trim() !== "")); // khaali rows chhodo

            if (rawRows.length === 0) {
                setFileError("The file has no data rows.");
                return;
            }

            if (rawRows.length > MAX_ROWS) {
                setFileError(`Maximum ${MAX_ROWS} rows allowed per import.`);
                return;
            }

            // Header mapping
            const headerMap = {};

            Object.keys(rawRows[0]).forEach((header) => {
                const field = HEADER_ALIASES[normalizeHeader(header)];
                if (field && !headerMap[field]) headerMap[field] = header;
            });

            const missing = REQUIRED_FIELDS.filter(
                (field) => !headerMap[field]
            );

            if (missing.length > 0) {
                setFileError(
                    "Invalid format. Required columns: Influencer Name, Email Address, Contact Number. Download the sample Excel template to see the format."
                );
                return;
            }

            // Row validation
            const seenEmails = new Set();

            const parsedRows = rawRows.map((raw, index) => {
                const data = {
                    name: String(raw[headerMap.name] ?? "").trim(),
                    email: String(raw[headerMap.email] ?? "").trim(),
                    contactNumber: String(
                        raw[headerMap.contactNumber] ?? ""
                    ).trim(),
                    status: /^inactive$/i.test(String(raw[headerMap.status] ?? "").trim()) ? "Inactive" : "Active",
                    platform: normalizePlatform(raw[headerMap.platform]),
                    handle: String(raw[headerMap.handle] ?? "").trim(),
                    profileUrl: String(raw[headerMap.profileUrl] ?? "").trim(),
                    notes: String(raw[headerMap.notes] ?? "").trim(),
                };
                const extra = {
                    code: String(raw[headerMap.code] ?? "").trim().toUpperCase(),
                    commissionType: String(raw[headerMap.commissionType] ?? "").trim().toLowerCase() || "none",
                    commissionValue: String(raw[headerMap.commissionValue] ?? "").trim(),
                };

                const errors = [];
                const parsed = influencerSchema.safeParse(data);

                if (!parsed.success) {
                    parsed.error.issues.forEach((issue) => {
                        if (!errors.includes(issue.message)) {
                            errors.push(issue.message);
                        }
                    });
                }

                const emailKey = data.email.toLowerCase();

                if (emailKey) {
                    // Campaign mein import karte waqt existing influencer bhi assign ho sakta hai
                    if (existingEmails.has(emailKey) && !campaignId) {
                        errors.push("Email already exists");
                    } else if (seenEmails.has(emailKey)) {
                        errors.push("Duplicate email in file");
                    }
                    seenEmails.add(emailKey);
                }

                return {
                    line: index + 2, // header = line 1
                    data: { ...(parsed.success ? parsed.data : data), ...extra },
                    errors,
                };
            });

            setFileName(file.name);
            setRows(parsedRows);
        } catch (error) {
            console.error("Import file error:", error);
            setFileError("Unable to read this file. Please check the format.");
        }
    };

    // ----------------------------------------
    // IMPORT VALID ROWS
    // ----------------------------------------
    const handleImport = async () => {
        if (importing || validRows.length === 0) return;

        setImporting(true);
        setProgress(0);

        // Ek hi request mein server validate + import karta hai aur har row ka result deta hai
        try {
            const out = await platformApi.importInfluencers({
                rows: validRows.map((row) => ({ ...row.data, __row: row.line })),
                mode: "skip",
                campaignId: campaignId || undefined,
            });
            const failed = out.rows
                .filter((r) => r.action === "error")
                .map((r) => ({ line: r.row, email: r.data?.email, message: r.errors.join(" ") }));
            setProgress(validRows.length);
            setResult({
                created: out.counts.create,
                failed,
                skipped: invalidCount + out.counts.skip,
                assigned: out.assigned,
            });
            if (out.counts.create > 0 || out.assigned > 0) onImported(out);
        } catch (error) {
            setResult({
                created: 0,
                failed: [{ line: "-", email: "", message: error.message }],
                skipped: invalidCount,
            });
        } finally {
            setImporting(false);
        }
    };

    return (
        <div
            className="influencer-modal-overlay"
            onClick={() => !importing && onClose()}
        >
            <div
                className="influencer-modal import-modal"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="influencer-modal-header">
                    <h3>{campaignName ? `Import influencers into "${campaignName}"` : "Import Influencers"}</h3>

                    <button
                        type="button"
                        className="modal-close-btn"
                        onClick={onClose}
                        disabled={importing}
                    >
                        ×
                    </button>
                </div>

                {/* FORMAT HELP */}
                <div className="import-help">
                    <p>
                        Upload a <strong>.csv</strong> or <strong>.xlsx</strong>{" "}
                        file with these columns:
                    </p>

                    <code>Influencer Name | Email Address | Contact Number</code>
                    <p style={{ marginTop: 6 }}>
                        Optional: Social Platform | Handle | Profile URL | Internal Notes
                        {campaignId ? " | Code | Commission Type | Commission Value" : ""}
                    </p>

                    <button
                        type="button"
                        className="import-link-btn"
                        onClick={downloadTemplate}
                    >
                        Download sample Excel template
                    </button>
                </div>

                {/* FILE PICKER */}
                {!result && (
                    <div className="influencer-form-group">
                        <label>Select file</label>

                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".csv,.xlsx,.xls"
                            onChange={handleFile}
                            disabled={importing}
                        />

                        {fileError && (
                            <span className="field-error">{fileError}</span>
                        )}
                    </div>
                )}

                {/* PREVIEW */}
                {rows.length > 0 && !result && (
                    <>
                        <div className="import-summary">
                            <span>{fileName}</span>
                            <span className="import-ok">
                                {validRows.length} valid
                            </span>
                            <span className="import-bad">
                                {invalidCount} with errors
                            </span>
                        </div>

                        <div className="import-table-wrap">
                            <table className="influencer-table import-table">
                                <thead>
                                    <tr>
                                        <th>Row</th>
                                        <th>Name</th>
                                        <th>Email</th>
                                        <th>Contact</th>
                                        <th>Platform</th>
                                        <th>Handle</th>
                                        <th>Result</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {rows.map((row) => (
                                        <tr
                                            key={row.line}
                                            className={
                                                row.errors.length
                                                    ? "import-row-error"
                                                    : ""
                                            }
                                        >
                                            <td>{row.line}</td>
                                            <td>{row.data.name}</td>
                                            <td>{row.data.email}</td>
                                            <td>{row.data.contactNumber}</td>
                                            <td>{row.data.platform || "—"}</td>
                                            <td>{row.data.handle ? `@${row.data.handle}` : "—"}</td>
                                            <td>
                                                {row.errors.length ? (
                                                    <span className="import-bad">
                                                        {row.errors.join(", ")}
                                                    </span>
                                                ) : (
                                                    <span className="import-ok">
                                                        OK
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}

                {/* RESULT */}
                {result && (
                    <div className="import-result">
                        <p className="import-ok">
                            {result.created} influencer(s) imported.
                        </p>

                        {result.assigned > 0 && (
                            <p>{result.assigned} influencer(s) added to the campaign with new unique codes.</p>
                        )}

                        {result.skipped > 0 && (
                            <p>{result.skipped} row(s) skipped (invalid, or email already exists).</p>
                        )}

                        {result.failed.length > 0 && (
                            <>
                                <p className="import-bad">
                                    {result.failed.length} failed:
                                </p>
                                <ul>
                                    {result.failed.map((item) => (
                                        <li key={item.line}>
                                            Row {item.line} ({item.email}):{" "}
                                            {item.message}
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </div>
                )}

                {/* ACTIONS */}
                <div className="influencer-modal-actions">
                    <button
                        type="button"
                        className="cancel-btn"
                        onClick={onClose}
                        disabled={importing}
                    >
                        {result ? "Close" : "Cancel"}
                    </button>

                    {!result && (
                        <button
                            type="button"
                            className="save-btn"
                            onClick={handleImport}
                            disabled={importing || validRows.length === 0}
                        >
                            {importing
                                ? `Importing ${progress}/${validRows.length}...`
                                : `Import ${validRows.length} valid row(s)`}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}