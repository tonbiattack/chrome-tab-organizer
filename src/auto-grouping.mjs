/**
 * 自動グループ化のイベント制御。Chrome API に依存しない純粋ロジック。
 *
 * - ウィンドウ単位でデバウンスする（連続イベントを 1 回にまとめる）
 * - 実行中は再入しない。実行中に届いたイベントは実行後に 1 回だけまとめて処理する
 * - 自分自身のグループ操作で発生したイベントを拾わないよう、実行直後は一定時間無視する
 */

const AUTO_GROUP_DEBOUNCE_MS = 1200;
const AUTO_GROUP_SUPPRESS_MS = 2500;

/**
 * @param {object} options
 * @param {(windowId: number) => Promise<void>} options.run ウィンドウを整理する処理
 * @param {number} [options.debounceMs]
 * @param {number} [options.suppressMs]
 * @param {() => number} [options.now]
 * @param {(fn: () => void, ms: number) => unknown} [options.setTimer]
 * @param {(timer: unknown) => void} [options.clearTimer]
 * @returns {{
 *   schedule: (windowId: number) => boolean,
 *   cancel: (windowId: number) => void,
 *   cancelAll: () => void,
 *   pendingCount: () => number,
 *   isRunning: () => boolean,
 * }}
 */
function createAutoGroupController({
  run,
  debounceMs = AUTO_GROUP_DEBOUNCE_MS,
  suppressMs = AUTO_GROUP_SUPPRESS_MS,
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (timer) => clearTimeout(timer),
} = {}) {
  if (typeof run !== "function") {
    throw new TypeError("run は関数である必要があります");
  }

  const timers = new Map();
  const pendingWindows = new Set();
  let running = false;
  let lastRunAt = Number.NEGATIVE_INFINITY;

  function isValidWindowId(windowId) {
    return Number.isInteger(windowId) && windowId >= 0;
  }

  function arm(windowId) {
    const existing = timers.get(windowId);
    if (existing !== undefined) {
      clearTimer(existing);
    }
    const timer = setTimer(() => {
      timers.delete(windowId);
      void execute(windowId);
    }, debounceMs);
    timers.set(windowId, timer);
  }

  async function execute(windowId) {
    if (running) {
      pendingWindows.add(windowId);
      return;
    }

    running = true;
    try {
      await run(windowId);
    } catch {
      // run 側でエラーを処理する。ここで止めると以降のイベントが処理されなくなる。
    } finally {
      running = false;
      lastRunAt = now();
    }

    if (pendingWindows.size > 0) {
      const queued = [...pendingWindows];
      pendingWindows.clear();
      for (const queuedWindowId of queued) {
        arm(queuedWindowId);
      }
    }
  }

  function schedule(windowId) {
    if (!isValidWindowId(windowId)) {
      return false;
    }
    if (running) {
      pendingWindows.add(windowId);
      return true;
    }
    if (now() - lastRunAt < suppressMs) {
      return false;
    }
    arm(windowId);
    return true;
  }

  function cancel(windowId) {
    const timer = timers.get(windowId);
    if (timer !== undefined) {
      clearTimer(timer);
      timers.delete(windowId);
    }
    pendingWindows.delete(windowId);
  }

  function cancelAll() {
    for (const timer of timers.values()) {
      clearTimer(timer);
    }
    timers.clear();
    pendingWindows.clear();
  }

  return {
    schedule,
    cancel,
    cancelAll,
    pendingCount: () => timers.size,
    isRunning: () => running,
  };
}

export {
  AUTO_GROUP_DEBOUNCE_MS,
  AUTO_GROUP_SUPPRESS_MS,
  createAutoGroupController,
};
