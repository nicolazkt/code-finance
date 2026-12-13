import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { moduleDestinations } from "@/components/workspace/destinations";
import { EmptyState, PageHeading } from "@/components/workspace/page-parts";
import { requireAuthenticatedOwner } from "@/server/auth/access";

type Props = { params: Promise<{ section: string }> };

function getSection(segment: string) {
  return moduleDestinations.find(({ segment: key }) => key === segment);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = getSection((await params).section);
  return {
    title: item
      ? item.label + " | Code Finance"
      : "Página não encontrada | Code Finance",
  };
}

export default async function ModulePage({ params }: Props) {
  await requireAuthenticatedOwner();
  const item = getSection((await params).section) as
    ((typeof moduleDestinations)[number] & { planned?: string }) | undefined;
  if (!item?.planned) notFound();

  return (
    <>
      <PageHeading title={item.label} description={item.description} />
      <div className="max-w-3xl">
        <EmptyState title="Recurso em preparação" description={item.planned} />
      </div>
    </>
  );
}
