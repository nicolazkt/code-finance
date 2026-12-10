import Link from "next/link";
import { notFound } from "next/navigation";
import {
  BackLink,
  Facts,
  Field,
  fieldStyle,
  surface,
  textLink,
} from "@/components/workspace/financial-ui";
import { FinancialForm } from "@/components/workspace/financial-form";
import { PageHeading, StatusLabel } from "@/components/workspace/page-parts";
import {
  classifications,
  civilDateLabel,
  money,
  reviews,
} from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  effectiveDecision,
  getTransaction,
  institutionName,
  listCategories,
  transferCandidates,
} from "@/server/data/financial-workspace.mts";
import { resourceId } from "@/validation/financial-workspace.mts";
import { changeTransfer, updateReview } from "../../finance-actions";

export const metadata = { title: "Movimentação | Code Finance" };

export default async function TransactionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const access = await requireFinancialAccess();
  const id = resourceId.safeParse((await params).id);
  if (!id.success) notFound();
  const row = await financialRead(
    getTransaction(access.db, access.id, id.data),
  );
  if (!row) notFound();
  const [categories, candidates] = await financialRead(
    Promise.all([
      listCategories(access.db, access.id),
      transferCandidates(access.db, access.id, row),
    ]),
  );
  const link = row.outgoingLinks[0] ?? row.incomingLinks[0];
  const counterpart =
    row.outgoingLinks[0]?.toTransaction ??
    row.incomingLinks[0]?.fromTransaction;
  const decision = effectiveDecision(row);
  return (
    <>
      <BackLink href="/app/transacoes">Transações</BackLink>
      <PageHeading
        title={row.description ?? "Movimentação sem descrição"}
        description={
          civilDateLabel(row.movementDate) +
          " · " +
          institutionName(row.account.connection) +
          " · " +
          (row.account.name ?? "Conta sem nome")
        }
      />
      <div className="grid gap-5">
        <section className={surface + " p-5"} aria-label="Dados importados">
          <StatusLabel>
            {classifications[decision.classification]} ·{" "}
            {reviews[decision.review]}
          </StatusLabel>
          <p className="mt-2 mb-5 text-3xl font-semibold wrap-anywhere">
            {money(row.amount, row.currency)}
          </p>
          <Facts
            entries={[
              ["Categoria original", row.originalCategory],
              [
                "Categoria efetiva",
                row.effectiveCategory?.name ?? "Sem categoria efetiva",
              ],
              ["Método de pagamento", row.paymentMethod],
              ["Operação informada", row.operationType],
              [
                "Parcelamento",
                row.installmentNumber && row.totalInstallments
                  ? `Parcela ${row.installmentNumber} de ${row.totalInstallments}`
                  : null,
              ],
              [
                "Total informado do parcelamento",
                row.installmentTotalAmount
                  ? money(row.installmentTotalAmount, row.currency)
                  : null,
              ],
              ["Previsão de fatura", row.billForecastDate],
              ["Postagem na fatura", civilDateLabel(row.billPostDate)],
              [
                "Fatura vinculada",
                row.bill ? (
                  <Link
                    className={textLink}
                    href={`/app/cartoes/${row.accountId}/faturas/${row.bill.id}`}
                  >
                    Consultar fatura
                  </Link>
                ) : null,
              ],
            ]}
          />
        </section>
        <section className={surface + " p-5"}>
          <div className="mb-4 flex flex-wrap items-center justify-between">
            <h2 className="text-lg font-semibold">Revisão manual</h2>
            <Link href="/app/transacoes/categorias" className={textLink}>
              Gerenciar categorias
            </Link>
          </div>
          {link && (
            <p className="mb-3 text-sm text-muted-foreground">
              A transferência confirmada prevalece enquanto o vínculo estiver
              ativo. A revisão abaixo vale para o lançamento sem o vínculo.
            </p>
          )}
          <FinancialForm action={updateReview} label="Salvar revisão" primary>
            <input type="hidden" name="id" value={row.id} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Categoria efetiva">
                <select
                  className={fieldStyle}
                  name="category"
                  key={row.effectiveCategory?.id ?? "no-category"}
                  defaultValue={row.effectiveCategory?.id ?? ""}
                >
                  <option value="">Sem categoria manual</option>
                  {categories.map((cat) => (
                    <option value={cat.id} key={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Classificação financeira">
                <select
                  className={fieldStyle}
                  name="classification"
                  key={row.classification}
                  defaultValue={row.classification}
                >
                  {Object.entries(classifications)
                    .filter(
                      ([key]) =>
                        row.operationType !== "PAGAMENTO_FATURA" ||
                        key === "BILL_PAYMENT",
                    )
                    .map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Estado de revisão">
                <select
                  className={fieldStyle}
                  name="review"
                  key={row.reviewState}
                  defaultValue={row.reviewState}
                >
                  {Object.entries(reviews).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </FinancialForm>
        </section>
        {row.account.type === "BANK" && (
          <section className={surface + " p-5"}>
            <h2 className="mb-2 text-lg font-semibold">
              Transferência entre contas
            </h2>
            {link ? (
              <FinancialForm action={changeTransfer} label="Desfazer vínculo">
                <p className="text-sm text-muted-foreground">
                  Transferência vinculada. Desfazer preserva as duas
                  movimentações.
                </p>
                {counterpart && (
                  <Link
                    className={textLink + " w-fit"}
                    href={`/app/transacoes/${counterpart.id}`}
                  >
                    Contraparte ·{" "}
                    {counterpart.description ?? "Movimentação sem descrição"}
                  </Link>
                )}
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="target" value={link.id} />
                <input type="hidden" name="intent" value="unlink" />
              </FinancialForm>
            ) : candidates.length ? (
              <FinancialForm action={changeTransfer} label="Confirmar vínculo">
                <p className="text-sm text-muted-foreground">
                  Confira a contraparte e confirme apenas se representar a mesma
                  transferência.
                </p>
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="intent" value="link" />
                <Field label="Movimentação candidata">
                  <select
                    required
                    className={fieldStyle}
                    name="target"
                    defaultValue=""
                  >
                    <option value="">Selecione outra movimentação</option>
                    {candidates.map((other) => (
                      <option key={other.id} value={other.id}>
                        {civilDateLabel(other.movementDate)} ·{" "}
                        {other.account.name ?? "Conta"} ·{" "}
                        {money(other.amount, other.currency)} ·{" "}
                        {other.description ?? "Sem descrição"}
                      </option>
                    ))}
                  </select>
                </Field>
              </FinancialForm>
            ) : (
              <p className="text-sm text-muted-foreground">
                Nenhuma contraparte compatível entre as movimentações
                disponíveis.
              </p>
            )}
          </section>
        )}
      </div>
    </>
  );
}
