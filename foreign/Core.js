// Host promises. Cancellation silences delivery.
// A promise keeps running: the host has no abort here.

export function subscribe(make, onResolve, onReject) {
  const handle = { cancelled: false };
  Promise.resolve()
    .then(make)
    .then(
      (value) => {
        if (!handle.cancelled) onResolve(value)();
      },
      (error) => {
        if (!handle.cancelled) onReject(errorMessage(error))();
      },
    );
  return handle;
}

export function unsubscribe(handle) {
  handle.cancelled = true;
}

export function makePromise(run) {
  return new Promise((resolve) => {
    run((value) => () => {
      resolve(value);
    });
  });
}

function errorMessage(error) {
  if (typeof error === "string") return error;
  if (error && typeof error.message === "string") return error.message;
  return String(error);
}
