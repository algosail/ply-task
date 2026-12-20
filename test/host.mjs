// Host delivery happens on a later turn. plylang test does not await.
import assert from "node:assert/strict";
import {
  bracket,
  cancel,
  fork,
  fromEffect,
  never,
  parallel,
  par2,
  par3,
  par4,
  promise,
  race,
  sleep as taskSleep,
  thenRight,
  timeout as taskTimeout,
} from "../dist/Task.js";
import {
  bracket as coreBracket,
  fromEffect as coreFromEffect,
  makeTask,
  parallel as coreParallel,
  race as coreRace,
} from "../dist/Core.js";
import { sleep, timeout } from "../dist/Sleep.js";
import { Effect, perform } from "@plylang/effect";

assert.equal(taskSleep, sleep);
assert.equal(taskTimeout, timeout);
assert.equal(fromEffect, coreFromEffect);
assert.equal(race, coreRace);
assert.equal(parallel, coreParallel);
assert.equal(bracket, coreBracket);

function sink(into) {
  return (value) =>
    Effect(() => {
      into.push(value);
    });
}

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

const cold = [];
let calls = 0;
const make = () => {
  calls += 1;
  return Promise.resolve("ok");
};
const pending = promise(make);
assert.equal(calls, 0);
await wait(20);
assert.equal(calls, 0);

perform(fork(pending, sink(cold)));
assert.equal(calls, 0);
await wait(20);
assert.equal(calls, 1);
assert.deepEqual(cold, [{ $$tag: "Right", value: "ok" }]);

perform(fork(pending, sink(cold)));
await wait(20);
assert.equal(calls, 2);

const rejected = [];
perform(
  fork(
    promise(() => Promise.reject(new Error("boom"))),
    sink(rejected),
  ),
);
await wait(20);
assert.deepEqual(rejected, [{ $$tag: "Left", value: "boom" }]);

let finished = false;
const running = promise(
  () =>
    new Promise((resolve) => {
      setTimeout(() => {
        finished = true;
        resolve(1);
      }, 30);
    }),
);
const silenced = [];
const handle = perform(fork(running, sink(silenced)));
perform(cancel(handle));
perform(cancel(handle));
await wait(80);
assert.equal(finished, true);
assert.deepEqual(silenced, []);

const cleared = [];
const timer = perform(fork(sleep(40), sink(cleared)));
perform(cancel(timer));
perform(cancel(timer));
await wait(80);
assert.deepEqual(cleared, []);

const woke = [];
perform(fork(sleep(30), sink(woke)));
await wait(80);
assert.deepEqual(woke, [undefined]);

let saw = null;
const stepped = [];
perform(
  fork(
    thenRight(promise(() => Promise.resolve("one")), (value) => {
      saw = value;
      return promise(() => Promise.resolve(`${value}!`));
    }),
    sink(stepped),
  ),
);
await wait(20);
assert.equal(saw, "one");
assert.deepEqual(stepped, [{ $$tag: "Right", value: "one!" }]);

let called = false;
const skipped = [];
perform(
  fork(
    thenRight(promise(() => Promise.reject(new Error("no"))), () => {
      called = true;
      return promise(() => Promise.resolve("x"));
    }),
    sink(skipped),
  ),
);
await wait(20);
assert.equal(called, false);
assert.deepEqual(skipped, [{ $$tag: "Left", value: "no" }]);

let steps = 0;
const chained = thenRight(
  promise(() => wait(40)),
  () => {
    steps += 1;
    return promise(() => wait(40));
  },
);
const late = [];
const chainHandle = perform(fork(chained, sink(late)));
perform(cancel(chainHandle));
await wait(90);
assert.equal(steps, 0);
assert.deepEqual(late, []);

function delayedTask(ms, value, hooks = {}) {
  return makeTask((reply) => {
    if (hooks.onStart) hooks.onStart();
    const id = setTimeout(() => {
      if (hooks.onFire) hooks.onFire();
      perform(reply(value));
    }, ms);
    return Effect(() => {
      clearTimeout(id);
      if (hooks.onCancel) hooks.onCancel();
    });
  });
}

// -----------------------------------------------------------------------------
// fromEffect

