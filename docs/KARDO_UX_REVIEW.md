# Kardo | Gozaresh UI va UX | 2026-12-29

In barresi az rooye code ast. Dar Git, 106 file page.tsx dar web va 29 ta dar site peyda shod. In adad tedad-e test nist. Az har platform yek masir barresi shod. Screenshot, ejraye vaghei, screen reader va test-e karbar anjam nashod. Shiddat takhmini az 1 (kam) ta 4 (masdood konande) ast.

## 3/4 | Site | Vaziyat-e pardakht bad az khataye dargah

`apps/site/src/app/shop/checkout/checkout-view.tsx:157-177,353-370`

Agar sefaresh sabt beshe vali shoroo-e pardakht khata bede, toast miad va hamoon safheye sabt-e movafagh ba link-e peygiri namayesh dade mishe. Ba mahv shodan-e toast, vaziyat-e pardakht moshakhas nist. Vaziyat ro az server begir va kenar-e shomareye sefaresh neshun bede. Agar pardakht lazeme, dokmeye edameye pardakht baraye hamoon sefaresh bezar. Test ba timeout-e dargah va baste shodan-e toast, bedoon sakht-e sefaresh-e jadid.

## 3/4 | POS | Khataye ertebat ba peyda nashodan-e moshtari yeksane

`apps/web/src/app/admin/pos/page.tsx:526-536`

Dar vorood az parvandeye moshtari, hameye khataha payam-e peyda nashodan midan. Flag-e seededCustomer ghabl az javab set mishe va hamoon effect dobare talash nemikone. Baraye 404, 403 va ghati-e shabake payam-e joda bezar. Ta moshtari load nashe, emkan-e talash-e mojaddad ya enseraf-e sari az entekhab ro bede. Test ba ghati va vasl-e shabake va check-e nam-e moshtari ghabl az sabt.

## 2/4 | Web | Namayesh-e ramz ba Tab

`apps/web/src/app/(auth)/login/page.tsx:289-297`

Dokmeye cheshm tabIndex=-1 dare. Az tartib-e Tab hazf mishe. TabIndex ro bardar va focus ro ghabel-e didan kon. Test ba Tab az field-e ramz va toggle ba Space va Enter bedoone submit.

## 2/4 | Desktop | Bazkhord-e test-e etesal va chap

`apps/desktop/shell/setup.html:48,59,70,74,83`

Zarf-e payamha live region nadare. Momkene screen reader natije ro elam nakone. Yek role=status hamishe dar accessibility tree negah dar va matn ro update kon. Test ba NVDA baraye etesal, har do printer va zakhire, bedoone taghir-e focus.

## 1/4 | Android | Tekrar-e khataye adres-e server

`apps/android/app/src/main/java/com/warehouseos/operator/ui/screens/login/LoginViewModel.kt:27-28,54-60` va `LoginScreen.kt:129-130,143-149` dar hamoon folder.

Ba username va password-e por va URL-e eshtebah, login hamoon khata ro ham zir-e field ham dar banner mizarad. Khataye URL ro zir-e field negah dar va focus ro be field bargardoon. Banner baraye khataye vorood ya shabake bashe. Test ba Done va dokmeye vorood.

## Edameye audit

Masirhaye anbar, hesabdari, portal, Studio, admin-e site, scan-e Android va workspace-e desktop dar in nemune barresi nashodan. Ghadam-e baadi baraye har naghsh, test-e masir az vorood ta natije ba data-ye test, halat-e khali, loading, khata va recovery ast. Baraye web dar arz-e 360, 768 va 1440, RTL, zoom 200% va keyboard ro ham check kon. Baraye har moshkel screenshot-e bedoone etelaat-e vaghei va ghadamhaye tekrar sabt beshe.
