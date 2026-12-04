import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildQuotationPdf } from "@/lib/pdf/build";
import { sendDocumentEmail } from "@/lib/mailer";
import { isValidEmail } from "@/lib/settings";
import { ensureSigningToken, signingUrlFor } from "@/lib/signing";
import { logActivity } from "@/lib/activity";
import { creatorCopyResolved } from "@/lib/recordFiles";
import { COMPANY } from "@/lib/company";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const FOLLOW_UP_AFTER_DAYS = 7;

/**
 * Daily cron (see vercel.json) — emails a gentle reminder to clients whose
 * quotation has been sent (not draft, not yet signed) for at least
 * FOLLOW_UP_AFTER_DAYS, and who haven't already received one. Sent at most
 * once per quotation ever (followUpSentAt is set the moment one goes out);
 * re-sending the quotation manually resets that, giving it a fresh window.
 *
 * "Sent" is measured from the most recent EMAIL_SENT activity-log entry for
 * that quotation, since that's the actual moment the client received it —
 * falling back to the quotation's createdAt if it was marked Sent by hand
 * without ever emailing it.
 *
 * Auth: Vercel invokes this with `Authorization: Bearer <CRON_SECRET>`
 * automatically once CRON_SECRET is set as an env var — see .env.example.
 * This route is excluded from the normal staff-login gate in middleware.ts
 * (it isn't a browser request from a logged-in user) and relies on this
 * secret instead.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 500 });
  }
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  }

  const candidates = await prisma.quotation.findMany({
    where: {
      status: "SENT",
      signedAt: null,
      followUpSentAt: null,
      customerEmail: { not: null },
    },
    select: { id: true, number: true, title: true, customerName: true, customerEmail: true, createdByEmail: true, createdAt: true, language: true },
  });

  const cutoff = Date.now() - FOLLOW_UP_AFTER_DAYS * 24 * 60 * 60 * 1000;
  const results: { number: string; sent: boolean; reason?: string }[] = [];

  for (const q of candidates) {
    if (!isValidEmail(q.customerEmail)) {
      results.push({ number: q.number, sent: false, reason: "invalid email" });
      continue;
    }

    const lastEmail = await prisma.activityEvent.findFirst({
      where: { documentType: "quotation", documentId: q.id, type: "EMAIL_SENT" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    const referenceTime = (lastEmail?.createdAt || q.createdAt).getTime();
    if (referenceTime > cutoff) {
      results.push({ number: q.number, sent: false, reason: "not due yet" });
      continue;
    }

    try {
      const built = await buildQuotationPdf(q.id);
      if (!built) {
        results.push({ number: q.number, sent: false, reason: "PDF build failed" });
        continue;
      }

      const token = await ensureSigningToken(q.id);
      const signingUrl = token ? signingUrlFor(token, request) : undefined;
      const subject = q.language === "ZH_HANS"
        ? `提醒：报价单 ${q.number}${q.title ? ` — ${q.title}` : ""} 仍待查阅`
        : q.language === "ZH_HANT"
        ? `提醒：報價單 ${q.number}${q.title ? ` — ${q.title}` : ""} 仍待查閱`
        : `Reminder: Quotation ${q.number}${q.title ? ` — ${q.title}` : ""} is awaiting your review`;
      const body = q.language === "ZH_HANS"
        ? `${q.customerName || "客户"} 您好：\n\n报价单 ${q.number}${q.title ? `（${q.title}）` : ""} 仍待你查阅并签署。\n\n${signingUrl ? "请使用下方「在线查阅及签署」连结，无需登录。" : "如有问题，欢迎与我们联络。"}\n\n谢谢。\n${COMPANY.name}`
        : q.language === "ZH_HANT"
        ? `${q.customerName || "客戶"} 您好：\n\n報價單 ${q.number}${q.title ? `（${q.title}）` : ""} 仍待你查閱並簽署。\n\n${signingUrl ? "請使用下方「在線查閱及簽署」連結，無需登入。" : "如有問題，歡迎與我們聯絡。"}\n\n謝謝。\n${COMPANY.name}`
        : `Dear ${q.customerName || "Customer"},\n\nThis is a friendly reminder that quotation ${q.number}${q.title ? ` for ${q.title}` : ""} is still awaiting your review and signature.\n\n${signingUrl ? `To review and accept it online, please use the "Review & Sign Online" link below — no login required.` : "Please get in touch if you have any questions."}\n\nBest regards,\n${COMPANY.name}`;

      const to = q.customerEmail as string;
      const copy = await creatorCopyResolved(q.createdByEmail, [to], "quotation", q.id);
      await sendDocumentEmail({
        to,
        cc: copy,
        subject,
        body,
        attachment: { filename: `${q.number}.pdf`, content: built.buffer },
        signingUrl,
      });

      await prisma.quotation.update({
        where: { id: q.id },
        data: { followUpSentAt: new Date() },
      });

      await logActivity({
        documentType: "quotation",
        documentId: q.id,
        type: "EMAIL_SENT",
        actor: "SYSTEM",
        description: `Follow-up reminder emailed to ${to}${copy ? `, cc ${copy.join(", ")}` : ""} (not yet signed after ${FOLLOW_UP_AFTER_DAYS} days)`,
      });

      results.push({ number: q.number, sent: true });
    } catch (err: any) {
      results.push({ number: q.number, sent: false, reason: err?.message || "send failed" });
    }
  }

  return NextResponse.json({
    checked: candidates.length,
    sent: results.filter((r) => r.sent).length,
    results,
  });
}
