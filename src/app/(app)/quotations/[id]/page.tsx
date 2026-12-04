import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, FileDown } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/calculations";
import StatusBadge from "@/components/StatusBadge";
import StatusUpdater from "@/components/StatusUpdater";
import DownloadPdfButton from "@/components/DownloadPdfButton";
import SendEmailButton from "@/components/SendEmailButton";
import CopySigningLinkButton from "@/components/CopySigningLinkButton";
import DeleteButton from "@/components/DeleteButton";
import DuplicateButton from "@/components/DuplicateButton";
import ConvertToInvoiceButton from "@/components/ConvertToInvoiceButton";
import SaveAsTemplateButton from "@/components/SaveAsTemplateButton";
import DocumentItemsTable from "@/components/DocumentItemsTable";
import QuotationCommentsCard from "@/components/QuotationCommentsCard";
import ActivityTimeline from "@/components/ActivityTimeline";
import PageBackHeader from "@/components/PageBackHeader";
import { creatorCcAddress } from "@/lib/recordFiles";
import { defaultEmailContent, isValidEmail, standardTermsForLanguage } from "@/lib/settings";
import { DocumentLanguageLink, DocumentLanguageProvider, DocumentLanguageTerms } from "@/components/DocumentLanguage";
import { COMPANY } from "@/lib/company";
import { ensureSigningToken, signingUrlFromHeaders } from "@/lib/signing";
import { withParsedMultipliersList } from "@/lib/multipliers";
import { withParsedFeesList } from "@/lib/fees";
import { getActivityTimeline } from "@/lib/activity";
import { computeTotals } from "@/lib/calculations";
import { getT } from "@/lib/i18n/server";
import { quotationCanModify, quotationVisible } from "@/lib/documentAccess";
import { isShareHolderNumber } from "@/lib/quotationShares";

export const dynamic = "force-dynamic";

