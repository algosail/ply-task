// Host timers. Cancellation clears the timer.

export function setTimer(ms, callback) {
  const id = setTimeout(() => {
    callback(undefined)();
  }, ms);
  return { id };
}

export function clearTimer(timer) {
  clearTimeout(timer.id);
}
