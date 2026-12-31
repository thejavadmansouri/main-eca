import { expect, it } from "vitest";
import { comparePayaFiles, responseHeader, defaultBankFormat } from "./paya-review";

const header = "\uFEFFردیف,شماره شبا (IBAN),مبلغ خالص پرداختی (ریال),نام و نام خانوادگی ذینفع,کد پرسنلی,شرح و بابت واریز";
const iban = "IR220121111111111111111111";
const other = "IR470000000000000000000001";
const file = header + `\r\n1,${iban},300,"Test, ""Only""","EMP-2","QA"`;
const reply = (status = "SUCCESS", amount = "۳۰۰") => `${responseHeader}\n${iban},${amount},${status},A1`;

it("understands Kardo quotes, UTF-8 BOM, Persian digits and unique bank references", () => {
  expect(comparePayaFiles(file,reply())).toEqual({count:1,total:300,exceptions:[]});
});
it.each([
  ["FAILED","ناموفق"],["RETURNED","برگشتی"],["UNKNOWN","وضعیت نامشخص"],
])("never counts %s as confirmed", (status,issue) => {
  expect(comparePayaFiles(file,reply(status))).toMatchObject({
    count:0,total:0,exceptions:[{issue,person:"EMP-2",last4:"1111"}],
  });
});
it("shows missing, extra and mismatched rows without leaking full account numbers",() => {
  const diff = comparePayaFiles(file,reply().replace(iban,other));
  expect(diff.exceptions.map(r=>r.issue)).toEqual(["بدون پاسخ","خارج از فایل پایا"]);
  expect(JSON.stringify(diff)).not.toContain(iban);
  expect(comparePayaFiles(file,reply("SUCCESS","301")).exceptions[0].issue).toBe("مغایرت مبلغ");
});
it("never silently chooses one duplicate or credits an ambiguous reference",()=>{
  expect(comparePayaFiles(file,reply()+`\n${iban},300,SUCCESS,A2`).exceptions[0].issue).toBe("شبای تکراری");
  expect(comparePayaFiles(file,reply()+`\n${other},300,SUCCESS,A1`).count).toBe(0);
  expect(comparePayaFiles(file,reply().replace("A1","")).count).toBe(0);
  expect(comparePayaFiles(file+"\n"+file.split("\n")[1],reply()).count).toBe(0);
});
it("rejects unknown schemas and unsafe amounts",()=>{
  expect(()=>comparePayaFiles(file,"not a response")).toThrow();
  for (const amount of ["30.0","1e5","-100","9007199254740992"])
    expect(()=>comparePayaFiles(file,reply("SUCCESS",amount))).toThrow();
});

it("accepts an edited Persian template with reordered columns and extra bank data",()=>{
  const format = {iban:"شبا",amount:"ریال",reference:"رهگیری",status:"نتیجه",
    success:"موفق",failed:"رد",returned:"برگشت",separator:";"};
  const data = `ردیف;نتیجه;شبا;رهگیری;ریال\n۱;موفق;${iban};۰۲۳;۳۰۰`;
  expect(comparePayaFiles(file,data,format)).toMatchObject({count:1,total:300});
  expect(comparePayaFiles(file,data.replaceAll(";","\t"),{...format,separator:"\t"}).count).toBe(1);
  expect(comparePayaFiles(file,data.replace("موفق","برگشت"),format).exceptions[0].issue).toBe("برگشتی");
  expect(()=>comparePayaFiles(file,data,{...format,failed:"موفق"})).toThrow();
  expect(()=>comparePayaFiles(file,reply(),{...defaultBankFormat,iban:"status"})).toThrow();
  expect(comparePayaFiles(file,reply(),{...defaultBankFormat,success:"موفق"}).count).toBe(0);
});
