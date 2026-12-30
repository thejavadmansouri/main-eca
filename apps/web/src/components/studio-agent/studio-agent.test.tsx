import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { parseSseChunk } from "./use-studio-agent-chat";
import {
  dispatchStudioAgentDraftChanged,
  STUDIO_AGENT_DRAFT_CHANGED_EVENT,
} from "./agent-context-store";
import {
  createStudioStore,
  sanitizeParametricAssemblySpec,
} from "../wood/door-facade-studio/studio-store";
import { buildParametricFurnitureAssembly } from "@warehouse-os/wood-engine";
import {
  clampBoxToViewport,
  computeSmartPanelPosition,
  FloatingStudioAgent,
  getPanelDimensions,
  VIEWPORT_MARGIN,
} from "./FloatingStudioAgent";
import { StudioAgentSettingsPanel } from "./StudioAgentSettingsPanel";
import { StudioApprovalBar } from "./StudioApprovalBar";

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  apiUrl: vi.fn(() => "http://localhost:3000"),
  roles: ["MANAGER"] as string[],
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/wood-industry/studio-preview",
  useParams: () => ({ token: "test-token" }),
}));

vi.mock("@/lib/api", () => ({
  apiFetch: mocks.apiFetch,
  apiUrl: mocks.apiUrl,
}));

vi.mock("@/lib/auth-store", () => {
  const fn = (selector: (s: any) => any) =>
    selector({
      token: "jwt-token",
      hasRole: (...roles: string[]) => roles.some((r) => mocks.roles.includes(r)),
    });
  (fn as any).getState = () => ({ token: "jwt-token" });
  return { useAuthStore: fn };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.roles = ["MANAGER"];
});