{
  let runs = 0;
  const effTask = fromEffect(
    Effect(() => {
      runs += 1;
      return `run-${runs}`;
    }),
  );
  assert.equal(runs, 0);

  const out = [];
  const h1 = perform(fork(effTask, sink(out)));
  perform(cancel(h1));
  perform(cancel(h1));
  assert.equal(runs, 1);
  assert.deepEqual(out, ["run-1"]);

  perform(fork(effTask, sink(out)));
  assert.equal(runs, 2);
  assert.deepEqual(out, ["run-1", "run-2"]);
}

// -----------------------------------------------------------------------------
// race

{
  // First finishes faster and cancels second immediately.
  let secondCancelled = 0;
  let secondFired = 0;
  const out = [];
  const t = race(
    delayedTask(15, "fast"),
    delayedTask(80, "slow", {
      onCancel: () => {
        secondCancelled += 1;
      },
      onFire: () => {
        secondFired += 1;
      },
    }),
  );
  perform(fork(t, sink(out)));
  await wait(40);
  assert.deepEqual(out, ["fast"]);
  assert.equal(secondCancelled, 1);
  await wait(70);
  assert.equal(secondFired, 0);
  assert.deepEqual(out, ["fast"]);
}

{
  // Second finishes faster and cancels first immediately.
  let firstCancelled = 0;
  let firstFired = 0;
  const out = [];
  const t = race(
    delayedTask(80, "slow", {
      onCancel: () => {
        firstCancelled += 1;
      },
      onFire: () => {
        firstFired += 1;
      },
    }),
    delayedTask(15, "fast"),
  );
  perform(fork(t, sink(out)));
  await wait(40);
  assert.deepEqual(out, ["fast"]);
  assert.equal(firstCancelled, 1);
  await wait(70);
  assert.equal(firstFired, 0);
  assert.deepEqual(out, ["fast"]);
}

{
  // Cancelling outer race cancels both inner tasks and is idempotent.
  let c1 = 0;
  let c2 = 0;
  const out = [];
  const t = race(
    delayedTask(60, "a", { onCancel: () => (c1 += 1) }),
    delayedTask(60, "b", { onCancel: () => (c2 += 1) }),
  );
  const h = perform(fork(t, sink(out)));
  await wait(15);
  perform(cancel(h));
  perform(cancel(h));
  assert.equal(c1, 1);
  assert.equal(c2, 1);
  await wait(70);
  assert.deepEqual(out, []);
}

{
  // Re-forking the same race task runs cleanly each time.
  const t = race(delayedTask(50, "slow"), delayedTask(10, "fast"));
  const out1 = [];
  const out2 = [];
  perform(fork(t, sink(out1)));
  perform(fork(t, sink(out2)));
  await wait(35);
  assert.deepEqual(out1, ["fast"]);
  assert.deepEqual(out2, ["fast"]);
}

// -----------------------------------------------------------------------------
// parallel

{
  // Empty array delivers [] immediately.
  const out = [];
  perform(fork(parallel([]), sink(out)));
  assert.deepEqual(out, [[]]);
}

{
  // Concurrent execution + original index order preservation.
  let started = 0;
  const startTime = Date.now();
  const t = parallel([
    delayedTask(60, "first", { onStart: () => (started += 1) }),
    delayedTask(15, "second", { onStart: () => (started += 1) }),
    delayedTask(35, "third", { onStart: () => (started += 1) }),
  ]);
  assert.equal(started, 0);
  const out = [];
  perform(fork(t, sink(out)));
  assert.equal(started, 3);
  await wait(90);
  const elapsed = Date.now() - startTime;
  assert.deepEqual(out, [["first", "second", "third"]]);
  assert.ok(elapsed < 105, `expected concurrent run (<105ms), got ${elapsed}ms`);

  // Re-forking same parallel task runs fresh.
  const out2 = [];
  perform(fork(t, sink(out2)));
  await wait(90);
  assert.deepEqual(out2, [["first", "second", "third"]]);
}

{
  // Mix of synchronous fromEffect and async tasks preserves order.
  const t = parallel([
    fromEffect(Effect(() => "sync-0")),
    delayedTask(20, "async-1"),
    fromEffect(Effect(() => "sync-2")),
    delayedTask(10, "async-3"),
  ]);
  const out = [];
  perform(fork(t, sink(out)));
  await wait(40);
  assert.deepEqual(out, [["sync-0", "async-1", "sync-2", "async-3"]]);
}

