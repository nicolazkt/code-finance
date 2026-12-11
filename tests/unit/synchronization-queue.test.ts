import { describe, expect, it } from "vitest";
import {
  pendingConnections,
  runSynchronizationQueue,
} from "@/components/workspace/synchronization-queue";

describe("manual synchronization queue", () => {
  it("reports a partial response before dispatching the next connection", async () => {
    const events: string[] = [];
    await runSynchronizationQueue(
      ["first", "second"],
      async (id) => {
        events.push(`request ${id}`);
        return id === "first" ? "PARTIAL" : "SUCCEEDED";
      },
      (id, state) => events.push(`${id} ${state}`),
      new AbortController().signal,
    );

    expect(events).toEqual([
      "first RUNNING",
      "request first",
      "first PARTIAL",
      "second RUNNING",
      "request second",
      "second SUCCEEDED",
    ]);
  });

  it("sends the next connection when a response could not be confirmed", async () => {
    const results: string[] = [];
    await runSynchronizationQueue(
      ["first", "second"],
      async (id) => {
        if (id === "first") throw new Error("connection lost");
        return "SUCCEEDED";
      },
      (id, state) => results.push(`${id} ${state}`),
      new AbortController().signal,
    );

    expect(results).toContain("first UNCONFIRMED");
    expect(results).toContain("second SUCCEEDED");
  });

  it("does not send another request after leaving Contas", async () => {
    const controller = new AbortController();
    const requested: string[] = [];
    await runSynchronizationQueue(
      ["first", "second"],
      async (id) => {
        requested.push(id);
        controller.abort();
        return "SUCCEEDED";
      },
      () => {},
      controller.signal,
    );
    expect(requested).toEqual(["first"]);
  });

  it("resumes unfinished connections that are still authorized", () => {
    expect(
      pendingConnections(
        ["successful", "partial", "expired", "revoked", "waiting"],
        ["successful", "partial", "expired", "waiting", "new"],
        {
          successful: "SUCCEEDED",
          partial: "PARTIAL",
          expired: "CONSENT_EXPIRED",
          revoked: "FAILED",
        },
      ),
    ).toEqual(["partial", "expired", "waiting"]);
  });
});