describe("Studio Agent Frontend", () => {
  it("parses SSE chunks cleanly including split partial frames", () => {
    const part1 = parseSseChunk('event: session\ndata: {"type":"session","sessionId":"s1"}\n\nevent: draft', "");
    expect(part1.events).toHaveLength(1);
    expect(part1.events[0]?.event).toBe("session");
    expect(part1.events[0]?.data.sessionId).toBe("s1");

    const part2 = parseSseChunk(
      '_changed\ndata: {"type":"draft_changed","draftId":"d1","revision":2}\n\n',
      part1.rest,
    );
    expect(part2.events).toHaveLength(1);
    expect(part2.events[0]?.event).toBe("draft_changed");
    expect(part2.events[0]?.data.draftId).toBe("d1");
  });

  it("dispatches draft-changed custom event on window", () => {
    const spy = vi.fn();
    window.addEventListener(STUDIO_AGENT_DRAFT_CHANGED_EVENT, spy);
    dispatchStudioAgentDraftChanged({
      draftId: "d-99",
      revision: 3,
      studioUrl: "http://localhost:3001/admin/wood-industry/studio-preview?draftId=d-99",
      approvalStatus: "DRAFT",
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const detail = (spy.mock.calls[0]?.[0] as CustomEvent).detail;
    expect(detail.draftId).toBe("d-99");
    window.removeEventListener(STUDIO_AGENT_DRAFT_CHANGED_EVENT, spy);
  });

  it("opens FloatingStudioAgent and shows disabled banner when provider is disabled", async () => {
    mocks.apiFetch.mockResolvedValue({
      enabled: false,
      provider: "disabled",
      model: null,
      configured: false,
      telegramEnabled: false,
      mcpEndpointPath: "/mcp",
    });

    render(<FloatingStudioAgent />);
    const fab = screen.getByTestId("studio-agent-fab");
    fireEvent.click(fab);

    const panel = await screen.findByTestId("studio-agent-panel");
    expect(panel).toBeTruthy();
    const banner = await screen.findByTestId("studio-agent-disabled-banner");
    expect(banner.textContent).toContain("disabled");

    fireEvent.click(screen.getByTestId("studio-agent-close-btn"));
    expect(screen.queryByTestId("studio-agent-panel")).toBeNull();
  });

  it("does not submit unsaved edits for approval", () => {
    render(<StudioApprovalBar remoteDraftId="unsaved" expectedRevision={3} approvalStatus="DRAFT"
      hasUnsavedChanges onStatusUpdated={vi.fn()} />);
    expect(screen.getByTestId("studio-manager-approve-btn").hasAttribute("disabled")).toBe(true);
    expect(screen.getByTestId("studio-send-approval-link-btn").hasAttribute("disabled")).toBe(true);
  });

  it("renders StudioApprovalBar and allows manager approval", async () => {
    mocks.apiFetch.mockResolvedValue({
      approvalStatus: "MANAGER_APPROVED",
      managerApprovedAt: "2026-12-17T10:00:00.000Z",
    });
    const onStatusUpdated = vi.fn();

    render(
      <StudioApprovalBar
        remoteDraftId="draft-123"
        expectedRevision={7}
        approvalStatus="PENDING_APPROVAL"
        onStatusUpdated={onStatusUpdated}
      />,
    );

    const approveBtn = screen.getByTestId("studio-manager-approve-btn");
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(mocks.apiFetch).toHaveBeenCalledWith(
        "/wood-industry/order-drafts/draft-123/manager-approve",
        { method: "POST", body: { expectedRevision: 7 } },
      );
      expect(onStatusUpdated).toHaveBeenCalledWith(
        expect.objectContaining({ approvalStatus: "MANAGER_APPROVED" }),
      );
    });
  });

  it("keeps chat input enabled when AI is disabled and renders quick vs AI Toman badges from SSE answer_meta", async () => {
    mocks.apiFetch.mockResolvedValue({
      enabled: false,
      provider: "disabled",
      model: null,
      configured: false,
      telegramEnabled: false,
      mcpEndpointPath: "/mcp",
      quickAnswersEnabled: true,
    });

    const sseBody = [
      'event: session\ndata: {"type":"session","sessionId":"sess-1"}\n\n',
      'event: message\ndata: {"type":"message","text":"سفارش آقای رضایی در حال ساخت است."}\n\n',
      'event: answer_meta\ndata: {"type":"answer_meta","source":"ai","provider":"gemini","model":"gemini-3.5-flash-lite","inputTokens":500,"outputTokens":100,"costUsd":0.0001,"costToman":120}\n\n',
      'event: done\ndata: {"type":"done","sessionId":"sess-1","reply":"سفارش آقای رضایی در حال ساخت است."}\n\n',
    ].join("");

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(sseBody));
        controller.close();
      },
    });
    const originalFetch = global.fetch;
    global.fetch = vi.fn().mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      }),
    ) as unknown as typeof fetch;

    try {
      render(<FloatingStudioAgent />);
      fireEvent.click(screen.getByTestId("studio-agent-fab"));
      const textarea = await screen.findByPlaceholderText(/سوال سریع بپرسید/i);
      expect((textarea as HTMLTextAreaElement).disabled).toBe(false);

      fireEvent.change(textarea, { target: { value: "سفارش رضایی چطوره؟" } });
      fireEvent.submit(textarea.closest("form")!);

      const badge = await screen.findByTestId("assistant-answer-meta");
      expect(badge.textContent).toContain("تومان");
      expect(badge.textContent).toContain("۱۲۰");
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("renders masked API key last4 in StudioAgentSettingsPanel and calls settings/test", async () => {
    mocks.apiFetch.mockImplementation((path: string) => {
      if (path === "/studio-agent/status") {
        return Promise.resolve({
          enabled: true,
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          designModel: "gemini-3.5-flash",
          source: "db",
          configured: true,
          telegramEnabled: false,
          mcpEndpointPath: "/mcp",
        });
      }
      if (path === "/studio-agent/tokens") return Promise.resolve([]);
      if (path === "/studio-agent/settings") {
        return Promise.resolve({
          source: "db",
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          designModel: "gemini-3.5-flash",
          baseUrl: "",
          webhookUrl: "",
          hasApiKey: true,
          apiKeyLast4: "CUGg",
          hasWebhookSecret: false,
          usdToTomanRate: 100000,
          monthlyBudgetToman: 500000,
          lastTestedAt: null,
          lastTestOk: null,
          lastTestMessage: null,
          prices: [],
        });
      }
      if (path === "/studio-agent/settings/test") {
        return Promise.resolve({
          ok: true,
          latencyMs: 140,
          message: "اتصال به Gemini (gemini-3.5-flash-lite) برقرار شد.",
        });
      }
      return Promise.resolve({});
    });

    render(<StudioAgentSettingsPanel />);

    await waitFor(() => {
      expect(screen.getByPlaceholderText("ذخیره‌شده: ••••CUGg")).toBeTruthy();
    });

    const testBtn = screen.getByTestId("test-ai-connection-btn");
    fireEvent.click(testBtn);

    await waitFor(() => {
      expect(mocks.apiFetch).toHaveBeenCalledWith(
        "/studio-agent/settings/test",
        expect.objectContaining({ method: "POST" }),
      );
      expect(screen.getByTestId("ai-connection-test-result").textContent).toContain(
        "برقرار شد",
      );
    });
  });

  it("supports Persian voice dictation and panel size expansion in FloatingStudioAgent", async () => {
    mocks.apiFetch.mockResolvedValue({
      enabled: true,
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      configured: true,
      telegramEnabled: false,
      mcpEndpointPath: "/mcp",
      quickAnswersEnabled: true,
    });

    class MockSpeechRecognition {
      lang = "fa-IR";
      continuous = true;
      interimResults = true;
      maxAlternatives = 1;
      onresult: ((ev: any) => void) | null = null;
      onerror: ((ev: any) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        this.onresult?.({
          resultIndex: 0,
          results: [{ isFinal: true, 0: { transcript: "شش درب سفید بساز" } }],
        });
      }
      stop() {
        this.onend?.();
      }
      abort() {}
    }

    (window as any).webkitSpeechRecognition = MockSpeechRecognition;

    try {
      render(<FloatingStudioAgent />);
      fireEvent.click(screen.getByTestId("studio-agent-fab"));

      const panel = await screen.findByTestId("studio-agent-panel");
      expect(panel.getAttribute("data-size-mode")).toBe("normal");

      fireEvent.click(screen.getByTestId("studio-agent-wide-btn"));
      expect(panel.getAttribute("data-size-mode")).toBe("wide");

      const voiceBtn = screen.getByTestId("studio-agent-voice-btn");
      fireEvent.click(voiceBtn);

      const stopVoiceBtn = await screen.findByTestId("studio-agent-voice-stop-btn");
      fireEvent.click(stopVoiceBtn);

      const textarea = screen.getByPlaceholderText(/اینجا راحت تایپ کنید/i) as HTMLTextAreaElement;
      expect(textarea.value).toContain("شش درب سفید بساز");
    } finally {
      delete (window as any).webkitSpeechRecognition;
    }
  });

  it("applies Iran and free-model quick presets in StudioAgentSettingsPanel without clearing stored API key", async () => {
    mocks.roles = ["ADMIN"];
    mocks.apiFetch.mockImplementation((path: string) => {
      if (path === "/studio-agent/status") {
        return Promise.resolve({
          enabled: true,
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          designModel: "gemini-3.5-flash",
          source: "db",
          configured: true,
          telegramEnabled: false,
          mcpEndpointPath: "/mcp",
        });
      }
      if (path === "/studio-agent/tokens") return Promise.resolve([]);
      if (path === "/studio-agent/settings") {
        return Promise.resolve({
          source: "db",
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          designModel: "gemini-3.5-flash",
          baseUrl: "",
          webhookUrl: "",
          hasApiKey: true,
          apiKeyLast4: "CUGg",
          hasWebhookSecret: false,
          usdToTomanRate: 100000,
          monthlyBudgetToman: null,
          lastTestedAt: null,
          lastTestOk: null,
          lastTestMessage: null,
          prices: [],
        });
      }
      return Promise.resolve({});
    });

    const { container } = render(<StudioAgentSettingsPanel />);

    const avalaiBtn = await screen.findByTestId("ai-preset-avalai");
    await waitFor(() => {
      expect((avalaiBtn as HTMLButtonElement).disabled).toBe(false);
    });

    fireEvent.click(avalaiBtn);

    const selectEl = container.querySelector("select") as HTMLSelectElement;
    expect(selectEl.value).toBe("openai-compatible");
    expect((screen.getByPlaceholderText("ذخیره‌شده: ••••CUGg") as HTMLInputElement).value).toBe("");
    const inputs = Array.from(container.querySelectorAll("input")) as HTMLInputElement[];
    expect(inputs.some((i) => i.value === "https://api.avalai.ir/v1")).toBe(true);
    expect(inputs.some((i) => i.value === "gpt-4o-mini")).toBe(true);
    expect(inputs.some((i) => i.value === "gemini-2.5-pro")).toBe(true);

    fireEvent.click(screen.getByTestId("ai-preset-openrouter"));
    const afterOpenRouter = Array.from(container.querySelectorAll("input")) as HTMLInputElement[];
    expect(afterOpenRouter.some((i) => i.value === "https://openrouter.ai/api/v1")).toBe(true);
    expect(afterOpenRouter.some((i) => i.value === "google/gemini-2.0-flash-exp:free")).toBe(true);
  });

  it("computes smart open direction and clamps boxes strictly inside viewport", () => {
    const topLeft = computeSmartPanelPosition({
      fabX: 20,
      fabY: 24,
      fabWidth: 140,
      fabHeight: 48,
      panelWidth: 460,
      panelHeight: 640,
      viewportWidth: 1024,
      viewportHeight: 768,
    });
    expect(topLeft.openDirection).toBe("down");
    expect(topLeft.alignHorizontal).toBe("left");
    expect(topLeft.x).toBe(20);
    expect(topLeft.y).toBe(24);
    expect(topLeft.x + 460).toBeLessThanOrEqual(1024 - VIEWPORT_MARGIN);
    expect(topLeft.y + 640).toBeLessThanOrEqual(768 - VIEWPORT_MARGIN);

    const topRight = computeSmartPanelPosition({
      fabX: 880,
      fabY: 20,
      fabWidth: 130,
      fabHeight: 48,
      panelWidth: 680,
      panelHeight: 690,
      viewportWidth: 1024,
      viewportHeight: 768,
    });
    expect(topRight.openDirection).toBe("down");
    expect(topRight.alignHorizontal).toBe("right");
    expect(topRight.x).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
    expect(topRight.x + 680).toBeLessThanOrEqual(1024 - VIEWPORT_MARGIN);
    expect(topRight.y + 690).toBeLessThanOrEqual(768 - VIEWPORT_MARGIN);

    const bottomLeft = computeSmartPanelPosition({
      fabX: 20,
      fabY: 700,
      fabWidth: 140,
      fabHeight: 48,
      panelWidth: 460,
      panelHeight: 640,
      viewportWidth: 1024,
      viewportHeight: 768,
    });
    expect(bottomLeft.openDirection).toBe("up");
    expect(bottomLeft.y).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
    expect(bottomLeft.y + 640).toBeLessThanOrEqual(768 - VIEWPORT_MARGIN);

    const clampedOutOfBounds = clampBoxToViewport(-500, 9999, 460, 640, 1024, 768);
    expect(clampedOutOfBounds.x).toBe(VIEWPORT_MARGIN);
    expect(clampedOutOfBounds.y).toBe(768 - 640 - VIEWPORT_MARGIN);
  });

  it("opens downward from top-right edge and stays within viewport when toggled to wide mode", async () => {
    const origW = window.innerWidth;
    const origH = window.innerHeight;
    Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true, writable: true });
    Object.defineProperty(window, "innerHeight", { value: 768, configurable: true, writable: true });
    window.localStorage.setItem("kardo:studio-agent:pos", JSON.stringify({ x: 920, y: 20 }));
    window.localStorage.removeItem("kardo:studio-agent:size");

    mocks.apiFetch.mockResolvedValue({
      enabled: true,
      provider: "gemini",
      model: "gemini-2.5-flash",
      configured: true,
      telegramEnabled: false,
      mcpEndpointPath: "/mcp",
    });

    try {
      render(<FloatingStudioAgent />);

      const wrapper = screen.getByTestId("floating-studio-agent");
      await waitFor(() => {
        expect(wrapper.style.top).toBe("20px");
      });

      fireEvent.click(screen.getByTestId("studio-agent-fab"));
      const panel = await screen.findByTestId("studio-agent-panel");
      expect(panel.getAttribute("data-open-direction")).toBe("down");

      const normalDims = getPanelDimensions("normal", 1024, 768);
      const normalLeft = parseInt(wrapper.style.left, 10);
      const normalTop = parseInt(wrapper.style.top, 10);
      expect(normalLeft).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
      expect(normalTop).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
      expect(normalLeft + normalDims.width).toBeLessThanOrEqual(1024 - VIEWPORT_MARGIN);
      expect(normalTop + normalDims.height).toBeLessThanOrEqual(768 - VIEWPORT_MARGIN);

      fireEvent.click(screen.getByTestId("studio-agent-wide-btn"));
      const wideDims = getPanelDimensions("wide", 1024, 768);
      const wideLeft = parseInt(wrapper.style.left, 10);
      const wideTop = parseInt(wrapper.style.top, 10);
      expect(wideLeft).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
      expect(wideTop).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
      expect(wideLeft + wideDims.width).toBeLessThanOrEqual(1024 - VIEWPORT_MARGIN);
      expect(wideTop + wideDims.height).toBeLessThanOrEqual(768 - VIEWPORT_MARGIN);
    } finally {
      window.localStorage.removeItem("kardo:studio-agent:pos");
      window.localStorage.removeItem("kardo:studio-agent:size");
      Object.defineProperty(window, "innerWidth", { value: origW, configurable: true, writable: true });
      Object.defineProperty(window, "innerHeight", { value: origH, configurable: true, writable: true });
    }
  });

  it("accumulates multi-session continuous voice dictation without cutting off when browser fires onend", async () => {
    mocks.apiFetch.mockResolvedValue({
      enabled: true,
      provider: "gemini",
      model: "gemini-2.5-flash",
      configured: true,
      telegramEnabled: false,
      mcpEndpointPath: "/mcp",
    });

    const instances: any[] = [];
    class MultiSessionSpeechRecognition {
      lang = "fa-IR";
      continuous = true;
      interimResults = true;
      maxAlternatives = 1;
      onresult: ((ev: any) => void) | null = null;
      onerror: ((ev: any) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        const sessionIdx = instances.length;
        instances.push(this);
        if (sessionIdx === 0) {
          this.onresult?.({
            resultIndex: 0,
            results: [
              { isFinal: true, 0: { transcript: "من می‌خوام به عنوان طراح آشپزخونه یه پلان دقیق بدم" } },
            ],
          });
          // Simulate browser automatically ending first Web Speech session mid-speech
          this.onend?.();
        } else {
          this.onresult?.({
            resultIndex: 0,
            results: [
              { isFinal: true, 0: { transcript: "با کافی‌بار ۹۰ سانتی و قوس بالا و ۱۰ عدد درب شیکر" } },
            ],
          });
        }
      }
      stop() {
        this.onend?.();
      }
      abort() {}
    }

    (window as any).webkitSpeechRecognition = MultiSessionSpeechRecognition;

    try {
      render(<FloatingStudioAgent />);
      fireEvent.click(screen.getByTestId("studio-agent-fab"));
      fireEvent.click(await screen.findByTestId("studio-agent-voice-btn"));

      await waitFor(() => {
        expect(instances.length).toBe(2);
      });

      fireEvent.click(await screen.findByTestId("studio-agent-voice-stop-btn"));

      const textarea = screen.getByPlaceholderText(/اینجا راحت تایپ کنید/i) as HTMLTextAreaElement;
      expect(textarea.value).toContain("من می‌خوام به عنوان طراح آشپزخونه یه پلان دقیق بدم");
      expect(textarea.value).toContain("با کافی‌بار ۹۰ سانتی و قوس بالا و ۱۰ عدد درب شیکر");
    } finally {
      delete (window as any).webkitSpeechRecognition;
    }
  });

  it("self-heals stray thicknessMm on PARAMETRIC_ASSEMBLY and applies QuickFix cleanly without PARAMETRIC_INVALID_SPEC", () => {
    const built = buildParametricFurnitureAssembly({
      subKind: "COFFEE_BAR",
      totalLengthMm: 900,
      totalDepthMm: 500,
      totalHeightMm: 2000,
      stemwareRacks: [{ id: "sw1", mode: "INDEPENDENT_PART", heightMm: 18, railCount: 4 }],
    });
    const badPart = built.spec.parts.find((p) => p.partKey === "stemware-sw1");
    expect(badPart).toBeTruthy();

    const corruptedDraft: any = {
      draftVersion: 2,
      orderId: "REPRO-1",
      rows: [
        {
          studioRowId: "asm-1",
          rowOrder: 0,
          label: "کافی‌بار",
          quantity: 1,
          kind: "PARAMETRIC_ASSEMBLY",
          spec: { ...built.spec, thicknessMm: 18 },
        },
      ],
    };

    const cleanedRow = sanitizeParametricAssemblySpec(corruptedDraft.rows[0]);
    expect((cleanedRow.spec as Record<string, unknown>).thicknessMm).toBeUndefined();

    const store = createStudioStore(corruptedDraft, "REPRO-1");
    const planIssues = store.getState().compiledPlan.dfm.issues;
    expect(planIssues.some((i) => i.code === "PARAMETRIC_INVALID_SPEC")).toBe(false);

    // Trigger applyQuickFix for thicknessMm on child stemware part
    store.getState().applyQuickFix({
      code: "INCOMPATIBLE_MATERIAL_THICKNESS",
      severity: "BLOCKED",
      message: "bad thickness",
      anchor: { partId: `REPRO-1/asm-1/${badPart!.partId}`, field: "thicknessMm" },
      suggestedFix: { action: "change", field: "thicknessMm", value: 18 },
    });

    const updatedRow = store.getState().draft.rows[0]!;
    expect((updatedRow.spec as Record<string, unknown>).thicknessMm).toBeUndefined();
    expect(
      store.getState().compiledPlan.dfm.issues.some((i) => i.code === "PARAMETRIC_INVALID_SPEC"),
    ).toBe(false);
  });
});
