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
  money as formatMoney,
  reviews,
} from "@/domain/finance/presentation.mts";
import { categoryReasonLabel } from "@/domain/finance/category-catalog.mts";
import { commonCategoryRuleSeed } from "@/domain/finance/categorization.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import { findBillPaymentEvidence } from "@/server/data/financial-categorization.mts";
import {
  effectiveDecision,
  getTransaction,
  institutionName,
  listCategories,
  transferCandidates,
} from "@/server/data/financial-workspace.mts";
import { resourceId } from "@/validation/financial-workspace.mts";
import { changeTransfer, updateReview } from "../../finance-actions";
import { CategoryRuleForm } from "../category-rule-form";
import { readExperiencePreferences } from "../../experience-preferences";
import { moneyVisibility } from "../../money-visibility";
import RefundReview from "./refund-review";

export const metadata = { title: "Movimentação | Code Finance" };

const decisionSources = {
  NONE: "Sem decisão",
  MANUAL: "Escolha manual",
  RULE: "Regra personalizada",
  AUTOMATIC: "Automática",
  PROVIDER: "Provedor",
};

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
  const decision = effectiveDecision(row);
  const [categories, candidates, payment, { hidden }] = await financialRead(
    Promise.all([
      listCategories(access.db, access.id),
      transferCandidates(access.db, access.id, row),
      findBillPaymentEvidence(access.db, access.id, {
        ...row,
        accountType: row.account.type,
        amount: row.amount.toFixed(),
        classification: decision.classification,
      }),
      readExperiencePreferences(access.id),
    ]),
  );
  const link = row.outgoingLinks[0] ?? row.incomingLinks[0];
  const counterpart =
    row.outgoingLinks[0]?.toTransaction ??
    row.incomingLinks[0]?.fromTransaction;
  const referenceMatches = candidates.filter(
    (candidate) => candidate.samePaymentReference,
  ).length;
  const categorySelection =
    row.categoryOrigin === "MANUAL"
      ? (row.effectiveCategory?.id ?? "")
      : "automatic";
  const money = moneyVisibility(hidden);
  const reason =
    row.categoryOrigin === "MANUAL"
      ? null
      : categoryReasonLabel(row.categoryReason);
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
              ["Estabelecimento informado", row.merchantName],
              [
                "Categoria efetiva",
                row.effectiveCategory ? (
                  <Link
                    className={textLink}
                    href={`/app/transacoes/categorias/${row.effectiveCategory.id}`}
                  >
                    {row.effectiveCategory.name}
                  </Link>
                ) : (
                  "Sem categoria efetiva"
                ),
              ],
              [
                "Origem da categoria efetiva",
                decisionSources[row.categoryOrigin],
              ],
              [
                "Origem da classificação",
                link
                  ? "Vínculo confirmado"
                  : decisionSources[row.classificationOrigin],
              ],
              ["Método de pagamento", row.paymentMethod],
              [
                "Situação bancária",
                row.status === "PENDING"
                  ? "Pendente no banco"
                  : row.status === "POSTED"
                    ? "Efetivada"
                    : null,
              ],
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
        {payment && (
          <section className={surface + " p-5"}>
            <h2 className="text-lg font-semibold">
              Possível pagamento de fatura
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {payment.single
                ? "A descrição indica pagamento e há um registro de mesmo valor e moeda em até três dias. Confira a fatura antes de revisar a classificação."
                : payment.ambiguous
                  ? "A descrição indica pagamento e há mais de um registro compatível. Confira qual fatura corresponde ao lançamento antes de revisar a classificação."
                  : "A descrição indica pagamento de fatura. Confira o lançamento antes de revisar a classificação."}
            </p>
            {payment.single && (
              <Link
                className={textLink + " mt-2 w-fit"}
                href={`/app/cartoes/${payment.single.bill.accountId}/faturas/${payment.single.bill.id}`}
              >
                Conferir fatura · {civilDateLabel(payment.single.paymentDate)}
              </Link>
            )}
          </section>
        )}
        <section
          className={surface + " p-5"}
          aria-labelledby="transaction-review-title"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between">
            <h2 id="transaction-review-title" className="text-lg font-semibold">
              Revisão manual
            </h2>
            <Link href="/app/transacoes/categorias" className={textLink}>
              Gerenciar categorias e regras
            </Link>
          </div>
          {link && (
            <p className="mb-3 text-sm text-muted-foreground">
              A transferência confirmada prevalece enquanto o vínculo estiver
              ativo. A revisão abaixo vale para o lançamento sem o vínculo.
            </p>
          )}
          {reason && (
            <p className="mb-3 rounded-lg bg-secondary px-3 py-2.5 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">
                {reason.confidence}
              </span>{" "}
              · {reason.name}.
            </p>
          )}
          <FinancialForm action={updateReview} label="Salvar revisão" primary>
            <input type="hidden" name="id" value={row.id} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Categoria efetiva">
                <select
                  className={fieldStyle}
                  name="category"
                  key={categorySelection}
                  defaultValue={categorySelection}
                >
                  <option value="automatic">
                    Usar regras de categorização
                  </option>
                  <option value="">Sem categoria</option>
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
                  defaultValue="keep"
                >
                  <option value="keep">Manter classificação atual</option>
                  <option value="automatic">
                    Usar classificação automática
                  </option>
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
          <details className="mt-2 border-t border-border">
            <summary className="flex min-h-12 cursor-pointer items-center rounded-sm text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring">
              Criar regra a partir desta movimentação
            </summary>
            <p className="mb-3 text-sm text-muted-foreground">
              Preencha ao menos um critério e escolha qual categoria ou
              classificação a regra aplica.
            </p>
            <CategoryRuleForm
              categories={categories}
              seed={commonCategoryRuleSeed([row]) ?? undefined}
            />
          </details>
        </section>
        <RefundReview
          db={access.db}
          userId={access.id}
          transactionId={row.id}
          hidden={hidden}
        />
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
                  {referenceMatches === 1
                    ? "Uma candidata tem a mesma referência de pagamento na conexão. Confira a contraparte antes de confirmar."
                    : referenceMatches > 1
                      ? "Mais de uma candidata tem a mesma referência de pagamento. Confira a contraparte antes de confirmar."
                      : "As candidatas coincidem em valor e moeda, com sentidos opostos em até três dias. Confira a contraparte antes de confirmar."}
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
                        {hidden
                          ? "Valor oculto"
                          : formatMoney(other.amount, other.currency)}{" "}
                        · {other.description ?? "Sem descrição"}
                        {other.samePaymentReference
                          ? " · Mesma referência"
                          : ""}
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
