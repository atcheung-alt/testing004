import { NextRequest, NextResponse } from "next/server";
import { buildRecruitmentAgreementPdf } from "@/lib/pdf/build";
import { pdfContentDisposition } from "@/lib/pdf/language";
import { explicitPdfLanguageFromRequest } from "@/lib/i18n/downloadLanguage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const language = explicitPdfLanguageFromRequest(request);
  const built = await buildRecruitmentAgreementPdf(params.id, language);
  if (!built) {
    return NextResponse.json({ error: "Recruitment agreement not found." }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(built.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, no-store",
      "Content-Disposition": pdfContentDisposition(`${built.number}.pdf`, language),
    },
  });
}
