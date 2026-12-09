import { jest } from "@jest/globals";
import {
  AUTO_GROUP_DEBOUNCE_MS,
  AUTO_GROUP_SUPPRESS_MS,
  createAutoGroupController,
} from "../src/auto-grouping.mjs";

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("createAutoGroupController", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test("連続イベントはデバウンスして 1 回だけ実行する", async () => {
    const run = jest.fn().mockResolvedValue(undefined);
    const controller = createAutoGroupController({ run });

    expect(controller.schedule(1)).toBe(true);
    expect(controller.schedule(1)).toBe(true);
    expect(controller.schedule(1)).toBe(true);
    expect(controller.pendingCount()).toBe(1);

    await jest.advanceTimersByTimeAsync(AUTO_GROUP_DEBOUNCE_MS - 1);
    expect(run).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(1);
    expect(controller.pendingCount()).toBe(0);
  });

  test("ウィンドウごとに独立して実行する", async () => {
    const run = jest.fn().mockResolvedValue(undefined);
    const controller = createAutoGroupController({ run });

    controller.schedule(1);
    controller.schedule(1);
    controller.schedule(2);

    await jest.advanceTimersByTimeAsync(AUTO_GROUP_DEBOUNCE_MS);

    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls.map(([windowId]) => windowId).sort()).toEqual([1, 2]);
  });

  test("実行中は再入せず、実行後に 1 回だけまとめて処理する", async () => {
    const deferred = createDeferred();
    const run = jest.fn().mockReturnValue(deferred.promise);
    const controller = createAutoGroupController({ run });

    controller.schedule(1);
    await jest.advanceTimersByTimeAsync(AUTO_GROUP_DEBOUNCE_MS);
    expect(run).toHaveBeenCalledTimes(1);
    expect(controller.isRunning()).toBe(true);

    expect(controller.schedule(1)).toBe(true);

    deferred.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.isRunning()).toBe(false);

    await jest.advanceTimersByTimeAsync(AUTO_GROUP_DEBOUNCE_MS);
    expect(run).toHaveBeenCalledTimes(2);
  });

  test("実行直後のイベントは抑制時間が過ぎるまで無視する", async () => {
    const run = jest.fn().mockResolvedValue(undefined);
    const controller = createAutoGroupController({ run });

    controller.schedule(1);
    await jest.advanceTimersByTimeAsync(AUTO_GROUP_DEBOUNCE_MS);
    expect(run).toHaveBeenCalledTimes(1);

    expect(controller.schedule(1)).toBe(false);

    await jest.advanceTimersByTimeAsync(AUTO_GROUP_SUPPRESS_MS);
    expect(controller.schedule(1)).toBe(true);
  });

  test("無効な windowId は無視する", () => {
    const run = jest.fn().mockResolvedValue(undefined);
    const controller = createAutoGroupController({ run });

    expect(controller.schedule(-1)).toBe(false);
    expect(controller.schedule(undefined)).toBe(false);
    expect(controller.schedule("1")).toBe(false);
    expect(controller.pendingCount()).toBe(0);
  });

  test("cancel と cancelAll で予約を破棄する", async () => {
    const run = jest.fn().mockResolvedValue(undefined);
    const controller = createAutoGroupController({ run });

    controller.schedule(1);
    controller.schedule(2);
    controller.cancel(1);
    expect(controller.pendingCount()).toBe(1);

    controller.cancelAll();
    expect(controller.pendingCount()).toBe(0);

    await jest.advanceTimersByTimeAsync(AUTO_GROUP_DEBOUNCE_MS * 2);
    expect(run).not.toHaveBeenCalled();
  });

  test("run が失敗しても次回のイベントを処理できる", async () => {
    const run = jest.fn().mockRejectedValueOnce(new Error("failed")).mockResolvedValue(undefined);
    const controller = createAutoGroupController({ run });

    controller.schedule(1);
    await jest.advanceTimersByTimeAsync(AUTO_GROUP_DEBOUNCE_MS);
    expect(run).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(AUTO_GROUP_SUPPRESS_MS);
    controller.schedule(1);
    await jest.advanceTimersByTimeAsync(AUTO_GROUP_DEBOUNCE_MS);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
