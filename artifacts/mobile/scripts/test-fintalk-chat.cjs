const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const reactQuery = require("@tanstack/react-query");

const { QueryClient, QueryObserver, MutationObserver } = reactQuery;
const USER = "test-consumer";
const DAY = "2026-11-11";
const NEXT_DAY = "2026-11-12";

// Lets a test move past the hook's staleTime without waiting.
const realNow = Date.now;
let clockOffset = 0;
Date.now = () => realNow() + clockOffset;

function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

/**
 * Runs the real hook against a real QueryClient. React Query's hooks are
 * backed by its own observers, and the HTTP client is a small fake server.
 */
function createHarness({ enabled = true } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0 } },
  });
  const server = {
    session: { tokens: { userId: USER }, sessionReady: true },
    usage: {
      user_id: USER,
      date: DAY,
      timezone: "Africa/Cairo",
      requests_today: 1,
      output_tokens_today: 86,
      last_updated: "2026-11-11T22:56:13+02:00",
      request_limit: 5,
      output_token_limit: 4000,
      remaining_requests: 4,
      remaining_output_tokens: 3914,
    },
    exchanges: {
      [DAY]: [{ time: "20:56:13", user: "Question 1", assistant: "Answer 1" }],
    },
    reply: {
      user_id: USER,
      response: "Answer 2",
      suggested_prompts: ["Next?", "Next?", "Another?"],
      tools_used: [],
    },
    failing: new Set(),
    calls: [],
    sendGate: null,
    usageGate: null,
    historyGate: null,
    sendError: null,
  };
  const slots = [];
  const queryObservers = [];
  let stateCursor = 0;
  let queryCursor = 0;
  let mutationObserver;

  const mocks = {
    react: {
      useState: (initial) => {
        const index = stateCursor++;
        if (!(index in slots)) slots[index] = initial;
        return [
          slots[index],
          (value) => {
            slots[index] =
              typeof value === "function" ? value(slots[index]) : value;
          },
        ];
      },
      useMemo: (factory) => factory(),
      useCallback: (callback) => callback,
    },
    "@tanstack/react-query": {
      ...reactQuery,
      useQueryClient: () => client,
      useQuery: (options) => {
        const index = queryCursor++;
        const defaulted = client.defaultQueryOptions(options);
        if (queryObservers[index]) {
          queryObservers[index].setOptions(defaulted);
        } else {
          queryObservers[index] = new QueryObserver(client, defaulted);
          queryObservers[index].subscribe(() => {});
        }
        return queryObservers[index].getCurrentResult();
      },
      useMutation: (options) => {
        if (mutationObserver) {
          mutationObserver.setOptions(options);
        } else {
          mutationObserver = new MutationObserver(client, options);
          mutationObserver.subscribe(() => {});
        }
        const result = mutationObserver.getCurrentResult();
        return { ...result, mutateAsync: result.mutate };
      },
    },
    "@/localization": {
      useLocalization: () => ({ t: (key) => `t:${key}` }),
    },
    "@/stores/authStore": {
      useAuthStore: (selector) => selector(server.session),
    },
    "@/utils/httpClient": {
      httpClient: {
        get: async (url, config) => {
          server.calls.push({ method: "GET", url, params: config.params });
          assert.ok(config.signal instanceof AbortSignal);
          if (server.failing.has(url)) throw new Error(`GET ${url} failed`);
          if (url.endsWith("/usage")) {
            if (server.usageGate) await server.usageGate.promise;
            return { data: structuredClone(server.usage) };
          }
          const { day } = config.params;
          // Snapshot first: a slow response reflects when the request was made.
          const exchanges = structuredClone(server.exchanges[day] ?? []);
          if (server.historyGate) await server.historyGate.promise;
          return { data: { user_id: USER, day, exchanges } };
        },
        post: async (url, body, config) => {
          server.calls.push({ method: "POST", url, body, config });
          if (server.sendGate) await server.sendGate.promise;
          if (server.sendError) throw server.sendError;
          server.usage.requests_today += 1;
          if (server.usage.remaining_requests !== null) {
            server.usage.remaining_requests -= 1;
          }
          (server.exchanges[server.usage.date] ??= []).push({
            time: "21:00:00",
            user: body.message,
            assistant: server.reply.response,
          });
          return { data: structuredClone(server.reply) };
        },
      },
    },
  };

  const source = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, "../hooks/useFinTalkChat.ts"), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const hookModule = { exports: {} };
  new Function("require", "module", "exports", source)(
    (name) => (name in mocks ? mocks[name] : require(name)),
    hookModule,
    hookModule.exports,
  );

  const render = () => {
    stateCursor = 0;
    queryCursor = 0;
    return hookModule.exports.useFinTalkChat(enabled);
  };
  const isIdle = () => client.isFetching() === 0 && client.isMutating() === 0;
  /** Re-renders until every request the hook started has finished. */
  const settle = async () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      render();
      await tick();
      if (!isIdle()) continue;
      render();
      await tick();
      if (isIdle()) return render();
    }
    throw new Error("The chat never settled");
  };
  const count = (method, suffix = "") =>
    server.calls.filter(
      (call) => call.method === method && call.url.endsWith(suffix),
    ).length;
  const texts = (chat) => chat.messages.map((message) => message.text);

  const setEnabled = (value) => {
    enabled = value;
    return render();
  };

  return { client, server, render, settle, count, texts, setEnabled };
}