{
  // Cancelling parallel cancels all inner tasks and suppresses delivery.
  let c1 = 0;
  let c2 = 0;
  let c3 = 0;
  const out = [];
  const t = parallel([
    delayedTask(10, "done", { onCancel: () => (c1 += 1) }),
    delayedTask(70, "slow-a", { onCancel: () => (c2 += 1) }),
    delayedTask(70, "slow-b", { onCancel: () => (c3 += 1) }),
  ]);
  const h = perform(fork(t, sink(out)));
  await wait(25);
  perform(cancel(h));
  perform(cancel(h));
  assert.equal(c1, 1);
  assert.equal(c2, 1);
  assert.equal(c3, 1);
  await wait(80);
  assert.deepEqual(out, []);
}

// -----------------------------------------------------------------------------
// timeout

{
  // Task completes before timeout -> Just value.
  const out = [];
  perform(fork(timeout(80, delayedTask(15, "ok")), sink(out)));
  await wait(40);
  assert.deepEqual(out, [{ $$tag: "Just", value: "ok" }]);
}

{
  // Timer expires before task completes -> Nothing and cancels task.
  let taskCancelled = 0;
  let taskFired = 0;
  const out = [];
  const t = timeout(
    15,
    delayedTask(80, "late", {
      onCancel: () => (taskCancelled += 1),
      onFire: () => (taskFired += 1),
    }),
  );
  perform(fork(t, sink(out)));
  await wait(40);
  assert.deepEqual(out, [{ $$tag: "Nothing" }]);
  assert.equal(taskCancelled, 1);
  await wait(70);
  assert.equal(taskFired, 0);
}

{
  // timeout on never delivers Nothing.
  const out = [];
  perform(fork(timeout(15, never()), sink(out)));
  await wait(40);
  assert.deepEqual(out, [{ $$tag: "Nothing" }]);
}

{
  // Cancelling timeout cancels inner task and prevents delivery.
  let taskCancelled = 0;
  const out = [];
  const h = perform(
    fork(
      timeout(40, delayedTask(60, "x", { onCancel: () => (taskCancelled += 1) })),
      sink(out),
    ),
  );
  await wait(10);
  perform(cancel(h));
  perform(cancel(h));
  assert.equal(taskCancelled, 1);
  await wait(70);
  assert.deepEqual(out, []);
}

// -----------------------------------------------------------------------------
// bracket

{
  // Normal async acquire -> use -> release (once, before reply).
  const events = [];
  const t = bracket(
    delayedTask(15, "res-1", { onStart: () => events.push("acquire-start") }),
    (res) =>
      Effect(() => {
        events.push(`release:${res}`);
      }),
    (res) =>
      delayedTask(15, `used:${res}`, {
        onStart: () => events.push(`use-start:${res}`),
      }),
  );
  assert.deepEqual(events, []);
  const h = perform(
    fork(t, (val) =>
      Effect(() => {
        events.push(`reply:${val}`);
      }),
    ),
  );
  await wait(60);
  perform(cancel(h));
  perform(cancel(h));
  assert.deepEqual(events, [
    "acquire-start",
    "use-start:res-1",
    "release:res-1",
    "reply:used:res-1",
  ]);

  // Re-forking bracket runs full lifecycle independently.
  const out2 = [];
  perform(fork(t, sink(out2)));
  await wait(60);
  assert.deepEqual(out2, ["used:res-1"]);
  assert.equal(
    events.filter((e) => e === "release:res-1").length,
    2,
  );
}

{
  // Cancelled while use is running: cancels use and runs release exactly once.
  const events = [];
  let useCancelled = 0;
  const t = bracket(
    delayedTask(10, "res-2"),
    (res) =>
      Effect(() => {
        events.push(`release:${res}`);
      }),
    (res) =>
      delayedTask(80, `used:${res}`, {
        onCancel: () => {
          useCancelled += 1;
          events.push("use-cancel");
        },
      }),
  );
  const out = [];
  const h = perform(fork(t, sink(out)));
  await wait(25);
  perform(cancel(h));
  perform(cancel(h));
  assert.equal(useCancelled, 1);
  assert.deepEqual(events, ["use-cancel", "release:res-2"]);
  await wait(80);
  assert.deepEqual(out, []);
  assert.deepEqual(events, ["use-cancel", "release:res-2"]);
}

