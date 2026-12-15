import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import UsersPage from "./page";

const api = vi.hoisted(() => ({
  getUsers: vi.fn(),
  getEmployees: vi.fn().mockResolvedValue([]),
  createUser: vi.fn(),
  updateUserRole: vi.fn(),
  updateUserPassword: vi.fn(),
  setUserSiteAccess: vi.fn(),
  setUserActiveStatus: vi.fn(),
}));

const toastMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => api);
vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: unknown) => unknown) =>
    selector({
      user: {
        id: "u-admin",
        username: "admin",
        fullName: "مدیر کل سیستم",
        role: "ADMIN",
      },
      hasRole: () => true,
    }),
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: toastMock }),
}));
vi.mock("./permissions-dialog", () => ({
  UserPermissionsDialog: () => null,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderUsersPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <UsersPage />
    </QueryClientProvider>,
  );
}

describe("UsersPage password change & browser autofill protection", () => {
  const sampleUsers = [
    {
      id: "u-admin",
      username: "admin",
      fullName: "مدیر کل سیستم",
      role: "ADMIN",
      canManageSite: true,
      permissions: [],
      isActive: true,
      employee: null,
    },
    {
      id: "u-saw",
      username: "worker.aban30.saw",
      fullName: "اپراتور تست 30 آبان · برش",
      role: "STAFF",
      canManageSite: false,
      permissions: ["wood:cutting", "wood:shop_floor"],
      isActive: true,
      employee: null,
    },
  ];

  it("prevents browser autofill from overwriting the search bar with admin username when opening password dialog", async () => {
    api.getUsers.mockResolvedValue(sampleUsers);
    renderUsersPage();

    const sawRowText = await screen.findByText("@worker.aban30.saw");
    const sawRow = sawRowText.closest("tr")!;
    const searchInput = screen.getByPlaceholderText("جستجوی نام یا نام کاربری...") as HTMLInputElement;

    expect(searchInput.type).toBe("search");
    expect(searchInput.getAttribute("autocomplete")).toBe("off");
    expect(searchInput.readOnly).toBe(false);

    fireEvent.click(within(sawRow).getByRole("button", { name: /تغییر رمز/i }));

    // نام کاربری هدف باید به وضوح داخل دیالوگ نمایش داده شود
    expect((await screen.findByTestId("pwd-target-username")).textContent).toBe("worker.aban30.saw");

    // وقتی دیالوگ باز است، فیلد جستجو قفل می‌شود و تزریق Autofill مرورگر (مثلاً "admin") تأثیری ندارد
    expect(searchInput.readOnly).toBe(true);
    fireEvent.change(searchInput, { target: { value: "admin" } });
    expect(searchInput.value).toBe("");

    // ردیف worker.aban30.saw همچنان در جدول باقی مانده و پنهان نشده است
    expect(screen.getByText("@worker.aban30.saw")).toBeTruthy();
  });

  it("shows live validation, supports auto-generating a password, and displays credential summary after saving", async () => {
    api.getUsers.mockResolvedValue(sampleUsers);
    api.updateUserPassword.mockResolvedValue({
      id: "u-saw",
      username: "worker.aban30.saw",
      fullName: "اپراتور تست 30 آبان · برش",
    });

    renderUsersPage();

    const sawRowText = await screen.findByText("@worker.aban30.saw");
    const sawRow = sawRowText.closest("tr")!;
    fireEvent.click(within(sawRow).getByRole("button", { name: /تغییر رمز/i }));

    const pwdInput = (await screen.findByLabelText(/رمز عبور جدید/i)) as HTMLInputElement;
    // به صورت پیش‌فرض قابل مشاهده است تا مدیر بداند چه رمزی تنظیم می‌کند و مرورگر رمز ادمین را تزریق نکند
    expect(pwdInput.type).toBe("text");

    const submitBtn = screen.getByRole("button", { name: /ثبت و تغییر رمز عبور/i }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    // رمز کوتاه -> راهنمای زنده
    fireEvent.change(pwdInput, { target: { value: "123" } });
    expect(screen.getByText(/رمز کوتاه است/i)).toBeTruthy();
    expect(submitBtn.disabled).toBe(true);

    // هشدار کیبورد فارسی
    fireEvent.change(pwdInput, { target: { value: "سلام۱۲۳" } });
    expect(screen.getByText(/کیبورد شما فارسی است/i)).toBeTruthy();

    // تولید خودکار رمز ۸ کاراکتری خوانا
    fireEvent.click(screen.getByRole("button", { name: /پیشنهاد رمز خودکار/i }));
    expect(pwdInput.value.length).toBe(8);
    expect(submitBtn.disabled).toBe(false);

    // ثبت رمز دلخواه و مشاهده کارت تحویل مشخصات ورود
    fireEvent.change(pwdInput, { target: { value: "  saw1405!  " } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.updateUserPassword).toHaveBeenCalledWith("u-saw", {
        password: "saw1405!",
      });
    });

    expect(await screen.findByText("رمز عبور با موفقیت تغییر کرد")).toBeTruthy();
    expect(screen.getByText("saw1405!")).toBeTruthy();
    expect(screen.getByRole("button", { name: /کپی نام کاربری و رمز با هم/i })).toBeTruthy();
  });
});
