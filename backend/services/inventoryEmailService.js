import ExcelJS from "exceljs";
import nodemailer from "nodemailer";

async function buildExcelBuffer(shop, reportDate, items) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Daily Product Inventory Report";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Inventory Report");

  sheet.columns = [
    { header: "Product", key: "productTitle", width: 32 },
    { header: "Variant", key: "variantTitle", width: 24 },
    { header: "SKU", key: "sku", width: 18 },
    { header: "Location", key: "location", width: 22 },
    { header: "Available", key: "available", width: 14 },
    { header: "On Hand", key: "onHand", width: 14 },
    { header: "Committed", key: "committed", width: 14 },
    { header: "Incoming", key: "incoming", width: 14 },
    { header: "Tracked", key: "tracked", width: 12 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1F2937" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "left" };
  headerRow.height = 24;

  for (const item of items) {
    sheet.addRow({
      productTitle: item.productTitle,
      variantTitle: item.variantTitle,
      sku: item.sku,
      location: item.location,
      available: Number(item.available ?? 0),
      onHand: Number(item.onHand ?? 0),
      committed: Number(item.committed ?? 0),
      incoming: Number(item.incoming ?? 0),
      tracked: item.tracked ? "Yes" : "No",
    });
  }

  ["E", "F", "G", "H"].forEach((col) => {
    sheet.getColumn(col).numFmt = "#,##0";
  });

  const totalRowIndex = items.length + 2;
  const totalRow = sheet.getRow(totalRowIndex);
  totalRow.getCell(1).value = `Total Rows (${shop} - ${reportDate})`;
  totalRow.getCell(5).value = { formula: `SUM(E2:E${items.length + 1})` };
  totalRow.getCell(6).value = { formula: `SUM(F2:F${items.length + 1})` };
  totalRow.getCell(7).value = { formula: `SUM(G2:G${items.length + 1})` };
  totalRow.getCell(8).value = { formula: `SUM(H2:H${items.length + 1})` };
  totalRow.font = { bold: true };

  return workbook.xlsx.writeBuffer();
}

function buildEmailHtml(shop, reportDate, items) {
  const previewRows = items
    .slice(0, 50)
    .map(
      (item) => `
      <tr>
        <td style="padding:6px;border:1px solid #ddd;">${item.productTitle}</td>
        <td style="padding:6px;border:1px solid #ddd;">${item.variantTitle}</td>
        <td style="padding:6px;border:1px solid #ddd;">${item.sku}</td>
        <td style="padding:6px;border:1px solid #ddd;">${item.location}</td>
        <td style="padding:6px;border:1px solid #ddd;text-align:right;">${item.available}</td>
        <td style="padding:6px;border:1px solid #ddd;text-align:right;">${item.onHand}</td>
      </tr>`
    )
    .join("");

  return `
    <h3>Daily Product Inventory Report — ${shop} (${reportDate})</h3>
    <p>Total Inventory Rows: <strong>${items.length}</strong>. Poori Excel report attach kar di gayi hai.</p>
    <table style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:13px;">
      <thead>
        <tr style="background:#f4f4f4;">
          <th style="padding:6px;border:1px solid #ddd;text-align:left;">Product</th>
          <th style="padding:6px;border:1px solid #ddd;text-align:left;">Variant</th>
          <th style="padding:6px;border:1px solid #ddd;text-align:left;">SKU</th>
          <th style="padding:6px;border:1px solid #ddd;text-align:left;">Location</th>
          <th style="padding:6px;border:1px solid #ddd;text-align:right;">Available</th>
          <th style="padding:6px;border:1px solid #ddd;text-align:right;">On Hand</th>
        </tr>
      </thead>
      <tbody>${previewRows}</tbody>
    </table>
  `;
}

export async function sendInventoryEmail({ shop, reportDate, items }) {
  const user = process.env.SMTP_USER || process.env.EMAIL_USER;
  const pass = process.env.SMTP_PASS || process.env.EMAIL_PASS;
  const to = process.env.ADMIN_EMAIL || process.env.EMAIL_USER;

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user, pass },
  });

  const excelBuffer = await buildExcelBuffer(shop, reportDate, items);

  await transporter.sendMail({
    from: `"Inventory Bot" <${user}>`,
    to,
    subject: `Daily Inventory Excel Report (${shop}) - ${reportDate}`,
    html: buildEmailHtml(shop, reportDate, items),
    attachments: [
      {
        filename: `inventory-report-${shop}-${reportDate}.xlsx`,
        content: Buffer.from(excelBuffer),
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    ],
  });
}