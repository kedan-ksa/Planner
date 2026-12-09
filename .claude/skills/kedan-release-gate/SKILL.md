---
name: kedan-release-gate
description: بوابة الجودة قبل طلب الدمج في منصة كدان — تشغيل npm ci و prisma generate و lint و typecheck و test و build، مراجعة migrations وطريقة التراجع، وكتابة وصف طلب الدمج إلى develop وفق مسار feature/* → develop → staging → main. استخدمه عند «جهّز الـ PR» أو «هل الفرع جاهز للدمج؟» أو «شغّل الفحوصات». لا ينشر ولا يدمج.
---

# بوابة الإصدار

## 1. الأوامر — بالترتيب، وسجّل النتيجة الفعلية لكل أمر
```bash
npm ci
npx prisma generate
npm run lint
npm run typecheck
npm test
DATABASE_URL="postgresql://user:pass@localhost:5432/ci" AUTH_SECRET="ci-only-not-a-production-secret" npm run build
```
اختبار PostgreSQL المعزول (`RUN_DATABASE_TESTS=true`) يعمل في CI. إن لم تتوفر قاعدة محلية فاكتب «يعتمد على CI»، لا «نجح».

إن فشل أمر: سجّل آخر 20 سطرًا، وصنّف الحكم «غير جاهز». لا تصلح الكود بنفسك؛ هذا دور kedan-developer.

## 2. Prisma
- `git diff main...HEAD -- prisma/`: كل حقل جديد إلزامي على جدول فيه بيانات يحتاج قيمة افتراضية أو خطوة ترحيل.
- حذف أو إعادة تسمية عمود = خطر فقد بيانات. يجب أن يكون في الوصف خطة تراجع ونسخة احتياطية (`docs/BACKUP.md`).
- هل يتأثر `npm run db:import:plan-2026`؟

## 3. نظافة الفرع
- لا ملفات `.env`، ولا `_workspace/`، ولا لقطات شاشة في الـ diff.
- متغيرات البيئة الجديدة موثقة في `.env.example` و `docs/ENVIRONMENT-VARIABLES.md`.
- إن تغيّر سلوك موثّق، حُدّث الملف المقابل في `docs/`.

## 4. وصف طلب الدمج — `_workspace/04_pr_description.md`
```markdown
## الهدف
<سطرين>

## التغييرات
- <ملف/وحدة>: <ماذا ولماذا>

## الصلاحيات والنطاق
<من يستطيع ماذا بعد التغيير، وأي قيد منشأة/إدارة أُضيف>

## قاعدة البيانات
<migration نعم/لا — التراجع — أثر الاستيراد>

## التحقق
| الفحص | النتيجة |
|---|---|
| lint / typecheck / test / build | ... |
| المراجعة التقنية | مقبول / ملاحظات |
| تجربة الواجهة (أدوار × عروض) | ... |

## سيناريوهات القبول للمراجع البشري
1. ...

## خارج النطاق / مخاطر معروفة
```
الهدف: `develop`. لا تقترح الدمج المباشر إلى `main`.
