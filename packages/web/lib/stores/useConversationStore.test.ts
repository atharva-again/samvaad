import { beforeEach, expect, it, vi } from "vite-plus/test";
import { useConversationStore as store } from "./useConversationStore";

vi.mock("@/lib/api", () => ({}));
vi.mock("@/lib/cache/conversationCache", () => ({}));
vi.mock("@/lib/utils", () => ({ generateNewConversationId: () => crypto.randomUUID() }));

beforeEach(() => {
  store.setState(store.getInitialState(), true);
});

it("retains the activated chat ID for a voice retry without a route ID", async () => {
  const id = store.getState().prepareNewConversation();
  const createConversation = vi.fn().mockResolvedValue(id);
  store.setState({ createConversation });
  await store.getState().activateConversation({ mode: "voice", id });
  expect(store.getState()).toMatchObject({
    currentConversationId: id,
    pendingConversationId: null,
  });
  await expect(store.getState().activateConversation({ mode: "voice", id })).resolves.toBe(id);
  expect(createConversation).toHaveBeenCalledOnce();
});

it("does not replace a new pending chat when the previous activation finishes", async () => {
  const id = store.getState().prepareNewConversation();
  store.setState({ createConversation: vi.fn().mockResolvedValue(id) });
  const activation = store.getState().activateConversation({ mode: "voice", id });
  const nextId = store.getState().prepareNewConversation();
  await activation;
  expect(store.getState()).toMatchObject({
    currentConversationId: null,
    pendingConversationId: nextId,
    conversationStatus: "pending",
  });
});
