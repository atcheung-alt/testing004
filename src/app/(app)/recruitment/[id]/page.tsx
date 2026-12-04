import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, ExternalLink, FileDown } from "lucide-react";
import { ensureRecordColumns, prisma } from "@/lib/prisma";
import { formatDateTime, formatDate } from "@/lib/calculations";
import { creatorCcAddress } from "@/lib/recordFiles";
import { isValidEmail, recruitmentEmailContent } from "@/lib/settings";
import { recruitmentTermsInLanguage } from "@/lib/pdf/build";
import { DocumentLanguageLink, DocumentLanguageProvider, DocumentLanguageTerms } from "@/components/DocumentLanguage";
import { ensureRecruitmentSigningToken, recruitmentSigningUrlFromHeaders } from "@/lib/signing";
import { getActivityTimeline } from "@/lib/activity";
import { COMPANY } from "@/lib/company";
import StatusBadge from "@/components/StatusBadge";
import StatusUpdater from "@/components/StatusUpdater";
import DownloadPdfButton from "@/components/DownloadPdfButton";
import SendEmailButton from "@/components/SendEmailButton";
import RecordFileCard from "@/components/RecordFileCard";
import CopySigningLinkButton from "@/components/CopySigningLinkButton";
import DeleteButton from "@/components/DeleteButton";
import ActivityTimeline from "@/components/ActivityTimeline";
import PageBackHeader from "@/components/PageBackHeader";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function RecruitmentDetailPage({ params }: { params: { id: string } }) {
  const t = getT();
  await ensureRecordColumns();
  const agreement = await prisma.recruitmentAgreement.findUnique({ where: { id: params.id } });
  if (!agreement) notFound();

  const locked = agreement.status === "CANCELLED";
  const token = await ensureRecruitmentSigningToken(agreement.id);
  const signingUrl = token ? recruitmentSigningUrlFromHeaders(token) : null;
  const timeline = await getActivityTimeline("recruitment", agreement.id);

  const creatorCc = await creatorCcAddress(
    agreement.createdByEmail,
    agreement.companyEmail,
    "recruitment",
    agreement.id
  );
  const email = recruitmentEmailContent({
    number: agreement.number,
    companyName: agreement.companyName,
    sender: COMPANY.name,
    language: agreement.language,
  });
  const drafts = {
    EN: recruitmentEmailContent({ number: agreement.number, companyName: agreement.companyName, sender: COMPANY.name, language: "EN" }),
    ZH_HANT: recruitmentEmailContent({ number: agreement.number, companyName: agreement.companyName, sender: COMPANY.name, language: "ZH_HANT" }),
    ZH_HANS: recruitmentEmailContent({ number: agreement.number, companyName: agreement.companyName, sender: COMPANY.name, language: "ZH_HANS" }),
  };
  const terms = {
    EN: recruitmentTermsInLanguage(agreement, "EN"),
    ZH_HANT: recruitmentTermsInLanguage(agreement, "ZH_HANT"),
    ZH_HANS: recruitmentTermsInLanguage(agreement, "ZH_HANS"),
  };

  return (
    <DocumentLanguageProvider initial={agreement.language} texts={terms}>
    <div className="flex flex-col gap-6">
      <PageBackHeader
        backLabel={t("All recruitments")}
        fallbackRoute="/recruitment"
        title={agreement.number}
        status={<StatusBadge status={agreement.status} />}
        meta={<p className="text-sm text-ink-muted">{agreement.companyName}</p>}
        actions={<>
          <StatusUpdater kind="recruitment" id={agreement.id} status={agreement.status} disabled={locked} />
          <DownloadPdfButton url={`/api/recruitment/${agreement.id}/pdf`} saveUrl={`/api/recruitment/${agreement.id}`} language={agreement.language} />
          <SendEmailButton
            kind="recruitment"
            id={agreement.id}
            defaultTo={agreement.companyEmail}
            defaultCc={creatorCc}
            defaultSubject={email.subject}
            defaultBody={email.body}
            documentLanguage={agreement.language}
            drafts={drafts}
            emailValid={isValidEmail(agreement.companyEmail)}
            showCc
          />
          {signingUrl && agreement.status !== "SIGNED" && !locked && (
            <CopySigningLinkButton
              url={signingUrl}
              label={t("Copy signing link")}
              title={t("Copy the public review & sign link")}
            />
          )}
          {!locked && (
            <Link href={`/recruitment/${agreement.id}/edit`} className="btn-secondary">
              <Pencil size={15} /> {t("Edit")}
            </Link>
          )}
          <DeleteButton
            url={`/api/recruitment/${agreement.id}`}
            confirmNumber={agreement.number}
            itemLabel={t("recruitment agreement")}
            redirectTo="/recruitment"
          />
        </>}
      />

      <RecordFileCard
        kind="recruitment"
        id={agreement.id}
        fileName={agreement.recordFileName || null}
        fileUrl={agreement.recordFileUrl || null}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">
            {t("Company email")}
          </p>
          <p className="text-sm text-ink">{agreement.companyEmail}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">
            {t("Payment terms")}
          </p>
          <p className="text-sm text-ink">{t("Net {days} days", { days: agreement.paymentDueDays })}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">{t("Agreement date")}</p>
          <p className="text-sm text-ink">{formatDate(agreement.createdAt)}</p>
        </div>
      </div>

      {agreement.signedAt && (
        <div className="card p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">
            {t("Signed by client")}
          </h2>
          {agreement.signedDocumentData ? (
            <a href={`/api/recruitment/${agreement.id}/signed-document`} className="btn-secondary">
              <FileDown size={15} />
              {t("Download {name}", { name: agreement.signedDocumentName || t("signed document") })}
            </a>
          ) : (
            agreement.signatureData && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={agreement.signatureData}
                alt={t("Client signature")}
                className="max-h-24 bg-white rounded-lg border border-line mb-2"
              />
            )
          )}
          <p className="mt-2 text-sm text-ink">
            {agreement.signerName} — {agreement.signerJobTitle}, {agreement.signerCompanyName}
          </p>
          <p className="text-xs text-ink-faint">
            {formatDateTime(agreement.signedAt)}
            {agreement.signedIp ? ` · ${t("IP {ip}", { ip: agreement.signedIp })}` : ""}
            {agreement.signedDocumentData ? ` · ${t("uploaded a scanned/printed document")}` : ""}
          </p>
        </div>
      )}

      <div className="card p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-lg font-semibold">{t("Terms of Business")}</h2>
          {signingUrl && (
            <DocumentLanguageLink href={signingUrl} className="text-sm text-brand-500 hover:underline flex items-center gap-1">
              {t("View public signing page")} <ExternalLink size={13} />
            </DocumentLanguageLink>
          )}
        </div>
        <DocumentLanguageTerms className="text-sm text-ink whitespace-pre-line max-h-[600px] overflow-y-auto" />
      </div>

      <ActivityTimeline events={timeline} />
    </div>
    </DocumentLanguageProvider>
  );
}
