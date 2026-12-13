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
  registerPushSubscription,
  type PushTransport,
} from "../../src/server/notifications/web-push.mts";

const testDbUrl = process.env.CODEFINANCE_TEST_DATABASE_URL;

describe.skipIf(!testDbUrl)(
  "Fase 09 — Integração Always On (automação, snapshots, notificações, Web Push e isolamento)",
  () => {
    const db = createDatabase(testDbUrl!);
    let ownerId = "";
    let otherUserId = "";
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

      // Garante conexão e conta sintética disponíveis para snapshot patrimonial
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
      await db.account.upsert({
        where: {
          userId_connectionId_externalId: {
            userId: ownerId,
            connectionId: conn.id,
            externalId: "phase09-acc-1",
          },
        },
        create: {
          userId: ownerId,
          connectionId: conn.id,
          externalId: "phase09-acc-1",
          type: "BANK",
          currency: "BRL",
          balance: "3500.00",
          availability: "AVAILABLE",
          balanceInvestmentTreatment: "EXCLUDES",
        },
        update: { balance: "3500.00", availability: "AVAILABLE" },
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

    it("mantém snapshots patrimoniais diários idempotentes, deduplica notificações e isola dados entre usuários", async () => {
      // 1. Snapshot diário idempotente (2 chamadas no mesmo dia -> 1 único registro!)
      const snap1 = await recordDailyWealthSnapshot(db, ownerId, now);
      const snap2 = await recordDailyWealthSnapshot(db, ownerId, now);
      expect(snap1.recorded).toBe(true);
      expect(snap2.recorded).toBe(true);
      const snapCount = await db.wealthHistorySnapshot.count({
        where: { userId: ownerId },
      });
      expect(snapCount).toBe(1);

      // 2. Isolamento de SubscriptionOverride e AppNotification por userId
      await saveSubscriptionOverride(db, ownerId, {
        signature: "sub:spotify|BRL|t2",
        customName: "Spotify do Titular",
        statusOverride: "confirmed",
      });
      const otherOverrides = await db.subscriptionOverride.count({
        where: { userId: otherUserId },
      });
      expect(otherOverrides).toBe(0);

      // 3. Deduplicação de notificações + isolamento em leitura/mutação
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

      // Outro usuário NÃO consegue ler nem arquivar notificação do titular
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

    it("registra Web Push, entrega de forma idempotente com transporte mockado e revoga automaticamente endpoints 410", async () => {
      const vapidEnv = {
        VAPID_PUBLIC_KEY: "B".repeat(65),
        VAPID_PRIVATE_KEY: "P".repeat(43),
        VAPID_SUBJECT: "mailto:test@codefable.dev",
      };

      const devOk = await registerPushSubscription(db, ownerId, {
        endpoint: "https://fcm.googleapis.com/fcm/send/device-ok",
        keys: { p256dh: "k".repeat(40), auth: "a".repeat(20) },
        deviceLabel: "Celular Principal",
      });
      const devExpired = await registerPushSubscription(db, ownerId, {
        endpoint: "https://web.push.apple.com/device-expired-410",
        keys: { p256dh: "k".repeat(40), auth: "a".repeat(20) },
        deviceLabel: "Dispositivo Antigo",
      });

      const notif = await db.appNotification.create({
        data: {
          userId: ownerId,
          dedupeKey: "evt:push:delivery:test-1",
          category: "subscriptions",
          severity: "info",
          title: "Spotify aumentou para R$ 27,90",
          body: "Cobrança mudou em 10/12.",
          privateTitle: "Nance identificou alteração em uma assinatura",
          privateBody: "Abra o Code Finance para conferir.",
          href: "/app/assinaturas",
        },
      });

      const sentPayloads: string[] = [];
      const mockTransport: PushTransport = async (sub, payload) => {
        if (sub.endpoint.includes("device-expired-410")) {
          return {
            ok: false,
            statusCode: 410,
            expired: true,
            transient: false,
          };
        }
        sentPayloads.push(payload);
        return { ok: true, statusCode: 201 };
      };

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

      const res1 = await deliverNotificationPush(
        db,
        ownerId,
        { ...notif, category: "subscriptions" },
        prefs,
        { valuesHidden: false, now, env: vapidEnv, transport: mockTransport },
      );
      expect(res1.sent).toBe(1);
      expect(res1.expired).toBe(1);
      expect(sentPayloads).toHaveLength(1);
      // Privacidade padrão: payload push NÃO expõe Spotify nem R$ 27,90!
      expect(sentPayloads[0]).not.toContain("Spotify");
      expect(sentPayloads[0]).not.toContain("27,90");

      // Dispositivo 410 foi revogado automaticamente; reentrega é idempotente (0 novos envios)
      const expiredRow = await db.pushSubscriptionRecord.findUnique({
        where: { id: devExpired.id },
        select: { revokedAt: true },
      });
      expect(expiredRow?.revokedAt).not.toBeNull();
      expect(devOk.id).toBeTruthy();

      const res2 = await deliverNotificationPush(
        db,
        ownerId,
        { ...notif, category: "subscriptions" },
        prefs,
        { valuesHidden: false, now, env: vapidEnv, transport: mockTransport },
      );
      expect(res2.sent).toBe(0);
      expect(res2.skipped).toBe(1);
    });

    it("bloqueia automação quando desabilitada pelo usuário ou ambiente e protege contra execuções duplicadas", async () => {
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

      // Marca última execução como concluída há 1h -> segunda execução na mesma janela é pulada (skipped-duplicate)
      await db.automationPreference.update({
        where: { userId: ownerId },
        data: {
          autoSyncEnabled: true,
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
