import type { Metadata } from "next";
import { renameConnection, synchronizeFromWorkspace } from "../finance-actions";
import { FinancialForm } from "@/components/workspace/financial-form";
import { Button } from "@/components/ui/button";
import {
  Facts,
  Field,
  FinanceLink,
  Notice,
  fieldStyle,
  surface,
} from "@/components/workspace/financial-ui";
import { PageHeading, StatusLabel } from "@/components/workspace/page-parts";
import {
  accountSubtypeLabel,
  accountTypeLabel,
  money,
  timestampLabel,
} from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  institutionName,
  listConnections,
} from "@/server/data/financial-workspace.mts";
import { manualSyncConfig } from "@/server/data/manual-sync.mts";

export const metadata: Metadata = { title: "Contas | Code Finance" };
export const maxDuration = 120;

type Connection = Awaited<ReturnType<typeof listConnections>>[number];
function connectionStatus(connection: Connection) {
  const state = connection.runs[0]?.state;
  if (
    connection.availability === "EXPIRED" ||
    state === "CONSENT_EXPIRED" ||
    (connection.consentExpiresAt && connection.consentExpiresAt <= new Date())
  )
    return "Consentimento expirado";
  if (state === "RUNNING") return "Sincronização em andamento";
  if (state === "PARTIAL") return "Sincronização parcial";
  if (
    state === "FAILED" ||
    state === "AUTH_FAILED" ||
    connection.availability === "ERROR"
  )
    return "Falha";
  if (connection.availability === "STALE") return "Desatualizada";
  return connection.availability === "AVAILABLE" ? "Conectada" : "Indisponível";
}

export default async function AccountsPage() {
  const { db, id, settings } = await requireFinancialAccess();
  const config = manualSyncConfig(settings.environment, process.env);
  const [connections, enabled] = await financialRead(
    Promise.all([
      listConnections(db, id),
      config
        ? db.bankConnection.findMany({
            where: {
              userId: id,
              source: "PLUGGY",
              externalId: { in: config.itemIds },
            },
            select: { id: true },
          })
        : [],
    ]),
  );
  const authorized = new Set(enabled.map((row) => row.id));
  return (
    <>
      <PageHeading
        title="Contas"
        description="Saldos e situação de cada conexão. A sincronização importa o que está disponível na Pluggy, sem solicitar atualização ao banco."
      />
      {!connections.length && (
        <Notice title="Nenhuma conexão registrada">
          As contas aparecem aqui quando houver uma conexão registrada para seu
          perfil.
        </Notice>
      )}
      <div className="grid gap-5">
        {connections.map((connection) => {
          const status = connectionStatus(connection);
          return (
            <section key={connection.id} className={surface}>
              <div className="px-4 py-5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl font-semibold tracking-tight wrap-anywhere">
                    {institutionName(connection)}
                  </h2>
                  <StatusLabel
                    tone={
                      status === "Conectada"
                        ? "positive"
                        : status === "Falha" ||
                            status === "Consentimento expirado"
                          ? "negative"
                          : "muted"
                    }
                  >
                    {status}
                  </StatusLabel>
                </div>
                <div className="mt-4">
                  <Facts
                    entries={[
                      [
                        "Validade do consentimento",
                        timestampLabel(connection.consentExpiresAt),
                      ],
                      [
                        "Atualização informada pela instituição",
                        timestampLabel(connection.institutionUpdatedAt),
                      ],
                      [
                        "Última sincronização local bem-sucedida",
                        timestampLabel(connection.lastSuccessfulSyncAt),
                      ],
                    ]}
                  />
                </div>
              </div>
              {connection.accounts.length > 0 ? (
                <ul
                  aria-label="Contas da conexão"
                  className="divide-y divide-border border-y border-border"
                >
                  {connection.accounts.map((account) => (
                    <li key={account.id}>
                      <FinanceLink
                        href={`/app/contas/${account.id}`}
                        label={account.name ?? "Conta sem nome"}
                        detail={[
                          accountTypeLabel(account.type),
                          accountSubtypeLabel(account.subtype),
                          account.currency,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                        measure={money(account.balance, account.currency)}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="border-y border-border px-4 py-4 text-sm text-muted-foreground sm:px-6">
                  Nenhuma conta bancária registrada para esta conexão.
                </p>
              )}
              <div className="grid gap-4 px-4 pt-4 pb-2 md:grid-cols-2 sm:px-6">
                <details>
                  <summary className="flex min-h-11 cursor-pointer items-center rounded-md text-sm font-medium text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring">
                    Editar nome da conexão
                  </summary>
                  {connection.source === "PLUGGY" && connection.institution && (
                    <p className="mb-3 text-xs text-muted-foreground">
                      Nome informado pelo conector: {connection.institution}
                    </p>
                  )}
                  <FinancialForm action={renameConnection} label="Salvar nome">
                    <input type="hidden" name="id" value={connection.id} />
                    <Field label="Nome amigável">
                      <input
                        className={fieldStyle}
                        name="name"
                        required
                        maxLength={80}
                        defaultValue={connection.displayName ?? ""}
                        key={connection.displayName ?? "no-display-name"}
                      />
                    </Field>
                  </FinancialForm>
                </details>
                {authorized.has(connection.id) ? (
                  <FinancialForm
                    action={synchronizeFromWorkspace}
                    label="Sincronizar conexão"
                  >
                    <input type="hidden" name="id" value={connection.id} />
                  </FinancialForm>
                ) : (
                  <div className="grid gap-2">
                    <Button
                      disabled
                      className="w-fit border border-border px-4 text-muted-foreground"
                    >
                      Sincronizar conexão
                    </Button>
                    <p className="text-sm text-muted-foreground">
                      Sincronização real desabilitada para esta conexão. Requer
                      perfil pessoal e autorização explícita.
                    </p>
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
