import { useMutation } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

export function Coach({ leadId = "" }: { leadId?: string }) {
  const ask = useMutation({
    mutationFn: (question: string) =>
      apiFetch<{ answer: string }>("/crm/sales/coach", {
        method: "POST",
        body: { scope: leadId ? "LEAD" : "TEAM", leadId, question },
      }),
  });
  return (
    <section>
      <details>
        <summary>دستیار هوش مصنوعی فروش</summary>
        <p>
          {leadId
            ? "مرحله، احتمال برد، تاریخ‌ها و نوع ۱۰ فعالیت آخر"
            : "تعداد و ارزش تخمینی فرصت‌های فعال و بسته به تفکیک مرحله، در تمام دوره‌ها"}{" "}
          همراه با متن شما به مدل تنظیم‌شده ارسال می‌شود. اطلاعات شخصی وارد
          نکنید.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask.mutate(String(new FormData(e.currentTarget).get("question")));
          }}
        >
          <label>
            پرسش یا متن برای خلاصه‌سازی
            <textarea
              className="rounded-lg border bg-background p-2"
              name="question"
              maxLength={1500}
              required
              placeholder={
                leadId
                  ? "ریسک این معامله و بهترین اقدام بعدی چیست؟"
                  : "کدام مرحله نیاز به بررسی دارد؟"
              }
            />
          </label>
          <button disabled={ask.isPending}>ارسال به مدل</button>
        </form>
        {ask.isError && <p role="alert">{ask.error.message}</p>}
        {ask.data && <p className="whitespace-pre-wrap">{ask.data.answer}</p>}
      </details>
    </section>
  );
}
