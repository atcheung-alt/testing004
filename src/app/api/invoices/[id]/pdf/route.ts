import { NextRequest, NextResponse } from "next/server";
import { buildInvoicePdf } from "@/lib/pdf/build";
import { pdfContentDisposition } from "@/lib/pdf/language";
import { explicitPdfLanguageFromRequest } from "@/lib/i18n/downloadLanguage";
import { invoiceVisible } from "@/lib/documentAccess";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  if (!(await invoiceVisible(params.id))) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }
  const language = explicitPdfLanguageFromRequest(request);
  const built = await buildInvoicePdf(params.id, language);
  if (!built) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(built.buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, no-store",
      "Content-Disposition": pdfContentDisposition(`${built.number}.pdf`, language),
    },
  });
}
