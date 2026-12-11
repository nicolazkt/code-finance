import type { Metadata } from "next";
import { ExperienceFlowPage } from "../experience-flow-page";

export const metadata: Metadata = { title: "Despesas | Code Finance" };

export default function ExpensesPage({
  searchParams,
}: PageProps<"/app/despesas">) {
  return <ExperienceFlowPage kind="expense" searchParams={searchParams} />;
}