export default async function QuotationDetailPage({ params }: { params: { id: string } }) {
  const t = getT();
  if (!(await quotationVisible(params.id))) notFound();
  const canModify = await quotationCanModify(params.id);
  const raw = await prisma.quotation.findUnique({
    where: { id: params.id },
    include: {
      items: { orderBy: { sortOrder: "asc" } },
      invoice: { select: { id: true, number: true } },
      comments: { orderBy: { createdAt: "asc" } },
      shares: { orderBy: { sortOrder: "asc" } },
    },
  });

  if (!raw || isShareHolderNumber(raw.number)) notFound();
  const quotation = { ...raw, items: withParsedFeesList(withParsedMultipliersList(raw.items)) };
  const timeline = await getActivityTimeline("quotation", quotation.id);

  const locked = quotation.status === "CONVERTED";
  const signed = Boolean(quotation.signedAt);

  const token = await ensureSigningToken(quotation.id);
  const signingUrl = token ? signingUrlFromHeaders(token) : null;

  const creatorCc = await creatorCcAddress(
    quotation.createdByEmail,
    quotation.customerEmail,
    "quotation",
    quotation.id
  );

  const emailArgs = {
    kind: "Quotation" as const,
    number: quotation.number,
    title: quotation.title,
    customerName: quotation.customerName,
    companyName: COMPANY.shortName || COMPANY.name,
    signingUrl,
  };
  const email = defaultEmailContent({
    ...emailArgs,
    language: quotation.language,
  });
  const drafts = {
    EN: defaultEmailContent({ ...emailArgs, language: "EN" }),
    ZH_HANT: defaultEmailContent({ ...emailArgs, language: "ZH_HANT" }),
    ZH_HANS: defaultEmailContent({ ...emailArgs, language: "ZH_HANS" }),
  };
  const terms = {
    EN: standardTermsForLanguage(quotation.terms, quotation.paymentDueDays, "EN") || "",
    ZH_HANT: standardTermsForLanguage(quotation.terms, quotation.paymentDueDays, "ZH_HANT") || "",
    ZH_HANS: standardTermsForLanguage(quotation.terms, quotation.paymentDueDays, "ZH_HANS") || "",
  };
  return (
    <DocumentLanguageProvider initial={quotation.language} texts={terms}>
    <div className="flex flex-col gap-6">
      <PageBackHeader
        backLabel={t("All quotations")}
        fallbackRoute="/quotations"
        title={quotation.number}
        status={<StatusBadge status={quotation.status} />}
        meta={<>
          {quotation.title && (
            <p className="text-sm font-medium text-ink mb-0.5">{quotation.title}</p>
          )}
          <p className="text-sm text-ink-muted">
            <span className="text-brand-600 font-medium">{quotation.customerName}</span>{" "}
            · {t("Issued {date}", { date: formatDate(quotation.issueDate) })}
            {quotation.expiryDate ? ` · ${t("Valid until {date}", { date: formatDate(quotation.expiryDate) })}` : ""}
            {quotation.preparedBy ? ` · ${t("Made by {name}", { name: quotation.preparedBy })}` : ""}
          </p>
          {quotation.invoice && (
            <p className="text-sm text-accent-600 mt-1">
              {t("Converted to invoice")}{" "}
              <Link href={`/invoices/${quotation.invoice.id}`} className="underline">
                {quotation.invoice.number}
              </Link>
            </p>
          )}
        </>}
        actions={<>
          {canModify && <StatusUpdater kind="quotation" id={quotation.id} status={quotation.status} disabled={locked} />}
          <DownloadPdfButton url={`/api/quotations/${quotation.id}/pdf`} saveUrl={`/api/quotations/${quotation.id}`} language={quotation.language} />
          <SendEmailButton
            kind="quotations"
            id={quotation.id}
            defaultTo={quotation.customerEmail || ""}
            defaultSubject={email.subject}
            defaultBody={email.body}
            documentLanguage={quotation.language}
            drafts={drafts}
            emailValid={isValidEmail(quotation.customerEmail)}
            showCc
            defaultCc={creatorCc}
          />
          {!signed && signingUrl && <CopySigningLinkButton url={signingUrl} />}
          {canModify && (
            <Link href={`/quotations/${quotation.id}/edit`} className="btn-secondary">
              <Pencil size={15} /> {t("Edit")}
            </Link>
          )}
          <DuplicateButton kind="quotation" id={quotation.id} />
          <SaveAsTemplateButton
            quotationId={quotation.id}
            suggestedName={quotation.title || quotation.customerName || quotation.number}
          />
          {canModify && <DeleteButton
            url={`/api/quotations/${quotation.id}`}
            confirmNumber={quotation.number}
            itemLabel={t("quotation")}
            redirectTo="/quotations"
            extraWarning={
              quotation.invoice
                ? t("This will also delete its linked invoice {number} (and its receipt, if paid).", {
                    number: quotation.invoice.number,
                  })
                : undefined
            }
            />}
        </>}
      />

      {quotation.status === "CHANGES_REQUESTED" && (
        <div className="card p-4 bg-accent-100/50 border-accent-300 text-sm text-accent-600">
          {t(
            "The client requested changes instead of accepting this quotation as-is — see their feedback below."
          )}
        </div>
      )}

      {canModify && !locked && quotation.status !== "REJECTED" && !quotation.invoice && (
        <div className="card p-5 flex flex-col gap-4">
          <p className="text-sm text-ink-muted">
            {t("Ready to bill this? Choose Event or Recruitment and fill in the date. Converting then creates the invoice.")}
          </p>
          <ConvertToInvoiceButton quotationId={quotation.id} />
        </div>
      )}

      <div className="card p-5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">
          {t("Billed to")}
        </h2>
        <p className="font-medium text-sm">{quotation.customerName}</p>
        {[
          quotation.customerContact,
          quotation.customerAddress,
          quotation.customerEmail,
          quotation.customerPhone,
        ]
          .filter(Boolean)
          .map((line, i) => (
            <p key={i} className="text-sm text-ink-muted whitespace-pre-line">
              {line}
            </p>
          ))}
      </div>

      <DocumentItemsTable
        items={quotation.items}
        subtotal={quotation.subtotal}
        discount={quotation.discount}
        taxRate={quotation.taxRate}
        taxAmount={quotation.taxAmount}
        total={quotation.total}
        repeatCount={quotation.repeatCount}
        rawSubtotal={computeTotals(quotation.items, quotation.taxRate, quotation.discount, quotation.repeatCount).rawSubtotal}
      />

      {quotation.reminder && (
        <div className="card p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">
            {t("Reminder")}
          </h2>
          <p className="text-sm text-ink whitespace-pre-line">{quotation.reminder}</p>
        </div>
      )}

      {(quotation.notes || quotation.terms) && (
        <div
          className={
            quotation.notes && quotation.terms
              ? "grid grid-cols-1 sm:grid-cols-2 gap-6"
              : "grid grid-cols-1 gap-6"
          }
        >
          {quotation.notes && (
            <div className="card p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">
                {t("Notes")}
              </h2>
              <p className="text-sm text-ink whitespace-pre-line">{quotation.notes}</p>
            </div>
          )}
          {quotation.terms && (
            <div className="card p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">
                {t("Terms")}
              </h2>
              <DocumentLanguageTerms className="text-sm text-ink whitespace-pre-line" />
            </div>
          )}
        </div>
      )}

      <QuotationCommentsCard
        quotationId={quotation.id}
        comments={quotation.comments.map((c) => ({
          id: c.id,
          author: c.author,
          authorName: c.authorName,
          message: c.message,
          createdAt: c.createdAt.toISOString(),
        }))}
      />

      <div className="card p-5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">
          {t("Client acceptance")}
        </h2>
        {signed ? (
          <div>
            {quotation.signedDocumentData ? (
              <a
                href={`/api/quotations/${quotation.id}/signed-document`}
                className="btn-secondary"
              >
                <FileDown size={15} />
                {t("Download {name}", { name: quotation.signedDocumentName || t("signed document") })}
              </a>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={quotation.signatureData || undefined}
                alt={t("Client signature")}
                className="max-h-24 bg-white rounded-lg border border-line"
              />
            )}
            <p className="mt-2 text-sm text-ink">
              {t("Signed by {name}", { name: quotation.signerName || quotation.customerName })}
              {quotation.signerEmail ? ` (${quotation.signerEmail})` : ""}
            </p>
            <p className="text-xs text-ink-faint">
              {formatDate(quotation.signedAt!)}
              {quotation.signedIp ? ` · ${t("IP {ip}", { ip: quotation.signedIp })}` : ""}
              {quotation.signedDocumentData ? ` · ${t("uploaded a scanned/printed document")}` : ""}
            </p>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">
            {t("Not signed yet.")}{" "}
            {signingUrl && (
              <>
                <DocumentLanguageLink href={signingUrl} className="text-brand-600 hover:underline">
                  {t("Share the signing link")}
                </DocumentLanguageLink>
                {t(" with the client, or use “Send email” above.")}
              </>
            )}
          </p>
        )}
      </div>

      <ActivityTimeline events={timeline} />
    </div>
    </DocumentLanguageProvider>
  );
}
