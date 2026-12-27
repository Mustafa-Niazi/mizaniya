# الميزانية — خطوات التشغيل

## 0) تجربة سريعة
ارفع الملفات على أي استضافة (أو GitHub Pages). طول ما `config.js` فاضي الموقع بيشتغل **وضع تجربة**: ادخل الباك باسم `owner` وأي كلمة سر.
بيانات التجربة على جهازك بس، و**مش هتتنقل** بعد الربط، فما تدخلش بياناتك الحقيقية قبل الخطوة 2.

## 1) Firebase (مجاني — خطة Spark)
1. console.firebase.google.com ← Add project (بنفس حساب Gmail بتاع الشيت).
2. Build ← Authentication ← Get started ← فعّل **Email/Password**.
3. Authentication ← Users ← Add user: **إيميلك انت** وكلمة سر قوية. (اعملها قبل أي حاجة.)
4. Build ← Firestore Database ← Create database ← Production mode.
5. Firestore ← Rules: الصق محتوى `firestore.rules` بعد ما تغيّر `OWNER_EMAIL_HERE` لإيميلك (حروف صغيرة) ← Publish.
6. Project settings ← Your apps ← Web `</>` ← انسخ `apiKey, authDomain, projectId, appId`.

## 2) config.js
الصق القيم الأربعة، واكتب `ownerEmail` و`ownerName`.

## 3) شيت جوجل + المرفقات
1. اعمل Google Sheet جديد ← Extensions ← Apps Script.
2. الصق `apps-script/Code.gs` في ملف Code، واعمل ملف Script جديد اسمه `Calc` والصق فيه `Calc.gs`.
3. في أول Code املا `PROJECT_ID` و`API_KEY` و`OWNER_EMAIL`.
4. Project Settings ← فعّل "Show appsscript.json" ← استبدله بالملف اللي في الفولدر.
5. اختار الدالة `setup` ← Run ← وافق على الصلاحيات. (لو ظهر "Google hasn't verified" ← Advanced ← Go to project؛ ده السكريبت بتاعك.)
6. Deploy ← New deployment ← Web app (Execute as: Me، Who has access: Anyone) ← انسخ الرابط في `uploadUrl` في config.js.

الشيت بيتحدث كل 5 دقايق. ما تديش حد صلاحية تعديل عليه، شاركه "Viewer" بس.

## 4) GitHub Pages
Repository جديد ← ارفع كل الملفات (ما عدا فولدر apps-script لو حابب) ← Settings ← Pages ← Deploy from branch ← main / root.
بعدها في Firebase: Authentication ← Settings ← Authorized domains ← ضيف `اسمك.github.io`.

## 5) الحسابات
ادخل الباك بإيميلك ← المستخدمين والصلاحيات ← إنشاء حساب:
سمير (samir، مدير مالي)، رامي (rami، محاسب)، حازم (hazem، محاسب). كل واحد يغيّر كلمة سره من الباك.
لو حد نسي كلمة سره: امسحه من Firebase Authentication واعمله حساب جديد باسم دخول جديد.

## مهم
- أي حد معاه اللينك يقدر يشوف العمليات والحسابات والمرفقات. الفاتورة "المخفية" مخفية من الشاشة بس.
- ما ترفعش ملفات الموقع القديم على GitHub: فيها إيصالات حقيقية.

## تحديث النسخة دي
1. GitHub: ارفع كل الملفات مكان القديمة (ومنها مجلد apps-script).
2. Firebase > Firestore > Rules: الصق firestore.rules واضغط Publish.
3. Apps Script: الصق Code.gs و Calc.gs و appsscript.json، شغّل setup ووافق على الصلاحيات.
4. Apps Script: Deploy > Manage deployments > القلم > Version: New version > Deploy (الرابط بيفضل زي ما هو).
5. ادخل الباك بحساب المالك مرة، قبل ما أي موظف يغير اسمه.
