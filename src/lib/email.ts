// Gmail send (SMTP) and read (IMAP) using an app password on the system's own Gmail account.

import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { env } from "./env";

export async function sendEmail(p: { to: string; subject: string; text: string; html?: string; inReplyTo?: string }) {
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: env.gmailUser(), pass: env.gmailAppPassword() },
  });
  await transport.sendMail({
    from: `Tripwire · Anchorline Capital <${env.gmailUser()}>`,
    to: p.to,
    subject: p.subject,
    text: p.text,
    html: p.html,
    ...(p.inReplyTo ? { inReplyTo: p.inReplyTo, references: p.inReplyTo } : {}),
  });
}

export interface InboxMessage {
  uid: number;
  messageId: string;
  from: string;
  subject: string;
  text: string;
  date: Date;
  authPass: boolean;
  authDetail: string;
}

/**
 * Sender authentication from the Authentication-Results header Gmail adds on receipt.
 * Passes on DMARC pass, or on DKIM / SPF pass for the sender's own domain.
 */
export function senderAuthenticated(authResults: string, fromAddr: string): boolean {
  const domain = fromAddr.split("@")[1]?.toLowerCase() ?? "";
  const h = authResults.toLowerCase();
  if (/dmarc=pass/.test(h)) return true;
  const dkim = [...h.matchAll(/dkim=pass[^;]*header\.(?:i|d)=@?([a-z0-9.-]+)/g)].map((m) => m[1]);
  if (dkim.some((d) => d === domain || d.endsWith(`.${domain}`) || domain.endsWith(`.${d}`))) return true;
  const spf = [...h.matchAll(/spf=pass[^;]*smtp\.mailfrom=(?:[^@\s;]*@)?([a-z0-9.-]+)/g)].map((m) => m[1]);
  return spf.some((d) => d === domain || d.endsWith(`.${domain}`));
}

/** Unread messages in the inbox. Marks them read once returned (the caller stores them first). */
export async function fetchUnread(limit = 25): Promise<{ messages: InboxMessage[]; markRead: (keepUnread?: number[]) => Promise<void> }> {
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: env.gmailUser(), pass: env.gmailAppPassword() },
    logger: false,
  });
  await client.connect();
  const lock = await client.getMailboxLock("INBOX");
  const messages: InboxMessage[] = [];
  try {
    for await (const msg of client.fetch({ seen: false }, { source: true, uid: true })) {
      if (!msg.source) continue;
      const parsed = await simpleParser(msg.source);
      const from = (parsed.from?.value?.[0]?.address ?? "").toLowerCase();
      const auth = [parsed.headers.get("authentication-results")].flat().filter(Boolean).map(String).join("; ");
      messages.push({
        uid: msg.uid,
        messageId: parsed.messageId ?? `uid-${msg.uid}-${parsed.date?.toISOString() ?? ""}`,
        from,
        subject: parsed.subject ?? "",
        text: (parsed.text ?? "").slice(0, 20_000),
        date: parsed.date ?? new Date(),
        authPass: senderAuthenticated(auth, from),
        authDetail: auth.slice(0, 500),
      });
      if (messages.length >= limit) break;
    }
  } finally {
    lock.release();
  }
  return {
    messages,
    /** Marks the fetched messages read, except any left for the next run (keepUnread: their uids). */
    markRead: async (keepUnread: number[] = []) => {
      try {
        const uids = messages.map((m) => m.uid).filter((u) => !keepUnread.includes(u));
        if (uids.length) {
          const l = await client.getMailboxLock("INBOX");
          try {
            await client.messageFlagsAdd(uids.join(","), ["\\Seen"], { uid: true });
          } finally {
            l.release();
          }
        }
      } finally {
        await client.logout();
      }
    },
  };
}
