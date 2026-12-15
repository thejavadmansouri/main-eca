import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const authMock = vi.hoisted(() => ({
  userId: "user-1" as string | null,
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: { user: { id: string } | null }) => unknown) =>
    selector({ user: authMock.userId ? { id: authMock.userId } : null }),
}));

import { WorkerSessionProvider, useWorkerSession } from "./worker-session";

function SessionProbe() {
  const { sessionId, setSessionId, clearSession } = useWorkerSession();
  return (
    <div>
      <span data-testid="session-id">{sessionId ?? "NONE"}</span>
      <button onClick={() => setSessionId("shift-abc")}>start</button>
      <button onClick={() => setSessionId(null)}>end</button>
      <button onClick={() => clearSession()}>clear</button>
    </div>
  );
}

describe("WorkerSessionProvider (BUG-08)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    authMock.userId = "user-1";
  });

  afterEach(() => {
    cleanup();
  });

  it("persists sessionId in localStorage scoped by user.id and restores across remount/refresh", () => {
    const { unmount } = render(
      <WorkerSessionProvider>
        <SessionProbe />
      </WorkerSessionProvider>,
    );

    expect(screen.getByTestId("session-id").textContent).toBe("NONE");

    act(() => {
      screen.getByText("start").click();
    });

    expect(screen.getByTestId("session-id").textContent).toBe("shift-abc");
    const raw = window.localStorage.getItem("kardo.worker-session:user-1");
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!).sessionId).toBe("shift-abc");

    // Simulate page refresh / direct navigation to /worker/scan
    unmount();

    render(
      <WorkerSessionProvider>
        <SessionProbe />
      </WorkerSessionProvider>,
    );

    expect(screen.getByTestId("session-id").textContent).toBe("shift-abc");
  });

  it("clears stored localStorage entry when shift ends or clearSession is called", () => {
    render(
      <WorkerSessionProvider>
        <SessionProbe />
      </WorkerSessionProvider>,
    );

    act(() => {
      screen.getByText("start").click();
    });
    expect(window.localStorage.getItem("kardo.worker-session:user-1")).toBeTruthy();

    act(() => {
      screen.getByText("end").click();
    });
    expect(screen.getByTestId("session-id").textContent).toBe("NONE");
    expect(window.localStorage.getItem("kardo.worker-session:user-1")).toBeNull();

    act(() => {
      screen.getByText("start").click();
    });
    expect(window.localStorage.getItem("kardo.worker-session:user-1")).toBeTruthy();

    act(() => {
      screen.getByText("clear").click();
    });
    expect(window.localStorage.getItem("kardo.worker-session:user-1")).toBeNull();
  });

  it("clears previous user's stored session on logout and user switch", () => {
    const { rerender } = render(
      <WorkerSessionProvider>
        <SessionProbe />
      </WorkerSessionProvider>,
    );

    act(() => {
      screen.getByText("start").click();
    });
    expect(window.localStorage.getItem("kardo.worker-session:user-1")).toBeTruthy();

    // Switch user -> clears user-1, isolates user-2
    authMock.userId = "user-2";
    rerender(
      <WorkerSessionProvider>
        <SessionProbe />
      </WorkerSessionProvider>,
    );

    expect(window.localStorage.getItem("kardo.worker-session:user-1")).toBeNull();
    expect(screen.getByTestId("session-id").textContent).toBe("NONE");

    // Set session for user-2, then logout -> clears user-2
    act(() => {
      screen.getByText("start").click();
    });
    expect(window.localStorage.getItem("kardo.worker-session:user-2")).toBeTruthy();

    authMock.userId = null;
    rerender(
      <WorkerSessionProvider>
        <SessionProbe />
      </WorkerSessionProvider>,
    );

    expect(window.localStorage.getItem("kardo.worker-session:user-2")).toBeNull();
    expect(screen.getByTestId("session-id").textContent).toBe("NONE");
  });
});
