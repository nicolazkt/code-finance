import type { Metadata } from "next";
import { ExperienceFlowPage } from "../experience-flow-page";

export const metadata: Metadata = { title: "Receitas | Code Finance" };

export default function IncomePage({
  searchParams,
}: PageProps<"/app/receitas">) {
  return <ExperienceFlowPage kind="income" searchParams={searchParams} />;
}