async function testLoadsTodaysConversation() {
  const h = createHarness();
  let chat = h.render();
  assert.equal(chat.isLoading, true);
  assert.equal(chat.canSend, false);
  assert.deepEqual(chat.messages, []);

  chat = await h.settle();
  assert.equal(chat.isReady, true);
  assert.equal(chat.isLoading, false);
  assert.equal(chat.loadError, false);
  assert.deepEqual(h.server.calls, [
    { method: "GET", url: "/v1/ai/fintalk/chat/usage", params: undefined },
    {
      method: "GET",
      url: "/v1/ai/fintalk/chat/history",
      params: { day: DAY },
    },
  ]);
  assert.deepEqual(h.texts(chat), ["Question 1", "Answer 1"]);
  assert.deepEqual(
    chat.messages.map((message) => message.role),
    ["user", "ai"],
  );
  assert.equal(chat.usage.remaining_requests, 4);
  assert.equal(chat.limitReached, false);
  assert.equal(chat.canSend, true);
  assert.equal(chat.suggestions.length, 6, "Starter prompts until a reply");
  assert.equal(chat.suggestions[0], "t:coach.whyOverspend");

  h.render().refresh();
  await h.settle();
  assert.equal(h.server.calls.length, 2, "Fresh data is not refetched");
}

async function testSendsAMessage() {
  const h = createHarness();
  let chat = await h.settle();
  chat.addLocalMessages([{ role: "ai", text: "Local note" }]);

  h.server.sendGate = deferred();
  const sending = chat.send("  Question 2  ");
  assert.equal(await chat.send("Question 2"), false, "No double send");
  await tick();
  chat = h.render();
  assert.equal(chat.isSending, true);
  assert.equal(chat.canSend, false);
  assert.deepEqual(h.texts(chat), [
    "Question 1",
    "Answer 1",
    "Local note",
    "Question 2",
  ]);

  clockOffset += 31_000;
  chat.refresh();
  await tick();
  assert.equal(h.count("GET"), 2, "No refetch while a reply is pending");

  h.server.sendGate.resolve();
  assert.equal(await sending, true);
  chat = await h.settle();
  assert.equal(h.count("POST"), 1);
  const post = h.server.calls.find((call) => call.method === "POST");
  assert.equal(post.url, "/v1/ai/fintalk/chat");
  assert.deepEqual(post.body, { message: "Question 2" });
  assert.ok(
    post.config.timeout > 180_000,
    "Replies take minutes; wait past the gateway's 180s limit",
  );
  assert.equal(chat.isSending, false);
  assert.equal(chat.sendFailed, false);
  assert.deepEqual(h.texts(chat), [
    "Question 1",
    "Answer 1",
    "Local note",
    "Question 2",
    "Answer 2",
  ]);
  assert.equal(
    new Set(chat.messages.map((message) => message.id)).size,
    chat.messages.length,
  );
  assert.deepEqual(chat.suggestions, ["Next?", "Another?"]);
  assert.equal(chat.usage.remaining_requests, 3, "Usage is refreshed");

  clockOffset += 31_000;
  chat.refresh();
  chat = await h.settle();
  assert.deepEqual(
    h.texts(chat),
    ["Question 1", "Answer 1", "Local note", "Question 2", "Answer 2"],
    "Server history matches what was appended locally",
  );
  assert.equal(h.count("GET", "/history"), 2, "Stale history is refetched");
}

