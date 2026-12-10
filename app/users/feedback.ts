"use server";

import type { StrategyFormState } from "@/app/actions/strategy-feedback";
import { removePendingUserAccess, savePendingUserAccess, syncCorporateDirectory, updateUserAccess } from "./actions";

const messages: Record<string, string> = {
  CURRENT_ADMIN_PROTECTED: "لا يمكنك إيقاف حسابك الحالي أو إزالة صلاحية مدير النظام منه.",
  LAST_SUPER_ADMIN: "يجب الاحتفاظ بمدير نظام نشط واحد على الأقل.",
  DEPARTMENT_REQUIRED: "يجب اختيار إدارة لمدير الإدارة أو عضو الإدارة.",
  USER_NOT_FOUND: "لم يعد المستخدم موجودًا ضمن هذه المنشأة.",
  DEPARTMENT_NOT_FOUND: "الإدارة المختارة غير متاحة ضمن هذه المنشأة.",
  INVALID_SECTION_SELECTION: "القسم المختار لا يتبع الإدارة المحددة. اختر إدارة ثم قسمًا تابعًا لها.",
  MANAGER_NOT_FOUND: "المدير المباشر المختار غير متاح أو حسابه موقوف.",
  HIERARCHY_CYCLE: "لا يمكن اختيار هذا المدير لأنه سينشئ حلقة في التسلسل الإداري.",
  INVALID_PARENT: "المدير المباشر المختار خارج نطاق المنشأة.",
  INVALID_INPUT: "بيانات الصلاحية غير مكتملة أو غير صالحة.",
  DIRECTORY_USER_NOT_FOUND: "الحساب غير موجود في آخر نسخة من دليل Microsoft. أعد مزامنة الدليل.",
  USER_ALREADY_REGISTERED: "دخل هذا المستخدم إلى المنصة. عدّل صلاحياته في جدول المستخدمين المسجلين.",
  PENDING_OWNER_NOT_FOUND: "لا يوجد تعيين مسبق لهذا البريد، أو أن المستخدم دخل المنصة بالفعل.",
  FORBIDDEN: "لا تملك صلاحية إدارة المستخدمين.",
};

export async function removePendingUserAccessForm(_previous: StrategyFormState, data: FormData): Promise<StrategyFormState> {
  try {
    await removePendingUserAccess(data);
    return { ok: true, message: "أُزيل الحساب المُعدّ مسبقًا وإسناداته المؤجلة." };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    return { ok: false, message: messages[code] ?? "تعذرت إزالة الحساب المُعدّ مسبقًا." };
  }
}

export async function savePendingUserAccessForm(_previous: StrategyFormState, data: FormData): Promise<StrategyFormState> {
  try {
    await savePendingUserAccess(data);
    return { ok: true, message: "حُفظت الإدارة والصلاحية المسبقة؛ ستُطبّق عند أول دخول بحساب Microsoft." };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    return { ok: false, message: messages[code] ?? "تعذر حفظ الصلاحية المسبقة. تحقق من البيانات وحاول مرة أخرى." };
  }
}

export async function updateUserAccessForm(
  _previous: StrategyFormState,
  data: FormData,
): Promise<StrategyFormState> {
  try {
    await updateUserAccess(data);
    return { ok: true, message: "تم تحديث صلاحيات المستخدم وتسجيل العملية في سجل التدقيق." };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    return {
      ok: false,
      message: messages[code] ?? "تعذر تحديث صلاحيات المستخدم. تحقق من البيانات ثم حاول مرة أخرى.",
    };
  }
}

export async function syncCorporateDirectoryForm(): Promise<StrategyFormState> {
  try {
    const result = await syncCorporateDirectory();
    return { ok: true, message: `تمت مزامنة ${result.count} حسابًا من Microsoft Entra وتحديث أسماء ${result.namesUpdated} مستخدمين في المنصة.` };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const message = code.includes("MICROSOFT_ACCOUNT_NOT_CONNECTED") || code.includes("MICROSOFT_RECONNECT_REQUIRED")
      ? "سجّل الدخول بحساب Microsoft الإداري مجددًا ثم أعد المزامنة."
      : code.startsWith("GRAPH_401") || code.startsWith("GRAPH_403") ? "لا يملك اتصال Microsoft الحالي صلاحية قراءة دليل المستخدمين. تحقق من منح User.ReadBasic.All في Entra ثم أعد تسجيل الدخول."
      : code === "GRAPH_PAGINATION_LIMIT" ? "الدليل أكبر من حد المزامنة الحالي؛ لم تُحفظ نسخة جزئية."
      : "تعذرت مزامنة دليل Microsoft. تحقق من الاتصال والصلاحيات ثم حاول مجددًا.";
    return { ok: false, message };
  }
}
