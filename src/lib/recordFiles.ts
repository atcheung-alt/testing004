import { prisma } from "@/lib/prisma";
import { deleteDriveFile, findOrCreateFolder, isDriveConfigured, listDriveFilesNamed, upsertDriveFile } from "@/lib/googleDrive";
import { getEffectiveDriveFolderId } from "@/lib/appSettings";
import { loadCreatorEmail } from "@/lib/quotationAuthor";
import { isValidEmail } from "@/lib/settings";

const FOLDER_NAME = "Signed records";
const MAX_BYTES = 15 * 1024 * 1024;

export function creatorCopy(email: string | null | undefined, already: string[]) {
  const value = email?.trim().toLowerCase() || "";
  if (!isValidEmail(value)) return undefined;
  if (already.some((item) => item.trim().toLowerCase() === value)) return undefined;
  return [value];
}

/** Stored creator email, or the account that the Created line names. */
async function resolveCreatorEmail(
  email: string | null | undefined,
  documentType: "invoice" | "quotation" | "recruitment",
  documentId: string
) {
  let value = email?.trim() || "";
  if (!isValidEmail(value)) value = (await loadCreatorEmail(documentType, documentId)).trim();
  if (!isValidEmail(value) && documentType === "invoice") {
    const row = await prisma.invoice.findUnique({
      where: { id: documentId },
      select: { quotationId: true },
    });
    if (row?.quotationId) value = (await loadCreatorEmail("quotation", row.quotationId)).trim();
  }
  return isValidEmail(value) ? value : "";
}

/** Address for the Send email CC box. Blank when it is already the To address. */
export async function creatorCcAddress(
  email: string | null | undefined,
  other: string | null | undefined,
  documentType: "invoice" | "quotation" | "recruitment",
  documentId: string
) {
  const value = await resolveCreatorEmail(email, documentType, documentId);
  if (!value) return "";
  if (value.toLowerCase() === (other || "").trim().toLowerCase()) return "";
  return value;
}

/** Same copy as `creatorCopy`, after filling a blank creator from the Created line. */
export async function creatorCopyResolved(
  email: string | null | undefined,
  already: string[],
  documentType: "invoice" | "quotation" | "recruitment",
  documentId: string
) {
  return creatorCopy(await resolveCreatorEmail(email, documentType, documentId), already);
}

export async function saveSignedRecord(args: {
  kind: "invoice" | "recruitment";
  id: string;
  number: string;
  existingFileId: string | null;
  fileName: string;
  mimeType: string;
  bytes: Buffer;
}) {
  if (!isDriveConfigured()) {
    throw new Error("Google Drive is not configured, so the file cannot be saved.");
  }
  if (args.bytes.length > MAX_BYTES) {
    throw new Error("That file is too large. Keep it under 15 MB.");
  }
  const root = await getEffectiveDriveFolderId();
  if (!root) throw new Error("No Drive folder is set for this site.");
  const folderId = await findOrCreateFolder(FOLDER_NAME, root);
  const safeName = args.fileName.replace(/[\\/]/g, " ").trim() || "record";
  const saved = await upsertDriveFile({
    fileId: args.existingFileId,
    name: `${args.number} - ${safeName}`,
    folderId,
    buffer: args.bytes,
    mimeType: args.mimeType || "application/octet-stream",
  });
  const data = { recordFileId: saved.id, recordFileUrl: saved.webViewLink, recordFileName: safeName };
  if (args.kind === "invoice") {
    await prisma.invoice.update({ where: { id: args.id }, data });
  } else {
    const current = await prisma.recruitmentAgreement.findUnique({
      where: { id: args.id },
      select: { status: true },
    });
    await prisma.recruitmentAgreement.update({
      where: { id: args.id },
      data: current?.status === "SENT" ? { ...data, status: "SIGNED", signedAt: new Date() } : data,
    });
  }
  await removeOtherSignedCopies(folderId, args.number, saved.id);
  return data;
}

/** Keep a single Drive file for this document number. */
async function removeOtherSignedCopies(folderId: string, number: string, keepId: string | null) {
  const copies = await listDriveFilesNamed(folderId, number);
  for (const copy of copies) {
    if (copy.id !== keepId) await deleteDriveFile(copy.id);
  }
}

/** Remove the saved client file from the document, then from Drive. */
export async function deleteSignedRecord(args: {
  kind: "invoice" | "recruitment";
  id: string;
  number: string;
  fileId: string | null;
}) {
  const root = await getEffectiveDriveFolderId();
  const folderId = root ? await findOrCreateFolder(FOLDER_NAME, root) : null;
  if (args.fileId) await deleteDriveFile(args.fileId);
  if (folderId) await removeOtherSignedCopies(folderId, args.number, null);
  const data = { recordFileId: null, recordFileUrl: null, recordFileName: null };
  if (args.kind === "invoice") {
    await prisma.invoice.update({ where: { id: args.id }, data });
  } else {
    await prisma.recruitmentAgreement.update({ where: { id: args.id }, data });
  }
}