async function testReplyWinsOverAnOlderHistoryFetch() {
  const h = createHarness();
  let chat = await h.settle();
  clockOffset += 31_000;
  h.server.historyGate = deferred();
  chat.refresh();
  await tick();
  assert.equal(h.count("GET", "/history"), 2);

  assert.equal(await h.render().send("Question 2"), true);
  h.server.historyGate.resolve();
  h.server.historyGate = null;
  chat = await h.settle();
  assert.deepEqual(h.texts(chat), [
    "Question 1",
    "Answer 1",
    "Question 2",
    "Answer 2",
  ]);
}

async function testEnforcesTheDailyLimit() {
  for (const exhausted of ["remaining_requests", "remaining_output_tokens"]) {
    const h = createHarness();
    h.server.usage[exhausted] = 0;
    const chat = await h.settle();
    assert.equal(chat.isReady, true);
    assert.equal(chat.limitReached, true);
    assert.equal(chat.canSend, false);
    assert.equal(await chat.send("Blocked"), false);
    assert.equal(h.count("POST"), 0);
  }

  const h = createHarness();
  h.server.usage.remaining_requests = 1;
  let chat = await h.settle();
  assert.equal(await chat.send("Last one"), true);
  chat = await h.settle();
  assert.equal(chat.limitReached, true, "The limit follows the server usage");
  assert.equal(await chat.send("One too many"), false);
  assert.equal(h.count("POST"), 1);

  // A new day on the server lifts the limit and starts a fresh conversation.
  chat.addLocalMessages([{ role: "ai", text: "Yesterday's note" }]);
  h.server.usage = {
    ...h.server.usage,
    date: NEXT_DAY,
    requests_today: 0,
    remaining_requests: 5,
  };
  clockOffset += 31_000;
  h.render().refresh();
  chat = await h.settle();
  assert.deepEqual(h.server.calls.at(-1).params, { day: NEXT_DAY });
  assert.equal(chat.limitReached, false);
  assert.equal(chat.canSend, true);
  assert.deepEqual(chat.messages, []);
}

async function testTreatsANullLimitAsDisabled() {
  const h = createHarness();
  Object.assign(h.server.usage, {
    request_limit: null,
    remaining_requests: null,
    output_token_limit: null,
    remaining_output_tokens: null,
  });
  let chat = await h.settle();
  assert.equal(chat.limitReached, false);
  assert.equal(chat.canSend, true);
  assert.equal(await chat.send("Question 2"), true);
  chat = await h.settle();
  assert.equal(chat.limitReached, false);
  assert.equal(h.texts(chat).at(-1), "Answer 2");

  // Only the limit that is switched on can be reached.
  h.server.usage.output_token_limit = 4000;
  h.server.usage.remaining_output_tokens = 0;
  clockOffset += 31_000;
  chat.refresh();
  chat = await h.settle();
  assert.equal(chat.limitReached, true);
}

async function testShowsTheServersOverLimitReply() {
  const h = createHarness();
  let chat = await h.settle();
  assert.equal(await chat.send("Question 2"), true);
  chat = await h.settle();
  assert.deepEqual(chat.suggestions, ["Next?", "Another?"]);

  // Over the limit the server still answers 200, with no suggested prompts.
  // This device has not seen the usage change yet, so it still allows sending.
  h.server.usage.remaining_requests = 1;
  h.server.reply = {
    user_id: USER,
    response: "You reached today's limit.",
    suggested_prompts: [],
    tools_used: [],
  };
  assert.equal(await chat.send("Question 3"), true);
  chat = await h.settle();
  assert.equal(h.texts(chat).at(-1), "You reached today's limit.");
  assert.equal(chat.suggestions.length, 6, "Back to the starter prompts");
  assert.equal(chat.limitReached, true);
  assert.equal(chat.sendFailed, false);
}

async function testReportsAFailedSend() {
  const h = createHarness();
  let chat = await h.settle();
  h.server.sendError = new Error("Network request failed");
  assert.equal(await chat.send("Question 2"), false);
  chat = await h.settle();
  assert.equal(chat.sendFailed, true);
  assert.equal(chat.isSending, false);
  assert.equal(chat.canSend, true);
  assert.deepEqual(h.texts(chat), ["Question 1", "Answer 1"]);
  assert.equal(h.count("POST"), 1, "A failed send is never retried silently");
  assert.equal(h.count("GET", "/usage"), 2, "Usage is re-checked");
  assert.equal(h.count("GET", "/history"), 2, "History is re-checked");

  h.server.sendError = null;
  assert.equal(await chat.send("Question 2"), true);
  chat = await h.settle();
  assert.equal(chat.sendFailed, false);
  assert.equal(h.texts(chat).at(-1), "Answer 2");
}

