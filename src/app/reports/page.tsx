import { reportBody, reportList, ReportsView } from "./ReportsView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Daily reports" };

export default async function ReportsIndex() {
  const rows = await reportList();
  const latest = rows[0]?.report_date ?? null;
  const body = latest ? await reportBody(latest) : null;
  return <ReportsView rows={rows} selected={latest} body={body} />;
}
