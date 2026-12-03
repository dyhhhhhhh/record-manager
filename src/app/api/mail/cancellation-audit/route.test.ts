import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  owner: vi.fn(), connect: vi.fn(), open: vi.fn(), search: vi.fn(), headers: vi.fn(), source: vi.fn(), close: vi.fn()
}));
vi.mock("@/features/auth/require-owner", () => ({ requireOwner: mocks.owner }));
vi.mock("@/lib/env", () => ({ getServerEnv: () => ({ QQ_IMAP_EMAIL: "test@example.com", QQ_IMAP_AUTH_CODE: "test" }) }));
vi.mock("@/features/mail/imap-gateway", () => ({ QqImapGateway: class {
  connect = mocks.connect; openInbox = mocks.open; searchCancellationCandidates = mocks.search;
  fetchHeaders = mocks.headers; fetchSource = mocks.source; close = mocks.close;
} }));
import { POST } from "./route";

describe("historical cancellation audit", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.owner.mockResolvedValue({ id: "owner" });
    mocks.open.mockResolvedValue(1n);
    mocks.search.mockResolvedValue([]);
    mocks.headers.mockResolvedValue([]);
  });
  it("does not open the mailbox if owner authentication fails", async () => {
    mocks.owner.mockRejectedValue(new Error("unauthorized"));
    await expect(POST(new Request("https://example.com/api/mail/cancellation-audit", { method: "POST" }))).rejects.toThrow("unauthorized");
    expect(mocks.connect).not.toHaveBeenCalled();
  });
  it("pages candidates by UID without a date cutoff", async () => {
    mocks.search.mockResolvedValue(Array.from({ length: 105 }, (_, i) => i + 1));
    const response = await POST(new Request("https://example.com/api/mail/cancellation-audit?after=2", { method: "POST" }));
    expect(mocks.headers).toHaveBeenCalledWith(Array.from({ length: 100 }, (_, i) => i + 3));
    expect(await response.json()).toMatchObject({ total: 105, next: 102 });
    expect(mocks.close).toHaveBeenCalled();
  });
  it("retains unsupported cancellation subjects for inspection", async () => {
    mocks.search.mockResolvedValue([8]);
    mocks.headers.mockResolvedValue([{ uid: 8, from: "shop@imusic.dk", subject: "Items cancelled", receivedAt: new Date("2024-01-01"), messageId: "test" }]);
    mocks.source.mockResolvedValue(Buffer.from("From: shop@imusic.dk\r\nSubject: Items cancelled\r\n\r\nOne item cancelled; remaining items will ship."));
    const response = await POST(new Request("https://example.com/api/mail/cancellation-audit", { method: "POST" }));
    expect((await response.json()).messages[0]).toMatchObject({ classification: null, payload: null, excerpts: ["One item cancelled; remaining items will ship."] });
  });
  it("does not read bodies from unrelated senders returned by the server", async () => {
    mocks.search.mockResolvedValue([8]);
    mocks.headers.mockResolvedValue([{ uid: 8, from: "shop@unrelated.test", subject: "Cancelled" }]);
    const response = await POST(new Request("https://example.com/api/mail/cancellation-audit", { method: "POST" }));
    expect((await response.json()).messages).toEqual([]);
    expect(mocks.source).not.toHaveBeenCalled();
  });
});
