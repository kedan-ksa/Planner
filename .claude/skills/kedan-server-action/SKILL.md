---
name: kedan-server-action
description: النمط المعتمد لكتابة أو تعديل أي Server Action أو Route Handler يكتب بيانات في منصة كدان — التحقق من المستخدم والدور، قيد المنشأة والإدارة، التحقق من المدخلات بـ zod، معاملة PostgreSQL مع إعادة المحاولة، سجل التدقيق، وإعادة حساب التقدم الموزون. استخدمه عند إضافة أو إصلاح أي ملف actions.ts أو app/api أو منطق في lib يكتب في قاعدة البيانات، حتى لو كان التعديل سطرًا واحدًا. لا يلزم لتغييرات العرض فقط.
---

# نمط الكتابة في الخادم

كل كتابة تمر بالترتيب نفسه. السبب: الترتيب يمنع أن يصل مدخل غير موثوق إلى استعلام قبل فحص الصلاحية، ويضمن أن التعديل وسجل التدقيق وإعادة الحساب تنجح معًا أو تفشل معًا.

## الترتيب

```ts
"use server";
import { requireAction } from "@/lib/authz";
import { db } from "@/lib/db";
import { withDatabaseRetry } from "@/lib/database-retry";
import { visibleDepartmentIds } from "@/lib/department-scope";

export async function saveThing(formData: FormData) {
  // 1) المستخدم والدور — يعيد التوجيه لـ /login أو يرمي FORBIDDEN
  const user = await requireAction("update");

  // 2) المدخلات — zod بحدود طول، وتحويل "" إلى undefined للحقول الاختيارية
  const data = schema.parse(Object.fromEntries(formData));

  // 3) النطاق — null يعني كل المنشأة (مدير نظام / تنفيذي)
  const visible = await visibleDepartmentIds(user.role, user.organizationId, user.departmentId);
  if (visible !== null && !visible.includes(data.departmentId)) throw new Error("FORBIDDEN");

  // 4) كل معرّف قادم من العميل يُتحقق أنه يتبع منشأة المستخدم
  await db.department.findFirstOrThrow({ where: { id: data.departmentId, organizationId: user.organizationId! } });

  // 5) معاملة واحدة: التعديل + AuditLog + إعادة الحساب
  await withDatabaseRetry(() => db.$transaction(async (tx) => {
    const before = await tx.thing.findFirstOrThrow({ where: { id: data.id, organizationId: user.organizationId! } });
    const after = await tx.thing.update({ where: { id: before.id }, data: { /* ... */ } });
    await tx.auditLog.create({ data: {
      userId: user.id, action: "THING_UPDATED", entityType: "Thing", entityId: after.id,
      oldValue: pick(before), newValue: pick(after),
    }});
    // إعادة حساب التقدم إن تأثر: مهمة ← مبادرة ← هدف ← محور
  }));

  revalidatePath("/things");
}
```

## نقاط يسهل نسيانها
- **كل معرّف مرتبط** (مالك، مبادرة، خطة Planner، مستهدف KPI) يُتحقق أنه من نفس المنشأة، ومن الإدارة المسموحة إن لزم. فحص الكيان الرئيسي وحده لا يكفي.
- **عضو الإدارة** يحدّث فقط ما أُسند إليه داخليًا أو عبر حسابه في Microsoft Planner، ولا يعتمد طلبه بنفسه. راجع `lib/kpi-access.ts`, `lib/risk-access.ts`, `lib/report-access.ts` واستخدم الدالة الموجودة بدل تكرار المنطق.
- **التنفيذي** يقرأ البيانات التشغيلية فقط، ويتصرف عبر طلبات الاعتماد.
- **مساهمة KPI** في التجميع سقفها 100%، والقيمة الخام ونسبة التحقيق الكاملة تُحفظان في `KPIValueHistory`.
- **التواريخ والتأخير** تُحسب بتوقيت الرياض عبر `lib/work-status.ts`، لا بتاريخ الخادم.
- **رسائل الخطأ** للمستخدم بالعربية. لا تكشف في الرسالة وجود سجل في منشأة أخرى؛ استخدم الرفض العام نفسه.
- **منطق القرار** (من يحق له ماذا) يوضع في دالة نقية في `lib/` مع اختبار في `tests/`، لأن اختبار الدالة أرخص وأدق من اختبار الـ action.

## الاختبارات
لكل قاعدة صلاحية جديدة: اختبار يسمح للدور الصحيح، واختبار يرفض الدور الأدنى، واختبار يرفض إدارة أو منشأة أخرى. اتبع أسلوب `tests/risk-access.test.ts` و `tests/user-access.test.ts`.
