import type { Metadata } from "next";
import { readExperiencePreferences } from "../experience-preferences";
import { moneyVisibility } from "../money-visibility";
import { renameConnection } from "../finance-actions";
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
import { ConnectInstitutionDialog } from "@/components/workspace/connect-institution-dialog";
import { InstitutionBadge } from "@/components/workspace/institution-badge";
import { PageHeading, StatusLabel } from "@/components/workspace/page-parts";
import {
  ObservationInstitutionPicker,
  ObservedHistory,
} from "@/components/workspace/observed-history";
import {
  SynchronizationControls,
  SynchronizeConnectionButton,
} from "@/components/workspace/synchronization-controls";
import {
  accountSubtypeLabel,
  accountTypeLabel,
  timestampLabel,
} from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  assetHistoryPeriod,
  readCurrentBankBalances,
  readInstitutionObservations,
} from "@/server/data/dashboard-observations.mts";
import {
  accountDisplayName,
  institutionName,
  listConnections,
} from "@/server/data/financial-workspace.mts";
import {
  listManualSyncConnections,
  manualSyncConfig,
} from "@/server/data/manual-sync.mts";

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

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{
    institution?: string | string[];
    history?: string | string[];
  }>;
}) {
  const { db, id, settings } = await requireFinancialAccess();
  const [{ hidden }, filters, [connections, enabled]] = await Promise.all([
    readExperiencePreferences(id),
    searchParams,
    financialRead(
      Promise.all([
        listConnections(db, id),
        listManualSyncConnections(db, id, settings.environment, process.env),
      ]),
    ),
  ]);
  const period = assetHistoryPeriod(filters.history);
  const institutions = connections
    .filter(({ source }) => source === "PLUGGY" || source === "FIXTURE")
    .map((connection) => ({
      id: connection.id,
      label: institutionName(connection),
    }));
  const institution = institutions.find(
    ({ id: connectionId }) => connectionId === filters.institution,
  );
  const connectionIds = institution
    ? [institution.id]
    : institutions.map(({ id: connectionId }) => connectionId);
  const [history, current] =
    hidden || !connectionIds.length
      ? [null, null]
      : await financialRead(
          Promise.all([
            readInstitutionObservations(
              db,
              id,
              connectionIds,
              "ACCOUNTS",
              period,
            ),
            readCurrentBankBalances(db, id, connectionIds),
          ]),
        );
  const displayMoney = moneyVisibility(hidden);
  const authorized = enabled.map((row) => row.id);
  const pluggySync = manualSyncConfig(settings.environment, process.env);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <PageHeading
          title="Contas"
          description="Consulte saldos, histórico e situação das conexões bancárias."
        />
        <div className="pt-1">
          <ConnectInstitutionDialog
            connectedCount={connections.length}
            authorizedCount={pluggySync?.itemIds.length ?? authorized.length}
            isPersonalMode={settings.environment === "personal"}
          />
        </div>
      </div>
      {!connections.length && (
        <Notice title="Nenhuma conexão registrada">
          As contas aparecem aqui quando houver uma conexão registrada para seu
          perfil.
        </Notice>
      )}
      {institutions.length > 0 && (
        <div className="mb-5">
          <ObservedHistory
            title="Evolução do saldo bancário"
            description="Saldos em reais observados em dias com o mesmo conjunto de contas."
            empty={
              history?.catalogDays
                ? "Os registros do período têm cobertura incompleta ou vieram de conjuntos diferentes de contas. Consulte o histórico de uma conexão ou conta."
                : "Ainda não há catálogos comparáveis neste período. Abra uma conta para consultar as observações registradas."
            }
            hidden={hidden}
            points={history?.points ?? []}
            current={
              current?.value != null
                ? { value: current.value, known: current.known }
                : null
            }
            path="/app/contas"
            period={period}
            institution={institution?.id}
          >
            <ObservationInstitutionPicker
              options={institutions}
              active={institution?.id}
              path="/app/contas"
              period={period}
            />
          </ObservedHistory>
        </div>
      )}
      <SynchronizationControls authorized={authorized}>
        {connections.map((connection) => {
          const status = connectionStatus(connection);
          return (
            <section key={connection.id} className={surface}>
              <div className="px-4 py-5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <InstitutionBadge
                      name={institutionName(connection)}
                      size="md"
                    />
                    <h2 className="text-xl font-semibold tracking-tight wrap-anywhere">
                      {institutionName(connection)}
                    </h2>
                  </div>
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
                        label={accountDisplayName(account)}
                        detail={[
                          accountTypeLabel(account.type),
                          accountSubtypeLabel(account.subtype),
                          account.currency,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                        measure={displayMoney(
                          account.balance,
                          account.currency,
                        )}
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
                {authorized.includes(connection.id) ? (
                  <SynchronizeConnectionButton
                    id={connection.id}
                    canResume={connection.runs[0]?.state === "PARTIAL"}
                  />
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
      </SynchronizationControls>
    </>
  );
}
