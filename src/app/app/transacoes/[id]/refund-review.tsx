import Link from "next/link";
import { FinancialForm } from "@/components/workspace/financial-form";
import {
  Field,
  fieldStyle,
  surface,
  textLink,
} from "@/components/workspace/financial-ui";
import { civilDateLabel, money } from "@/domain/finance/presentation.mts";
import type { PrismaClient } from "@/generated/prisma/client.mts";
import { financialRead } from "@/server/auth/access";
import { readRefundReview } from "@/server/data/financial-reversals.mts";
import { updateRefundLink } from "./refund-actions";

export default async function RefundReview({
  db,
  userId,
  transactionId,
  hidden,
}: {
  db: PrismaClient;
  userId: string;
  transactionId: string;
  hidden: boolean;
}) {
  const review = await financialRead(
    readRefundReview(db, userId, transactionId),
  );
  if (!review) return null;
  const { link, candidates } = review;
  return (
    <section className={surface + " p-5"}>
      <h2 className="mb-2 text-lg font-semibold tracking-tight">
        Estorno e despesa original
      </h2>
      {link ? (
        <FinancialForm
          action={updateRefundLink}
          label="Desfazer vínculo de estorno"
        >
          <Link
            className={textLink + " w-fit"}
            href={`/app/transacoes/${link.original.id}`}
          >
            {link.original.description ?? "Ver despesa original"}
          </Link>
          <input type="hidden" name="id" value={transactionId} />
          <input type="hidden" name="target" value={link.id} />
          <input type="hidden" name="intent" value="unlink" />
        </FinancialForm>
      ) : candidates.length ? (
        <FinancialForm action={updateRefundLink} label="Vincular estorno">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Confira a descrição e a data. As candidatas são da mesma conta e
            moeda e têm valor suficiente para o estorno.
          </p>
          <input type="hidden" name="id" value={transactionId} />
          <input type="hidden" name="intent" value="link" />
          <Field label="Despesa original">
            <select
              required
              className={fieldStyle}
              name="target"
              defaultValue=""
            >
              <option value="">Selecione a despesa</option>
              {candidates.map((row) => (
                <option key={row.id} value={row.id}>
                  {civilDateLabel(row.movementDate)} ·{" "}
                  {hidden ? "Valor oculto" : money(row.amount, row.currency)} ·{" "}
                  {row.description ?? "Sem descrição"}
                </option>
              ))}
            </select>
          </Field>
        </FinancialForm>
      ) : (
        <p className="text-sm text-muted-foreground">
          Nenhuma despesa compatível entre os lançamentos disponíveis.
        </p>
      )}
    </section>
  );
}
