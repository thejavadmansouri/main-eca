export const defaultBankFormat = {
  iban: "iban", amount: "amount_rial", status: "status", reference: "reference",
  success: "SUCCESS", failed: "FAILED", returned: "RETURNED", separator: ",",
};
export type BankFormat = typeof defaultBankFormat;
export const responseHeader = "iban,amount_rial,status,reference";
const normalize = (s:string) => digits(s.trim()).toUpperCase().replace(/ي/g,"ی").replace(/ك/g,"ک");
const originalHeader = "ردیف,شماره شبا (IBAN),مبلغ خالص پرداختی (ریال),نام و نام خانوادگی ذینفع,کد پرسنلی,شرح و بابت واریز";

const digits = (value: string) => value.replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15));

// Kardo writes one record per line and replaces embedded CR/LF before quoting fields.
function cells(line: string, separator = ",") {
  const out: string[] = [];
  const cell = separator === ";" ? /(?:"((?:[^"]|"")*)"|([^";]*))(;|$)/y
    : separator === "\t" ? /(?:"((?:[^"]|"")*)"|([^"\t]*))(\t|$)/y
    : /(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/y;
  do {
    const m = cell.exec(line);
    if (!m) throw new Error("ساختار ستون‌های CSV معتبر نیست.");
    out.push((m[1] ?? m[2]).replace(/""/g, '"').trim());
    if (out.length > 100) throw new Error("ستون اضافه در فایل وجود دارد.");
    if (!m[3]) break;
  } while (true);
  return out;
}

function read(text: string, response: boolean, format: BankFormat) {
  const [header, ...lines] = text.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
  if ((!response && header !== originalHeader) || !lines.length || lines.length > 10000)
    throw new Error("عنوان ستون‌ها را بررسی کنید. فایل باید بین ۱ تا ۱۰ هزار ردیف داشته باشد.");
  const sep = response ? format.separator : ",";
  const headers = cells(header, sep).map(normalize);
  const statuses = [format.success,format.failed,format.returned].map(normalize);
  const indices = [format.iban,format.amount,format.status,format.reference].map(v=>{
    const key = normalize(v);
    return key && headers.indexOf(key) === headers.lastIndexOf(key) ? headers.indexOf(key) : -1;
  });
  if (response && (indices.includes(-1) || new Set(indices).size !== 4 ||
      statuses.includes("") || new Set(statuses).size !== 3)) {
    throw new Error("نام ستون‌ها یا وضعیت‌ها تکراری یا نامعتبر است. تنظیمات قالب بانک را بررسی کنید.");
  }
  return lines.map((line,index) => {
    const input = cells(line,sep);
    const fields = response ? indices.map(i=>input[i]) : input;
    if (input.length !== headers.length) throw new Error("تعداد ستون‌ها در ردیف " + (index+2) + " درست نیست.");
    const iban = digits(fields[response ? 0 : 1]).replace(/\s/g,"").toUpperCase();
    const value = digits(fields[response ? 1 : 2]);
    const amount = Number(value);
    if (!/^IR\d{24}$/.test(iban) || !/^\d+$/.test(value) || amount <= 0 || !Number.isSafeInteger(amount))
      throw new Error("شبا یا مبلغ ریالی ردیف " + (index+2) + " معتبر نیست.");
    return { iban, amount, person: response ? "" : fields[4],
      status: response ? ["SUCCESS","FAILED","RETURNED"][statuses.indexOf(normalize(fields[2]))] ?? "" : "", reference: response ? digits(fields[3]) : "" };
  });
}

function counts(keys: string[]) {
  const map = new Map<string,number>();
  for (const key of keys) map.set(key, (map.get(key) ?? 0)+1);
  return map;
}

export function comparePayaFiles(original: string, response: string, format: BankFormat = defaultBankFormat) {
  const sent = read(original,false,format);
  const bank = read(response,true,format);
  const sentCount = counts(sent.map(r => r.iban));
  const bankCount = counts(bank.map(r => r.iban));
  const refs = counts(bank.map(r => r.reference));
  const byIban = new Map(bank.map(r => [r.iban,r]));
  const rows = sent.map(row => {
    const result = byIban.get(row.iban);
    let issue = "";
    if (sentCount.get(row.iban) !== 1 || (bankCount.get(row.iban) ?? 0) > 1) issue = "شبای تکراری";
    else if (!result) issue = "بدون پاسخ";
    else if (result.amount !== row.amount) issue = "مغایرت مبلغ";
    else if (result.status === "FAILED") issue = "ناموفق";
    else if (result.status === "RETURNED") issue = "برگشتی";
    else if (result.status !== "SUCCESS") issue = "وضعیت نامشخص";
    else if (!result.reference || refs.get(result.reference) !== 1) issue = "پیگیری نامعتبر یا تکراری";
    return { person:row.person, last4:row.iban.slice(-4), amount:row.amount,
      received:bankCount.get(row.iban) === 1 ? result?.amount : undefined, issue };
  });
  for (const row of bank) if (!sentCount.has(row.iban)) rows.push({
    person:"",last4:row.iban.slice(-4),amount:0,received:row.amount,issue:"خارج از فایل پایا",
  });
  const matched = rows.filter(row => !row.issue);
  const total = matched.reduce((sum,r) => sum+r.amount,0);
  if (!Number.isSafeInteger(total)) throw new Error("جمع مبالغ خارج از محدودهٔ مجاز است.");
  return { count: matched.length, total, exceptions: rows.filter(row => row.issue) };
}