async function testRecoversFromALoadError() {
  for (const endpoint of ["/usage", "/history"]) {
    const h = createHarness();
    const url = `/v1/ai/fintalk/chat${endpoint}`;
    h.server.failing.add(url);
    let chat = await h.settle();
    assert.equal(chat.loadError, true);
    assert.equal(chat.isLoading, false);
    assert.equal(chat.isReady, false);
    assert.equal(chat.canSend, false);
    assert.equal(await chat.send("Blocked"), false);
    assert.equal(h.count("POST"), 0);
    assert.equal(h.count("GET", endpoint), 2, "One automatic retry");

    h.server.failing.delete(url);
    chat.refresh();
    chat = h.render();
    assert.equal(chat.isLoading, true, "Retrying shows loading again");
    assert.equal(chat.loadError, false);
    chat = await h.settle();
    assert.equal(chat.isReady, true);
    assert.deepEqual(h.texts(chat), ["Question 1", "Answer 1"]);
  }
}

async function testWaitsForASession() {
  const h = createHarness();
  h.server.session = { tokens: null, sessionReady: false };
  let chat = await h.settle();
  assert.equal(chat.isReady, false);
  assert.equal(chat.canSend, false);
  assert.equal(await chat.send("Blocked"), false);
  assert.equal(h.server.calls.length, 0);

  h.server.session = { tokens: { userId: USER }, sessionReady: true };
  chat = await h.settle();
  assert.equal(chat.isReady, true);
}

async function testFetchesOnlyWhileCoachIsFocused() {
  const h = createHarness({ enabled: false });
  let chat = await h.settle();
  chat.refresh();
  await h.settle();
  assert.equal(h.server.calls.length, 0, "Home must not load chat data");
  assert.equal(chat.canSend, false);

  h.setEnabled(true);
  chat = await h.settle();
  assert.equal(chat.isReady, true);
  assert.equal(h.count("GET", "/usage"), 1);
  assert.equal(h.count("GET", "/history"), 1);

  chat.addLocalMessages([{ role: "ai", text: "Keep this note" }]);
  chat = h.setEnabled(false);
  clockOffset += 31_000;
  chat.refresh();
  await h.client.invalidateQueries({ queryKey: ["ai", "fintalk", USER] });
  chat = await h.settle();
  assert.equal(
    h.count("GET"),
    2,
    "Inactive chat ignores refresh and invalidation",
  );
  assert.equal(await chat.send("Hidden send"), false);
  assert.equal(h.count("POST"), 0);

  h.setEnabled(true);
  chat = await h.settle();
  assert.equal(h.count("GET", "/usage"), 2);
  assert.equal(h.count("GET", "/history"), 2);
  assert.deepEqual(h.texts(chat), ["Question 1", "Answer 1", "Keep this note"]);
  assert.equal(chat.canSend, true);

  h.setEnabled(false);
  h.setEnabled(true);
  await h.settle();
  assert.equal(h.count("GET"), 4, "Returning to fresh chat reuses the cache");
}

async function testDoesNotStartHistoryAfterLeavingCoach() {
  const h = createHarness();
  h.server.usageGate = deferred();
  h.render();
  await tick();
  assert.equal(h.count("GET", "/usage"), 1);

  h.setEnabled(false);
  h.server.usageGate.resolve();
  await h.settle();
  assert.equal(
    h.count("GET", "/history"),
    0,
    "Usage completion on Home must not start history",
  );

  h.setEnabled(true);
  const chat = await h.settle();
  assert.equal(chat.isReady, true);
  assert.equal(h.count("GET", "/history"), 1);
}

// A test that waits forever would otherwise let Node exit with success.
let finished = false;
process.on("exit", () => {
  if (finished || process.exitCode) return;
  console.error("FinTalk chat checks stopped before finishing.");
  process.exitCode = 1;
});

async function main() {
  await testLoadsTodaysConversation();
  await testSendsAMessage();
  await testReplyWinsOverAnOlderHistoryFetch();
  await testEnforcesTheDailyLimit();
  await testTreatsANullLimitAsDisabled();
  await testShowsTheServersOverLimitReply();
  await testReportsAFailedSend();
  await testRecoversFromALoadError();
  await testWaitsForASession();
  await testFetchesOnlyWhileCoachIsFocused();
  await testDoesNotStartHistoryAfterLeavingCoach();
  finished = true;
  console.log(
    "FinTalk chat checks passed: history, sending, suggestions, daily and disabled limits, day rollover, failures, retry and tab focus.",
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
