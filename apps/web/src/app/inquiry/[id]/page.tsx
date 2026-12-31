"use client";
import { useParams } from "next/navigation";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { phoneKey } from "../../admin/crm/sales/metrics";
export default function Inquiry() {
  const { id } = useParams<{ id: string }>();
  const url = "/crm/inquiry/" + encodeURIComponent(id);
  const form = useQuery({
    queryKey: ["inquiry", id],
    queryFn: () => apiFetch<{ name: string; field: string }>(url),
    retry: false,
  });
  const submit = useMutation({
    mutationFn: (values: FormData) =>
      apiFetch(url, {
        method: "POST",
        body: {
          name: values.get("name"),
          phone: phoneKey(String(values.get("phone"))),
          answer: values.get("answer") || "",
        },
      }),
  });
  return (
    <main
      dir="rtl"
      className="mx-auto mt-20 max-w-md rounded-xl border bg-card p-6"
    >
      {form.isError ? (
        "فرم در دسترس نیست"
      ) : !form.data ? (
        "در حال دریافت فرم…"
      ) : submit.isSuccess ? (
        <p role="status">درخواست تماس ثبت شد.</p>
      ) : (
        <form
          className="grid gap-5 [&_input]:block [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:bg-background [&_input]:p-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit.mutate(new FormData(e.currentTarget));
          }}
        >
          <h1 className="text-xl font-bold">{form.data.name}</h1>
          <label>
            نام و نام خانوادگی
            <input required name="name" maxLength={80} autoComplete="name" />
          </label>
          <label>
            شماره موبایل
            <input
              required
              name="phone"
              type="tel"
              dir="ltr"
              placeholder="09…"
              autoComplete="tel"
            />
          </label>
          {form.data.field && (
            <label>
              {form.data.field}
              <input name="answer" required maxLength={500} />
            </label>
          )}
          <button
            className="rounded-lg bg-primary p-3 text-primary-foreground"
            disabled={submit.isPending}
          >
            درخواست تماس
          </button>
          {submit.isError && (
            <p role="alert">
              ثبت انجام نشد. شماره موبایل و پاسخ را بررسی کنید و دوباره تلاش
              کنید.
            </p>
          )}
        </form>
      )}
    </main>
  );
}
