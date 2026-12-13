import { randomBytes } from "node:crypto";
import * as webpush from "web-push";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerHandle } from "../../src/server/auth/identity.mts";
import { runAutomatedDailySync } from "../../src/server/data/auto-sync.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import {
  applyNotificationAction,
  listNotifications,
  persistAndDispatchEvents,
  saveAutomationPreferences,
} from "../../src/server/data/notifications.mts";
import { saveSubscriptionOverride } from "../../src/server/data/subscriptions.mts";
import { recordDailyWealthSnapshot } from "../../src/server/data/wealth-history.mts";
import {
  deliverNotificationPush,
  recoverPendingPushDeliveries,
  registerPushSubscription,
  revokePushSubscription,
  type PushTransport,
} from "../../src/server/notifications/web-push.mts";

const testDbUrl = process.env.CODEFINANCE_TEST_DATABASE_URL;

function makeValidPushKeys() {
  return {
    p256dh: Buffer.concat([Buffer.from([0x04]), randomBytes(64)]).toString(
      "base64url",
    ),
    auth: randomBytes(16).toString("base64url"),
  };
}

describe.skipIf(!testDbUrl)(
  "Fase 09 — Integração Always On (automação, trava atômica, snapshots, recuperação de push e isolamento)",
  () => {
    const db = createDatabase(testDbUrl!);
    let ownerId = "";
    let otherUserId = "";
    let connId = "";
    const now = new Date("2026-12-13T15:00:00Z"); // 12:00 BRT (fora do horário silencioso)

    beforeAll(async () => {
      await db.databaseProfile.upsert({
        where: { id: 1 },
        create: { id: 1, environment: "TEST" },
        update: { environment: "TEST" },
      });
      const owner = await db.user.upsert({
        where: { handle: ownerHandle },
        create: { handle: ownerHandle, authEmail: "owner@alwayson.invalid" },
        update: {},
        select: { id: true },
      });
      const other = await db.user.upsert({
        where: { handle: "phase09-other-owner" },
        create: {
          handle: "phase09-other-owner",
          authEmail: "other@alwayson.invalid",
        },
        update: {},
        select: { id: true },
      });
      ownerId = owner.id;
      otherUserId = other.id;

      const conn = await db.bankConnection.upsert({
        where: {
          userId_source_externalId: {
            userId: ownerId,
            source: "FIXTURE",
            externalId: "phase09-conn-1",
          },
        },
        create: {
          userId: ownerId,
          source: "FIXTURE",
          externalId: "phase09-conn-1",
          institution: "Banco Aurora · Teste",
          availability: "AVAILABLE",
          lastSuccessfulSyncAt: now,
          institutionUpdatedAt: now,
        },
        update: {
          availability: "AVAILABLE",
          lastSuccessfulSyncAt: now,
          institutionUpdatedAt: now,
        },
        select: { id: true },
      });
      connId = conn.id;

      await db.account.upsert({
        where: {
          userId_connectionId_externalId: {
            userId: ownerId,
            connectionId: connId,
            externalId: "phase09-acc-1",
          },
        },
        create: {
          userId: ownerId,
          connectionId: connId,
          externalId: "phase09-acc-1",
          type: "BANK",
          currency: "BRL",
          balance: "3500.00",
          availability: "AVAILABLE",
          balanceInvestmentTreatment: "INCLUDES",
        },
        update: {
          balance: "3500.00",
          availability: "AVAILABLE",
          balanceInvestmentTreatment: "INCLUDES",
        },
      });

      // Investimento na mesma conexão com treatment INCLUDES -> NÃO pode ser somado em dobro!
      await db.investment.upsert({
        where: {
          userId_connectionId_externalId: {
            userId: ownerId,
            connectionId: connId,
            externalId: "phase09-inv-1",
          },
        },
        create: {
          userId: ownerId,
          connectionId: connId,
          externalId: "phase09-inv-1",
          type: "FIXED_INCOME",
          currency: "BRL",
          balance: "1500.00",
          availability: "AVAILABLE",
          positionDate: new Date("2026-12-13T00:00:00Z"),
        },
        update: {
          balance: "1500.00",
          availability: "AVAILABLE",
          positionDate: new Date("2026-12-13T00:00:00Z"),
        },
      });
    });

    afterAll(async () => {
      await db.notificationDelivery.deleteMany({
        where: { userId: { in: [ownerId, otherUserId] } },
      });
      await db.pushSubscriptionRecord.deleteMany({
        where: { userId: { in: [ownerId, otherUserId] } },
      });
      await db.appNotification.deleteMany({
        where: { userId: { in: [ownerId, otherUserId] } },
      });
      await db.subscriptionOverride.deleteMany({
        where: { userId: { in: [ownerId, otherUserId] } },
      });
      await db.wealthHistorySnapshot.deleteMany({
        where: { userId: { in: [ownerId, otherUserId] } },
      });
      await db.automationPreference.deleteMany({
        where: { userId: { in: [ownerId, otherUserId] } },
      });
      await db.$disconnect();
    });

    it("evita dupla contagem patrimonial com INCLUDES, recusa clonar saldo antigo em novo dia, deduplica notificações e isola usuários", async () => {
      // 1. Snapshot diário com INCLUDES: knownAssetsTotal deve ser 3500 (NÃO 3500 + 1500 = 5000!)
      const snap1 = await recordDailyWealthSnapshot(db, ownerId, now);
      const snap2 = await recordDailyWealthSnapshot(db, ownerId, now);
      expect(snap1.recorded).toBe(true);
      expect(snap2.recorded).toBe(true);
      const snaps = await db.wealthHistorySnapshot.findMany({
        where: { userId: ownerId },
      });
      expect(snaps).toHaveLength(1);
      expect(Number(snaps[0].knownAssetsTotal)).toBe(3500);

      // No dia seguinte, sem atualização da instituição (institutionUpdatedAt inalterado) -> NÃO clona!
      const nextDayNoFresh = await recordDailyWealthSnapshot(
        db,
        ownerId,
        new Date("2026-12-14T15:00:00Z"),
      );
      expect(nextDayNoFresh.recorded).toBe(false);
      expect(nextDayNoFresh.reason).toBe("no-fresh-institution-update");

      // 2. Isolamento de SubscriptionOverride e AppNotification por userId
      await saveSubscriptionOverride(db, ownerId, {
        signature: "sub:spotify|BRL|main",
        customName: "Spotify do Titular",
        statusOverride: "confirmed",
      });
      const otherOverrides = await db.subscriptionOverride.count({
        where: { userId: otherUserId },
      });
      expect(otherOverrides).toBe(0);

      // 3. Deduplicação atômica de notificações + isolamento em leitura/mutação
      const candidate = {
        dedupeKey: "evt:test:dedupe:2026-12-13",
        category: "budgets" as const,
        severity: "warning" as const,
        title: "Orçamento de Alimentação em 90%",
        body: "Você já utilizou R$ 900 de R$ 1.000.",
        privateTitle: "Seu orçamento merece atenção",
        privateBody: "Abra o Code Finance para conferir.",
        href: "/app/orcamentos",
        entityRef: "cat-1",
      };
      const first = await persistAndDispatchEvents(db, ownerId, [candidate], {
        valuesHidden: false,
        now,
      });
      const second = await persistAndDispatchEvents(db, ownerId, [candidate], {
        valuesHidden: false,
        now,
      });
      expect(first.created).toBe(1);
      expect(second.created).toBe(0);
      expect(second.deduplicated).toBe(1);

      const ownerList = await listNotifications(db, ownerId, {
        valuesHidden: true,
      });
      expect(ownerList).toHaveLength(1);
      expect(ownerList[0].title).toBe("Seu orçamento merece atenção");
      expect(ownerList[0].body).not.toContain("900");

      const otherList = await listNotifications(db, otherUserId);
      expect(otherList).toHaveLength(0);
      const foreignArchive = await applyNotificationAction(db, otherUserId, {
        action: "archive",
        notificationId: ownerList[0].id,
      });
      expect(foreignArchive.count).toBe(0);
    });

    it("reivindica entregas atomicamente, recupera horário silencioso e falhas transitórias, aplica tag opaca, direciona dispositivo e revoga 410", async () => {
      const generatedVapid = webpush.generateVAPIDKeys();
      const vapidEnv = {
        VAPID_PUBLIC_KEY: generatedVapid.publicKey,
        VAPID_PRIVATE_KEY: generatedVapid.privateKey,
        VAPID_SUBJECT: "mailto:test@codefable.dev",
      };

      const devOk = await registerPushSubscription(db, ownerId, {
        endpoint: "https://fcm.googleapis.com/fcm/send/device-ok",
        keys: makeValidPushKeys(),
        deviceLabel: "Celular Principal",
      });
      const devSecond = await registerPushSubscription(db, ownerId, {
        endpoint: "https://fcm.googleapis.com/fcm/send/device-second",
        keys: makeValidPushKeys(),
        deviceLabel: "Notebook",
      });
      const devExpired = await registerPushSubscription(db, ownerId, {
        endpoint: "https://web.push.apple.com/device-expired-410",
        keys: makeValidPushKeys(),
        deviceLabel: "Dispositivo Antigo",
      });

      const prefs = {
        pushEnabled: true,
        notifySubscriptions: true,
        notifyBills: true,
        notifyBudgets: true,
        notifyGoals: true,
        notifySync: true,
        notifySyncSuccess: false,
        notifyIntelligence: true,
        dailyDigestEnabled: false,
        quietHoursEnabled: true,
        quietHoursStart: 22,
        quietHoursEnd: 8,
        detailedPushAllowed: false,
      };

      // 1. Entrega direcionada: dispara APENAS para devOk (não para devSecond/devExpired!)
      const targetedNotif = await db.appNotification.create({
        data: {
          userId: ownerId,
          dedupeKey: "evt:push:targeted:sub:spotify",
          category: "subscriptions",
          severity: "info",
          title: "Spotify aumentou para R$ 27,90",
          body: "Cobrança mudou em 10/12.",
          privateTitle: "Nance identificou alteração em uma assinatura",
          privateBody: "Abra o Code Finance para conferir.",
          href: "/app/assinaturas",
        },
      });

      const sentTargets: { endpoint: string; payload: string }[] = [];
      const targetedTransport: PushTransport = async (sub, payload) => {
        sentTargets.push({ endpoint: sub.endpoint, payload });
        return { ok: true, statusCode: 201 };
      };

      const targetRes = await deliverNotificationPush(
        db,
        ownerId,
        { ...targetedNotif, category: "subscriptions" },
        prefs,
        {
          valuesHidden: false,
          now,
          env: vapidEnv,
          transport: targetedTransport,
          targetSubscriptionId: devOk.id,
        },
      );
      expect(targetRes.sent).toBe(1);
      expect(sentTargets).toHaveLength(1);
      expect(sentTargets[0].endpoint).toContain("device-ok");
      // Privacidade estrita: nem body nem tag vazam "spotify" ou "27,90"!
      expect(sentTargets[0].payload.toLowerCase()).not.toContain("spotify");
      expect(sentTargets[0].payload).not.toContain("27,90");

      // 2. Horário silencioso (02:30 UTC = 23:30 BRT) enfileira como `pending` e é recuperado depois!
      const quietNotif = await db.appNotification.create({
        data: {
          userId: ownerId,
          dedupeKey: "evt:push:quiet-recovery:1",
          category: "subscriptions",
          severity: "info",
          title: "Cobrança prevista",
          body: "Detalhes",
          privateTitle: "Cobrança recorrente prevista",
          privateBody: "Abra o Code Finance.",
          href: "/app/assinaturas",
        },
      });
      const quietTime = new Date("2026-12-13T02:30:00Z"); // 23:30 BRT
      const quietRes = await deliverNotificationPush(
        db,
        ownerId,
        { ...quietNotif, category: "subscriptions" },
        prefs,
        {
          valuesHidden: false,
          now: quietTime,
          env: vapidEnv,
          transport: targetedTransport,
        },
      );
      expect(quietRes.sent).toBe(0);
      expect(quietRes.deferred).toBe(3);

      // Na manhã seguinte (12:00 BRT), recuperação entrega para devOk/devSecond e revoga 410!
      let transientFailedOnce = false;
      const recoveryTransport: PushTransport = async (sub) => {
        if (sub.endpoint.includes("device-expired-410")) {
          return {
            ok: false,
            statusCode: 410,
            expired: true,
            transient: false,
          };
        }
        if (sub.endpoint.includes("device-second") && !transientFailedOnce) {
          transientFailedOnce = true;
          return {
            ok: false,
            statusCode: 503,
            expired: false,
            transient: true,
          };
        }
        return { ok: true, statusCode: 201 };
      };

      const morning = new Date("2026-12-13T15:00:00Z");
      const rec1 = await recoverPendingPushDeliveries(db, ownerId, prefs, {
        valuesHidden: false,
        now: morning,
        env: vapidEnv,
        transport: recoveryTransport,
      });
      expect(rec1.sent).toBe(1); // devOk
      expect(rec1.expired).toBe(1); // devExpired (410)
      expect(rec1.failed).toBe(1); // devSecond (503 -> retryable_failure)

      // Dispositivo 410 foi revogado automaticamente
      const expiredRow = await db.pushSubscriptionRecord.findUnique({
        where: { id: devExpired.id },
        select: { revokedAt: true },
      });
      expect(expiredRow?.revokedAt).not.toBeNull();

      // Após janela de backoff (20 min), devSecond se recupera e entrega com sucesso!
      const afterBackoff = new Date(morning.getTime() + 20 * 60_000);
      const rec2 = await recoverPendingPushDeliveries(db, ownerId, prefs, {
        valuesHidden: false,
        now: afterBackoff,
        env: vapidEnv,
        transport: recoveryTransport,
      });
      expect(rec2.sent).toBe(1);

      // Limpeza do segundo dispositivo para testar limite com reativação
      await revokePushSubscription(db, ownerId, {
        subscriptionId: devSecond.id,
      });
    });

    it("aplica trava atômica persistente do cron, bloqueia ambientes não pessoais e protege contra execuções duplicadas", async () => {
      const envDisabled = await runAutomatedDailySync(db, {
        env: { CODEFINANCE_AUTO_SYNC_ENABLED: "false" },
        environment: "test",
        now,
      });
      expect(envDisabled.status).toBe("disabled");

      await saveAutomationPreferences(db, ownerId, {
        autoSyncEnabled: false,
        pushEnabled: false,
        notifySubscriptions: true,
        notifyBills: true,
        notifyBudgets: true,
        notifyGoals: true,
        notifySync: true,
        notifySyncSuccess: false,
        notifyIntelligence: true,
        dailyDigestEnabled: false,
        quietHoursEnabled: true,
        quietHoursStart: 22,
        quietHoursEnd: 8,
        detailedPushAllowed: false,
      });
      const nonPersonalBlocked = await runAutomatedDailySync(db, {
        env: { CODEFINANCE_AUTO_SYNC_ENABLED: "true" },
        environment: "test",
        now,
      });
      expect(nonPersonalBlocked.status).toBe("disabled");
      expect(nonPersonalBlocked.reason).toBe("personal-environment-required");

      const userDisabled = await runAutomatedDailySync(db, {
        env: { CODEFINANCE_AUTO_SYNC_ENABLED: "true" },
        environment: "test",
        now,
        sourceOverride: {
          kind: "FIXTURE",
          client: {} as never,
        },
      });
      expect(userDisabled.status).toBe("disabled");
      expect(userDisabled.reason).toBe("user-disabled");

      // Simula trava persistente ativa -> segunda invocação concorrente é bloqueada atomicamente!
      await db.automationPreference.update({
        where: { userId: ownerId },
        data: {
          autoSyncEnabled: true,
          autoSyncLockId: "other-worker-lock",
          autoSyncLockExpiresAt: new Date(now.getTime() + 120_000),
        },
      });
      const locked = await runAutomatedDailySync(db, {
        env: { CODEFINANCE_AUTO_SYNC_ENABLED: "true" },
        environment: "test",
        now,
        sourceOverride: {
          kind: "FIXTURE",
          client: {} as never,
        },
      });
      expect(locked.status).toBe("skipped-locked");

      // Libera trava e marca última execução concluída há 1h -> skipped-duplicate
      await db.automationPreference.update({
        where: { userId: ownerId },
        data: {
          autoSyncLockId: null,
          autoSyncLockExpiresAt: null,
          lastAutoSyncRunAt: new Date(now.getTime() - 3_600_000),
          lastAutoSyncStatus: "completed",
        },
      });
      const dupSkipped = await runAutomatedDailySync(db, {
        env: { CODEFINANCE_AUTO_SYNC_ENABLED: "true" },
        environment: "test",
        now,
        sourceOverride: {
          kind: "FIXTURE",
          client: {} as never,
        },
      });
      expect(dupSkipped.status).toBe("skipped-duplicate");
    });
  },
);
