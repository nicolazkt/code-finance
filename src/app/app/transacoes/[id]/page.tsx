import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import {
  BackLink,
  Facts,
  Field,
  fieldStyle,
  surface,
  textLink,
} from "@/components/workspace/financial-ui";
import { FinancialForm } from "@/components/workspace/financial-form";
import { PageHeading } from "@/components/workspace/page-parts";
import {
  classifications,
  civilDateLabel,
  money as formatMoney,
  reviews,
} from "@/domain/finance/presentation.mts";
import { categoryReasonLabel } from "@/domain/finance/category-catalog.mts";
import { commonCategoryRuleSeed } from "@/domain/finance/categorization.mts";
import {
  classificationToNatural,
  confidenceMeta,
  movementConfidence,
} from "@/domain/finance/classification-confidence.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  countSimilarRuleMatches,
  findBillPaymentEvidence,
} from "@/server/data/financial-categorization.mts";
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
import { NaturalTransactionEditor } from "../natural-transaction-editor";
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
  const [categories, candidates, payment, similar, { hidden }] =
    await financialRead(
      Promise.all([
        listCategories(access.db, access.id),
        transferCandidates(access.db, access.id, row),
        findBillPaymentEvidence(access.db, access.id, {
          ...row,
          accountType: row.account.type,
          amount: row.amount.toFixed(),
          classification: decision.classification,
        }),
        countSimilarRuleMatches(access.db, access.id, row),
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
  const confidence = movementConfidence({
    classification: decision.classification,
    classificationOrigin: row.classificationOrigin,
    categoryOrigin: row.categoryOrigin,
    categoryReason: row.categoryReason,
    reviewState: decision.review,
    hasLink: Boolean(link),
  });
  const confidenceInfo = confidenceMeta[confidence];
  const isManual =
    row.categoryOrigin === "MANUAL" || row.classificationOrigin === "MANUAL";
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
        <section
          className={surface + " p-5"}
          aria-label="Resumo da movimentação"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={confidenceInfo.tone} dot>
              {confidenceInfo.label}
            </Badge>
            <span className="text-sm font-medium text-muted-foreground">
              {classifications[decision.classification]}
              {row.effectiveCategory ? ` · ${row.effectiveCategory.name}` : ""}
            </span>
          </div>
          <p className="mt-2.5 text-3xl font-semibold tracking-tight tabular-nums wrap-anywhere">
            {money(row.amount, row.currency)}
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {confidenceInfo.description}
          </p>
          {row.status === "PENDING" && (
            <p className="mt-2 text-xs font-medium text-accent-foreground">
              Lançamento ainda pendente de efetivação no banco.
            </p>
          )}
          <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">Categoria atual</p>
              <p className="mt-0.5 text-sm font-semibold">
                {row.effectiveCategory ? (
                  <Link
                    className={textLink}
                    href={`/app/transacoes/categorias/${row.effectiveCategory.id}`}
                  >
                    {row.effectiveCategory.name}
                  </Link>
                ) : (
                  "Sem categoria específica"
                )}
              </p>
            </div>
            {row.merchantName && (
              <div>
                <p className="text-xs text-muted-foreground">Estabelecimento</p>
                <p className="mt-0.5 text-sm font-semibold wrap-anywhere">
                  {row.merchantName}
                </p>
              </div>
            )}
            {row.installmentNumber && row.totalInstallments && (
              <div>
                <p className="text-xs text-muted-foreground">Parcelamento</p>
                <p className="mt-0.5 text-sm font-semibold">
                  Parcela {row.installmentNumber} de {row.totalInstallments}
                </p>
              </div>
            )}
            {row.bill && (
              <div>
                <p className="text-xs text-muted-foreground">
                  Fatura vinculada
                </p>
                <p className="mt-0.5 text-sm font-semibold">
                  <Link
                    className={textLink}
                    href={`/app/cartoes/${row.accountId}/faturas/${row.bill.id}`}
                  >
                    Consultar fatura
                  </Link>
                </p>
              </div>
            )}
          </div>
        </section>
        {payment && (
          <section className={surface + " p-5"}>
            <h2 className="text-lg font-semibold">
              Possível pagamento de fatura
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {payment.single
                ? "A descrição indica pagamento e há um registro de mesmo valor e moeda em até três dias. Confira a fatura antes de confirmar."
                : payment.ambiguous
                  ? "A descrição indica pagamento e há mais de um registro compatível. Confira qual fatura corresponde ao lançamento."
                  : "A descrição indica pagamento de fatura. Confira o lançamento antes de confirmar."}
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
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 id="transaction-review-title" className="text-lg font-semibold">
              Classificar esta movimentação
            </h2>
            <Link href="/app/transacoes/categorias" className={textLink}>
              Gerenciar categorias e regras
            </Link>
          </div>
          <NaturalTransactionEditor
            key={`${row.classification}-${row.effectiveCategory?.id ?? "none"}-${row.categoryOrigin}-${row.classificationOrigin}`}
            transactionId={row.id}
            initialChoice={classificationToNatural(decision.classification)}
            initialCategoryId={row.effectiveCategory?.id ?? null}
            categories={categories}
            lockedToBillPayment={row.operationType === "PAGAMENTO_FATURA"}
            isManual={isManual}
            hasConfirmedLink={Boolean(link)}
            similarMatch={
              similar
                ? {
                    label: similar.seed.label,
                    total: similar.total,
                    eligibleOthers: similar.eligibleOthers,
                  }
                : null
            }
          />
          <details className="mt-5 border-t border-border pt-1">
            <summary className="flex min-h-12 cursor-pointer items-center rounded-sm text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
              Detalhes técnicos e revisão avançada
            </summary>
            <div className="space-y-5 pt-2 pb-2">
              {reason && (
                <p className="rounded-lg bg-secondary px-3 py-2.5 text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {reason.confidence}
                  </span>{" "}
                  · {reason.name}.
                </p>
              )}
              <Facts
                entries={[
                  ["Categoria original", row.originalCategory],
                  ["Estabelecimento informado", row.merchantName],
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
                  ["Estado interno de revisão", reviews[decision.review]],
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
                    "Total informado do parcelamento",
                    row.installmentTotalAmount
                      ? money(row.installmentTotalAmount, row.currency)
                      : null,
                  ],
                  ["Previsão de fatura", row.billForecastDate],
                  ["Postagem na fatura", civilDateLabel(row.billPostDate)],
                ]}
              />
              <div className="border-t border-border pt-4">
                <h3 className="mb-3 text-sm font-semibold">
                  Ajuste técnico manual
                </h3>
                <FinancialForm action={updateReview} label="Salvar revisão">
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
              </div>
              <details className="border-t border-border pt-1">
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
            </div>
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
