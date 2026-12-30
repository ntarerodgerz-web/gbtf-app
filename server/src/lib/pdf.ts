import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import { prisma } from "./prisma.js";
import { storedFilePath } from "./files.js";
import { jotformAnswers } from "./jotformAnswers.js";
import { defaultReportSettings, reportSettings, type ReportSettings } from "./reportSettings.js";
import { safe } from "./reportExport.js";
import { appLinks, stampAppLink } from "./appLinks.js";
import { reportPdfName } from "./reportNames.js";

type StrokePoint = { x: number; y: number };

const logoPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../assets/gbtf-logo.png");

function formatDate(value?: Date | string | null) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${month}-${day}-${date.getUTCFullYear()}`;
}

function collect(doc: PDFKit.PDFDocument) {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(chunk as Buffer));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
}

async function addHeader(doc: PDFKit.PDFDocument, title: string, look: ReportSettings["headings"] = defaultReportSettings.headings) {
  if (look.showLogo) {
    try {
      doc.image(logoPath, 50, 36, { fit: [72, 72] });
    } catch {
      // Keep the document usable if the logo file is missing.
    }
  }
  const left = look.showLogo ? 136 : 50;
  const width = 536 - left;
  doc.font("Helvetica-Bold").fontSize(16).fillColor("#1F1630").text(safe(look.organization), left, 46, { width });
  const below = Math.max(68, doc.y + 3);
  if (look.tagline) doc.font("Helvetica").fontSize(11).fillColor("#6B6280").text(safe(look.tagline), left, below, { width });
  const top = Math.max(120, doc.y + 12);
  doc.font("Helvetica-Bold").fontSize(18).fillColor(look.accent).text(look === defaultReportSettings.headings ? title : safe(title), 50, top, { width: 495 });
  const rule = Math.max(top + 26, doc.y + 5);
  doc.moveTo(50, rule).lineTo(545, rule).strokeColor("#E6DDF2").stroke();
  doc.y = rule + 14;
}

function addTable(doc: PDFKit.PDFDocument, rows: [string, string][]) {
  const left = 50;
  const labelWidth = 180;
  const valueWidth = 315;
  for (const [label, value] of rows) {
    const text = value?.trim() ? value : "—";
    const valueSize = text.length > 32 ? 8 : 10;
    doc.font("Helvetica").fontSize(valueSize);
    const height = Math.max(22, doc.heightOfString(text, { width: valueWidth - 12 }) + 10);
    if (doc.y + height > 760) doc.addPage();
    const top = doc.y;
    doc.rect(left, top, labelWidth, height).strokeColor("#E6DDF2").stroke();
    doc.rect(left + labelWidth, top, valueWidth, height).strokeColor("#E6DDF2").stroke();
    doc.font("Helvetica-Bold").fontSize(10).fillColor("#1F1630").text(label, left + 6, top + 6, { width: labelWidth - 12 });
    doc.font("Helvetica").fontSize(valueSize).fillColor("#1F1630").text(text, left + labelWidth + 6, top + 6, { width: valueWidth - 12 });
    doc.y = top + height;
  }
}

async function loadSignature(fileId?: string | null) {
  if (!fileId) return null;
  const file = await prisma.uploadedFile.findUnique({ where: { id: fileId } });
  if (!file) return null;
  try {
    const raw = JSON.parse(await readFile(storedFilePath(file.storageKey), "utf8")) as { strokes?: StrokePoint[][] };
    return raw.strokes ?? null;
  } catch {
    return null;
  }
}

function drawSignature(doc: PDFKit.PDFDocument, strokes: StrokePoint[][] | null, x: number, y: number, width: number, height: number) {
  doc.rect(x, y, width, height).strokeColor("#E6DDF2").stroke();
  if (!strokes?.length) {
    doc.font("Helvetica").fontSize(10).fillColor("#6B6280").text("No signature", x + 8, y + height / 2 - 6);
    return;
  }
  const points = strokes.flat();
  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxY = Math.max(...points.map((point) => point.y));
  const scale = Math.min((width - 16) / Math.max(maxX - minX, 1), (height - 16) / Math.max(maxY - minY, 1));
  doc.save();
  doc.strokeColor("#1F1630").lineWidth(1.4).lineJoin("round").lineCap("round");
  for (const stroke of strokes) {
    if (!stroke.length) continue;
    doc.moveTo(x + 8 + (stroke[0].x - minX) * scale, y + 8 + (stroke[0].y - minY) * scale);
    for (const point of stroke.slice(1)) {
      doc.lineTo(x + 8 + (point.x - minX) * scale, y + 8 + (point.y - minY) * scale);
    }
    doc.stroke();
  }
  doc.restore();
}

async function addImages(doc: PDFKit.PDFDocument, images: { fileId: string; caption: string }[]) {
  if (!images.length) return;
  ensureSpace(doc, 280);
  doc.moveDown();
  doc.font("Helvetica-Bold").fontSize(13).fillColor("#1F1630").text("Images", 50, doc.y);
  doc.moveDown(0.4);
  for (const image of images) {
    const file = await prisma.uploadedFile.findUnique({ where: { id: image.fileId } });
    if (!file || !file.mimeType.startsWith("image/")) continue;
    ensureSpace(doc, 220);
    try {
      doc.image(storedFilePath(file.storageKey), 50, doc.y, { fit: [280, 200] });
      doc.y += 208;
      doc.font("Helvetica").fontSize(10).fillColor("#6B6280").text(image.caption, 50, doc.y);
      doc.moveDown();
    } catch {
      doc.font("Helvetica").fontSize(10).fillColor("#6B6280").text(`${image.caption}: image could not be placed.`);
    }
  }
}

function flattenLocation(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const record = value as Record<string, unknown>;
  const order = ["street", "line2", "cell", "subcounty", "city", "state", "postal", "country"];
  const parts = order
    .map((key) => record[key])
    .filter((item): item is string => typeof item === "string" && Boolean(item.trim()));
  if (parts.length) return parts.join(", ");
  return Object.values(record)
    .filter((item) => typeof item === "string" && item.trim())
    .join(", ");
}

function ensureSpace(doc: PDFKit.PDFDocument, height: number) {
  if (doc.y + height > 760) doc.addPage();
}

function addLabeledValue(doc: PDFKit.PDFDocument, label: string, value: string) {
  ensureSpace(doc, 36);
  doc.font("Helvetica-Bold").fontSize(11).fillColor("#1F1630").text(label, 50, doc.y);
  doc.font("Helvetica").fontSize(11).fillColor("#1F1630").text(value.trim() ? value : "—", 50, doc.y + 2);
  doc.moveDown(0.6);
}

async function addSignatureBlock(doc: PDFKit.PDFDocument, label: string, fileId?: string | null) {
  ensureSpace(doc, 130);
  const top = doc.y;
  doc.font("Helvetica-Bold").fontSize(11).fillColor("#1F1630").text(label, 50, top);
  drawSignature(doc, await loadSignature(fileId), 50, top + 20, 260, 96);
  doc.y = top + 128;
}

export async function buildReportPdf(reportId: string) {
  const report = await prisma.report.findFirst({
    where: { id: reportId, deletedAt: null },
    include: {
      churchPlanterReport: true,
      trainerReport: true,
      nationalReport: true,
      regionalReport: true,
      continentalReport: true,
      attachments: true,
      country: { select: { name: true, region: { select: { name: true } } } },
      region: { select: { name: true } },
      user: { select: { email: true, profile: { select: { firstName: true, lastName: true } } } },
    },
  });
  if (!report) return null;

  const { naming, headings } = await reportSettings();
  const filename = reportPdfName(report, naming);
  const doc = new PDFDocument({ size: "A4", margin: 50, bufferPages: true, info: { Title: filename.replace(/\.pdf$/, ""), Author: headings.organization } });
  const done = collect(doc);
  await addHeader(doc, headings.reportTitles[report.reportType] ?? "GBTF Report", headings);

  const rows: [string, string][] = [
    ["Reference", report.id],
    ["Submitted", formatDate(report.submittedAt)],
    ["Status", report.status],
    ["Account", report.user?.email ?? ""],
  ];

  if (report.churchPlanterReport) {
    const item = report.churchPlanterReport;
    rows.push(
      ["Church planter", `${item.firstName} ${item.lastName}`],
      ["Email", item.email ?? ""],
      ["Telephone", item.phone],
      ["Church", item.churchName],
      ["Location", flattenLocation(item.locationJson)],
      ["Continental division", item.continentalDivision],
      ["Time of reporting", formatDate(item.reportedOn)],
      ["People saved", String(item.peopleSaved)],
      ["People baptized", String(item.peopleBaptized)],
      ["Activities", item.activities],
      ["Testimony", item.testimony ?? ""],
      ["Prayer request", item.prayerRequest ?? ""],
    );
  }

  const person =
    report.trainerReport ?? report.nationalReport ?? report.regionalReport ?? report.continentalReport ?? null;
  if (person) {
    rows.push(
      ["Name", `${person.firstName ?? ""} ${person.lastName ?? ""}`.trim()],
      ["Email", person.email ?? ""],
      ["Phone", person.phone ?? ""],
      ["Reporting quarter", person.quarter ?? ""],
      ["Reporting year", person.year ?? ""],
    );
  }
  if (report.trainerReport) {
    rows.push(
      ["Training date", formatDate(report.trainerReport.trainingDate)],
      ["Location", flattenLocation(report.trainerReport.locationJson)],
      ["Courses covered", report.trainerReport.coursesCovered ?? ""],
      ["Number of courses", report.trainerReport.courseCount?.toString() ?? ""],
      ["Number of students", report.trainerReport.studentCount?.toString() ?? ""],
    );
  }
  const ministry = report.nationalReport ?? report.regionalReport ?? report.continentalReport;
  if (ministry) {
    rows.push(
      ["Location", flattenLocation("locationJson" in ministry ? ministry.locationJson : ministry.addressJson)],
      ["Salvations", ministry.salvations?.toString() ?? ""],
      ["Baptisms", ministry.baptisms?.toString() ?? ""],
      ["New trainers", ministry.newTrainers?.toString() ?? ""],
      ["Total trainers", ministry.totalTrainers?.toString() ?? ""],
      ["New churches/planters", ministry.newChurchesPlanters?.toString() ?? ""],
      ["Courses covered", ministry.coursesCovered ?? ""],
      ["Number of courses", ministry.courseCount?.toString() ?? ""],
      ["Number of students", ministry.studentCount?.toString() ?? ""],
    );
  }
  if (report.nationalReport) {
    rows.push(["Total churches/planters", report.nationalReport.totalChurchesPlanters?.toString() ?? ""]);
  }
  if (report.regionalReport || report.continentalReport) {
    const director = report.regionalReport ?? report.continentalReport!;
    rows.push(
      ["Area of operation", director.areaOfOperation ?? ""],
      ["Churches/planters", director.churchPlanterCount?.toString() ?? ""],
      ["National coordinators", director.nationalCoordinatorCount?.toString() ?? ""],
    );
  }
  if (report.otherRoleDescription) rows.push(["Role", report.otherRoleDescription]);

  addTable(doc, rows);
  if (!report.churchPlanterReport && !person && report.rawJson) {
    doc.y += 16;
    for (const answer of jotformAnswers(report.rawJson)) addLabeledValue(doc, answer.label, answer.value);
  }
  await addImages(
    doc,
    report.attachments.map((item, index) => ({
      fileId: item.fileId,
      caption: report.reportType === "TRAINER_QUARTERLY" ? `Class photo ${index + 1}` : `Image ${index + 1}`,
    })),
  );
  stampAppLink(doc, await appLinks(), safe);
  doc.end();
  return { buffer: await done, filename };
}

export async function buildContractPdf(contractId: string) {
  const signed = await prisma.signedContract.findUnique({
    where: { id: contractId },
    include: { version: { include: { template: true } } },
  });
  if (!signed) return null;

  const doc = new PDFDocument({ size: "A4", margin: 50, bufferPages: true });
  const done = collect(doc);
  await addHeader(doc, signed.version.template.title);
  doc.font("Helvetica").fontSize(10).fillColor("#1F1630").text(signed.version.body, { align: "left", lineGap: 3 });
  if (signed.version.template.commitment) {
    doc.moveDown();
    doc.font("Helvetica-Bold").text(
      signed.version.template.commitment
        .replace("{firstName}", signed.signerFirstName)
        .replace("{lastName}", signed.signerLastName),
    );
  }
  doc.moveDown();
  const associate = signed.version.template.kind === "ASSOCIATE_AGREEMENT" || signed.version.template.kind === "ASSOCIATE_CONTRACT";
  if (signed.calendarYear) addLabeledValue(doc, associate ? "Calendar year" : "For the calendar year", signed.calendarYear);
  addLabeledValue(
    doc,
    associate ? "Associate Name" : "Name",
    `${signed.signerFirstName} ${signed.signerLastName}`.trim(),
  );
  await addSignatureBlock(doc, associate ? "Associate Signature" : "Signature", signed.signatureFileId);
  addLabeledValue(doc, associate ? "Associate Date" : "Date", formatDate(signed.signedAt));
  if (signed.position) addLabeledValue(doc, "Position", signed.position);
  if (signed.version.template.needsRepresentative) {
    const representativeName =
      signed.representativeFirstName || signed.representativeLastName
        ? `${signed.representativeFirstName ?? ""} ${signed.representativeLastName ?? ""}`.trim()
        : signed.representativeName ?? "";
    await addSignatureBlock(doc, "Authorized GBTF Representative Signature", signed.representativeSignatureFileId);
    addLabeledValue(doc, "Authorized GBTF Representative Name", representativeName || "Pending");
    addLabeledValue(
      doc,
      "Authorized GBTF Representative Date",
      signed.representativeSignedAt ? formatDate(signed.representativeSignedAt) : "Pending",
    );
  }
  addLabeledValue(doc, "Status", signed.status === "PENDING" ? "Pending representative signature" : "Complete");
  stampAppLink(doc, await appLinks(), safe);
  doc.end();
  return { buffer: await done, filename: `gbtf-contract-${signed.id}.pdf` };
}

export async function buildPaymentReceiptPdf(paymentId: string) {
  const payment = await prisma.paymentInitiation.findUnique({ where: { id: paymentId } });
  if (!payment) return null;
  const doc = new PDFDocument({ size: "A4", margin: 50, bufferPages: true });
  const done = collect(doc);
  await addHeader(doc, "GBTF Payment Receipt");
  addTable(doc, [
    ["Unique Payment Reference", payment.uniquePaymentReference],
    ["Recipient Full Name", `${payment.recipientFirstName} ${payment.recipientLastName}`],
    ["Recipient Email", payment.recipientEmail],
    ["Recipient Country", payment.recipientCountry],
    ["Payment Amount", `${Number(payment.paymentAmountUsd).toFixed(2)} USD`],
    ["Amount in Local Currency", payment.amountLocalCurrency == null ? "" : String(Number(payment.amountLocalCurrency))],
    ["Currency Sent", payment.currencySent],
    ["Payment Date", formatDate(payment.paymentDate)],
    ["Payment Method", payment.paymentMethod],
    ["Transaction Reference", payment.transactionReference ?? ""],
    ["Financial Manager Full Name", `${payment.managerFirstName} ${payment.managerLastName}`],
    ["Financial Manager Email", payment.managerEmail],
    ["Initiator Verification Status", payment.initiatorVerified ? "Verified before sending" : ""],
    ["Notes", payment.notes ?? ""],
    ["Status", payment.status === "RECEIVED" ? "Received" : "Waiting for receiver signature"],
  ]);
  doc.moveDown();
  doc.font("Helvetica").fontSize(10).fillColor("#1F1630").text("I confirm that I have verified the payment details before sending funds.");
  doc.moveDown();
  doc.font("Helvetica-Bold").fontSize(11).text("Funds receiver signature");
  drawSignature(doc, await loadSignature(payment.receiverSignatureFileId), 50, doc.y + 6, 240, 90);
  doc.y += 100;
  addLabeledValue(doc, "Funds receiver name", payment.receiverFirstName ? `${payment.receiverFirstName} ${payment.receiverLastName}` : "Pending");
  addLabeledValue(doc, "Funds receiver date", payment.receiverSignedAt ? formatDate(payment.receiverSignedAt) : "Pending");
  stampAppLink(doc, await appLinks(), safe);
  doc.end();
  return { buffer: await done, filename: `gbtf-payment-receipt-${payment.uniquePaymentReference.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf` };
}

export async function buildFaithPdf(acceptanceId: string) {
  const acceptance = await prisma.faithAcceptance.findUnique({
    where: { id: acceptanceId },
    include: { version: true },
  });
  if (!acceptance) return null;
  const doc = new PDFDocument({ size: "A4", margin: 50, bufferPages: true });
  const done = collect(doc);
  await addHeader(doc, "GBTF Statement of Faith");
  doc.font("Helvetica").fontSize(10).fillColor("#1F1630").text(acceptance.version.body, { lineGap: 3 });
  doc.moveDown();
  addTable(doc, [
    ["Name", `${acceptance.firstName} ${acceptance.lastName}`],
    ["Email", acceptance.email],
    ["Date", formatDate(acceptance.signedAt)],
  ]);
  doc.moveDown();
  doc.font("Helvetica-Bold").fontSize(11).text("Signature");
  drawSignature(doc, await loadSignature(acceptance.signatureFileId), 50, doc.y + 6, 240, 90);
  stampAppLink(doc, await appLinks(), safe);
  doc.end();
  return { buffer: await done, filename: `gbtf-statement-of-faith-${acceptance.id}.pdf` };
}
