import { notFound } from "next/navigation";
import { fmtDay } from "@/lib/time";
import { reportBody, reportList, ReportsView } from "../ReportsView";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  return { title: /^\d{4}-\d{2}-\d{2}$/.test(date) ? `Daily report · ${fmtDay(date)}` : "Daily report" };
}

export default async function ReportPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();
  const [rows, body] = await Promise.all([reportList(), reportBody(date)]);
  if (!body) notFound();
  return <ReportsView rows={rows} selected={date} body={body} />;
}