{
  // Cancelled while acquire is running: cancels acquire, neither use nor release runs.
  let acqCancelled = 0;
  let used = 0;
  let released = 0;
  const t = bracket(
    delayedTask(60, "res-3", { onCancel: () => (acqCancelled += 1) }),
    () =>
      Effect(() => {
        released += 1;
      }),
    () => {
      used += 1;
      return delayedTask(10, "val");
    },
  );
  const out = [];
  const h = perform(fork(t, sink(out)));
  await wait(15);
  perform(cancel(h));
  perform(cancel(h));
  assert.equal(acqCancelled, 1);
  await wait(70);
  assert.equal(used, 0);
  assert.equal(released, 0);
  assert.deepEqual(out, []);
}

{
  // Bracket inside timeout: timeout cancels use and runs release once.
  let released = 0;
  let useCancelled = 0;
  const out = [];
  const t = timeout(
    25,
    bracket(
      delayedTask(5, "res-4"),
      () =>
        Effect(() => {
          released += 1;
        }),
      () => delayedTask(80, "late", { onCancel: () => (useCancelled += 1) }),
    ),
  );
  perform(fork(t, sink(out)));
  await wait(50);
  assert.deepEqual(out, [{ $$tag: "Nothing" }]);
  assert.equal(useCancelled, 1);
  assert.equal(released, 1);
  await wait(60);
  assert.equal(released, 1);
}

{
  // Bracket inside race: losing bracket cancels use and runs release once.
  let released = 0;
  let useCancelled = 0;
  const out = [];
  const slowBracket = bracket(
    delayedTask(5, "res-5"),
    () =>
      Effect(() => {
        released += 1;
      }),
    () => delayedTask(80, "slow", { onCancel: () => (useCancelled += 1) }),
  );
  perform(fork(race(slowBracket, delayedTask(25, "winner")), sink(out)));
  await wait(50);
  assert.deepEqual(out, ["winner"]);
  assert.equal(useCancelled, 1);
  assert.equal(released, 1);
  await wait(60);
  assert.equal(released, 1);
}

{
  // Nested brackets cancelled during inner use release in LIFO order.
  const events = [];
  const nested = bracket(
    delayedTask(5, "outer"),
    (r) => Effect(() => events.push(`release:${r}`)),
    () =>
      bracket(
        delayedTask(5, "inner"),
        (r) => Effect(() => events.push(`release:${r}`)),
        () =>
          delayedTask(80, "done", {
            onCancel: () => events.push("inner-use-cancel"),
          }),
      ),
  );
  const out = [];
  const h = perform(fork(nested, sink(out)));
  await wait(25);
  perform(cancel(h));
  perform(cancel(h));
  assert.deepEqual(events, [
    "inner-use-cancel",
    "release:inner",
    "release:outer",
  ]);
  await wait(80);
  assert.deepEqual(out, []);
}

{
  // par2/par3/par4 run concurrently and preserve argument order regardless of completion order.
  const t0 = Date.now();
  const out = [];
  perform(
    fork(
      par3(
        delayedTask(35, "a"),
        delayedTask(10, 2),
        delayedTask(20, true),
        (a, b, c) => `${a}:${b}:${c}`,
      ),
      sink(out),
    ),
  );
  await wait(55);
  assert.deepEqual(out, ["a:2:true"]);
  assert.ok(Date.now() - t0 < 85, "par3 should run concurrently, not sequentially");
}

{
  // Cancelling par2 cancels both running tasks and suppresses delivery.
  const cancelled = [];
  const t = par2(
    delayedTask(60, "x", { onCancel: () => cancelled.push("a") }),
    delayedTask(60, "y", { onCancel: () => cancelled.push("b") }),
    (a, b) => a + b,
  );
  const out = [];
  const h = perform(fork(t, sink(out)));
  await wait(15);
  perform(cancel(h));
  assert.deepEqual(cancelled, ["a", "b"]);
  await wait(70);
  assert.deepEqual(out, []);
}

{
  // par4 runs all four concurrently and combines results in order.
  const out = [];
  perform(
    fork(
      par4(
        delayedTask(25, 1),
        delayedTask(10, 2),
        delayedTask(20, 3),
        delayedTask(5, 4),
        (a, b, c, d) => `${a}-${b}-${c}-${d}`,
      ),
      sink(out),
    ),
  );
  await wait(50);
  assert.deepEqual(out, ["1-2-3-4"]);
}
