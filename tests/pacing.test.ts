import { afterEach, describe, expect, it, vi } from 'vitest';
import { waitForModelSlot } from '@/lib/agent/pacing';

afterEach(() => { globalThis.__twiggyNextModelSlot = undefined; vi.useRealTimers(); });

describe('free-tier model pacing', () => {
  it('spaces consecutive calls instead of bursting past the provider quota', async () => {
    vi.useFakeTimers(); vi.setSystemTime(1000);
    await waitForModelSlot(5000);
    let released = false;
    const pending = waitForModelSlot(5000).then(() => { released = true; });
    await vi.advanceTimersByTimeAsync(4999); expect(released).toBe(false);
    await vi.advanceTimersByTimeAsync(1); await pending; expect(released).toBe(true);
  });

  it('cancels a queued call when the request is aborted', async () => {
    vi.useFakeTimers(); vi.setSystemTime(1000);
    await waitForModelSlot(5000);
    const controller = new AbortController();
    const pending = expect(waitForModelSlot(5000, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort(); await pending;
  });
});
